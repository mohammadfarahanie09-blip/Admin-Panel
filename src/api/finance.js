/**
 * Finance / Transactions API
 */

import { requireAuth } from '../middleware/auth.js';
import { success, error, notFound, paginate } from '../utils/response.js';
import { getClientIP } from '../middleware/auth.js';

export async function handleFinance(request, env, path, method) {
  if (path === '/api/finance/summary' && method === 'GET') {
    return getSummary(request, env);
  }

  const match = path.match(/^\/api\/finance\/transactions(?:\/(\d+))?$/);
  if (!match) return null;

  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listTransactions(request, env);
  if (method === 'POST' && !id) return createTransaction(request, env);
  if (method === 'PUT' && id) return updateTransaction(request, env, id);
  if (method === 'DELETE' && id) return deleteTransaction(request, env, id);
  return null;
}

async function listTransactions(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '20'), 100);
  const type = url.searchParams.get('type') || '';
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  const search = url.searchParams.get('search') || '';
  const offset = (page - 1) * limit;

  let where = 't.user_id = ?';
  const params = [userId];

  if (type) { where += ' AND t.type = ?'; params.push(type); }
  if (from) { where += ' AND t.transaction_date >= ?'; params.push(from); }
  if (to) { where += ' AND t.transaction_date <= ?'; params.push(to + ' 23:59:59'); }
  if (search) { where += ' AND t.description LIKE ?'; params.push(`%${search}%`); }

  const countResult = await env.DB.prepare(`SELECT COUNT(*) as total FROM transactions t WHERE ${where}`)
    .bind(...params).first();

  const items = await env.DB.prepare(
    `SELECT t.*, c.name as category_name FROM transactions t
     LEFT JOIN categories c ON t.category_id = c.id
     WHERE ${where} ORDER BY t.transaction_date DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();

  return success(paginate(
    (items.results || []).map(formatTx),
    countResult?.total || 0,
    page,
    limit
  ));
}

async function createTransaction(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  try {
    const { type, amount, description, categoryId, paymentMethod, transactionDate } = await request.json();

    if (!type || !['income', 'expense'].includes(type)) return error('نوع تراکنش نامعتبر است');
    if (!amount || amount <= 0) return error('مبلغ باید بزرگتر از صفر باشد');

    const res = await env.DB.prepare(
      `INSERT INTO transactions (user_id, type, category_id, amount, description, payment_method, transaction_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      result.user.userId,
      type,
      categoryId || null,
      amount,
      description || null,
      paymentMethod || null,
      transactionDate || new Date().toISOString()
    ).run();

    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)'
    ).bind(result.user.userId, 'create_transaction', 'transaction', res.meta.last_row_id, getClientIP(request)).run();

    return success({ id: res.meta.last_row_id }, 'تراکنش با موفقیت ثبت شد', 201);
  } catch (err) {
    return error('خطا در ثبت تراکنش', 500);
  }
}

async function updateTransaction(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare(
    'SELECT id FROM transactions WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!existing) return notFound('تراکنش یافت نشد');

  try {
    const { type, amount, description, categoryId, paymentMethod, transactionDate } = await request.json();

    await env.DB.prepare(
      `UPDATE transactions SET
        type = COALESCE(?, type),
        amount = COALESCE(?, amount),
        description = COALESCE(?, description),
        category_id = COALESCE(?, category_id),
        payment_method = COALESCE(?, payment_method),
        transaction_date = COALESCE(?, transaction_date),
        updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).bind(
      type || null, amount ?? null, description ?? null, categoryId ?? null,
      paymentMethod ?? null, transactionDate || null, id, result.user.userId
    ).run();

    return success(null, 'تراکنش به‌روزرسانی شد');
  } catch (err) {
    return error('خطا در ویرایش تراکنش', 500);
  }
}

async function deleteTransaction(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare(
    'SELECT id FROM transactions WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!existing) return notFound('تراکنش یافت نشد');

  await env.DB.prepare('DELETE FROM transactions WHERE id = ?').bind(id).run();
  return success(null, 'تراکنش حذف شد');
}

async function getSummary(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const url = new URL(request.url);
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';

  let dateFilter = '';
  const params = [userId];
  if (from) { dateFilter += ' AND transaction_date >= ?'; params.push(from); }
  if (to) { dateFilter += ' AND transaction_date <= ?'; params.push(to + ' 23:59:59'); }

  const summary = await env.DB.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) as totalIncome,
       COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as totalExpense,
       COUNT(CASE WHEN type = 'income' THEN 1 END) as incomeCount,
       COUNT(CASE WHEN type = 'expense' THEN 1 END) as expenseCount
     FROM transactions WHERE user_id = ? ${dateFilter}`
  ).bind(...params).first();

  // By category
  const byCategory = await env.DB.prepare(
    `SELECT c.name, t.type, SUM(t.amount) as total
     FROM transactions t LEFT JOIN categories c ON t.category_id = c.id
     WHERE t.user_id = ? ${dateFilter}
     GROUP BY c.name, t.type ORDER BY total DESC`
  ).bind(...params).all();

  // Daily chart (last 30 days if no range)
  const chartParams = [userId];
  let chartFilter = "AND transaction_date >= datetime('now', '-30 days')";
  if (from && to) {
    chartFilter = 'AND transaction_date >= ? AND transaction_date <= ?';
    chartParams.push(from, to + ' 23:59:59');
  }

  const chart = await env.DB.prepare(
    `SELECT date(transaction_date) as date,
       SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as income,
       SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as expense
     FROM transactions WHERE user_id = ? ${chartFilter}
     GROUP BY date(transaction_date) ORDER BY date ASC`
  ).bind(...chartParams).all();

  return success({
    totalIncome: summary?.totalIncome || 0,
    totalExpense: summary?.totalExpense || 0,
    profit: (summary?.totalIncome || 0) - (summary?.totalExpense || 0),
    incomeCount: summary?.incomeCount || 0,
    expenseCount: summary?.expenseCount || 0,
    byCategory: byCategory.results || [],
    chart: chart.results || []
  });
}

function formatTx(t) {
  return {
    id: t.id,
    type: t.type,
    categoryId: t.category_id,
    categoryName: t.category_name || null,
    amount: t.amount,
    description: t.description,
    referenceType: t.reference_type,
    referenceId: t.reference_id,
    paymentMethod: t.payment_method,
    transactionDate: t.transaction_date,
    createdAt: t.created_at
  };
}
