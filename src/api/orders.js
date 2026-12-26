/**
 * Orders / Sales API
 */

import { requireAuth } from '../middleware/auth.js';
import { success, error, notFound, paginate } from '../utils/response.js';
import { getClientIP } from '../middleware/auth.js';

export async function handleOrders(request, env, path, method) {
  const match = path.match(/^\/api\/orders(?:\/(\d+))?(?:\/(status|invoice))?$/);
  if (!match) return null;

  const id = match[1] ? parseInt(match[1]) : null;
  const action = match[2] || null;

  if (method === 'GET' && !id) return listOrders(request, env);
  if (method === 'GET' && id && !action) return getOrder(request, env, id);
  if (method === 'POST' && !id) return createOrder(request, env);
  if (method === 'PUT' && id && action === 'status') return updateStatus(request, env, id);
  if (method === 'PUT' && id && !action) return updateOrder(request, env, id);
  if (method === 'DELETE' && id) return cancelOrder(request, env, id);
  return null;
}

async function listOrders(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '20'), 100);
  const status = url.searchParams.get('status') || '';
  const search = url.searchParams.get('search') || '';
  const offset = (page - 1) * limit;

  let where = 'o.user_id = ?';
  const params = [userId];

  if (status) {
    where += ' AND o.status = ?';
    params.push(status);
  }
  if (search) {
    where += ' AND (o.order_number LIKE ? OR c.first_name LIKE ? OR c.last_name LIKE ? OR c.mobile LIKE ?)';
    const s = `%${search}%`;
    params.push(s, s, s, s);
  }

  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM orders o LEFT JOIN customers c ON o.customer_id = c.id WHERE ${where}`
  ).bind(...params).first();

  const items = await env.DB.prepare(
    `SELECT o.*, c.first_name || ' ' || COALESCE(c.last_name, '') as customer_name, c.mobile as customer_mobile
     FROM orders o LEFT JOIN customers c ON o.customer_id = c.id
     WHERE ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();

  return success(paginate(
    (items.results || []).map(formatOrder),
    countResult?.total || 0,
    page,
    limit
  ));
}

async function getOrder(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const order = await env.DB.prepare(
    `SELECT o.*, c.first_name, c.last_name, c.mobile as customer_mobile, c.email as customer_email, c.address as customer_address
     FROM orders o LEFT JOIN customers c ON o.customer_id = c.id
     WHERE o.id = ? AND o.user_id = ?`
  ).bind(id, result.user.userId).first();

  if (!order) return notFound('سفارش یافت نشد');

  const items = await env.DB.prepare(
    'SELECT * FROM order_items WHERE order_id = ?'
  ).bind(id).all();

  return success({
    ...formatOrder(order),
    customer: order.customer_id ? {
      id: order.customer_id,
      firstName: order.first_name,
      lastName: order.last_name,
      mobile: order.customer_mobile,
      email: order.customer_email,
      address: order.customer_address
    } : null,
    items: (items.results || []).map(i => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      discount: i.discount,
      totalPrice: i.total_price
    }))
  });
}

async function createOrder(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  try {
    const body = await request.json();
    const { customerId, items, discountAmount, discountPercent, taxAmount, notes, paymentMethod, paidAmount, status } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return error('حداقل یک آیتم برای سفارش الزامی است');
    }

    // Calculate totals
    let subtotal = 0;
    const orderItems = [];

    for (const item of items) {
      if (!item.productId && !item.productName) {
        return error('نام یا شناسه محصول الزامی است');
      }
      if (!item.quantity || item.quantity <= 0) {
        return error('تعداد باید بزرگتر از صفر باشد');
      }

      let product = null;
      if (item.productId) {
        product = await env.DB.prepare(
          'SELECT * FROM products WHERE id = ? AND user_id = ? AND is_active = 1'
        ).bind(item.productId, userId).first();
        if (!product) return error(`محصول با شناسه ${item.productId} یافت نشد`);

        // Check stock for non-services
        if (!product.is_service && product.stock_quantity < item.quantity) {
          return error(`موجودی «${product.name}» کافی نیست (موجودی: ${product.stock_quantity})`);
        }
      }

      const unitPrice = item.unitPrice ?? product?.sale_price ?? 0;
      const discount = item.discount || 0;
      const totalPrice = (unitPrice * item.quantity) - discount;
      subtotal += totalPrice;

      orderItems.push({
        productId: item.productId || null,
        productName: item.productName || product?.name,
        quantity: item.quantity,
        unitPrice,
        discount,
        totalPrice,
        product
      });
    }

    const discAmt = discountAmount || (discountPercent ? subtotal * discountPercent / 100 : 0);
    const tax = taxAmount || 0;
    const total = subtotal - discAmt + tax;
    const paid = paidAmount || 0;

    // Generate order number
    const settings = await env.DB.prepare(
      'SELECT invoice_prefix, invoice_next_number FROM business_settings WHERE user_id = ?'
    ).bind(userId).first();

    const prefix = settings?.invoice_prefix || 'INV-';
    const nextNum = settings?.invoice_next_number || 1;
    const orderNumber = `${prefix}${String(nextNum).padStart(5, '0')}`;

    // Insert order
    const orderRes = await env.DB.prepare(
      `INSERT INTO orders (user_id, customer_id, order_number, status, subtotal, discount_amount, discount_percent, tax_amount, total_amount, paid_amount, payment_status, payment_method, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      userId,
      customerId || null,
      orderNumber,
      status || 'completed',
      subtotal,
      discAmt,
      discountPercent || 0,
      tax,
      total,
      paid,
      paid >= total ? 'paid' : (paid > 0 ? 'partial' : 'unpaid'),
      paymentMethod || null,
      notes || null
    ).run();

    const orderId = orderRes.meta.last_row_id;

    // Insert items & update stock
    for (const item of orderItems) {
      await env.DB.prepare(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, discount, total_price)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(orderId, item.productId, item.productName, item.quantity, item.unitPrice, item.discount, item.totalPrice).run();

      if (item.product && !item.product.is_service) {
        const newStock = item.product.stock_quantity - item.quantity;
        await env.DB.prepare(
          'UPDATE products SET stock_quantity = ?, updated_at = datetime("now") WHERE id = ?'
        ).bind(newStock, item.productId).run();

        await env.DB.prepare(
          `INSERT INTO inventory_movements (user_id, product_id, type, quantity, previous_stock, new_stock, reference_type, reference_id, created_by)
           VALUES (?, ?, 'sale', ?, ?, ?, 'order', ?, ?)`
        ).bind(userId, item.productId, item.quantity, item.product.stock_quantity, newStock, orderId, userId).run();

        if (newStock <= item.product.min_stock_level) {
          await env.DB.prepare(
            `INSERT INTO notifications (user_id, title, message, type, link) VALUES (?, ?, ?, 'stock', ?)`
          ).bind(userId, 'هشدار کمبود موجودی', `موجودی «${item.product.name}» به ${newStock} رسیده است`, `/products/${item.productId}`).run();
        }
      }
    }

    // Update invoice number
    await env.DB.prepare(
      'UPDATE business_settings SET invoice_next_number = ?, updated_at = datetime("now") WHERE user_id = ?'
    ).bind(nextNum + 1, userId).run();

    // Record income transaction if paid
    if (paid > 0) {
      await env.DB.prepare(
        `INSERT INTO transactions (user_id, type, amount, description, reference_type, reference_id, payment_method)
         VALUES (?, 'income', ?, ?, 'order', ?, ?)`
      ).bind(userId, paid, `پرداخت سفارش ${orderNumber}`, orderId, paymentMethod || null).run();
    }

    // Update customer totals
    if (customerId) {
      await env.DB.prepare(
        `UPDATE customers SET total_purchases = total_purchases + ?, total_paid = total_paid + ?,
         balance = balance + ?, updated_at = datetime("now") WHERE id = ?`
      ).bind(total, paid, total - paid, customerId).run();
    }

    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(userId, 'create_order', 'order', orderId, JSON.stringify({ orderNumber, total }), getClientIP(request)).run();

    return success({ id: orderId, orderNumber, totalAmount: total }, 'سفارش با موفقیت ثبت شد', 201);
  } catch (err) {
    console.error('Create order error:', err);
    return error('خطا در ثبت سفارش', 500);
  }
}

async function updateStatus(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const order = await env.DB.prepare(
    'SELECT * FROM orders WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!order) return notFound('سفارش یافت نشد');

  const { status } = await request.json();
  const valid = ['pending', 'confirmed', 'processing', 'completed', 'cancelled', 'refunded'];
  if (!valid.includes(status)) return error('وضعیت نامعتبر است');

  await env.DB.prepare(
    'UPDATE orders SET status = ?, updated_at = datetime("now") WHERE id = ?'
  ).bind(status, id).run();

  return success(null, 'وضعیت سفارش به‌روزرسانی شد');
}

async function updateOrder(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const order = await env.DB.prepare(
    'SELECT * FROM orders WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!order) return notFound('سفارش یافت نشد');

  try {
    const { paidAmount, paymentMethod, notes, status } = await request.json();

    const updates = [];
    const params = [];

    if (paidAmount !== undefined) {
      updates.push('paid_amount = ?');
      params.push(paidAmount);
      const paymentStatus = paidAmount >= order.total_amount ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid');
      updates.push('payment_status = ?');
      params.push(paymentStatus);
    }
    if (paymentMethod !== undefined) {
      updates.push('payment_method = ?');
      params.push(paymentMethod);
    }
    if (notes !== undefined) {
      updates.push('notes = ?');
      params.push(notes);
    }
    if (status) {
      updates.push('status = ?');
      params.push(status);
    }

    if (updates.length === 0) return error('هیچ فیلدی برای به‌روزرسانی ارسال نشده');

    updates.push('updated_at = datetime("now")');
    params.push(id);

    await env.DB.prepare(
      `UPDATE orders SET ${updates.join(', ')} WHERE id = ?`
    ).bind(...params).run();

    return success(null, 'سفارش به‌روزرسانی شد');
  } catch (err) {
    return error('خطا در به‌روزرسانی سفارش', 500);
  }
}

async function cancelOrder(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const order = await env.DB.prepare(
    'SELECT * FROM orders WHERE id = ? AND user_id = ?'
  ).bind(id, userId).first();
  if (!order) return notFound('سفارش یافت نشد');
  if (order.status === 'cancelled') return error('این سفارش قبلاً لغو شده است');

  // Restore stock
  const items = await env.DB.prepare(
    'SELECT * FROM order_items WHERE order_id = ? AND product_id IS NOT NULL'
  ).bind(id).all();

  for (const item of (items.results || [])) {
    const product = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(item.product_id).first();
    if (product && !product.is_service) {
      const newStock = product.stock_quantity + item.quantity;
      await env.DB.prepare('UPDATE products SET stock_quantity = ? WHERE id = ?').bind(newStock, item.product_id).run();
      await env.DB.prepare(
        `INSERT INTO inventory_movements (user_id, product_id, type, quantity, previous_stock, new_stock, reference_type, reference_id, notes, created_by)
         VALUES (?, ?, 'return', ?, ?, ?, 'order', ?, 'لغو سفارش', ?)`
      ).bind(userId, item.product_id, item.quantity, product.stock_quantity, newStock, id, userId).run();
    }
  }

  await env.DB.prepare(
    'UPDATE orders SET status = ?, updated_at = datetime("now") WHERE id = ?'
  ).bind('cancelled', id).run();

  return success(null, 'سفارش لغو شد و موجودی بازگردانده شد');
}

function formatOrder(o) {
  return {
    id: o.id,
    orderNumber: o.order_number,
    customerId: o.customer_id,
    customerName: o.customer_name || null,
    customerMobile: o.customer_mobile || null,
    status: o.status,
    subtotal: o.subtotal,
    discountAmount: o.discount_amount,
    discountPercent: o.discount_percent,
    taxAmount: o.tax_amount,
    totalAmount: o.total_amount,
    paidAmount: o.paid_amount,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    notes: o.notes,
    orderDate: o.order_date,
    createdAt: o.created_at,
    updatedAt: o.updated_at
  };
}
