/**
 * Authentication middleware
 */

import { verifyJWT, hashToken } from '../utils/crypto.js';
import { unauthorized, forbidden } from '../utils/response.js';

/**
 * Extract and verify JWT from Authorization header
 * Returns user payload or null
 */
export async function authenticate(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7);
  const secret = env.JWT_SECRET || 'smart-admin-default-secret-change-me';

  const payload = await verifyJWT(token, secret);
  if (!payload || !payload.userId) {
    return null;
  }

  // Check session still exists and is valid
  const tokenHash = await hashToken(token);
  const session = await env.DB.prepare(
    'SELECT s.*, u.is_active, u.role, u.first_name, u.last_name, u.business_name, u.settings, u.mobile, u.email FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.token_hash = ? AND s.expires_at > datetime("now")'
  ).bind(payload.sessionId, tokenHash).first();

  if (!session || !session.is_active) {
    return null;
  }

  // Update last activity
  await env.DB.prepare(
    'UPDATE sessions SET last_activity_at = datetime("now") WHERE id = ?'
  ).bind(payload.sessionId).run();

  return {
    userId: session.user_id,
    sessionId: payload.sessionId,
    role: session.role,
    firstName: session.first_name,
    lastName: session.last_name,
    businessName: session.business_name,
    mobile: session.mobile,
    email: session.email,
    settings: session.settings ? JSON.parse(session.settings) : {}
  };
}

/**
 * Require authentication - returns user or error Response
 */
export async function requireAuth(request, env) {
  const user = await authenticate(request, env);
  if (!user) {
    return { error: unauthorized('لطفاً وارد حساب کاربری خود شوید') };
  }
  return { user };
}

/**
 * Require specific roles
 */
export async function requireRole(request, env, allowedRoles = ['owner', 'admin']) {
  const result = await requireAuth(request, env);
  if (result.error) return result;

  if (!allowedRoles.includes(result.user.role)) {
    return { error: forbidden('شما دسترسی لازم برای این عملیات را ندارید') };
  }
  return result;
}

/**
 * Get client IP
 */
export function getClientIP(request) {
  return request.headers.get('CF-Connecting-IP')
    || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim()
    || 'unknown';
}
