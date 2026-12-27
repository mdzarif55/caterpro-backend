<div align="center">

# CaterPro — Backend API

**Production REST API for the CaterPro Catering Marketplace**

Built with Node.js, Express, TypeScript, and MongoDB — featuring native cryptographic BetterAuth JWT verification (`node:crypto` EdDSA/Ed25519), strict server-side RBAC, official SSLCommerz Pay-After-Service verification, MongoDB analytics aggregations, and a database-grounded Google Gemini AI Assistant.

[![Live API](https://img.shields.io/badge/Live%20API-caterpro--backend.vercel.app-173D32?style=for-the-badge&logo=vercel&logoColor=white)](https://caterpro-backend.vercel.app)
[![Health Check](https://img.shields.io/badge/Health-api%2Fhealth-21865A?style=for-the-badge)](https://caterpro-backend.vercel.app/api/health)
[![Frontend App](https://img.shields.io/badge/Frontend-caterpro--pied.vercel.app-C6A46C?style=for-the-badge&logo=nextdotjs&logoColor=102B24)](https://caterpro-pied.vercel.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

</div>

---

## Live Links & Repositories

| Resource | URL |
| --- | --- |
| **Live Backend API** | [https://caterpro-backend.vercel.app](https://caterpro-backend.vercel.app) |
| **Health Check Endpoint** | [https://caterpro-backend.vercel.app/api/health](https://caterpro-backend.vercel.app/api/health) |
| **Live Frontend App** | [https://caterpro-pied.vercel.app](https://caterpro-pied.vercel.app) |
| **Backend Repository** | [github.com/mdzarif55/caterpro-backend](https://github.com/mdzarif55/caterpro-backend) |
| **Frontend Repository** | [github.com/mdzarif55/caterpro-frontend](https://github.com/mdzarif55/caterpro-frontend) |

---

## Architecture & Highlights

- **Native Cryptographic JWT Verification:** Verifies BetterAuth `EdDSA / Ed25519` JWTs using Node.js built-in **`node:crypto`** + remote JWKS with automatic key-rotation refresh, validating signature, `exp`, `nbf`, `iss`, and `aud` — zero ESM/CJS bundling issues on serverless runtimes.
- **Authoritative MongoDB RBAC:** Every protected request resolves the user's current `role` and `accountStatus` directly from MongoDB (never trusting frontend claims).
- **Server-Authoritative Booking Logic:** Calculates totals strictly on the backend (`pricePerPerson × guestCount`), validates minimum guest requirements, locks immutable `packageSnapshot` records, and enforces strict state transitions.
- **Secure SSLCommerz Integration:** Official REST API integration for **BDT** checkout with server-side validation (`validationserverAPI.php`), IPN handling, amount/currency/transaction matching, and atomic idempotent updates.
- **Grounded Gemini AI Concierge:** Loads live published packages from MongoDB before every request, applies rate limiting and anti-prompt-injection guardrails, and returns verified package links.
- **Enterprise Hardening:** Helmet headers, strict CORS whitelist, API & AI rate limiting, Zod validation, NoSQL operator & prototype-pollution sanitization, and centralized error handling.

---

## Technology Stack

- **Runtime & Framework:** Node.js 22 + Express.js + TypeScript
- **Database:** MongoDB Native Driver (`mongodb`) with indexes & aggregation pipelines
- **Authentication:** BetterAuth JWKS + native `node:crypto` Ed25519 verification
- **Payments:** SSLCommerz REST API (Sandbox & Live modes, BDT currency)
- **AI:** Google Gemini API (`@google/genai`, `gemini-3.5-flash-lite`)
- **Validation & Security:** Zod, Helmet, CORS, `express-rate-limit`
- **Deployment:** Vercel Serverless (`api/index.js` + `vercel.json`)

---

## API Endpoint Reference

### System & Public
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Service status welcome payload |
| `GET` | `/api/health` | Public | Health & integration status check |
| `POST` | `/api/newsletter` | Public | Newsletter subscription (rate-limited) |
| `POST` | `/api/contact` | Public | Contact concierge submission (rate-limited) |
| `POST` | `/api/ai/chat` | Public | Gemini AI assistant grounded in live packages |

### Categories & Packages
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/categories` | Public | List active categories with package counts |
| `POST/PATCH/DELETE` | `/api/categories/:id?` | Admin | Category CRUD (protects categories in use) |
| `GET` | `/api/packages` | Public | Search, category filter, min/max price, sort & pagination |
| `GET` | `/api/packages/featured` | Public | Featured packages for homepage |
| `GET` | `/api/packages/:id` | Public | Single package details with partner info & reviews |
| `GET` | `/api/packages/manager/my-packages` | Manager | List authenticated manager's packages |
| `GET` | `/api/packages/admin/all` | Admin | List & filter all packages for moderation |
| `POST/PATCH/DELETE` | `/api/packages/:id?` | Manager / Admin | Create, update, or soft-archive package |

### Bookings & Events
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/bookings` | Customer | Create booking (server computes `price × guests`) |
| `GET` | `/api/bookings/my` | Customer | List customer's own bookings |
| `PATCH` | `/api/bookings/:id/cancel` | Customer | Cancel own `pending` booking request |
| `GET` | `/api/bookings/manager` | Manager | List manager's requests & active events |
| `PATCH` | `/api/bookings/:id/respond` | Manager | Accept (`confirmed`) or reject `pending` request |
| `PATCH` | `/api/bookings/:id/event-status` | Manager | Advance: `confirmed → preparation → in_progress → completed` |
| `GET` | `/api/bookings/admin` | Admin | Platform bookings with search & filters |
| `GET` | `/api/bookings/:id` | Owner / Admin | Detailed booking with snapshot, txns & review |

### Payments (SSLCommerz — Pay After Completion)
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/payments/init` | Customer | Initiate SSLCommerz checkout (`completed` & unpaid only) |
| `POST` | `/api/payments/success` | Gateway | Validates with SSLCommerz API before marking `paid` |
| `POST` | `/api/payments/fail` | Gateway | Handles failed payment callback |
| `POST` | `/api/payments/cancel` | Gateway | Handles cancelled payment callback |
| `POST` | `/api/payments/ipn` | Gateway | Server-to-server idempotent IPN verification |
| `GET` | `/api/payments/my` | Customer | Customer payment history |
| `GET` | `/api/payments/manager` | Manager | Manager verified transactions & revenue summary |
| `GET` | `/api/payments/admin` | Admin | All platform transactions |
| `GET` | `/api/payments/receipt/:transactionId` | Owner / Admin | Authorized transaction receipt |
| `POST` | `/api/payments/admin/:transactionId/refund` | Admin | Record verified refund reconciliation |

### Users, Analytics, Reviews & Notifications
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET/PATCH` | `/api/users/me` | Auth | Read or update own profile (`role` protected) |
| `GET/POST` | `/api/users/admin/managers` | Admin | List or authorize catering managers |
| `GET` | `/api/users/admin/customers` | Admin | Search customers & admins |
| `PATCH` | `/api/users/admin/:id` | Admin | Update user role or status (blocks self-lockout) |
| `GET` | `/api/analytics/customer` | Customer | Customer dashboard KPIs & upcoming event |
| `GET` | `/api/analytics/manager` | Manager | Manager revenue vs pending aggregations |
| `GET` | `/api/analytics/admin` | Admin | Platform KPIs & Recharts time-series data |
| `GET` | `/api/reviews/testimonials` | Public | Genuine high-rated reviews for homepage |
| `POST` | `/api/reviews` | Customer | Submit review (`completed` & `paid` bookings only) |
| `GET/PATCH` | `/api/notifications` | Auth | List notifications & mark as read |

---

## Database Collections

- `user`, `account`, `session`, `jwks` (BetterAuth + roles & business profiles)
- `categories` (unique `slug` index)
- `cateringPackages` (text search, category, manager, price & visibility indexes)
- `bookings` (immutable `packageSnapshot`, status history & ownership indexes)
- `transactions` (unique `transactionId`, verification state & gateway response metadata)
- `reviews` (unique `bookingId` — one verified review per completed & paid booking)
- `notifications`, `newsletterSubscribers`, `contactMessages`

---

## Local Setup

```bash
# 1. Clone repository
git clone https://github.com/mdzarif55/caterpro-backend.git
cd caterpro-backend

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env

# 4. Seed default categories & curated packages
npm run seed

# 5. Start development server
npm run dev
```

*(Optional demo records for dashboard chart previews: `npx tsx src/scripts/seed-demo.ts`)*

### Environment Variables (`.env`)

```env
NODE_ENV=production
PORT=5000
FRONTEND_URL=https://caterpro-pied.vercel.app

MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/caterpro?retryWrites=true&w=majority
MONGODB_DB_NAME=caterpro

BETTER_AUTH_URL=https://caterpro-pied.vercel.app
BETTER_AUTH_JWKS_URL=https://caterpro-pied.vercel.app/api/auth/jwks
BETTER_AUTH_ISSUER=https://caterpro-pied.vercel.app
BETTER_AUTH_AUDIENCE=https://caterpro-pied.vercel.app

SSLCOMMERZ_STORE_ID=<your-store-id>
SSLCOMMERZ_STORE_PASSWORD=<your-store-password>
SSLCOMMERZ_IS_LIVE=false
SSLCOMMERZ_SUCCESS_URL=https://caterpro-backend.vercel.app/api/payments/success
SSLCOMMERZ_FAIL_URL=https://caterpro-backend.vercel.app/api/payments/fail
SSLCOMMERZ_CANCEL_URL=https://caterpro-backend.vercel.app/api/payments/cancel
SSLCOMMERZ_IPN_URL=https://caterpro-backend.vercel.app/api/payments/ipn

GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-3.5-flash-lite
```

---

## Deployment (Vercel)

- `vercel.json` builds TypeScript (`npm run build` → `dist/`), includes `dist/**` in the serverless bundle, and routes all requests to `api/index.js`.
- Make sure **MongoDB Atlas → Network Access** allows **`0.0.0.0/0`** for Vercel serverless dynamic IPs.
- For live SSLCommerz payments, switch `SSLCOMMERZ_IS_LIVE=true` and replace sandbox credentials with live merchant credentials.

---

<div align="center">

Built with precision for **CaterPro** · [API Health](https://caterpro-backend.vercel.app/api/health) · [Live App](https://caterpro-pied.vercel.app)

</div>
