/**
 * Authentication API endpoints
 */

import { hashPassword, verifyPassword, createJWT, hashToken, uuid, randomString } from '../utils/crypto.js';
import { success, error, unauthorized } from '../utils/response.js';
import { getClientIP } from '../middleware/auth.js';

const MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export async function handleAuth(request, env, path, method) {
  if (path === '/api/auth/register' && method === 'POST') {
    return register(request, env);
  }
  if (path === '/api/auth/login' && method === 'POST') {
    return login(request, env);
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    return logout(request, env);
  }
  if (path === '/api/auth/me' && method === 'GET') {
    return me(request, env);
  }
  if (path === '/api/auth/change-password' && method === 'POST') {
    return changePassword(request, env);
  }
  if (path === '/api/auth/sessions' && method === 'GET') {
    return listSessions(request, env);
  }
  if (path.startsWith('/api/auth/sessions/') && method === 'DELETE') {
    const sessionId = path.split('/').pop();
    return revokeSession(request, env, sessionId);
  }
  if (path === '/api/auth/forgot-password' && method === 'POST') {
    return forgotPassword(request, env);
  }
  if (path === '/api/auth/reset-password' && method === 'POST') {
    return resetPassword(request, env);
  }
  return null;
}

async function register(request, env) {
  try {
    const body = await request.json();
    const { firstName, lastName, mobile, email, password, businessName, businessType } = body;

    // Validation
    const errors = {};
    if (!firstName || firstName.trim().length < 2) errors.firstName = 'نام باید حداقل ۲ کاراکتر باشد';
    if (!lastName || lastName.trim().length < 2) errors.lastName = 'نام خانوادگی باید حداقل ۲ کاراکتر باشد';
    if (!mobile || !/^09\d{9}$/.test(mobile)) errors.mobile = 'شماره موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹)';
    if (!password || password.length < 6) errors.password = 'رمز عبور باید حداقل ۶ کاراکتر باشد';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'ایمیل معتبر نیست';

    if (Object.keys(errors).length > 0) {
      return error('اطلاعات وارد شده نامعتبر است', 400, errors);
    }

    // Check existing mobile
    const existing = await env.DB.prepare('SELECT id FROM users WHERE mobile = ?').bind(mobile).first();
    if (existing) {
      return error('این شماره موبایل قبلاً ثبت شده است', 409);
    }

    if (email) {
      const existingEmail = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (existingEmail) {
        return error('این ایمیل قبلاً ثبت شده است', 409);
      }
    }

    const passwordHash = await hashPassword(password);
    const settings = JSON.stringify({
      theme: 'system',
      primaryColor: '#6366f1',
      fontSize: 'medium',
      density: 'comfortable',
      language: 'fa'
    });

    const result = await env.DB.prepare(
      `INSERT INTO users (first_name, last_name, mobile, email, password_hash, business_name, business_type, role, settings)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'owner', ?)`
    ).bind(
      firstName.trim(),
      lastName.trim(),
      mobile,
      email || null,
      passwordHash,
      businessName?.trim() || null,
      businessType || 'general',
      settings
    ).run();

    const userId = result.meta.last_row_id;

    // Create business settings
    await env.DB.prepare(
      'INSERT INTO business_settings (user_id) VALUES (?)'
    ).bind(userId).run();

    // Create default categories
    const defaultCategories = [
      ['عمومی', 'product'],
      ['خدمات', 'product'],
      ['فروش', 'income'],
      ['سایر درآمد', 'income'],
      ['اجاره', 'expense'],
      ['حقوق', 'expense'],
      ['حمل و نقل', 'expense'],
      ['سایر هزینه', 'expense'],
      ['عمومی', 'customer']
    ];

    for (const [name, type] of defaultCategories) {
      await env.DB.prepare(
        'INSERT INTO categories (user_id, name, type) VALUES (?, ?, ?)'
      ).bind(userId, name, type).run();
    }

    // Create session and token
    const { token, sessionId } = await createSession(env, userId, request);

    // Log activity
    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, details, ip_address) VALUES (?, ?, ?, ?)'
    ).bind(userId, 'register', JSON.stringify({ mobile }), getClientIP(request)).run();

    return success({
      token,
      user: {
        id: userId,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        mobile,
        email: email || null,
        businessName: businessName?.trim() || null,
        role: 'owner',
        settings: JSON.parse(settings)
      }
    }, 'ثبت‌نام با موفقیت انجام شد', 201);
  } catch (err) {
    console.error('Register error:', err);
    return error('خطا در ثبت‌نام. لطفاً دوباره تلاش کنید', 500);
  }
}

async function login(request, env) {
  try {
    const body = await request.json();
    const { mobile, password } = body;
    const ip = getClientIP(request);

    if (!mobile || !password) {
      return error('شماره موبایل و رمز عبور الزامی است');
    }

    // Rate limiting
    const recentAttempts = await env.DB.prepare(
      `SELECT COUNT(*) as count FROM login_attempts
       WHERE identifier = ? AND success = 0 AND created_at > datetime('now', '-${LOCKOUT_MINUTES} minutes')`
    ).bind(mobile).first();

    if (recentAttempts && recentAttempts.count >= MAX_ATTEMPTS) {
      return error(`تعداد تلاش‌های ناموفق زیاد است. لطفاً ${LOCKOUT_MINUTES} دقیقه صبر کنید`, 429);
    }

    const user = await env.DB.prepare(
      'SELECT * FROM users WHERE mobile = ?'
    ).bind(mobile).first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      await env.DB.prepare(
        'INSERT INTO login_attempts (identifier, ip_address, success) VALUES (?, ?, 0)'
      ).bind(mobile, ip).run();
      return unauthorized('شماره موبایل یا رمز عبور اشتباه است');
    }

    if (!user.is_active) {
      return unauthorized('حساب کاربری شما غیرفعال شده است');
    }

    // Success
    await env.DB.prepare(
      'INSERT INTO login_attempts (identifier, ip_address, success) VALUES (?, ?, 1)'
    ).bind(mobile, ip).run();

    await env.DB.prepare(
      'UPDATE users SET last_login_at = datetime("now") WHERE id = ?'
    ).bind(user.id).run();

    const { token, sessionId } = await createSession(env, user.id, request);

    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, details, ip_address) VALUES (?, ?, ?, ?)'
    ).bind(user.id, 'login', JSON.stringify({ mobile }), ip).run();

    return success({
      token,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        mobile: user.mobile,
        email: user.email,
        businessName: user.business_name,
        role: user.role,
        settings: user.settings ? JSON.parse(user.settings) : {}
      }
    }, 'ورود موفقیت‌آمیز');
  } catch (err) {
    console.error('Login error:', err);
    return error('خطا در ورود. لطفاً دوباره تلاش کنید', 500);
  }
}

async function createSession(env, userId, request) {
  const sessionId = uuid();
  const secret = env.JWT_SECRET || 'smart-admin-default-secret-change-me';
  const expiresIn = env.JWT_EXPIRES_IN || '7d';

  const token = await createJWT({ userId, sessionId }, secret, expiresIn);
  const tokenHash = await hashToken(token);

  const deviceInfo = request.headers.get('User-Agent') || 'unknown';
  const ip = getClientIP(request);

  // Calculate expiry
  const days = parseInt(expiresIn) || 7;
  await env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, device_info, ip_address, expires_at)
     VALUES (?, ?, ?, ?, ?, datetime('now', '+${days} days'))`
  ).bind(sessionId, userId, tokenHash, deviceInfo.substring(0, 255), ip).run();

  return { token, sessionId };
}

async function logout(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return success(null, 'خروج انجام شد');
  }

  try {
    const token = authHeader.slice(7);
    const { verifyJWT } = await import('../utils/crypto.js');
    const secret = env.JWT_SECRET || 'smart-admin-default-secret-change-me';
    const payload = await verifyJWT(token, secret);

    if (payload?.sessionId) {
      await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(payload.sessionId).run();
    }
  } catch {}

  return success(null, 'خروج با موفقیت انجام شد');
}

async function me(request, env) {
  const { requireAuth } = await import('../middleware/auth.js');
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const user = await env.DB.prepare(
    'SELECT id, first_name, last_name, mobile, email, business_name, business_type, role, avatar_url, settings, created_at, last_login_at FROM users WHERE id = ?'
  ).bind(result.user.userId).first();

  if (!user) return unauthorized();

  const settings = await env.DB.prepare(
    'SELECT * FROM business_settings WHERE user_id = ?'
  ).bind(user.id).first();

  return success({
    id: user.id,
    firstName: user.first_name,
    lastName: user.last_name,
    mobile: user.mobile,
    email: user.email,
    businessName: user.business_name,
    businessType: user.business_type,
    role: user.role,
    avatarUrl: user.avatar_url,
    settings: user.settings ? JSON.parse(user.settings) : {},
    businessSettings: settings || {},
    createdAt: user.created_at,
    lastLoginAt: user.last_login_at
  });
}

async function changePassword(request, env) {
  const { requireAuth } = await import('../middleware/auth.js');
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  try {
    const { currentPassword, newPassword } = await request.json();

    if (!currentPassword || !newPassword) {
      return error('رمز عبور فعلی و جدید الزامی است');
    }
    if (newPassword.length < 6) {
      return error('رمز عبور جدید باید حداقل ۶ کاراکتر باشد');
    }

    const user = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
      .bind(result.user.userId).first();

    if (!(await verifyPassword(currentPassword, user.password_hash))) {
      return error('رمز عبور فعلی اشتباه است');
    }

    const newHash = await hashPassword(newPassword);
    await env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = datetime("now") WHERE id = ?')
      .bind(newHash, result.user.userId).run();

    // Revoke other sessions
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?')
      .bind(result.user.userId, result.user.sessionId).run();

    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, ip_address) VALUES (?, ?, ?)'
    ).bind(result.user.userId, 'change_password', getClientIP(request)).run();

    return success(null, 'رمز عبور با موفقیت تغییر کرد');
  } catch (err) {
    return error('خطا در تغییر رمز عبور', 500);
  }
}

async function listSessions(request, env) {
  const { requireAuth } = await import('../middleware/auth.js');
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const sessions = await env.DB.prepare(
    `SELECT id, device_info, ip_address, created_at, last_activity_at, expires_at
     FROM sessions WHERE user_id = ? AND expires_at > datetime('now')
     ORDER BY last_activity_at DESC`
  ).bind(result.user.userId).all();

  const items = (sessions.results || []).map(s => ({
    id: s.id,
    deviceInfo: s.device_info,
    ipAddress: s.ip_address,
    createdAt: s.created_at,
    lastActivityAt: s.last_activity_at,
    expiresAt: s.expires_at,
    isCurrent: s.id === result.user.sessionId
  }));

  return success(items);
}

async function revokeSession(request, env, sessionId) {
  const { requireAuth } = await import('../middleware/auth.js');
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  if (sessionId === result.user.sessionId) {
    return error('نمی‌توانید نشست فعلی را حذف کنید. از خروج استفاده کنید');
  }

  await env.DB.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?')
    .bind(sessionId, result.user.userId).run();

  return success(null, 'نشست با موفقیت حذف شد');
}

async function forgotPassword(request, env) {
  try {
    const { mobile } = await request.json();
    if (!mobile) return error('شماره موبایل الزامی است');

    const user = await env.DB.prepare('SELECT id FROM users WHERE mobile = ?').bind(mobile).first();

    // Always return success to prevent enumeration
    if (!user) {
      return success(null, 'اگر حسابی با این شماره وجود داشته باشد، کد بازیابی ارسال می‌شود');
    }

    const token = randomString(32);
    const tokenHash = await hashToken(token);

    await env.DB.prepare(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES (?, ?, datetime('now', '+1 hour'))`
    ).bind(user.id, tokenHash).run();

    // In production, send SMS. For now return token in development
    // In real deployment, integrate with SMS provider
    return success({
      message: 'کد بازیابی تولید شد',
      // Only for development - remove in production
      resetToken: token
    }, 'اگر حسابی با این شماره وجود داشته باشد، کد بازیابی ارسال می‌شود');
  } catch (err) {
    return error('خطا در بازیابی رمز عبور', 500);
  }
}

async function resetPassword(request, env) {
  try {
    const { token, newPassword } = await request.json();

    if (!token || !newPassword || newPassword.length < 6) {
      return error('توکن و رمز عبور جدید (حداقل ۶ کاراکتر) الزامی است');
    }

    const tokenHash = await hashToken(token);
    const reset = await env.DB.prepare(
      `SELECT * FROM password_resets
       WHERE token_hash = ? AND used = 0 AND expires_at > datetime('now')
       ORDER BY created_at DESC LIMIT 1`
    ).bind(tokenHash).first();

    if (!reset) {
      return error('توکن بازیابی نامعتبر یا منقضی شده است');
    }

    const newHash = await hashPassword(newPassword);
    await env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = datetime("now") WHERE id = ?')
      .bind(newHash, reset.user_id).run();

    await env.DB.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').bind(reset.id).run();

    // Revoke all sessions
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(reset.user_id).run();

    return success(null, 'رمز عبور با موفقیت تغییر کرد. لطفاً وارد شوید');
  } catch (err) {
    return error('خطا در بازیابی رمز عبور', 500);
  }
}
