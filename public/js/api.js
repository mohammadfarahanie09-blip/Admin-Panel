/**
 * Smart Admin - API Client
 */

const API_BASE = '/api';

class ApiClient {
  constructor() {
    this.token = localStorage.getItem('sa_token') || null;
  }

  setToken(token) {
    this.token = token;
    if (token) {
      localStorage.setItem('sa_token', token);
    } else {
      localStorage.removeItem('sa_token');
    }
  }

  getToken() {
    return this.token;
  }

  async request(method, path, body = null, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const config = {
      method,
      headers
    };

    if (body && method !== 'GET') {
      config.body = JSON.stringify(body);
    }

    try {
      const response = await fetch(`${API_BASE}${path}`, config);
      const data = await response.json();

      if (!response.ok) {
        const error = new Error(data.message || 'خطایی رخ داد');
        error.status = response.status;
        error.errors = data.errors;
        error.data = data;
        throw error;
      }

      return data;
    } catch (err) {
      if (err.status === 401) {
        // Token expired - logout
        this.setToken(null);
        localStorage.removeItem('sa_user');
        if (!window.location.hash.includes('login') && !window.location.hash.includes('register')) {
          window.location.hash = '#/login';
        }
      }
      throw err;
    }
  }

  get(path) { return this.request('GET', path); }
  post(path, body) { return this.request('POST', path, body); }
  put(path, body) { return this.request('PUT', path, body); }
  delete(path) { return this.request('DELETE', path); }

  // Auth
  register(data) { return this.post('/auth/register', data); }
  login(data) { return this.post('/auth/login', data); }
  logout() { return this.post('/auth/logout'); }
  me() { return this.get('/auth/me'); }
  changePassword(data) { return this.post('/auth/change-password', data); }
  getSessions() { return this.get('/auth/sessions'); }
  revokeSession(id) { return this.delete(`/auth/sessions/${id}`); }
  forgotPassword(data) { return this.post('/auth/forgot-password', data); }
  resetPassword(data) { return this.post('/auth/reset-password', data); }

  // Dashboard
  getDashboard() { return this.get('/dashboard'); }
  getRecentActivity() { return this.get('/dashboard/recent-activity'); }

  // Customers
  getCustomers(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/customers${qs ? '?' + qs : ''}`);
  }
  getCustomer(id) { return this.get(`/customers/${id}`); }
  createCustomer(data) { return this.post('/customers', data); }
  updateCustomer(id, data) { return this.put(`/customers/${id}`, data); }
  deleteCustomer(id) { return this.delete(`/customers/${id}`); }

  // Products
  getProducts(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/products${qs ? '?' + qs : ''}`);
  }
  getProduct(id) { return this.get(`/products/${id}`); }
  createProduct(data) { return this.post('/products', data); }
  updateProduct(id, data) { return this.put(`/products/${id}`, data); }
  deleteProduct(id) { return this.delete(`/products/${id}`); }
  getLowStock() { return this.get('/products/low-stock'); }

  // Inventory
  getMovements(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/inventory/movements${qs ? '?' + qs : ''}`);
  }
  adjustStock(data) { return this.post('/inventory/adjust', data); }

  // Orders
  getOrders(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/orders${qs ? '?' + qs : ''}`);
  }
  getOrder(id) { return this.get(`/orders/${id}`); }
  createOrder(data) { return this.post('/orders', data); }
  updateOrder(id, data) { return this.put(`/orders/${id}`, data); }
  updateOrderStatus(id, status) { return this.put(`/orders/${id}/status`, { status }); }
  cancelOrder(id) { return this.delete(`/orders/${id}`); }

  // Finance
  getTransactions(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/finance/transactions${qs ? '?' + qs : ''}`);
  }
  createTransaction(data) { return this.post('/finance/transactions', data); }
  updateTransaction(id, data) { return this.put(`/finance/transactions/${id}`, data); }
  deleteTransaction(id) { return this.delete(`/finance/transactions/${id}`); }
  getFinanceSummary(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/finance/summary${qs ? '?' + qs : ''}`);
  }

  // Tasks
  getTasks(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/tasks${qs ? '?' + qs : ''}`);
  }
  createTask(data) { return this.post('/tasks', data); }
  updateTask(id, data) { return this.put(`/tasks/${id}`, data); }
  deleteTask(id) { return this.delete(`/tasks/${id}`); }

  // Events
  getEvents(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/events${qs ? '?' + qs : ''}`);
  }
  createEvent(data) { return this.post('/events', data); }
  updateEvent(id, data) { return this.put(`/events/${id}`, data); }
  deleteEvent(id) { return this.delete(`/events/${id}`); }

  // Notifications
  getNotifications() { return this.get('/notifications'); }
  markNotificationRead(id) { return this.put(`/notifications/${id}`); }
  markAllNotificationsRead() { return this.post('/notifications/read-all'); }
  deleteNotification(id) { return this.delete(`/notifications/${id}`); }

  // Categories
  getCategories(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this.get(`/categories${qs ? '?' + qs : ''}`);
  }
  createCategory(data) { return this.post('/categories', data); }
  updateCategory(id, data) { return this.put(`/categories/${id}`, data); }
  deleteCategory(id) { return this.delete(`/categories/${id}`); }

  // Settings
  updateProfile(data) { return this.put('/settings/profile', data); }
  getBusinessSettings() { return this.get('/settings/business'); }
  updateBusinessSettings(data) { return this.put('/settings/business', data); }
  updatePreferences(data) { return this.put('/settings/preferences', data); }
  exportData() { return this.get('/settings/export'); }

  // Search
  search(q) { return this.get(`/search?q=${encodeURIComponent(q)}`); }
}

export const api = new ApiClient();
