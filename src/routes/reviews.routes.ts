import { Router } from "express";
import { Collections } from "../config/database.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { AppError, asyncHandler, sendSuccess, toObjectId } from "../utils/errors.js";
import { createReviewSchema } from "../validators/index.js";

const router = Router();

// Public: genuine customer testimonials (empty array if no real reviews exist yet)
router.get(
  "/testimonials",
  asyncHandler(async (_req, res) => {
    const reviews = await Collections.reviews()
      .find({ rating: { $gte: 4 } })
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray();

    sendSuccess(
      res,
      reviews.map((r) => ({ ...r, id: String(r._id) }))
    );
  })
);

// Customer: submit review ONLY for a completed AND paid booking
router.post(
  "/",
  requireAuth,
  requireRole("customer"),
  validateBody(createReviewSchema),
  asyncHandler(async (req, res) => {
    const bookingId = toObjectId(req.body.bookingId, "Booking ID");
    const booking = await Collections.bookings().findOne({ _id: bookingId });

    if (!booking) {
      throw new AppError("Booking not found", 404, "NOT_FOUND");
    }
    if (booking.customerId !== req.user!.id) {
      throw new AppError("You can only review your own bookings", 403, "FORBIDDEN");
    }
    if (booking.bookingStatus !== "completed" || booking.paymentStatus !== "paid") {
      throw new AppError(
        "Reviews can only be submitted for completed and paid bookings.",
        400,
        "REVIEW_NOT_ELIGIBLE"
      );
    }

    const existing = await Collections.reviews().findOne({ bookingId });
    if (existing) {
      throw new AppError("You have already reviewed this booking.", 409, "DUPLICATE_REVIEW");
    }

    const reviewDoc = {
      customerId: req.user!.id,
      customerName: req.user!.name,
      customerImage: req.user!.image,
      managerId: String(booking.managerId),
      packageId: booking.packageId,
      packageName: String(booking.packageSnapshot?.name || "Catering Package"),
      bookingId,
      rating: req.body.rating,
      comment: req.body.comment,
      createdAt: new Date(),
    };

    const result = await Collections.reviews().insertOne(reviewDoc);
    sendSuccess(res, { ...reviewDoc, _id: result.insertedId, id: String(result.insertedId) }, 201);
  })
);

export default router;
