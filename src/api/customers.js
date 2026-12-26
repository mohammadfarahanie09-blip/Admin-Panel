/**
 * Customers API
 */

import { requireAuth } from '../middleware/auth.js';
import { success, error, notFound, paginate } from '../utils/response.js';
import { getClientIP } from '../middleware/auth.js';

export async function handleCustomers(request, env, path, method) {
  const match = path.match(/^\/api\/customers(?:\/(\d+))?$/);
  if (!match) return null;

  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listCustomers(request, env);
  if (method === 'GET' && id) return getCustomer(request, env, id);
  if (method === 'POST' && !id) return createCustomer(request, env);
  if (method === 'PUT' && id) return updateCustomer(request, env, id);
  if (method === 'DELETE' && id) return deleteCustomer(request, env, id);
  return null;
}

async function listCustomers(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '20'), 100);
  const search = url.searchParams.get('search') || '';
  const category = url.searchParams.get('category') || '';
  const offset = (page - 1) * limit;

  let where = 'user_id = ? AND is_active = 1';
  const params = [userId];

  if (search) {
    where += ' AND (first_name LIKE ? OR last_name LIKE ? OR mobile LIKE ? OR company LIKE ?)';
    const s = `%${search}%`;
    params.push(s, s, s, s);
  }
  if (category) {
    where += ' AND category = ?';
    params.push(category);
  }

  const countResult = await env.DB.prepare(`SELECT COUNT(*) as total FROM customers WHERE ${where}`)
    .bind(...params).first();

  const items = await env.DB.prepare(
    `SELECT * FROM customers WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();

  return success(paginate(items.results || [], countResult?.total || 0, page, limit));
}

async function getCustomer(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const customer = await env.DB.prepare(
    'SELECT * FROM customers WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();

  if (!customer) return notFound('مشتری یافت نشد');

  // Get order history
  const orders = await env.DB.prepare(
    `SELECT id, order_number, total_amount, status, order_date, payment_status
     FROM orders WHERE customer_id = ? AND user_id = ? ORDER BY order_date DESC LIMIT 20`
  ).bind(id, result.user.userId).all();

  return success({
    ...formatCustomer(customer),
    orders: orders.results || []
  });
}

async function createCustomer(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  try {
    const body = await request.json();
    const { firstName, lastName, mobile, email, company, address, city, notes, category } = body;

    if (!firstName || firstName.trim().length < 1) {
      return error('نام مشتری الزامی است');
    }

    const res = await env.DB.prepare(
      `INSERT INTO customers (user_id, first_name, last_name, mobile, email, company, address, city, notes, category)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      result.user.userId,
      firstName.trim(),
      lastName?.trim() || null,
      mobile || null,
      email || null,
      company || null,
      address || null,
      city || null,
      notes || null,
      category || 'عمومی'
    ).run();

    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)'
    ).bind(result.user.userId, 'create_customer', 'customer', res.meta.last_row_id, getClientIP(request)).run();

    const customer = await env.DB.prepare('SELECT * FROM customers WHERE id = ?')
      .bind(res.meta.last_row_id).first();

    return success(formatCustomer(customer), 'مشتری با موفقیت ثبت شد', 201);
  } catch (err) {
    console.error(err);
    return error('خطا در ثبت مشتری', 500);
  }
}

async function updateCustomer(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare(
    'SELECT id FROM customers WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!existing) return notFound('مشتری یافت نشد');

  try {
    const body = await request.json();
    const { firstName, lastName, mobile, email, company, address, city, notes, category, isActive } = body;

    await env.DB.prepare(
      `UPDATE customers SET
        first_name = COALESCE(?, first_name),
        last_name = COALESCE(?, last_name),
        mobile = COALESCE(?, mobile),
        email = COALESCE(?, email),
        company = COALESCE(?, company),
        address = COALESCE(?, address),
        city = COALESCE(?, city),
        notes = COALESCE(?, notes),
        category = COALESCE(?, category),
        is_active = COALESCE(?, is_active),
        updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).bind(
      firstName?.trim() || null,
      lastName?.trim() ?? null,
      mobile ?? null,
      email ?? null,
      company ?? null,
      address ?? null,
      city ?? null,
      notes ?? null,
      category ?? null,
      isActive !== undefined ? (isActive ? 1 : 0) : null,
      id,
      result.user.userId
    ).run();

    const customer = await env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(id).first();
    return success(formatCustomer(customer), 'مشتری با موفقیت ویرایش شد');
  } catch (err) {
    return error('خطا در ویرایش مشتری', 500);
  }
}

async function deleteCustomer(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare(
    'SELECT id FROM customers WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!existing) return notFound('مشتری یافت نشد');

  // Soft delete
  await env.DB.prepare(
    'UPDATE customers SET is_active = 0, updated_at = datetime("now") WHERE id = ?'
  ).bind(id).run();

  await env.DB.prepare(
    'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)'
  ).bind(result.user.userId, 'delete_customer', 'customer', id, getClientIP(request)).run();

  return success(null, 'مشتری با موفقیت حذف شد');
}

function formatCustomer(c) {
  return {
    id: c.id,
    firstName: c.first_name,
    lastName: c.last_name,
    mobile: c.mobile,
    email: c.email,
    company: c.company,
    address: c.address,
    city: c.city,
    notes: c.notes,
    category: c.category,
    tags: c.tags ? JSON.parse(c.tags) : [],
    totalPurchases: c.total_purchases,
    totalPaid: c.total_paid,
    balance: c.balance,
    isActive: !!c.is_active,
    createdAt: c.created_at,
    updatedAt: c.updated_at
  };
}
