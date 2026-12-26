import { Router } from "express";
import rateLimit from "express-rate-limit";
import { Collections } from "../config/database.js";
import { validateBody } from "../middleware/validate.js";
import { generateCateringAssistantReply } from "../services/ai.service.js";
import { asyncHandler, sendSuccess } from "../utils/errors.js";
import { aiChatSchema, contactSchema, newsletterSchema } from "../validators/index.js";

const router = Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many AI assistant messages. Please wait a minute before trying again.",
    },
  },
});

const publicFormLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many submissions. Please try again later.",
    },
  },
});

// Newsletter subscription
router.post(
  "/newsletter",
  publicFormLimiter,
  validateBody(newsletterSchema),
  asyncHandler(async (req, res) => {
    const email = req.body.email.toLowerCase();
    await Collections.newsletterSubscribers().updateOne(
      { email },
      { $setOnInsert: { email, subscribedAt: new Date() } },
      { upsert: true }
    );
    sendSuccess(res, { message: "Thank you for subscribing to CaterPro updates." }, 201);
  })
);

// Contact form submission
router.post(
  "/contact",
  publicFormLimiter,
  validateBody(contactSchema),
  asyncHandler(async (req, res) => {
    await Collections.contactMessages().insertOne({
      ...req.body,
      createdAt: new Date(),
      status: "new",
    });
    sendSuccess(
      res,
      { message: "Your message has been received. Our team will respond shortly." },
      201
    );
  })
);

// AI CaterPro Assistant (grounded strictly in real published MongoDB packages)
router.post(
  "/ai/chat",
  aiLimiter,
  validateBody(aiChatSchema),
  asyncHandler(async (req, res) => {
    const result = await generateCateringAssistantReply(req.body.message, req.body.history);
    sendSuccess(res, result);
  })
);

export default router;
