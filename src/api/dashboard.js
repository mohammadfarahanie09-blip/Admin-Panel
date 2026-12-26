/**
 * Dashboard API - statistics and overview
 */

import { requireAuth } from '../middleware/auth.js';
import { success, error } from '../utils/response.js';

export async function handleDashboard(request, env, path, method) {
  if (path === '/api/dashboard' && method === 'GET') {
    return getDashboard(request, env);
  }
  if (path === '/api/dashboard/recent-activity' && method === 'GET') {
    return getRecentActivity(request, env);
  }
  return null;
}

async function getDashboard(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  try {
    // Customers count
    const customers = await env.DB.prepare(
      'SELECT COUNT(*) as total FROM customers WHERE user_id = ? AND is_active = 1'
    ).bind(userId).first();

    // Products count & low stock
    const products = await env.DB.prepare(
      'SELECT COUNT(*) as total, SUM(CASE WHEN stock_quantity <= min_stock_level AND is_service = 0 THEN 1 ELSE 0 END) as low_stock FROM products WHERE user_id = ? AND is_active = 1'
    ).bind(userId).first();

    // Orders this month
    const ordersMonth = await env.DB.prepare(
      `SELECT COUNT(*) as count, COALESCE(SUM(total_amount), 0) as revenue
       FROM orders WHERE user_id = ? AND status != 'cancelled'
       AND order_date >= datetime('now', 'start of month')`
    ).bind(userId).first();

    // Orders today
    const ordersToday = await env.DB.prepare(
      `SELECT COUNT(*) as count, COALESCE(SUM(total_amount), 0) as revenue
       FROM orders WHERE user_id = ? AND status != 'cancelled'
       AND date(order_date) = date('now')`
    ).bind(userId).first();

    // Income & Expense this month
    const finance = await env.DB.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) as income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) as expense
       FROM transactions WHERE user_id = ?
       AND transaction_date >= datetime('now', 'start of month')`
    ).bind(userId).first();

    // Pending orders
    const pendingOrders = await env.DB.prepare(
      `SELECT COUNT(*) as count FROM orders WHERE user_id = ? AND status IN ('pending', 'confirmed', 'processing')`
    ).bind(userId).first();

    // Unread notifications
    const notifications = await env.DB.prepare(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0'
    ).bind(userId).first();

    // Pending tasks
    const tasks = await env.DB.prepare(
      `SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND status IN ('todo', 'in_progress')`
    ).bind(userId).first();

    // Sales chart data (last 7 days)
    const salesChart = await env.DB.prepare(
      `SELECT date(order_date) as date, COUNT(*) as orders, COALESCE(SUM(total_amount), 0) as revenue
       FROM orders WHERE user_id = ? AND status != 'cancelled'
       AND order_date >= datetime('now', '-7 days')
       GROUP BY date(order_date) ORDER BY date ASC`
    ).bind(userId).all();

    // Top products
    const topProducts = await env.DB.prepare(
      `SELECT oi.product_name as name, SUM(oi.quantity) as quantity, SUM(oi.total_price) as revenue
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       WHERE o.user_id = ? AND o.status != 'cancelled'
       AND o.order_date >= datetime('now', 'start of month')
       GROUP BY oi.product_name ORDER BY revenue DESC LIMIT 5`
    ).bind(userId).all();

    // Recent orders
    const recentOrders = await env.DB.prepare(
      `SELECT o.id, o.order_number, o.total_amount, o.status, o.order_date,
              c.first_name || ' ' || COALESCE(c.last_name, '') as customer_name
       FROM orders o
       LEFT JOIN customers c ON o.customer_id = c.id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC LIMIT 5`
    ).bind(userId).all();

    return success({
      stats: {
        customers: customers?.total || 0,
        products: products?.total || 0,
        lowStock: products?.low_stock || 0,
        ordersThisMonth: ordersMonth?.count || 0,
        revenueThisMonth: ordersMonth?.revenue || 0,
        ordersToday: ordersToday?.count || 0,
        revenueToday: ordersToday?.revenue || 0,
        incomeThisMonth: finance?.income || 0,
        expenseThisMonth: finance?.expense || 0,
        profitThisMonth: (finance?.income || 0) - (finance?.expense || 0),
        pendingOrders: pendingOrders?.count || 0,
        unreadNotifications: notifications?.count || 0,
        pendingTasks: tasks?.count || 0
      },
      salesChart: salesChart.results || [],
      topProducts: topProducts.results || [],
      recentOrders: recentOrders.results || []
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    return error('خطا در دریافت اطلاعات داشبورد', 500);
  }
}

async function getRecentActivity(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const logs = await env.DB.prepare(
    `SELECT action, entity_type, entity_id, details, created_at
     FROM activity_logs WHERE user_id = ?
     ORDER BY created_at DESC LIMIT 20`
  ).bind(result.user.userId).all();

  return success(logs.results || []);
}
