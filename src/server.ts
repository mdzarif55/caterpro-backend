import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { closeDatabase, connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler, sanitizeRequest } from "./middleware/errorHandler.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import bookingsRoutes from "./routes/bookings.routes.js";
import categoriesRoutes from "./routes/categories.routes.js";
import notificationsRoutes from "./routes/notifications.routes.js";
import packagesRoutes from "./routes/packages.routes.js";
import paymentsRoutes from "./routes/payments.routes.js";
import publicRoutes from "./routes/public.routes.js";
import reviewsRoutes from "./routes/reviews.routes.js";
import usersRoutes from "./routes/users.routes.js";

const app = express();

// Trust proxy for accurate rate limiting behind reverse proxies (Render, Railway, Vercel, Nginx)
app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// Strict CORS configuration allowing configured frontend & SSLCommerz callbacks
const allowedOrigins = new Set([
  env.FRONTEND_URL,
  "http://localhost:3000",
  "https://sandbox.sslcommerz.com",
  "https://securepay.sslcommerz.com",
]);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server requests (IPN, curl, health checks) and whitelisted origins
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// General API rate limiter
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please slow down.",
      },
    },
  })
);

// Body parsing (supports JSON + SSLCommerz form-urlencoded callbacks)
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Sanitize against NoSQL operator injection and prototype pollution
app.use(sanitizeRequest);

// Friendly root status route
app.get("/", (_req, res) => {
  res.json({
    success: true,
    service: "caterpro-backend",
    status: "ok",
    health: "/api/health",
    timestamp: new Date().toISOString(),
  });
});

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    service: "caterpro-backend",
    status: "ok",
    environment: env.NODE_ENV,
    integrations: {
      sslcommerzConfigured: env.isSslConfigured,
      sslcommerzMode: env.SSLCOMMERZ_IS_LIVE ? "live" : "sandbox",
      geminiConfigured: env.isGeminiConfigured,
    },
    timestamp: new Date().toISOString(),
  });
});

// Mount REST API routes
app.use("/api/categories", categoriesRoutes);
app.use("/api/packages", packagesRoutes);
app.use("/api/bookings", bookingsRoutes);
app.use("/api/payments", paymentsRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/reviews", reviewsRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api", publicRoutes);

// 404 & global error handlers
app.use(notFoundHandler);
app.use(errorHandler);

async function bootstrap() {
  try {
    await connectDatabase();
    if (!process.env.VERCEL) {
      const server = app.listen(env.PORT, () => {
        console.log(`CaterPro Backend running on http://localhost:${env.PORT}`);
        console.log(`CORS allowed frontend: ${env.FRONTEND_URL}`);
        console.log(
          `SSLCommerz: ${env.isSslConfigured ? (env.SSLCOMMERZ_IS_LIVE ? "LIVE" : "SANDBOX") : "NOT CONFIGURED"}`
        );
        console.log(`Gemini AI: ${env.isGeminiConfigured ? "CONFIGURED" : "NOT CONFIGURED"}`);
      });

      const shutdown = async () => {
        console.log("Shutting down gracefully...");
        server.close(async () => {
          await closeDatabase();
          process.exit(0);
        });
      };

      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    }
  } catch (err) {
    console.error("Failed to start CaterPro backend:", err);
    if (!process.env.VERCEL) {
      process.exit(1);
    }
  }
}

if (!process.env.VERCEL) {
  bootstrap();
}

export default app;
