# CaterPro Backend API

Production REST API backend for **CaterPro**, a premium catering marketplace and service management platform.

## Tech Stack
- **Runtime**: Node.js + Express.js + TypeScript
- **Database**: MongoDB (native driver with indexes & aggregation pipelines)
- **Authentication**: Cryptographic BetterAuth JWT verification via JWKS (`jose`) + authoritative MongoDB RBAC lookup
- **Payments**: Official SSLCommerz REST API (BDT, sandbox & live modes, server-side validation, IPN, idempotency)
- **AI Assistant**: Google Gemini API (`@google/genai`) grounded strictly in live MongoDB published packages
- **Security**: Helmet, strict CORS, rate limiting, Zod validation, NoSQL operator sanitization

## Setup

```bash
npm install
cp .env.example .env
# Fill in MONGODB_URI, BETTER_AUTH_URL, SSLCommerz credentials, and GEMINI_API_KEY
npm run seed    # Seeds default catering categories
npm run dev     # Starts dev server on http://localhost:5000
```

## Build & Start

```bash
npm run build
npm start
```

## Key API Routes
- `GET /api/health` — Service & integration health check
- `GET /api/categories`, `POST/PATCH/DELETE /api/categories` (Admin)
- `GET /api/packages` — Search, category filter, min/max price, sort, pagination
- `GET /api/packages/featured`, `GET /api/packages/:id`
- `POST/PATCH/DELETE /api/packages` (Manager/Admin, soft-archive preserves bookings)
- `POST /api/bookings` (Customer — strict server-side `pricePerPerson × guestCount`)
- `PATCH /api/bookings/:id/cancel` (Customer — Pending only)
- `PATCH /api/bookings/:id/respond` (Manager — Accept/Reject)
- `PATCH /api/bookings/:id/event-status` (Manager — Confirmed → Preparation → In Progress → Completed)
- `POST /api/payments/init` (Customer — Completed & Unpaid only)
- `POST /api/payments/success`, `/fail`, `/cancel`, `/ipn` (SSLCommerz server-side verification)
- `POST /api/payments/admin/:transactionId/refund` (Admin-controlled refund reconciliation)
- `GET /api/analytics/customer`, `/manager`, `/admin` (MongoDB aggregation)
- `POST /api/ai/chat` (Rate-limited Gemini assistant grounded in live packages)
- `GET /api/reviews/testimonials`, `POST /api/reviews` (Completed & Paid bookings only)
- `GET /api/notifications`, `PATCH /api/notifications/read-all`

## SSLCommerz Sandbox Configuration
Set `SSLCOMMERZ_IS_LIVE=false`, configure `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD`, and point callback/IPN URLs to your publicly reachable HTTPS backend URL in production.
