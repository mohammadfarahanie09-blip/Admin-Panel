/**
 * Standardized API response helpers
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Access-Control-Max-Age': '86400'
};

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

export function success(data = null, message = 'عملیات با موفقیت انجام شد', status = 200) {
  return json({ success: true, message, data }, status);
}

export function error(message = 'خطایی رخ داد', status = 400, errors = null) {
  const body = { success: false, message };
  if (errors) body.errors = errors;
  return json(body, status);
}

export function unauthorized(message = 'احراز هویت ناموفق بود') {
  return error(message, 401);
}

export function forbidden(message = 'دسترسی غیرمجاز') {
  return error(message, 403);
}

export function notFound(message = 'یافت نشد') {
  return error(message, 404);
}

export function serverError(message = 'خطای سرور') {
  return error(message, 500);
}

export function handleOptions() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS
  });
}

export function paginate(items, total, page, limit) {
  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1
    }
  };
}
