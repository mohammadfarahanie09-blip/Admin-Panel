/**
 * Products & Inventory API
 */

import { requireAuth } from '../middleware/auth.js';
import { success, error, notFound, paginate } from '../utils/response.js';
import { getClientIP } from '../middleware/auth.js';

export async function handleProducts(request, env, path, method) {
  if (path === '/api/products/low-stock' && method === 'GET') {
    return lowStock(request, env);
  }

  const match = path.match(/^\/api\/products(?:\/(\d+))?$/);
  if (!match) return null;

  const id = match[1] ? parseInt(match[1]) : null;

  if (method === 'GET' && !id) return listProducts(request, env);
  if (method === 'GET' && id) return getProduct(request, env, id);
  if (method === 'POST' && !id) return createProduct(request, env);
  if (method === 'PUT' && id) return updateProduct(request, env, id);
  if (method === 'DELETE' && id) return deleteProduct(request, env, id);
  return null;
}

export async function handleInventory(request, env, path, method) {
  if (path === '/api/inventory/movements' && method === 'GET') {
    return listMovements(request, env);
  }
  if (path === '/api/inventory/adjust' && method === 'POST') {
    return adjustStock(request, env);
  }
  return null;
}

async function listProducts(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;
  const userId = result.user.userId;

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '20'), 100);
  const search = url.searchParams.get('search') || '';
  const categoryId = url.searchParams.get('categoryId') || '';
  const offset = (page - 1) * limit;

  let where = 'p.user_id = ? AND p.is_active = 1';
  const params = [userId];

  if (search) {
    where += ' AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)';
    const s = `%${search}%`;
    params.push(s, s, s);
  }
  if (categoryId) {
    where += ' AND p.category_id = ?';
    params.push(categoryId);
  }

  const countResult = await env.DB.prepare(`SELECT COUNT(*) as total FROM products p WHERE ${where}`)
    .bind(...params).first();

  const items = await env.DB.prepare(
    `SELECT p.*, c.name as category_name FROM products p
     LEFT JOIN categories c ON p.category_id = c.id
     WHERE ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();

  return success(paginate(
    (items.results || []).map(formatProduct),
    countResult?.total || 0,
    page,
    limit
  ));
}

async function getProduct(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const product = await env.DB.prepare(
    `SELECT p.*, c.name as category_name FROM products p
     LEFT JOIN categories c ON p.category_id = c.id
     WHERE p.id = ? AND p.user_id = ?`
  ).bind(id, result.user.userId).first();

  if (!product) return notFound('محصول یافت نشد');

  const movements = await env.DB.prepare(
    `SELECT * FROM inventory_movements WHERE product_id = ? ORDER BY created_at DESC LIMIT 20`
  ).bind(id).all();

  return success({
    ...formatProduct(product),
    movements: movements.results || []
  });
}

async function createProduct(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  try {
    const body = await request.json();
    const { name, sku, barcode, description, categoryId, purchasePrice, salePrice, stockQuantity, minStockLevel, unit, isService } = body;

    if (!name || name.trim().length < 1) return error('نام محصول الزامی است');
    if (salePrice === undefined || salePrice < 0) return error('قیمت فروش معتبر نیست');

    const res = await env.DB.prepare(
      `INSERT INTO products (user_id, name, sku, barcode, description, category_id, purchase_price, sale_price, stock_quantity, min_stock_level, unit, is_service)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      result.user.userId,
      name.trim(),
      sku || null,
      barcode || null,
      description || null,
      categoryId || null,
      purchasePrice || 0,
      salePrice,
      isService ? 0 : (stockQuantity || 0),
      minStockLevel ?? 5,
      unit || 'عدد',
      isService ? 1 : 0
    ).run();

    const productId = res.meta.last_row_id;

    // Log initial stock if any
    if (!isService && stockQuantity > 0) {
      await env.DB.prepare(
        `INSERT INTO inventory_movements (user_id, product_id, type, quantity, previous_stock, new_stock, notes, created_by)
         VALUES (?, ?, 'in', ?, 0, ?, 'موجودی اولیه', ?)`
      ).bind(result.user.userId, productId, stockQuantity, stockQuantity, result.user.userId).run();
    }

    await env.DB.prepare(
      'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)'
    ).bind(result.user.userId, 'create_product', 'product', productId, getClientIP(request)).run();

    const product = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(productId).first();
    return success(formatProduct(product), 'محصول با موفقیت ثبت شد', 201);
  } catch (err) {
    console.error(err);
    return error('خطا در ثبت محصول', 500);
  }
}

async function updateProduct(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare(
    'SELECT * FROM products WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!existing) return notFound('محصول یافت نشد');

  try {
    const body = await request.json();
    const { name, sku, barcode, description, categoryId, purchasePrice, salePrice, minStockLevel, unit, isActive, isService } = body;

    await env.DB.prepare(
      `UPDATE products SET
        name = COALESCE(?, name),
        sku = COALESCE(?, sku),
        barcode = COALESCE(?, barcode),
        description = COALESCE(?, description),
        category_id = COALESCE(?, category_id),
        purchase_price = COALESCE(?, purchase_price),
        sale_price = COALESCE(?, sale_price),
        min_stock_level = COALESCE(?, min_stock_level),
        unit = COALESCE(?, unit),
        is_active = COALESCE(?, is_active),
        is_service = COALESCE(?, is_service),
        updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).bind(
      name?.trim() || null,
      sku ?? null,
      barcode ?? null,
      description ?? null,
      categoryId ?? null,
      purchasePrice ?? null,
      salePrice ?? null,
      minStockLevel ?? null,
      unit ?? null,
      isActive !== undefined ? (isActive ? 1 : 0) : null,
      isService !== undefined ? (isService ? 1 : 0) : null,
      id,
      result.user.userId
    ).run();

    const product = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
    return success(formatProduct(product), 'محصول با موفقیت ویرایش شد');
  } catch (err) {
    return error('خطا در ویرایش محصول', 500);
  }
}

async function deleteProduct(request, env, id) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const existing = await env.DB.prepare(
    'SELECT id FROM products WHERE id = ? AND user_id = ?'
  ).bind(id, result.user.userId).first();
  if (!existing) return notFound('محصول یافت نشد');

  await env.DB.prepare(
    'UPDATE products SET is_active = 0, updated_at = datetime("now") WHERE id = ?'
  ).bind(id).run();

  await env.DB.prepare(
    'INSERT INTO activity_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)'
  ).bind(result.user.userId, 'delete_product', 'product', id, getClientIP(request)).run();

  return success(null, 'محصول با موفقیت حذف شد');
}

async function lowStock(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const items = await env.DB.prepare(
    `SELECT * FROM products
     WHERE user_id = ? AND is_active = 1 AND is_service = 0 AND stock_quantity <= min_stock_level
     ORDER BY stock_quantity ASC`
  ).bind(result.user.userId).all();

  return success((items.results || []).map(formatProduct));
}

async function listMovements(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  const url = new URL(request.url);
  const productId = url.searchParams.get('productId');
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = 20;
  const offset = (page - 1) * limit;

  let where = 'im.user_id = ?';
  const params = [result.user.userId];
  if (productId) {
    where += ' AND im.product_id = ?';
    params.push(productId);
  }

  const items = await env.DB.prepare(
    `SELECT im.*, p.name as product_name FROM inventory_movements im
     JOIN products p ON im.product_id = p.id
     WHERE ${where} ORDER BY im.created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();

  return success(items.results || []);
}

async function adjustStock(request, env) {
  const result = await requireAuth(request, env);
  if (result.error) return result.error;

  try {
    const { productId, quantity, type, notes } = await request.json();

    if (!productId || quantity === undefined) return error('محصول و مقدار الزامی است');
    if (!['in', 'out', 'adjustment'].includes(type)) return error('نوع حرکت نامعتبر است');

    const product = await env.DB.prepare(
      'SELECT * FROM products WHERE id = ? AND user_id = ? AND is_active = 1'
    ).bind(productId, result.user.userId).first();

    if (!product) return notFound('محصول یافت نشد');
    if (product.is_service) return error('خدمات موجودی ندارند');

    let newStock;
    if (type === 'in') {
      newStock = product.stock_quantity + Math.abs(quantity);
    } else if (type === 'out') {
      newStock = product.stock_quantity - Math.abs(quantity);
      if (newStock < 0) return error('موجودی کافی نیست');
    } else {
      newStock = quantity; // absolute adjustment
    }

    await env.DB.prepare(
      'UPDATE products SET stock_quantity = ?, updated_at = datetime("now") WHERE id = ?'
    ).bind(newStock, productId).run();

    await env.DB.prepare(
      `INSERT INTO inventory_movements (user_id, product_id, type, quantity, previous_stock, new_stock, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      result.user.userId,
      productId,
      type,
      type === 'adjustment' ? (newStock - product.stock_quantity) : Math.abs(quantity),
      product.stock_quantity,
      newStock,
      notes || null,
      result.user.userId
    ).run();

    // Low stock notification
    if (newStock <= product.min_stock_level) {
      await env.DB.prepare(
        `INSERT INTO notifications (user_id, title, message, type, link)
         VALUES (?, ?, ?, 'stock', ?)`
      ).bind(
        result.user.userId,
        'هشدار کمبود موجودی',
        `موجودی «${product.name}» به ${newStock} ${product.unit} رسیده است`,
        `/products/${productId}`
      ).run();
    }

    return success({ previousStock: product.stock_quantity, newStock }, 'موجودی با موفقیت به‌روزرسانی شد');
  } catch (err) {
    console.error(err);
    return error('خطا در تنظیم موجودی', 500);
  }
}

function formatProduct(p) {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    description: p.description,
    categoryId: p.category_id,
    categoryName: p.category_name || null,
    purchasePrice: p.purchase_price,
    salePrice: p.sale_price,
    stockQuantity: p.stock_quantity,
    minStockLevel: p.min_stock_level,
    unit: p.unit,
    imageUrl: p.image_url,
    isActive: !!p.is_active,
    isService: !!p.is_service,
    isLowStock: !p.is_service && p.stock_quantity <= p.min_stock_level,
    createdAt: p.created_at,
    updatedAt: p.updated_at
  };
}
