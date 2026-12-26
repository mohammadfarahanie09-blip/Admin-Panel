/**
 * Tasks, Events, Notifications, Categories, Settings, Reports APIs
 */

import { requireAuth } from '../middleware/auth.js';
import { success, error, notFound, paginate } from '../utils/response.js';
import { getClientIP } from '../middleware/auth.js';

// ===================== TASKS =====================
export async function handleTasks(request, env, path, method) {
  const match = path.match(/^\/api\/tasks(?:\/(\d+))?$/);
  if (!match) return null;
  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listTasks(request, env);
  if (method === 'POST' && !id) return createTask(request, env);
  if (method === 'PUT' && id) return updateTask(request, env, id);
  if (method === 'DELETE' && id) return deleteTask(request, env, id);
  return null;
}

async function listTasks(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const url = new URL(request.url);
  const status = url.searchParams.get('status') || '';

  let where = 'user_id = ?';
  const params = [result.user.userId];
  if (status) { where += ' AND status = ?'; params.push(status); }

  const items = await env.DB.prepare(
    `SELECT * FROM tasks WHERE ${where} ORDER BY
      CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
      due_date ASC NULLS LAST`
  ).bind(...params).all();

  return success((items.results || []).map(t => ({
    id: t.id, title: t.title, description: t.description,
    assignedTo: t.assigned_to, priority: t.priority, status: t.status,
    dueDate: t.due_date, completedAt: t.completed_at,
    createdAt: t.created_at, updatedAt: t.updated_at
  })));
}

async function createTask(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const { title, description, priority, dueDate, assignedTo } = await request.json();
  if (!title) return error('عنوان وظیفه الزامی است');

  const res = await env.DB.prepare(
    `INSERT INTO tasks (user_id, title, description, priority, due_date, assigned_to)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(result.user.userId, title, description || null, priority || 'medium', dueDate || null, assignedTo || null).run();

  return success({ id: res.meta.last_row_id }, 'وظیفه ثبت شد', 201);
}

async function updateTask(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).first();
  if (!existing) return notFound('وظیفه یافت نشد');

  const body = await request.json();
  const completedAt = body.status === 'done' ? new Date().toISOString() : null;

  await env.DB.prepare(
    `UPDATE tasks SET
      title = COALESCE(?, title), description = COALESCE(?, description),
      priority = COALESCE(?, priority), status = COALESCE(?, status),
      due_date = COALESCE(?, due_date), assigned_to = COALESCE(?, assigned_to),
      completed_at = COALESCE(?, completed_at), updated_at = datetime('now')
     WHERE id = ?`
  ).bind(
    body.title || null, body.description ?? null, body.priority || null,
    body.status || null, body.dueDate || null, body.assignedTo ?? null,
    completedAt, id
  ).run();

  return success(null, 'وظیفه به‌روزرسانی شد');
}

async function deleteTask(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  await env.DB.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).run();
  return success(null, 'وظیفه حذف شد');
}

// ===================== EVENTS =====================
export async function handleEvents(request, env, path, method) {
  const match = path.match(/^\/api\/events(?:\/(\d+))?$/);
  if (!match) return null;
  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listEvents(request, env);
  if (method === 'POST' && !id) return createEvent(request, env);
  if (method === 'PUT' && id) return updateEvent(request, env, id);
  if (method === 'DELETE' && id) return deleteEvent(request, env, id);
  return null;
}

async function listEvents(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const url = new URL(request.url);
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';

  let where = 'user_id = ?';
  const params = [result.user.userId];
  if (from) { where += ' AND start_at >= ?'; params.push(from); }
  if (to) { where += ' AND start_at <= ?'; params.push(to); }

  const items = await env.DB.prepare(
    `SELECT * FROM events WHERE ${where} ORDER BY start_at ASC`
  ).bind(...params).all();

  return success((items.results || []).map(e => ({
    id: e.id, title: e.title, description: e.description,
    startAt: e.start_at, endAt: e.end_at, allDay: !!e.all_day,
    color: e.color, reminderMinutes: e.reminder_minutes,
    createdAt: e.created_at
  })));
}

async function createEvent(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const { title, description, startAt, endAt, allDay, color, reminderMinutes } = await request.json();
  if (!title || !startAt) return error('عنوان و تاریخ شروع الزامی است');

  const res = await env.DB.prepare(
    `INSERT INTO events (user_id, title, description, start_at, end_at, all_day, color, reminder_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    result.user.userId, title, description || null, startAt, endAt || null,
    allDay ? 1 : 0, color || '#6366f1', reminderMinutes ?? 30
  ).run();

  return success({ id: res.meta.last_row_id }, 'رویداد ثبت شد', 201);
}

async function updateEvent(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare('SELECT id FROM events WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).first();
  if (!existing) return notFound('رویداد یافت نشد');

  const body = await request.json();
  await env.DB.prepare(
    `UPDATE events SET
      title = COALESCE(?, title), description = COALESCE(?, description),
      start_at = COALESCE(?, start_at), end_at = COALESCE(?, end_at),
      all_day = COALESCE(?, all_day), color = COALESCE(?, color),
      reminder_minutes = COALESCE(?, reminder_minutes), updated_at = datetime('now')
     WHERE id = ?`
  ).bind(
    body.title || null, body.description ?? null, body.startAt || null,
    body.endAt ?? null, body.allDay !== undefined ? (body.allDay ? 1 : 0) : null,
    body.color || null, body.reminderMinutes ?? null, id
  ).run();

  return success(null, 'رویداد به‌روزرسانی شد');
}

async function deleteEvent(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  await env.DB.prepare('DELETE FROM events WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).run();
  return success(null, 'رویداد حذف شد');
}

// ===================== NOTIFICATIONS =====================
export async function handleNotifications(request, env, path, method) {
  if (path === '/api/notifications/read-all' && method === 'POST') {
    return markAllRead(request, env);
  }

  const match = path.match(/^\/api\/notifications(?:\/(\d+))?$/);
  if (!match) return null;
  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listNotifications(request, env);
  if (method === 'PUT' && id) return markRead(request, env, id);
  if (method === 'DELETE' && id) return deleteNotification(request, env, id);
  return null;
}

async function listNotifications(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const items = await env.DB.prepare(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
  ).bind(result.user.userId).all();

  return success((items.results || []).map(n => ({
    id: n.id, title: n.title, message: n.message, type: n.type,
    isRead: !!n.is_read, link: n.link, createdAt: n.created_at
  })));
}

async function markRead(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).run();
  return success(null, 'خوانده شد');
}

async function markAllRead(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  await env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
    .bind(result.user.userId).run();
  return success(null, 'همه اعلان‌ها خوانده شدند');
}

async function deleteNotification(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  await env.DB.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).run();
  return success(null, 'حذف شد');
}

// ===================== CATEGORIES =====================
export async function handleCategories(request, env, path, method) {
  const match = path.match(/^\/api\/categories(?:\/(\d+))?$/);
  if (!match) return null;
  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listCategories(request, env);
  if (method === 'POST' && !id) return createCategory(request, env);
  if (method === 'PUT' && id) return updateCategory(request, env, id);
  if (method === 'DELETE' && id) return deleteCategory(request, env, id);
  return null;
}

async function listCategories(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const url = new URL(request.url);
  const type = url.searchParams.get('type') || '';

  let where = 'user_id = ?';
  const params = [result.user.userId];
  if (type) { where += ' AND type = ?'; params.push(type); }

  const items = await env.DB.prepare(
    `SELECT * FROM categories WHERE ${where} ORDER BY sort_order, name`
  ).bind(...params).all();

  return success((items.results || []).map(c => ({
    id: c.id, name: c.name, type: c.type, parentId: c.parent_id,
    color: c.color, icon: c.icon, sortOrder: c.sort_order
  })));
}

async function createCategory(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const { name, type, color, parentId } = await request.json();
  if (!name || !type) return error('نام و نوع دسته‌بندی الزامی است');

  const res = await env.DB.prepare(
    'INSERT INTO categories (user_id, name, type, color, parent_id) VALUES (?, ?, ?, ?, ?)'
  ).bind(result.user.userId, name, type, color || '#6366f1', parentId || null).run();

  return success({ id: res.meta.last_row_id }, 'دسته‌بندی ثبت شد', 201);
}

async function updateCategory(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const body = await request.json();
  await env.DB.prepare(
    `UPDATE categories SET name = COALESCE(?, name), color = COALESCE(?, color),
     parent_id = COALESCE(?, parent_id), sort_order = COALESCE(?, sort_order)
     WHERE id = ? AND user_id = ?`
  ).bind(body.name || null, body.color || null, body.parentId ?? null, body.sortOrder ?? null, id, result.user.userId).run();

  return success(null, 'دسته‌بندی به‌روزرسانی شد');
}

async function deleteCategory(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  await env.DB.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?')
    .bind(id, result.user.userId).run();
  return success(null, 'دسته‌بندی حذف شد');
}

// ===================== SETTINGS =====================
export async function handleSettings(request, env, path, method) {
  if (path === '/api/settings/profile' && method === 'PUT') return updateProfile(request, env);
  if (path === '/api/settings/business' && method === 'GET') return getBusinessSettings(request, env);
  if (path === '/api/settings/business' && method === 'PUT') return updateBusinessSettings(request, env);
  if (path === '/api/settings/preferences' && method === 'PUT') return updatePreferences(request, env);
  if (path === '/api/settings/export' && method === 'GET') return exportData(request, env);
  return null;
}

async function updateProfile(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const { firstName, lastName, email, businessName, businessType } = await request.json();

  await env.DB.prepare(
    `UPDATE users SET
      first_name = COALESCE(?, first_name), last_name = COALESCE(?, last_name),
      email = COALESCE(?, email), business_name = COALESCE(?, business_name),
      business_type = COALESCE(?, business_type), updated_at = datetime('now')
     WHERE id = ?`
  ).bind(
    firstName || null, lastName || null, email ?? null,
    businessName ?? null, businessType || null, result.user.userId
  ).run();

  return success(null, 'پروفایل به‌روزرسانی شد');
}

async function getBusinessSettings(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const settings = await env.DB.prepare(
    'SELECT * FROM business_settings WHERE user_id = ?'
  ).bind(result.user.userId).first();

  return success(settings || {});
}

async function updateBusinessSettings(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const body = await request.json();
  await env.DB.prepare(
    `UPDATE business_settings SET
      currency = COALESCE(?, currency), currency_symbol = COALESCE(?, currency_symbol),
      timezone = COALESCE(?, timezone), date_format = COALESCE(?, date_format),
      tax_rate = COALESCE(?, tax_rate), invoice_prefix = COALESCE(?, invoice_prefix),
      low_stock_alert = COALESCE(?, low_stock_alert), updated_at = datetime('now')
     WHERE user_id = ?`
  ).bind(
    body.currency || null, body.currencySymbol || null, body.timezone || null,
    body.dateFormat || null, body.taxRate ?? null, body.invoicePrefix || null,
    body.lowStockAlert !== undefined ? (body.lowStockAlert ? 1 : 0) : null,
    result.user.userId
  ).run();

  return success(null, 'تنظیمات کسب‌وکار ذخیره شد');
}

async function updatePreferences(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const preferences = await request.json();
  const current = result.user.settings || {};
  const merged = { ...current, ...preferences };

  await env.DB.prepare(
    'UPDATE users SET settings = ?, updated_at = datetime("now") WHERE id = ?'
  ).bind(JSON.stringify(merged), result.user.userId).run();

  return success(merged, 'تنظیمات نمایش ذخیره شد');
}

async function exportData(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const [customers, products, orders, transactions] = await Promise.all([
    env.DB.prepare('SELECT * FROM customers WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT * FROM products WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT * FROM orders WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT * FROM transactions WHERE user_id = ?').bind(userId).all()
  ]);

  return success({
    exportedAt: new Date().toISOString(),
    customers: customers.results || [],
    products: products.results || [],
    orders: orders.results || [],
    transactions: transactions.results || []
  });
}

// ===================== SEARCH =====================
export async function handleSearch(request, env, path, method) {
  if (path !== '/api/search' || method !== 'GET') return null;

  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const url = new URL(request.url);
  const q = url.searchParams.get('q') || '';
  if (q.length < 2) return success({ customers: [], products: [], orders: [] });

  const s = `%${q}%`;
  const userId = result.user.userId;

  const [customers, products, orders] = await Promise.all([
    env.DB.prepare(
      `SELECT id, first_name, last_name, mobile FROM customers
       WHERE user_id = ? AND is_active = 1 AND (first_name LIKE ? OR last_name LIKE ? OR mobile LIKE ?)
       LIMIT 5`
    ).bind(userId, s, s, s).all(),
    env.DB.prepare(
      `SELECT id, name, sku, sale_price FROM products
       WHERE user_id = ? AND is_active = 1 AND (name LIKE ? OR sku LIKE ?)
       LIMIT 5`
    ).bind(userId, s, s).all(),
    env.DB.prepare(
      `SELECT id, order_number, total_amount, status FROM orders
       WHERE user_id = ? AND order_number LIKE ?
       LIMIT 5`
    ).bind(userId, s).all()
  ]);

  return success({
    customers: customers.results || [],
    products: products.results || [],
    orders: orders.results || []
  });
}
