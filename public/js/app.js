/**
 * Smart Admin - Main Application
 * پنل مدیریت حرفه‌ای
 */

import { api } from './api.js';
import {
  formatNumber, formatCurrency, formatDate, formatDateTime, timeAgo,
  ORDER_STATUS, PAYMENT_STATUS, TASK_STATUS, TASK_PRIORITY, BUSINESS_TYPES,
  debounce, escapeHtml, getInitials, Icons, toPersianDigits
} from './utils.js';

// ===================== STATE =====================
const state = {
  user: null,
  currentPage: 'dashboard',
  sidebarOpen: false,
  sidebarCollapsed: localStorage.getItem('sa_sidebar') === 'collapsed',
  notifications: [],
  theme: localStorage.getItem('sa_theme') || 'system'
};

// ===================== TOAST =====================
function toast(message, type = 'info', title = '') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const titles = { success: 'موفق', error: 'خطا', warning: 'هشدار', info: 'اطلاع' };
  const icons = { success: Icons.check, error: Icons.x, warning: Icons.alert, info: Icons.info };

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <div class="toast-icon">${icons[type] || icons.info}</div>
    <div class="toast-content">
      <div class="toast-title">${title || titles[type]}</div>
      <div class="toast-message">${escapeHtml(message)}</div>
    </div>
  `;
  container.appendChild(el);

  setTimeout(() => {
    el.classList.add('removing');
    setTimeout(() => el.remove(), 300);
  }, 4000);
}

// ===================== MODAL =====================
function openModal(title, bodyHtml, footerHtml = '', size = '') {
  const overlay = document.getElementById('modal-overlay');
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-footer').innerHTML = footerHtml;
  const modal = overlay.querySelector('.modal');
  modal.className = `modal ${size}`;
  overlay.classList.add('active');
  // Focus first input
  setTimeout(() => {
    const input = overlay.querySelector('input, select, textarea');
    if (input) input.focus();
  }, 100);
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('active');
}

// ===================== THEME =====================
function applyTheme(theme) {
  state.theme = theme;
  localStorage.setItem('sa_theme', theme);

  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

// ===================== AUTH =====================
function isAuthenticated() {
  return !!api.getToken();
}

async function loadUser() {
  try {
    const res = await api.me();
    state.user = res.data;
    localStorage.setItem('sa_user', JSON.stringify(res.data));
    // Apply user preferences
    if (res.data.settings) {
      if (res.data.settings.theme) applyTheme(res.data.settings.theme);
      if (res.data.settings.density) {
        document.documentElement.setAttribute('data-density', res.data.settings.density);
      }
    }
    return res.data;
  } catch {
    state.user = null;
    return null;
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const form = e.target;
  const mobile = form.mobile.value.trim();
  const password = form.password.value;
  const btn = form.querySelector('button[type="submit"]');

  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div> در حال ورود...';

  try {
    const res = await api.login({ mobile, password });
    api.setToken(res.data.token);
    state.user = res.data.user;
    localStorage.setItem('sa_user', JSON.stringify(res.data.user));
    toast('خوش آمدید!', 'success');
    navigate('dashboard');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'ورود';
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const form = e.target;
  const data = {
    firstName: form.firstName.value.trim(),
    lastName: form.lastName.value.trim(),
    mobile: form.mobile.value.trim(),
    email: form.email.value.trim() || null,
    password: form.password.value,
    businessName: form.businessName.value.trim() || null,
    businessType: form.businessType.value
  };

  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div> در حال ثبت‌نام...';

  try {
    const res = await api.register(data);
    api.setToken(res.data.token);
    state.user = res.data.user;
    localStorage.setItem('sa_user', JSON.stringify(res.data.user));
    toast('ثبت‌نام با موفقیت انجام شد!', 'success');
    navigate('dashboard');
  } catch (err) {
    toast(err.message, 'error');
    if (err.errors) {
      Object.entries(err.errors).forEach(([field, msg]) => {
        const input = form.querySelector(`[name="${field}"]`);
        if (input) {
          input.classList.add('is-invalid');
          const errEl = input.parentElement.querySelector('.form-error');
          if (errEl) errEl.textContent = msg;
        }
      });
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'ثبت‌نام';
  }
}

async function handleLogout() {
  try { await api.logout(); } catch {}
  api.setToken(null);
  state.user = null;
  localStorage.removeItem('sa_user');
  navigate('login');
  toast('خروج انجام شد', 'info');
}

// ===================== RENDER HELPERS =====================
function renderAuthPage(type = 'login') {
  const isLogin = type === 'login';
  return `
    <div class="auth-page">
      <div class="auth-card">
        <div class="auth-logo">
          <div class="logo-icon">${Icons.logo}</div>
          <h1>Smart Admin</h1>
          <p>پنل مدیریت هوشمند کسب‌وکار</p>
        </div>
        <div class="auth-tabs">
          <div class="auth-tab ${isLogin ? 'active' : ''}" onclick="navigate('login')">ورود</div>
          <div class="auth-tab ${!isLogin ? 'active' : ''}" onclick="navigate('register')">ثبت‌نام</div>
        </div>
        ${isLogin ? `
          <form id="login-form" onsubmit="handleLogin(event)">
            <div class="form-group">
              <label>شماره موبایل <span class="required">*</span></label>
              <input type="tel" name="mobile" class="form-control" placeholder="۰۹۱۲۳۴۵۶۷۸۹" required dir="ltr" pattern="09[0-9]{9}">
              <div class="form-error"></div>
            </div>
            <div class="form-group">
              <label>رمز عبور <span class="required">*</span></label>
              <input type="password" name="password" class="form-control" placeholder="رمز عبور" required minlength="6">
              <div class="form-error"></div>
            </div>
            <button type="submit" class="btn btn-primary btn-block btn-lg">ورود</button>
          </form>
        ` : `
          <form id="register-form" onsubmit="handleRegister(event)">
            <div class="form-row">
              <div class="form-group">
                <label>نام <span class="required">*</span></label>
                <input type="text" name="firstName" class="form-control" required minlength="2">
                <div class="form-error"></div>
              </div>
              <div class="form-group">
                <label>نام خانوادگی <span class="required">*</span></label>
                <input type="text" name="lastName" class="form-control" required minlength="2">
                <div class="form-error"></div>
              </div>
            </div>
            <div class="form-group">
              <label>شماره موبایل <span class="required">*</span></label>
              <input type="tel" name="mobile" class="form-control" placeholder="۰۹۱۲۳۴۵۶۷۸۹" required dir="ltr" pattern="09[0-9]{9}">
              <div class="form-error"></div>
            </div>
            <div class="form-group">
              <label>ایمیل</label>
              <input type="email" name="email" class="form-control" placeholder="email@example.com" dir="ltr">
              <div class="form-error"></div>
            </div>
            <div class="form-group">
              <label>رمز عبور <span class="required">*</span></label>
              <input type="password" name="password" class="form-control" required minlength="6" placeholder="حداقل ۶ کاراکتر">
              <div class="form-error"></div>
            </div>
            <div class="form-group">
              <label>نام کسب‌وکار / فروشگاه</label>
              <input type="text" name="businessName" class="form-control">
            </div>
            <div class="form-group">
              <label>نوع فعالیت</label>
              <select name="businessType" class="form-control">
                ${Object.entries(BUSINESS_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
              </select>
            </div>
            <button type="submit" class="btn btn-primary btn-block btn-lg">ثبت‌نام</button>
          </form>
        `}
      </div>
    </div>
  `;
}

function renderLayout(content) {
  const user = state.user || {};
  const initials = getInitials(user.firstName, user.lastName);

  return `
    <div class="offline-banner" id="offline-banner">اتصال اینترنت برقرار نیست</div>
    <div class="sidebar-overlay" id="sidebar-overlay" onclick="toggleSidebar()"></div>
    <div class="app-layout">
      <aside class="sidebar ${state.sidebarCollapsed ? 'collapsed' : ''} ${state.sidebarOpen ? 'open' : ''}" id="sidebar">
        <div class="sidebar-header">
          <div class="logo-icon">${Icons.logo}</div>
          <span class="logo-text">Smart Admin</span>
        </div>
        <nav class="sidebar-nav">
          <div class="nav-section">
            <div class="nav-section-title">اصلی</div>
            <div class="nav-item ${state.currentPage === 'dashboard' ? 'active' : ''}" onclick="navigate('dashboard')">
              ${Icons.dashboard}<span class="nav-label">داشبورد</span>
            </div>
          </div>
          <div class="nav-section">
            <div class="nav-section-title">مدیریت</div>
            <div class="nav-item ${state.currentPage === 'customers' ? 'active' : ''}" onclick="navigate('customers')">
              ${Icons.users}<span class="nav-label">مشتریان</span>
            </div>
            <div class="nav-item ${state.currentPage === 'products' ? 'active' : ''}" onclick="navigate('products')">
              ${Icons.package}<span class="nav-label">محصولات</span>
            </div>
            <div class="nav-item ${state.currentPage === 'orders' ? 'active' : ''}" onclick="navigate('orders')">
              ${Icons.shoppingCart}<span class="nav-label">سفارش‌ها</span>
            </div>
            <div class="nav-item ${state.currentPage === 'inventory' ? 'active' : ''}" onclick="navigate('inventory')">
              ${Icons.warehouse}<span class="nav-label">انبار</span>
            </div>
          </div>
          <div class="nav-section">
            <div class="nav-section-title">مالی</div>
            <div class="nav-item ${state.currentPage === 'finance' ? 'active' : ''}" onclick="navigate('finance')">
              ${Icons.dollar}<span class="nav-label">مالی</span>
            </div>
            <div class="nav-item ${state.currentPage === 'reports' ? 'active' : ''}" onclick="navigate('reports')">
              ${Icons.chart}<span class="nav-label">گزارش‌ها</span>
            </div>
          </div>
          <div class="nav-section">
            <div class="nav-section-title">سازماندهی</div>
            <div class="nav-item ${state.currentPage === 'tasks' ? 'active' : ''}" onclick="navigate('tasks')">
              ${Icons.clipboard}<span class="nav-label">وظایف</span>
            </div>
            <div class="nav-item ${state.currentPage === 'calendar' ? 'active' : ''}" onclick="navigate('calendar')">
              ${Icons.calendar}<span class="nav-label">تقویم</span>
            </div>
          </div>
          <div class="nav-section">
            <div class="nav-section-title">سیستم</div>
            <div class="nav-item ${state.currentPage === 'notifications' ? 'active' : ''}" onclick="navigate('notifications')">
              ${Icons.bell}<span class="nav-label">اعلان‌ها</span>
            </div>
            <div class="nav-item ${state.currentPage === 'settings' ? 'active' : ''}" onclick="navigate('settings')">
              ${Icons.settings}<span class="nav-label">تنظیمات</span>
            </div>
          </div>
        </nav>
      </aside>
      <div class="main-content">
        <header class="header">
          <button class="header-toggle" onclick="toggleSidebar()">${Icons.menu}</button>
          <div class="header-search">
            ${Icons.search}
            <input type="text" id="global-search" placeholder="جستجو در پنل..." oninput="handleSearch(event)">
            <div class="search-results" id="search-results"></div>
          </div>
          <div class="header-actions">
            <button class="header-btn" onclick="toggleTheme()" title="تغییر تم">
              ${state.theme === 'dark' ? Icons.sun : Icons.moon}
            </button>
            <button class="header-btn" onclick="navigate('notifications')" title="اعلان‌ها">
              ${Icons.bell}
              <span class="badge" id="notif-badge" style="display:none"></span>
            </button>
            <div class="dropdown">
              <div class="user-menu" onclick="toggleUserMenu()">
                <div class="user-avatar">${initials}</div>
                <div class="user-info">
                  <div class="name">${escapeHtml((user.firstName || '') + ' ' + (user.lastName || ''))}</div>
                  <div class="role">${user.businessName || user.role || ''}</div>
                </div>
              </div>
              <div class="dropdown-menu right" id="user-dropdown">
                <div class="dropdown-item" onclick="navigate('settings')">${Icons.settings} تنظیمات</div>
                <div class="dropdown-divider"></div>
                <div class="dropdown-item danger" onclick="handleLogout()">${Icons.logout} خروج</div>
              </div>
            </div>
          </div>
        </header>
        <main class="page-content fade-in" id="page-content">
          ${content}
        </main>
      </div>
    </div>
  `;
}

// ===================== PAGES =====================
async function renderDashboard() {
  let data;
  try {
    const res = await api.getDashboard();
    data = res.data;
  } catch (err) {
    return `<div class="empty-state"><h3>خطا در بارگذاری داشبورد</h3><p>${escapeHtml(err.message)}</p></div>`;
  }

  const s = data.stats;

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">داشبورد</h1>
        <p class="page-subtitle">خلاصه وضعیت کسب‌وکار شما</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="navigate('orders'); setTimeout(()=>showNewOrderModal(),300)">
          ${Icons.plus} فروش جدید
        </button>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon success">${Icons.dollar}</div>
        <div class="stat-content">
          <div class="stat-label">درآمد امروز</div>
          <div class="stat-value">${formatNumber(s.revenueToday)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon primary">${Icons.shoppingCart}</div>
        <div class="stat-content">
          <div class="stat-label">سفارش‌های ماه</div>
          <div class="stat-value">${toPersianDigits(s.ordersThisMonth)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon info">${Icons.users}</div>
        <div class="stat-content">
          <div class="stat-label">مشتریان</div>
          <div class="stat-value">${toPersianDigits(s.customers)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon ${s.lowStock > 0 ? 'danger' : 'warning'}">${Icons.package}</div>
        <div class="stat-content">
          <div class="stat-label">کمبود موجودی</div>
          <div class="stat-value">${toPersianDigits(s.lowStock)}</div>
        </div>
      </div>
    </div>

    <div class="grid-2 mb-24">
      <div class="card">
        <div class="card-header">
          <div class="card-title">فروش ۷ روز اخیر</div>
        </div>
        <div class="card-body">
          <div class="chart-container" id="sales-chart">
            ${renderSimpleChart(data.salesChart)}
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">خلاصه مالی ماه</div>
        </div>
        <div class="card-body">
          <div class="flex-between mb-16">
            <span class="text-secondary">درآمد</span>
            <span class="font-bold text-success">${formatNumber(s.incomeThisMonth)}</span>
          </div>
          <div class="flex-between mb-16">
            <span class="text-secondary">هزینه</span>
            <span class="font-bold text-danger">${formatNumber(s.expenseThisMonth)}</span>
          </div>
          <div class="flex-between" style="padding-top:12px;border-top:1px solid var(--border)">
            <span class="font-bold">سود</span>
            <span class="font-bold" style="color:${s.profitThisMonth >= 0 ? 'var(--success)' : 'var(--danger)'}">${formatNumber(s.profitThisMonth)}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div class="card-title">آخرین سفارش‌ها</div>
          <button class="btn btn-sm btn-ghost" onclick="navigate('orders')">مشاهده همه</button>
        </div>
        <div class="card-body" style="padding:0">
          ${data.recentOrders.length ? `
            <div class="table-wrapper">
              <table class="table">
                <thead><tr><th>شماره</th><th>مشتری</th><th>مبلغ</th><th>وضعیت</th></tr></thead>
                <tbody>
                  ${data.recentOrders.map(o => `
                    <tr style="cursor:pointer" onclick="navigate('orders')">
                      <td class="font-bold">${escapeHtml(o.order_number)}</td>
                      <td>${escapeHtml(o.customer_name || '—')}</td>
                      <td>${formatNumber(o.total_amount)}</td>
                      <td><span class="badge badge-${ORDER_STATUS[o.status]?.badge || 'secondary'}">${ORDER_STATUS[o.status]?.label || o.status}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : '<div class="empty-state" style="padding:32px"><p>هنوز سفارشی ثبت نشده</p></div>'}
        </div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">محصولات پرفروش</div>
        </div>
        <div class="card-body" style="padding:0">
          ${data.topProducts.length ? `
            <div class="table-wrapper">
              <table class="table">
                <thead><tr><th>محصول</th><th>تعداد</th><th>فروش</th></tr></thead>
                <tbody>
                  ${data.topProducts.map(p => `
                    <tr>
                      <td>${escapeHtml(p.name)}</td>
                      <td>${toPersianDigits(p.quantity)}</td>
                      <td>${formatNumber(p.revenue)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : '<div class="empty-state" style="padding:32px"><p>داده‌ای موجود نیست</p></div>'}
        </div>
      </div>
    </div>
  `;
}

function renderSimpleChart(data) {
  if (!data || data.length === 0) {
    return '<div class="empty-state" style="padding:40px"><p>داده‌ای برای نمایش وجود ندارد</p></div>';
  }
  const max = Math.max(...data.map(d => d.revenue || 0), 1);
  return `
    <div style="display:flex;align-items:flex-end;gap:8px;height:200px;padding-top:20px">
      ${data.map(d => {
        const h = Math.max(((d.revenue || 0) / max) * 160, 4);
        return `
          <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
            <div style="font-size:0.7rem;color:var(--text-muted)">${formatNumber(d.revenue || 0)}</div>
            <div style="width:100%;height:${h}px;background:linear-gradient(180deg,var(--primary),#8b5cf6);border-radius:6px 6px 2px 2px;min-width:20px;transition:height 0.5s ease" title="${formatNumber(d.revenue)}"></div>
            <div style="font-size:0.7rem;color:var(--text-muted)">${d.date ? d.date.slice(5) : ''}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function renderCustomers() {
  let data;
  try {
    const res = await api.getCustomers({ page: 1, limit: 50 });
    data = res.data;
  } catch (err) {
    return `<div class="empty-state"><h3>خطا</h3><p>${escapeHtml(err.message)}</p></div>`;
  }

  const items = data.items || [];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">مشتریان</h1>
        <p class="page-subtitle">${toPersianDigits(data.pagination?.total || 0)} مشتری</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="showCustomerModal()">${Icons.plus} مشتری جدید</button>
      </div>
    </div>
    <div class="card">
      <div class="card-header">
        <input type="text" class="form-control" style="max-width:300px" placeholder="جستجوی مشتری..." id="customer-search"
          oninput="debounceSearchCustomers(event)">
      </div>
      <div class="card-body" style="padding:0" id="customers-table">
        ${renderCustomersTable(items)}
      </div>
    </div>
  `;
}

function renderCustomersTable(items) {
  if (!items.length) {
    return `<div class="empty-state">${Icons.empty}<h3>مشتری‌ای یافت نشد</h3><p>اولین مشتری خود را ثبت کنید</p>
      <button class="btn btn-primary" onclick="showCustomerModal()">${Icons.plus} مشتری جدید</button></div>`;
  }
  return `
    <div class="table-wrapper">
      <table class="table">
        <thead><tr><th>نام</th><th>موبایل</th><th>دسته‌بندی</th><th>خرید کل</th><th>مانده</th><th>عملیات</th></tr></thead>
        <tbody>
          ${items.map(c => `
            <tr>
              <td class="font-bold">${escapeHtml(c.firstName)} ${escapeHtml(c.lastName || '')}</td>
              <td dir="ltr">${escapeHtml(c.mobile || '—')}</td>
              <td><span class="badge badge-secondary">${escapeHtml(c.category || 'عمومی')}</span></td>
              <td>${formatNumber(c.totalPurchases)}</td>
              <td class="${c.balance > 0 ? 'text-danger' : c.balance < 0 ? 'text-success' : ''}">${formatNumber(c.balance)}</td>
              <td>
                <div class="flex gap-8">
                  <button class="btn btn-sm btn-ghost btn-icon" onclick="showCustomerModal(${c.id})" title="ویرایش">${Icons.edit}</button>
                  <button class="btn btn-sm btn-ghost btn-icon" onclick="deleteCustomer(${c.id})" title="حذف">${Icons.trash}</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function renderProducts() {
  let data;
  try {
    const res = await api.getProducts({ page: 1, limit: 50 });
    data = res.data;
  } catch (err) {
    return `<div class="empty-state"><h3>خطا</h3><p>${escapeHtml(err.message)}</p></div>`;
  }

  const items = data.items || [];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">محصولات و خدمات</h1>
        <p class="page-subtitle">${toPersianDigits(data.pagination?.total || 0)} محصول</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="showProductModal()">${Icons.plus} محصول جدید</button>
      </div>
    </div>
    <div class="card">
      <div class="card-body" style="padding:0">
        ${items.length ? `
          <div class="table-wrapper">
            <table class="table">
              <thead><tr><th>نام</th><th>کد</th><th>قیمت فروش</th><th>موجودی</th><th>وضعیت</th><th>عملیات</th></tr></thead>
              <tbody>
                ${items.map(p => `
                  <tr>
                    <td class="font-bold">${escapeHtml(p.name)}</td>
                    <td dir="ltr">${escapeHtml(p.sku || '—')}</td>
                    <td>${formatNumber(p.salePrice)}</td>
                    <td class="${p.isLowStock ? 'text-danger font-bold' : ''}">${p.isService ? '—' : toPersianDigits(p.stockQuantity) + ' ' + escapeHtml(p.unit)}</td>
                    <td>${p.isLowStock ? '<span class="badge badge-danger">کمبود</span>' : p.isService ? '<span class="badge badge-info">خدمت</span>' : '<span class="badge badge-success">موجود</span>'}</td>
                    <td>
                      <div class="flex gap-8">
                        <button class="btn btn-sm btn-ghost btn-icon" onclick="showProductModal(${p.id})">${Icons.edit}</button>
                        <button class="btn btn-sm btn-ghost btn-icon" onclick="deleteProduct(${p.id})">${Icons.trash}</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state">${Icons.empty}<h3>محصولی ثبت نشده</h3>
          <button class="btn btn-primary" onclick="showProductModal()">${Icons.plus} محصول جدید</button></div>`}
      </div>
    </div>
  `;
}

async function renderOrders() {
  let data;
  try {
    const res = await api.getOrders({ page: 1, limit: 50 });
    data = res.data;
  } catch (err) {
    return `<div class="empty-state"><h3>خطا</h3><p>${escapeHtml(err.message)}</p></div>`;
  }

  const items = data.items || [];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">سفارش‌ها و فروش</h1>
        <p class="page-subtitle">${toPersianDigits(data.pagination?.total || 0)} سفارش</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="showNewOrderModal()">${Icons.plus} فروش جدید</button>
      </div>
    </div>
    <div class="card">
      <div class="card-body" style="padding:0">
        ${items.length ? `
          <div class="table-wrapper">
            <table class="table">
              <thead><tr><th>شماره</th><th>مشتری</th><th>مبلغ</th><th>پرداخت</th><th>وضعیت</th><th>تاریخ</th><th>عملیات</th></tr></thead>
              <tbody>
                ${items.map(o => `
                  <tr>
                    <td class="font-bold">${escapeHtml(o.orderNumber)}</td>
                    <td>${escapeHtml(o.customerName || '—')}</td>
                    <td>${formatNumber(o.totalAmount)}</td>
                    <td><span class="badge badge-${PAYMENT_STATUS[o.paymentStatus]?.badge || 'secondary'}">${PAYMENT_STATUS[o.paymentStatus]?.label || o.paymentStatus}</span></td>
                    <td><span class="badge badge-${ORDER_STATUS[o.status]?.badge || 'secondary'}">${ORDER_STATUS[o.status]?.label || o.status}</span></td>
                    <td>${formatDate(o.orderDate)}</td>
                    <td>
                      <div class="flex gap-8">
                        <button class="btn btn-sm btn-ghost btn-icon" onclick="viewOrder(${o.id})" title="مشاهده">${Icons.eye}</button>
                        ${o.status !== 'cancelled' ? `<button class="btn btn-sm btn-ghost btn-icon" onclick="cancelOrderConfirm(${o.id})" title="لغو">${Icons.x}</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state">${Icons.empty}<h3>سفارشی ثبت نشده</h3>
          <button class="btn btn-primary" onclick="showNewOrderModal()">${Icons.plus} فروش جدید</button></div>`}
      </div>
    </div>
  `;
}

async function renderFinance() {
  let summary, transactions;
  try {
    const [sRes, tRes] = await Promise.all([
      api.getFinanceSummary(),
      api.getTransactions({ page: 1, limit: 30 })
    ]);
    summary = sRes.data;
    transactions = tRes.data;
  } catch (err) {
    return `<div class="empty-state"><h3>خطا</h3><p>${escapeHtml(err.message)}</p></div>`;
  }

  const items = transactions.items || [];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت مالی</h1>
        <p class="page-subtitle">درآمد، هزینه و تراکنش‌ها</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-success" onclick="showTransactionModal('income')">${Icons.plus} درآمد</button>
        <button class="btn btn-danger" onclick="showTransactionModal('expense')">${Icons.plus} هزینه</button>
      </div>
    </div>
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon success">${Icons.dollar}</div>
        <div class="stat-content">
          <div class="stat-label">کل درآمد</div>
          <div class="stat-value">${formatNumber(summary.totalIncome)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon danger">${Icons.dollar}</div>
        <div class="stat-content">
          <div class="stat-label">کل هزینه</div>
          <div class="stat-value">${formatNumber(summary.totalExpense)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon ${summary.profit >= 0 ? 'success' : 'danger'}">${Icons.chart}</div>
        <div class="stat-content">
          <div class="stat-label">سود / زیان</div>
          <div class="stat-value">${formatNumber(summary.profit)}</div>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">تراکنش‌های اخیر</div></div>
      <div class="card-body" style="padding:0">
        ${items.length ? `
          <div class="table-wrapper">
            <table class="table">
              <thead><tr><th>نوع</th><th>مبلغ</th><th>توضیحات</th><th>دسته‌بندی</th><th>تاریخ</th><th>عملیات</th></tr></thead>
              <tbody>
                ${items.map(t => `
                  <tr>
                    <td><span class="badge badge-${t.type === 'income' ? 'success' : 'danger'}">${t.type === 'income' ? 'درآمد' : 'هزینه'}</span></td>
                    <td class="font-bold ${t.type === 'income' ? 'text-success' : 'text-danger'}">${formatNumber(t.amount)}</td>
                    <td>${escapeHtml(t.description || '—')}</td>
                    <td>${escapeHtml(t.categoryName || '—')}</td>
                    <td>${formatDate(t.transactionDate)}</td>
                    <td>
                      <button class="btn btn-sm btn-ghost btn-icon" onclick="deleteTransaction(${t.id})">${Icons.trash}</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="empty-state"><p>تراکنشی ثبت نشده</p></div>'}
      </div>
    </div>
  `;
}

async function renderTasks() {
  let items;
  try {
    const res = await api.getTasks();
    items = res.data || [];
  } catch (err) {
    return `<div class="empty-state"><h3>خطا</h3><p>${escapeHtml(err.message)}</p></div>`;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت وظایف</h1>
        <p class="page-subtitle">${toPersianDigits(items.length)} وظیفه</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="showTaskModal()">${Icons.plus} وظیفه جدید</button>
      </div>
    </div>
    <div class="card">
      <div class="card-body" style="padding:0">
        ${items.length ? `
          <div class="table-wrapper">
            <table class="table">
              <thead><tr><th>عنوان</th><th>اولویت</th><th>وضعیت</th><th>سررسید</th><th>عملیات</th></tr></thead>
              <tbody>
                ${items.map(t => `
                  <tr>
                    <td class="font-bold">${escapeHtml(t.title)}</td>
                    <td><span class="badge badge-${TASK_PRIORITY[t.priority]?.badge || 'secondary'}">${TASK_PRIORITY[t.priority]?.label || t.priority}</span></td>
                    <td><span class="badge badge-${TASK_STATUS[t.status]?.badge || 'secondary'}">${TASK_STATUS[t.status]?.label || t.status}</span></td>
                    <td>${t.dueDate ? formatDate(t.dueDate) : '—'}</td>
                    <td>
                      <div class="flex gap-8">
                        ${t.status !== 'done' ? `<button class="btn btn-sm btn-ghost btn-icon" onclick="completeTask(${t.id})" title="انجام شد">${Icons.check}</button>` : ''}
                        <button class="btn btn-sm btn-ghost btn-icon" onclick="deleteTask(${t.id})">${Icons.trash}</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state">${Icons.empty}<h3>وظیفه‌ای تعریف نشده</h3>
          <button class="btn btn-primary" onclick="showTaskModal()">${Icons.plus} وظیفه جدید</button></div>`}
      </div>
    </div>
  `;
}

async function renderSettings() {
  const user = state.user || {};
  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">تنظیمات</h1>
        <p class="page-subtitle">مدیریت حساب و تنظیمات پنل</p>
      </div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><div class="card-title">اطلاعات پروفایل</div></div>
        <div class="card-body">
          <form id="profile-form" onsubmit="saveProfile(event)">
            <div class="form-row">
              <div class="form-group">
                <label>نام</label>
                <input type="text" name="firstName" class="form-control" value="${escapeHtml(user.firstName || '')}">
              </div>
              <div class="form-group">
                <label>نام خانوادگی</label>
                <input type="text" name="lastName" class="form-control" value="${escapeHtml(user.lastName || '')}">
              </div>
            </div>
            <div class="form-group">
              <label>موبایل</label>
              <input type="text" class="form-control" value="${escapeHtml(user.mobile || '')}" disabled dir="ltr">
            </div>
            <div class="form-group">
              <label>ایمیل</label>
              <input type="email" name="email" class="form-control" value="${escapeHtml(user.email || '')}" dir="ltr">
            </div>
            <div class="form-group">
              <label>نام کسب‌وکار</label>
              <input type="text" name="businessName" class="form-control" value="${escapeHtml(user.businessName || '')}">
            </div>
            <button type="submit" class="btn btn-primary">ذخیره تغییرات</button>
          </form>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">تنظیمات نمایش</div></div>
        <div class="card-body">
          <div class="form-group">
            <label>تم</label>
            <select class="form-control" onchange="changeTheme(this.value)">
              <option value="light" ${state.theme === 'light' ? 'selected' : ''}>روشن</option>
              <option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>تاریک</option>
              <option value="system" ${state.theme === 'system' ? 'selected' : ''}>خودکار (سیستم)</option>
            </select>
          </div>
          <div class="form-group">
            <label>تراکم نمایش</label>
            <select class="form-control" onchange="changeDensity(this.value)">
              <option value="comfortable">عادی</option>
              <option value="compact">فشرده</option>
            </select>
          </div>
          <div class="form-group">
            <label>تغییر رمز عبور</label>
            <button class="btn btn-secondary" onclick="showChangePasswordModal()">تغییر رمز عبور</button>
          </div>
          <div class="form-group">
            <label>پشتیبان‌گیری</label>
            <button class="btn btn-secondary" onclick="exportBackup()">دانلود پشتیبان اطلاعات</button>
          </div>
          <div class="mt-16 text-muted text-sm">نسخه برنامه: ۱.۰.۰</div>
        </div>
      </div>
    </div>
  `;
}

async function renderNotifications() {
  let items;
  try {
    const res = await api.getNotifications();
    items = res.data || [];
  } catch {
    items = [];
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">اعلان‌ها</h1>
        <p class="page-subtitle">${toPersianDigits(items.filter(n => !n.isRead).length)} خوانده‌نشده</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary" onclick="markAllRead()">خواندن همه</button>
      </div>
    </div>
    <div class="card">
      <div class="card-body" style="padding:0">
        ${items.length ? items.map(n => `
          <div class="flex-between" style="padding:14px 20px;border-bottom:1px solid var(--border-light);${n.isRead ? 'opacity:0.6' : ''}">
            <div>
              <div class="font-bold">${escapeHtml(n.title)}</div>
              <div class="text-secondary text-sm">${escapeHtml(n.message || '')}</div>
              <div class="text-muted text-sm mt-8">${timeAgo(n.createdAt)}</div>
            </div>
            <div class="flex gap-8">
              ${!n.isRead ? `<button class="btn btn-sm btn-ghost" onclick="markRead(${n.id})">خواندم</button>` : ''}
              <button class="btn btn-sm btn-ghost btn-icon" onclick="deleteNotif(${n.id})">${Icons.trash}</button>
            </div>
          </div>
        `).join('') : '<div class="empty-state"><p>اعلانی وجود ندارد</p></div>'}
      </div>
    </div>
  `;
}

async function renderInventory() {
  let items;
  try {
    const res = await api.getLowStock();
    items = res.data || [];
  } catch {
    items = [];
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت انبار</h1>
        <p class="page-subtitle">موجودی و هشدارها</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="showAdjustStockModal()">${Icons.plus} تنظیم موجودی</button>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">محصولات با کمبود موجودی</div></div>
      <div class="card-body" style="padding:0">
        ${items.length ? `
          <div class="table-wrapper">
            <table class="table">
              <thead><tr><th>محصول</th><th>موجودی فعلی</th><th>حداقل</th><th>واحد</th></tr></thead>
              <tbody>
                ${items.map(p => `
                  <tr>
                    <td class="font-bold">${escapeHtml(p.name)}</td>
                    <td class="text-danger font-bold">${toPersianDigits(p.stockQuantity)}</td>
                    <td>${toPersianDigits(p.minStockLevel)}</td>
                    <td>${escapeHtml(p.unit)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="empty-state"><p>همه محصولات موجودی کافی دارند</p></div>'}
      </div>
    </div>
  `;
}

async function renderCalendar() {
  let items;
  try {
    const res = await api.getEvents();
    items = res.data || [];
  } catch {
    items = [];
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">تقویم و برنامه‌ریزی</h1>
        <p class="page-subtitle">${toPersianDigits(items.length)} رویداد</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="showEventModal()">${Icons.plus} رویداد جدید</button>
      </div>
    </div>
    <div class="card">
      <div class="card-body" style="padding:0">
        ${items.length ? items.map(e => `
          <div class="flex-between" style="padding:14px 20px;border-bottom:1px solid var(--border-light)">
            <div class="flex gap-12" style="align-items:center">
              <div style="width:4px;height:40px;border-radius:2px;background:${escapeHtml(e.color || '#6366f1')}"></div>
              <div>
                <div class="font-bold">${escapeHtml(e.title)}</div>
                <div class="text-secondary text-sm">${formatDateTime(e.startAt)}${e.endAt ? ' — ' + formatDateTime(e.endAt) : ''}</div>
              </div>
            </div>
            <button class="btn btn-sm btn-ghost btn-icon" onclick="deleteEvent(${e.id})">${Icons.trash}</button>
          </div>
        `).join('') : `<div class="empty-state">${Icons.empty}<h3>رویدادی ثبت نشده</h3>
          <button class="btn btn-primary" onclick="showEventModal()">${Icons.plus} رویداد جدید</button></div>`}
      </div>
    </div>
  `;
}

async function renderReports() {
  let summary;
  try {
    const res = await api.getFinanceSummary();
    summary = res.data;
  } catch {
    summary = { totalIncome: 0, totalExpense: 0, profit: 0, chart: [] };
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">گزارش‌ها و تحلیل‌ها</h1>
        <p class="page-subtitle">نمای کلی عملکرد کسب‌وکار</p>
      </div>
    </div>
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon success">${Icons.dollar}</div>
        <div class="stat-content">
          <div class="stat-label">کل درآمد</div>
          <div class="stat-value">${formatNumber(summary.totalIncome)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon danger">${Icons.dollar}</div>
        <div class="stat-content">
          <div class="stat-label">کل هزینه</div>
          <div class="stat-value">${formatNumber(summary.totalExpense)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon primary">${Icons.chart}</div>
        <div class="stat-content">
          <div class="stat-label">سود خالص</div>
          <div class="stat-value">${formatNumber(summary.profit)}</div>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">نمودار درآمد و هزینه (۳۰ روز)</div></div>
      <div class="card-body">
        <div class="chart-container">${renderSimpleChart((summary.chart || []).map(c => ({ date: c.date, revenue: c.income })))}</div>
      </div>
    </div>
  `;
}

// ===================== MODALS =====================
window.showCustomerModal = async function(id = null) {
  let customer = {};
  if (id) {
    try {
      const res = await api.getCustomer(id);
      customer = res.data;
    } catch { toast('خطا در دریافت اطلاعات', 'error'); return; }
  }

  openModal(id ? 'ویرایش مشتری' : 'مشتری جدید', `
    <form id="customer-form">
      <div class="form-row">
        <div class="form-group">
          <label>نام <span class="required">*</span></label>
          <input type="text" name="firstName" class="form-control" value="${escapeHtml(customer.firstName || '')}" required>
        </div>
        <div class="form-group">
          <label>نام خانوادگی</label>
          <input type="text" name="lastName" class="form-control" value="${escapeHtml(customer.lastName || '')}">
        </div>
      </div>
      <div class="form-group">
        <label>موبایل</label>
        <input type="tel" name="mobile" class="form-control" value="${escapeHtml(customer.mobile || '')}" dir="ltr">
      </div>
      <div class="form-group">
        <label>ایمیل</label>
        <input type="email" name="email" class="form-control" value="${escapeHtml(customer.email || '')}" dir="ltr">
      </div>
      <div class="form-group">
        <label>شرکت</label>
        <input type="text" name="company" class="form-control" value="${escapeHtml(customer.company || '')}">
      </div>
      <div class="form-group">
        <label>یادداشت</label>
        <textarea name="notes" class="form-control">${escapeHtml(customer.notes || '')}</textarea>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveCustomer(${id || 'null'})">ذخیره</button>
  `);
};

window.saveCustomer = async function(id) {
  const form = document.getElementById('customer-form');
  const data = {
    firstName: form.firstName.value.trim(),
    lastName: form.lastName.value.trim(),
    mobile: form.mobile.value.trim() || null,
    email: form.email.value.trim() || null,
    company: form.company.value.trim() || null,
    notes: form.notes.value.trim() || null
  };

  try {
    if (id) {
      await api.updateCustomer(id, data);
      toast('مشتری ویرایش شد', 'success');
    } else {
      await api.createCustomer(data);
      toast('مشتری ثبت شد', 'success');
    }
    closeModal();
    navigate('customers');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.deleteCustomer = async function(id) {
  if (!confirm('آیا از حذف این مشتری مطمئن هستید؟')) return;
  try {
    await api.deleteCustomer(id);
    toast('مشتری حذف شد', 'success');
    navigate('customers');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showProductModal = async function(id = null) {
  let product = {};
  if (id) {
    try {
      const res = await api.getProduct(id);
      product = res.data;
    } catch { toast('خطا', 'error'); return; }
  }

  openModal(id ? 'ویرایش محصول' : 'محصول جدید', `
    <form id="product-form">
      <div class="form-group">
        <label>نام محصول <span class="required">*</span></label>
        <input type="text" name="name" class="form-control" value="${escapeHtml(product.name || '')}" required>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>کد محصول (SKU)</label>
          <input type="text" name="sku" class="form-control" value="${escapeHtml(product.sku || '')}" dir="ltr">
        </div>
        <div class="form-group">
          <label>واحد</label>
          <input type="text" name="unit" class="form-control" value="${escapeHtml(product.unit || 'عدد')}">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>قیمت خرید</label>
          <input type="number" name="purchasePrice" class="form-control" value="${product.purchasePrice || 0}" min="0">
        </div>
        <div class="form-group">
          <label>قیمت فروش <span class="required">*</span></label>
          <input type="number" name="salePrice" class="form-control" value="${product.salePrice || 0}" min="0" required>
        </div>
      </div>
      ${!id ? `
        <div class="form-row">
          <div class="form-group">
            <label>موجودی اولیه</label>
            <input type="number" name="stockQuantity" class="form-control" value="0" min="0">
          </div>
          <div class="form-group">
            <label>حداقل موجودی</label>
            <input type="number" name="minStockLevel" class="form-control" value="5" min="0">
          </div>
        </div>
      ` : ''}
      <div class="form-group">
        <label><input type="checkbox" name="isService" ${product.isService ? 'checked' : ''}> این یک خدمت است (بدون موجودی)</label>
      </div>
      <div class="form-group">
        <label>توضیحات</label>
        <textarea name="description" class="form-control">${escapeHtml(product.description || '')}</textarea>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveProduct(${id || 'null'})">ذخیره</button>
  `);
};

window.saveProduct = async function(id) {
  const form = document.getElementById('product-form');
  const data = {
    name: form.name.value.trim(),
    sku: form.sku.value.trim() || null,
    unit: form.unit.value.trim() || 'عدد',
    purchasePrice: parseFloat(form.purchasePrice.value) || 0,
    salePrice: parseFloat(form.salePrice.value) || 0,
    isService: form.isService.checked,
    description: form.description.value.trim() || null
  };
  if (!id) {
    data.stockQuantity = parseFloat(form.stockQuantity?.value) || 0;
    data.minStockLevel = parseFloat(form.minStockLevel?.value) || 5;
  }

  try {
    if (id) {
      await api.updateProduct(id, data);
      toast('محصول ویرایش شد', 'success');
    } else {
      await api.createProduct(data);
      toast('محصول ثبت شد', 'success');
    }
    closeModal();
    navigate('products');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.deleteProduct = async function(id) {
  if (!confirm('آیا از حذف این محصول مطمئن هستید؟')) return;
  try {
    await api.deleteProduct(id);
    toast('محصول حذف شد', 'success');
    navigate('products');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showNewOrderModal = async function() {
  let products = [], customers = [];
  try {
    const [pRes, cRes] = await Promise.all([
      api.getProducts({ limit: 100 }),
      api.getCustomers({ limit: 100 })
    ]);
    products = pRes.data?.items || [];
    customers = cRes.data?.items || [];
  } catch {}

  openModal('ثبت فروش جدید', `
    <form id="order-form">
      <div class="form-group">
        <label>مشتری</label>
        <select name="customerId" class="form-control">
          <option value="">بدون مشتری (فروش نقدی)</option>
          ${customers.map(c => `<option value="${c.id}">${escapeHtml(c.firstName)} ${escapeHtml(c.lastName || '')} ${c.mobile ? '(' + c.mobile + ')' : ''}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>محصول / خدمت <span class="required">*</span></label>
        <select name="productId" class="form-control" id="order-product">
          <option value="">انتخاب کنید</option>
          ${products.map(p => `<option value="${p.id}" data-price="${p.salePrice}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} — ${formatNumber(p.salePrice)}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>تعداد</label>
          <input type="number" name="quantity" class="form-control" value="1" min="1" id="order-qty">
        </div>
        <div class="form-group">
          <label>مبلغ پرداختی</label>
          <input type="number" name="paidAmount" class="form-control" value="0" min="0">
        </div>
      </div>
      <div class="form-group">
        <label>روش پرداخت</label>
        <select name="paymentMethod" class="form-control">
          <option value="cash">نقدی</option>
          <option value="card">کارت</option>
          <option value="transfer">کارت به کارت</option>
          <option value="credit">نسیه</option>
        </select>
      </div>
      <div class="form-group">
        <label>یادداشت</label>
        <textarea name="notes" class="form-control"></textarea>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveOrder()">ثبت فروش</button>
  `, 'modal-lg');
};

window.saveOrder = async function() {
  const form = document.getElementById('order-form');
  const productSelect = form.productId;
  const option = productSelect.selectedOptions[0];
  if (!productSelect.value) { toast('محصول را انتخاب کنید', 'error'); return; }

  const quantity = parseFloat(form.quantity.value) || 1;
  const unitPrice = parseFloat(option.dataset.price) || 0;
  const paidAmount = parseFloat(form.paidAmount.value) || 0;

  const data = {
    customerId: form.customerId.value ? parseInt(form.customerId.value) : null,
    items: [{
      productId: parseInt(productSelect.value),
      productName: option.dataset.name,
      quantity,
      unitPrice
    }],
    paidAmount,
    paymentMethod: form.paymentMethod.value,
    notes: form.notes.value.trim() || null,
    status: 'completed'
  };

  try {
    const res = await api.createOrder(data);
    toast(`سفارش ${res.data.orderNumber} ثبت شد`, 'success');
    closeModal();
    navigate('orders');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.viewOrder = async function(id) {
  try {
    const res = await api.getOrder(id);
    const o = res.data;
    openModal(`سفارش ${o.orderNumber}`, `
      <div class="mb-16">
        <div class="flex-between mb-16"><span class="text-secondary">مشتری</span><span>${escapeHtml(o.customer?.firstName || '—')} ${escapeHtml(o.customer?.lastName || '')}</span></div>
        <div class="flex-between mb-16"><span class="text-secondary">وضعیت</span><span class="badge badge-${ORDER_STATUS[o.status]?.badge}">${ORDER_STATUS[o.status]?.label}</span></div>
        <div class="flex-between mb-16"><span class="text-secondary">پرداخت</span><span class="badge badge-${PAYMENT_STATUS[o.paymentStatus]?.badge}">${PAYMENT_STATUS[o.paymentStatus]?.label}</span></div>
        <div class="flex-between mb-16"><span class="text-secondary">تاریخ</span><span>${formatDateTime(o.orderDate)}</span></div>
      </div>
      <table class="table">
        <thead><tr><th>محصول</th><th>تعداد</th><th>قیمت</th><th>جمع</th></tr></thead>
        <tbody>
          ${(o.items || []).map(i => `
            <tr>
              <td>${escapeHtml(i.productName)}</td>
              <td>${toPersianDigits(i.quantity)}</td>
              <td>${formatNumber(i.unitPrice)}</td>
              <td>${formatNumber(i.totalPrice)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <div class="mt-16" style="text-align:left">
        <div class="flex-between"><span>جمع کل:</span><strong>${formatNumber(o.totalAmount)}</strong></div>
        <div class="flex-between"><span>پرداخت شده:</span><span>${formatNumber(o.paidAmount)}</span></div>
      </div>
    `, `<button class="btn btn-secondary" onclick="closeModal()">بستن</button>
       <button class="btn btn-primary" onclick="window.print()">چاپ</button>`);
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.cancelOrderConfirm = async function(id) {
  if (!confirm('آیا از لغو این سفارش مطمئن هستید؟ موجودی بازگردانده می‌شود.')) return;
  try {
    await api.cancelOrder(id);
    toast('سفارش لغو شد', 'success');
    navigate('orders');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showTransactionModal = function(type) {
  openModal(type === 'income' ? 'ثبت درآمد' : 'ثبت هزینه', `
    <form id="tx-form">
      <input type="hidden" name="type" value="${type}">
      <div class="form-group">
        <label>مبلغ <span class="required">*</span></label>
        <input type="number" name="amount" class="form-control" required min="1">
      </div>
      <div class="form-group">
        <label>توضیحات</label>
        <input type="text" name="description" class="form-control">
      </div>
      <div class="form-group">
        <label>روش پرداخت</label>
        <select name="paymentMethod" class="form-control">
          <option value="cash">نقدی</option>
          <option value="card">کارت</option>
          <option value="transfer">انتقال</option>
        </select>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveTransaction()">ذخیره</button>
  `);
};

window.saveTransaction = async function() {
  const form = document.getElementById('tx-form');
  const data = {
    type: form.type.value,
    amount: parseFloat(form.amount.value),
    description: form.description.value.trim() || null,
    paymentMethod: form.paymentMethod.value
  };
  try {
    await api.createTransaction(data);
    toast('تراکنش ثبت شد', 'success');
    closeModal();
    navigate('finance');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.deleteTransaction = async function(id) {
  if (!confirm('حذف این تراکنش؟')) return;
  try {
    await api.deleteTransaction(id);
    toast('حذف شد', 'success');
    navigate('finance');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showTaskModal = function() {
  openModal('وظیفه جدید', `
    <form id="task-form">
      <div class="form-group">
        <label>عنوان <span class="required">*</span></label>
        <input type="text" name="title" class="form-control" required>
      </div>
      <div class="form-group">
        <label>توضیحات</label>
        <textarea name="description" class="form-control"></textarea>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>اولویت</label>
          <select name="priority" class="form-control">
            <option value="low">کم</option>
            <option value="medium" selected>متوسط</option>
            <option value="high">بالا</option>
            <option value="urgent">فوری</option>
          </select>
        </div>
        <div class="form-group">
          <label>سررسید</label>
          <input type="date" name="dueDate" class="form-control">
        </div>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveTask()">ذخیره</button>
  `);
};

window.saveTask = async function() {
  const form = document.getElementById('task-form');
  try {
    await api.createTask({
      title: form.title.value.trim(),
      description: form.description.value.trim() || null,
      priority: form.priority.value,
      dueDate: form.dueDate.value || null
    });
    toast('وظیفه ثبت شد', 'success');
    closeModal();
    navigate('tasks');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.completeTask = async function(id) {
  try {
    await api.updateTask(id, { status: 'done' });
    toast('وظیفه انجام شد', 'success');
    navigate('tasks');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.deleteTask = async function(id) {
  if (!confirm('حذف وظیفه؟')) return;
  try {
    await api.deleteTask(id);
    toast('حذف شد', 'success');
    navigate('tasks');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showEventModal = function() {
  openModal('رویداد جدید', `
    <form id="event-form">
      <div class="form-group">
        <label>عنوان <span class="required">*</span></label>
        <input type="text" name="title" class="form-control" required>
      </div>
      <div class="form-group">
        <label>تاریخ و ساعت شروع <span class="required">*</span></label>
        <input type="datetime-local" name="startAt" class="form-control" required>
      </div>
      <div class="form-group">
        <label>توضیحات</label>
        <textarea name="description" class="form-control"></textarea>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveEvent()">ذخیره</button>
  `);
};

window.saveEvent = async function() {
  const form = document.getElementById('event-form');
  try {
    await api.createEvent({
      title: form.title.value.trim(),
      startAt: new Date(form.startAt.value).toISOString(),
      description: form.description.value.trim() || null
    });
    toast('رویداد ثبت شد', 'success');
    closeModal();
    navigate('calendar');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.deleteEvent = async function(id) {
  if (!confirm('حذف رویداد؟')) return;
  try {
    await api.deleteEvent(id);
    toast('حذف شد', 'success');
    navigate('calendar');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showAdjustStockModal = async function() {
  let products = [];
  try {
    const res = await api.getProducts({ limit: 100 });
    products = (res.data?.items || []).filter(p => !p.isService);
  } catch {}

  openModal('تنظیم موجودی', `
    <form id="stock-form">
      <div class="form-group">
        <label>محصول</label>
        <select name="productId" class="form-control" required>
          ${products.map(p => `<option value="${p.id}">${escapeHtml(p.name)} (موجودی: ${p.stockQuantity})</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label>نوع</label>
        <select name="type" class="form-control">
          <option value="in">ورود به انبار</option>
          <option value="out">خروج از انبار</option>
          <option value="adjustment">تنظیم مطلق</option>
        </select>
      </div>
      <div class="form-group">
        <label>مقدار</label>
        <input type="number" name="quantity" class="form-control" required min="0">
      </div>
      <div class="form-group">
        <label>یادداشت</label>
        <input type="text" name="notes" class="form-control">
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="saveStockAdjust()">ذخیره</button>
  `);
};

window.saveStockAdjust = async function() {
  const form = document.getElementById('stock-form');
  try {
    await api.adjustStock({
      productId: parseInt(form.productId.value),
      type: form.type.value,
      quantity: parseFloat(form.quantity.value),
      notes: form.notes.value.trim() || null
    });
    toast('موجودی به‌روزرسانی شد', 'success');
    closeModal();
    navigate('inventory');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.showChangePasswordModal = function() {
  openModal('تغییر رمز عبور', `
    <form id="password-form">
      <div class="form-group">
        <label>رمز فعلی</label>
        <input type="password" name="currentPassword" class="form-control" required>
      </div>
      <div class="form-group">
        <label>رمز جدید</label>
        <input type="password" name="newPassword" class="form-control" required minlength="6">
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">انصراف</button>
    <button class="btn btn-primary" onclick="savePassword()">تغییر رمز</button>
  `);
};

window.savePassword = async function() {
  const form = document.getElementById('password-form');
  try {
    await api.changePassword({
      currentPassword: form.currentPassword.value,
      newPassword: form.newPassword.value
    });
    toast('رمز عبور تغییر کرد', 'success');
    closeModal();
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.saveProfile = async function(e) {
  e.preventDefault();
  const form = e.target;
  try {
    await api.updateProfile({
      firstName: form.firstName.value.trim(),
      lastName: form.lastName.value.trim(),
      email: form.email.value.trim() || null,
      businessName: form.businessName.value.trim() || null
    });
    await loadUser();
    toast('پروفایل ذخیره شد', 'success');
    navigate('settings');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.exportBackup = async function() {
  try {
    const res = await api.exportData();
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-admin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('فایل پشتیبان دانلود شد', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
};

window.markRead = async function(id) {
  try {
    await api.markNotificationRead(id);
    navigate('notifications');
  } catch {}
};

window.markAllRead = async function() {
  try {
    await api.markAllNotificationsRead();
    toast('همه اعلان‌ها خوانده شدند', 'success');
    navigate('notifications');
  } catch {}
};

window.deleteNotif = async function(id) {
  try {
    await api.deleteNotification(id);
    navigate('notifications');
  } catch {}
};

// ===================== NAVIGATION =====================
const pages = {
  dashboard: renderDashboard,
  customers: renderCustomers,
  products: renderProducts,
  orders: renderOrders,
  finance: renderFinance,
  inventory: renderInventory,
  tasks: renderTasks,
  calendar: renderCalendar,
  reports: renderReports,
  notifications: renderNotifications,
  settings: renderSettings
};

async function navigate(page) {
  // Close dropdowns and sidebar on mobile
  document.getElementById('user-dropdown')?.classList.remove('show');
  state.sidebarOpen = false;

  if (page === 'login' || page === 'register') {
    state.currentPage = page;
    document.getElementById('app').innerHTML = renderAuthPage(page);
    window.location.hash = `#/${page}`;
    return;
  }

  if (!isAuthenticated()) {
    navigate('login');
    return;
  }

  state.currentPage = page;
  window.location.hash = `#/${page}`;

  // Show loading
  const app = document.getElementById('app');
  app.innerHTML = renderLayout('<div class="loading-overlay"><div class="spinner spinner-lg"></div></div>');

  try {
    const renderer = pages[page] || pages.dashboard;
    const content = await renderer();
    const pageEl = document.getElementById('page-content');
    if (pageEl) {
      pageEl.innerHTML = content;
    } else {
      app.innerHTML = renderLayout(content);
    }
  } catch (err) {
    console.error(err);
    const pageEl = document.getElementById('page-content');
    if (pageEl) {
      pageEl.innerHTML = `<div class="empty-state"><h3>خطا در بارگذاری</h3><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  // Update notification badge
  updateNotifBadge();
}

async function updateNotifBadge() {
  try {
    const res = await api.getNotifications();
    const unread = (res.data || []).filter(n => !n.isRead).length;
    const badge = document.getElementById('notif-badge');
    if (badge) {
      badge.style.display = unread > 0 ? 'block' : 'none';
    }
  } catch {}
}

// ===================== UI HELPERS =====================
window.toggleSidebar = function() {
  if (window.innerWidth <= 1024) {
    state.sidebarOpen = !state.sidebarOpen;
    document.getElementById('sidebar')?.classList.toggle('open', state.sidebarOpen);
    document.getElementById('sidebar-overlay')?.classList.toggle('show', state.sidebarOpen);
  } else {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem('sa_sidebar', state.sidebarCollapsed ? 'collapsed' : 'expanded');
    document.getElementById('sidebar')?.classList.toggle('collapsed', state.sidebarCollapsed);
  }
};

window.toggleTheme = function() {
  const next = state.theme === 'dark' ? 'light' : state.theme === 'light' ? 'system' : 'dark';
  applyTheme(next);
  // Re-render header icon
  const btn = document.querySelector('.header-btn');
  // Just navigate to refresh
};

window.changeTheme = function(theme) {
  applyTheme(theme);
  api.updatePreferences({ theme }).catch(() => {});
};

window.changeDensity = function(density) {
  document.documentElement.setAttribute('data-density', density);
  api.updatePreferences({ density }).catch(() => {});
};

window.toggleUserMenu = function() {
  document.getElementById('user-dropdown')?.classList.toggle('show');
};

window.closeModal = closeModal;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.handleLogout = handleLogout;
window.navigate = navigate;

const handleSearchDebounced = debounce(async (q) => {
  const resultsEl = document.getElementById('search-results');
  if (!resultsEl) return;
  if (q.length < 2) { resultsEl.classList.remove('show'); return; }

  try {
    const res = await api.search(q);
    const data = res.data;
    let html = '';
    if (data.customers?.length) {
      html += `<div class="search-group"><div class="search-group-title">مشتریان</div>`;
      data.customers.forEach(c => {
        html += `<div class="search-result-item" onclick="navigate('customers')">${escapeHtml(c.first_name)} ${escapeHtml(c.last_name || '')}</div>`;
      });
      html += `</div>`;
    }
    if (data.products?.length) {
      html += `<div class="search-group"><div class="search-group-title">محصولات</div>`;
      data.products.forEach(p => {
        html += `<div class="search-result-item" onclick="navigate('products')">${escapeHtml(p.name)}</div>`;
      });
      html += `</div>`;
    }
    if (data.orders?.length) {
      html += `<div class="search-group"><div class="search-group-title">سفارش‌ها</div>`;
      data.orders.forEach(o => {
        html += `<div class="search-result-item" onclick="navigate('orders')">${escapeHtml(o.order_number)}</div>`;
      });
      html += `</div>`;
    }
    if (!html) html = '<div class="search-group"><div class="text-muted" style="padding:12px">نتیجه‌ای یافت نشد</div></div>';
    resultsEl.innerHTML = html;
    resultsEl.classList.add('show');
  } catch {
    resultsEl.classList.remove('show');
  }
}, 300);

window.handleSearch = function(e) {
  handleSearchDebounced(e.target.value.trim());
};

// ===================== INIT =====================
async function init() {
  // Apply theme
  applyTheme(state.theme);

  // Listen for system theme changes
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.theme === 'system') applyTheme('system');
  });

  // Offline detection
  window.addEventListener('online', () => {
    document.getElementById('offline-banner')?.classList.remove('show');
  });
  window.addEventListener('offline', () => {
    document.getElementById('offline-banner')?.classList.add('show');
  });

  // Close dropdowns on outside click
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.dropdown')) {
      document.querySelectorAll('.dropdown-menu.show').forEach(el => el.classList.remove('show'));
    }
    if (!e.target.closest('.header-search')) {
      document.getElementById('search-results')?.classList.remove('show');
    }
  });

  // Close modal on overlay click
  document.getElementById('modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  // Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  // Hash routing
  window.addEventListener('hashchange', () => {
    const page = window.location.hash.replace('#/', '') || 'dashboard';
    if (page !== state.currentPage) navigate(page);
  });

  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  }

  // Initial route
  if (isAuthenticated()) {
    await loadUser();
    const page = window.location.hash.replace('#/', '') || 'dashboard';
    navigate(page === 'login' || page === 'register' ? 'dashboard' : page);
  } else {
    navigate('login');
  }
}

// Start
document.addEventListener('DOMContentLoaded', init);
