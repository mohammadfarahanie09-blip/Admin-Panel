# Smart Admin - پنل مدیریت حرفه‌ای

پنل مدیریت جامع، مدرن و کامل برای کسب‌وکارها، فروشگاه‌ها و شرکت‌ها.

**نسخه:** ۱.۰.۰  
**زبان رابط:** فارسی (RTL)  
**زیرساخت:** Cloudflare Workers + D1 + R2 + KV  
**نوع:** Progressive Web App (PWA)

---

## امکانات

- داشبورد آماری با نمودارهای تعاملی
- مدیریت مشتریان
- مدیریت محصولات و خدمات + موجودی انبار
- ثبت فروش و سفارش‌ها + فاکتور
- مدیریت مالی (درآمد و هزینه)
- مدیریت وظایف و تقویم
- سیستم اعلان‌ها
- احراز هویت امن (JWT + PBKDF2)
- تم روشن / تاریک / خودکار
- قابلیت نصب روی موبایل (PWA)
- پشتیبانی کامل RTL و فارسی
- طراحی Responsive برای موبایل، تبلت و دسکتاپ

---

## پیش‌نیازها

1. حساب [Cloudflare](https://dash.cloudflare.com)
2. [Node.js](https://nodejs.org) نسخه ۱۸ یا بالاتر
3. [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)
4. حساب [GitHub](https://github.com) (اختیاری ولی توصیه‌شده)

```bash
npm install -g wrangler
wrangler login
```

---

## راه‌اندازی گام‌به‌گام

### مرحله ۱: کلون یا آپلود پروژه

```bash
# اگر از GitHub استفاده می‌کنید:
git clone https://github.com/YOUR_USERNAME/smart-admin.git
cd smart-admin

# یا فایل‌ها را مستقیماً آپلود کنید
```

### مرحله ۲: نصب وابستگی‌ها

```bash
npm install
```

### مرحله ۳: ساخت دیتابیس D1

```bash
wrangler d1 create smart-admin-db
```

خروجی چیزی شبیه این خواهد بود:

```
✅ Successfully created DB 'smart-admin-db'

[[d1_databases]]
binding = "DB"
database_name = "smart-admin-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

**database_id** را کپی کنید و در فایل `wrangler.jsonc` جایگزین `YOUR_D1_DATABASE_ID_HERE` کنید.

### مرحله ۴: ساخت KV Namespace

```bash
wrangler kv namespace create SMART_ADMIN_KV
```

**id** را در `wrangler.jsonc` جایگزین `YOUR_KV_NAMESPACE_ID_HERE` کنید.

### مرحله ۵: ساخت R2 Bucket

```bash
wrangler r2 bucket create smart-admin-files
```

### مرحله ۶: تنظیم Secret (JWT)

```bash
wrangler secret put JWT_SECRET
```

یک رشته تصادفی و قوی وارد کنید (مثلاً خروجی `openssl rand -hex 32`).

### مرحله ۷: اجرای Migration دیتابیس

**محلی (تست):**
```bash
wrangler d1 migrations apply smart-admin-db --local
```

**سرور واقعی (Production):**
```bash
wrangler d1 migrations apply smart-admin-db --remote
```

### مرحله ۸: اجرای محلی برای تست

```bash
npm run dev
# یا
wrangler dev
```

آدرس `http://localhost:8787` را در مرورگر باز کنید.

### مرحله ۹: استقرار (Deploy)

```bash
npm run deploy
# یا
wrangler deploy
```

پس از استقرار، آدرس Worker شما نمایش داده می‌شود:
`https://smart-admin.YOUR_SUBDOMAIN.workers.dev`

---

## اتصال GitHub به Cloudflare (توصیه‌شده)

1. پروژه را در GitHub آپلود کنید
2. به [Cloudflare Dashboard](https://dash.cloudflare.com) بروید
3. Workers & Pages → Create → Connect to Git
4. ریپازیتوری را انتخاب کنید
5. تنظیمات:
   - Framework preset: None
   - Build command: (خالی بگذارید)
   - Deploy command: `npx wrangler deploy`
6. متغیرهای محیطی و Bindingها را تنظیم کنید:
   - D1 Database
   - KV Namespace
   - R2 Bucket
   - Secret: `JWT_SECRET`

---

## ساختار پروژه

```
smart-admin/
├── migrations/
│   └── 0001_init.sql          # اسکیما دیتابیس
├── public/
│   ├── css/app.css            # استایل‌ها
│   ├── js/
│   │   ├── api.js             # کلاینت API
│   │   ├── app.js             # اپلیکیشن اصلی
│   │   └── utils.js           # توابع کمکی
│   ├── icons/                 # آیکون‌های PWA
│   ├── index.html
│   ├── manifest.json
│   └── service-worker.js
├── src/
│   ├── api/                   # API endpoints
│   │   ├── auth.js
│   │   ├── customers.js
│   │   ├── dashboard.js
│   │   ├── finance.js
│   │   ├── orders.js
│   │   ├── products.js
│   │   └── misc.js
│   ├── middleware/
│   │   └── auth.js
│   ├── utils/
│   │   ├── crypto.js
│   │   └── response.js
│   └── index.js               # نقطه ورود Worker
├── package.json
├── wrangler.jsonc
└── README.md
```

---

## متغیرهای محیطی

| نام | نوع | توضیح |
|-----|-----|-------|
| `JWT_SECRET` | Secret | کلید امضای JWT (الزامی) |
| `APP_NAME` | Var | نام برنامه |
| `APP_VERSION` | Var | نسخه |
| `JWT_EXPIRES_IN` | Var | مدت اعتبار توکن (پیش‌فرض: 7d) |
| `MAX_LOGIN_ATTEMPTS` | Var | حداکثر تلاش ورود |
| `LOCKOUT_DURATION` | Var | مدت قفل (دقیقه) |

---

## امنیت

- رمزهای عبور با PBKDF2 (100,000 iteration) هش می‌شوند
- نشست‌ها با JWT + ذخیره hash در دیتابیس مدیریت می‌شوند
- Rate limiting برای ورود
- کنترل دسترسی سمت سرور
- CORS و هدرهای امنیتی
- عدم ذخیره Secret در Frontend

---

## PWA و نصب روی موبایل

### Android (Chrome)
1. سایت را باز کنید
2. منوی مرورگر → «Add to Home screen» یا «نصب برنامه»

### iPhone / iPad (Safari)
1. سایت را در Safari باز کنید
2. دکمه Share → «Add to Home Screen»

---

## عیب‌یابی

**خطای D1 database not found:**  
مطمئن شوید `database_id` در `wrangler.jsonc` صحیح است و migration اجرا شده.

**خطای 401 مداوم:**  
`JWT_SECRET` را بررسی کنید. اگر تغییر کرده، کاربران باید دوباره وارد شوند.

**استایل‌ها لود نمی‌شوند:**  
مسیر فایل‌های `public/` و تنظیمات `assets` در `wrangler.jsonc` را بررسی کنید.

**Migration خطا می‌دهد:**  
از `--local` برای تست استفاده کنید. جداول از قبل وجود نداشته باشند.

---

## لایسنس

MIT License - آزاد برای استفاده تجاری و شخصی.

---

**ساخته‌شده با دقت برای کسب‌وکارهای ایرانی**
