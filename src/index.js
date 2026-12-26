/**
 * Smart Admin - Cloudflare Worker Entry Point
 * پنل مدیریت حرفه‌ای
 */

import { handleOptions, notFound, serverError } from './utils/response.js';
import { handleAuth } from './api/auth.js';
import { handleDashboard } from './api/dashboard.js';
import { handleCustomers } from './api/customers.js';
import { handleProducts, handleInventory } from './api/products.js';
import { handleOrders } from './api/orders.js';
import { handleFinance } from './api/finance.js';
import {
  handleTasks, handleEvents, handleNotifications,
  handleCategories, handleSettings, handleSearch
} from './api/misc.js';

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;

      // CORS preflight
      if (method === 'OPTIONS') {
        return handleOptions();
      }

      // API routes
      if (path.startsWith('/api/')) {
        return await handleAPI(request, env, path, method);
      }

      // Serve static assets via ASSETS binding (Cloudflare Workers Assets)
      if (env.ASSETS) {
        // SPA fallback: serve index.html for non-file routes
        let assetRequest = request;
        if (!path.includes('.') && path !== '/') {
          assetRequest = new Request(new URL('/index.html', url.origin), request);
        }
        const asset = await env.ASSETS.fetch(assetRequest);
        if (asset.status !== 404) {
          // Add security headers
          const response = new Response(asset.body, asset);
          response.headers.set('X-Content-Type-Options', 'nosniff');
          response.headers.set('X-Frame-Options', 'DENY');
          response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
          return response;
        }
      }

      // Fallback 404
      return notFound('صفحه یافت نشد');
    } catch (err) {
      console.error('Worker error:', err);
      return serverError('خطای داخلی سرور');
    }
  }
};

async function handleAPI(request, env, path, method) {
  // Route to handlers
  const handlers = [
    handleAuth,
    handleDashboard,
    handleCustomers,
    handleProducts,
    handleInventory,
    handleOrders,
    handleFinance,
    handleTasks,
    handleEvents,
    handleNotifications,
    handleCategories,
    handleSettings,
    handleSearch
  ];

  for (const handler of handlers) {
    const response = await handler(request, env, path, method);
    if (response) return response;
  }

  return notFound('مسیر API یافت نشد');
}
