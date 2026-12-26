import { Router } from "express";
import { ObjectId } from "mongodb";
import { Collections } from "../config/database.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { createNotification } from "../services/notification.service.js";
import { BookingStatus, VALID_BOOKING_TRANSITIONS } from "../types/index.js";
import {
  AppError,
  asyncHandler,
  generateBookingCode,
  sendSuccess,
  toObjectId,
} from "../utils/errors.js";
import { escapeRegex } from "../utils/sanitize.js";
import {
  createBookingSchema,
  managerBookingActionSchema,
  updateEventStatusSchema,
} from "../validators/index.js";

const router = Router();

// Customer: create a new fixed-price booking request
router.post(
  "/",
  requireAuth,
  requireRole("customer"),
  validateBody(createBookingSchema),
  asyncHandler(async (req, res) => {
    const packageId = toObjectId(req.body.packageId, "Package ID");
    const pkg = await Collections.packages().findOne({
      _id: packageId,
      isPublished: true,
      isArchived: { $ne: true },
    });

    if (!pkg) {
      throw new AppError("This catering package is currently unavailable", 404, "PACKAGE_UNAVAILABLE");
    }

    const guestCount = Number(req.body.guestCount);
    const minimumGuests = Number(pkg.minimumGuests);
    if (guestCount < minimumGuests) {
      throw new AppError(
        `This package requires at least ${minimumGuests} guests.`,
        400,
        "BELOW_MINIMUM_GUESTS"
      );
    }

    const [category, manager] = await Promise.all([
      Collections.categories().findOne({ _id: pkg.categoryId }),
      Collections.users().findOne({
        $or: [
          { id: String(pkg.managerId) },
          ...(ObjectId.isValid(String(pkg.managerId)) ? [{ _id: new ObjectId(String(pkg.managerId)) }] : []),
        ],
      }),
    ]);

    // Strict server-side calculation — never trust any frontend amount
    const pricePerPerson = Number(pkg.pricePerPerson);
    const totalAmount = Math.round(pricePerPerson * guestCount * 100) / 100;
    const now = new Date();

    const bookingDoc = {
      bookingCode: generateBookingCode(),
      customerId: req.user!.id,
      customerName: req.user!.name,
      customerEmail: req.user!.email,
      managerId: String(pkg.managerId),
      packageId,
      packageSnapshot: {
        name: String(pkg.name),
        description: String(pkg.description),
        image: String(pkg.image),
        categoryName: category ? String(category.name) : "Catering",
        pricePerPerson,
        minimumGuests,
        menuItems: Array.isArray(pkg.menuItems) ? pkg.menuItems : [],
        managerName: manager ? String(manager.name) : "Catering Partner",
        businessName: manager?.businessName ? String(manager.businessName) : undefined,
      },
      eventType: req.body.eventType,
      eventDate: new Date(req.body.eventDate),
      eventLocation: req.body.eventLocation,
      guestCount,
      specialInstructions: req.body.specialInstructions || "",
      pricePerPerson,
      totalAmount,
      bookingStatus: "pending" as BookingStatus,
      paymentStatus: "unpaid" as const,
      statusHistory: [
        {
          status: "pending" as BookingStatus,
          updatedAt: now,
          updatedBy: req.user!.id,
          note: "Booking request submitted by customer",
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const result = await Collections.bookings().insertOne(bookingDoc);

    await createNotification({
      userId: String(pkg.managerId),
      title: "New Booking Request",
      message: `${req.user!.name} requested "${pkg.name}" for ${guestCount} guests.`,
      type: "booking",
      link: "/dashboard/manager/bookings",
    });

    sendSuccess(res, { ...bookingDoc, _id: result.insertedId, id: String(result.insertedId) }, 201);
  })
);

// Customer: list own bookings
router.get(
  "/my",
  requireAuth,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const bookings = await Collections.bookings()
      .find({ customerId: req.user!.id })
      .sort({ createdAt: -1 })
      .toArray();

    sendSuccess(
      res,
      bookings.map((b) => ({ ...b, id: String(b._id) }))
    );
  })
);

// Manager: list own booking requests & events
router.get(
  "/manager",
  requireAuth,
  requireRole("manager"),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const filter: Record<string, unknown> = { managerId: req.user!.id };

    if (status === "events") {
      filter.bookingStatus = { $in: ["confirmed", "preparation", "in_progress", "completed"] };
    } else if (status && status !== "all") {
      filter.bookingStatus = status;
    }

    const bookings = await Collections.bookings()
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    sendSuccess(
      res,
      bookings.map((b) => ({ ...b, id: String(b._id) }))
    );
  })
);

// Admin: list all bookings with search and filters
router.get(
  "/admin",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const bookingStatus = typeof req.query.bookingStatus === "string" ? req.query.bookingStatus : "";
    const paymentStatus = typeof req.query.paymentStatus === "string" ? req.query.paymentStatus : "";
    const managerId = typeof req.query.managerId === "string" ? req.query.managerId : "";
    const eventDate = typeof req.query.eventDate === "string" ? req.query.eventDate : "";

    const filter: Record<string, unknown> = {};
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ customerName: rx }, { customerEmail: rx }, { bookingCode: rx }];
    }
    if (bookingStatus && bookingStatus !== "all") filter.bookingStatus = bookingStatus;
    if (paymentStatus && paymentStatus !== "all") filter.paymentStatus = paymentStatus;
    if (managerId && managerId !== "all") filter.managerId = managerId;
    if (eventDate && !Number.isNaN(Date.parse(eventDate))) {
      const start = new Date(eventDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(eventDate);
      end.setHours(23, 59, 59, 999);
      filter.eventDate = { $gte: start, $lte: end };
    }

    const bookings = await Collections.bookings()
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();

    sendSuccess(
      res,
      bookings.map((b) => ({ ...b, id: String(b._id) }))
    );
  })
);

// Single booking details (strict ownership / role check)
router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Booking ID");
    const booking = await Collections.bookings().findOne({ _id: id });
    if (!booking) {
      throw new AppError("Booking not found", 404, "NOT_FOUND");
    }

    const isOwner = booking.customerId === req.user!.id;
    const isManager = booking.managerId === req.user!.id;
    const isAdmin = req.user!.role === "admin";
    if (!isOwner && !isManager && !isAdmin) {
      throw new AppError("You do not have access to this booking", 403, "FORBIDDEN");
    }

    const [transactions, review] = await Promise.all([
      Collections.transactions()
        .find({ bookingId: id })
        .sort({ createdAt: -1 })
        .toArray(),
      Collections.reviews().findOne({ bookingId: id }),
    ]);

    sendSuccess(res, {
      ...booking,
      id: String(booking._id),
      transactions: transactions.map((t) => ({ ...t, id: String(t._id) })),
      review: review ? { ...review, id: String(review._id) } : null,
    });
  })
);

// Customer: cancel pending request only (atomic state check)
router.patch(
  "/:id/cancel",
  requireAuth,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Booking ID");
    const now = new Date();

    const updated = await Collections.bookings().findOneAndUpdate(
      { _id: id, customerId: req.user!.id, bookingStatus: "pending" },
      {
        $set: { bookingStatus: "cancelled", updatedAt: now },
        $push: {
          statusHistory: {
            status: "cancelled",
            updatedAt: now,
            updatedBy: req.user!.id,
            note: "Cancelled by customer while pending",
          },
        } as never,
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      throw new AppError(
        "Only your own pending booking requests can be cancelled",
        400,
        "CANNOT_CANCEL_BOOKING"
      );
    }

    await createNotification({
      userId: String(updated.managerId),
      title: "Booking Cancelled",
      message: `${req.user!.name} cancelled booking ${updated.bookingCode}.`,
      type: "booking",
      link: "/dashboard/manager/bookings",
    });

    sendSuccess(res, { ...updated, id: String(updated._id) });
  })
);

// Manager: accept or reject pending booking request (atomic state check)
router.patch(
  "/:id/respond",
  requireAuth,
  requireRole("manager"),
  validateBody(managerBookingActionSchema),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Booking ID");
    const nextStatus: BookingStatus = req.body.action === "accept" ? "confirmed" : "rejected";
    const now = new Date();

    const updated = await Collections.bookings().findOneAndUpdate(
      { _id: id, managerId: req.user!.id, bookingStatus: "pending" },
      {
        $set: { bookingStatus: nextStatus, updatedAt: now },
        $push: {
          statusHistory: {
            status: nextStatus,
            updatedAt: now,
            updatedBy: req.user!.id,
            note:
              req.body.note ||
              (nextStatus === "confirmed"
                ? "Accepted and confirmed by catering manager"
                : "Declined by catering manager"),
          },
        } as never,
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      throw new AppError(
        "This booking cannot be responded to (it may already be processed or belong to another manager).",
        400,
        "INVALID_BOOKING_STATE"
      );
    }

    await createNotification({
      userId: String(updated.customerId),
      title: nextStatus === "confirmed" ? "Booking Confirmed!" : "Booking Declined",
      message:
        nextStatus === "confirmed"
          ? `Your booking ${updated.bookingCode} has been confirmed. Track event progress in your dashboard.`
          : `Your booking ${updated.bookingCode} was declined by the catering manager.`,
      type: "booking",
      link: `/dashboard/customer/bookings/${String(updated._id)}`,
    });

    sendSuccess(res, { ...updated, id: String(updated._id) });
  })
);

// Manager: advance event progress along strict valid workflow transitions
router.patch(
  "/:id/event-status",
  requireAuth,
  requireRole("manager"),
  validateBody(updateEventStatusSchema),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Booking ID");
    const nextStatus = req.body.status as BookingStatus;

    const existing = await Collections.bookings().findOne({
      _id: id,
      managerId: req.user!.id,
    });
    if (!existing) {
      throw new AppError("Booking not found", 404, "NOT_FOUND");
    }

    const currentStatus = existing.bookingStatus as BookingStatus;
    const allowedNext = VALID_BOOKING_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new AppError(
        `Invalid status transition from "${currentStatus}" to "${nextStatus}".`,
        400,
        "INVALID_TRANSITION"
      );
    }

    const now = new Date();
    const updated = await Collections.bookings().findOneAndUpdate(
      { _id: id, managerId: req.user!.id, bookingStatus: currentStatus },
      {
        $set: { bookingStatus: nextStatus, updatedAt: now },
        $push: {
          statusHistory: {
            status: nextStatus,
            updatedAt: now,
            updatedBy: req.user!.id,
            note: req.body.note || `Event moved to ${nextStatus.replace("_", " ")}`,
          },
        } as never,
      },
      { returnDocument: "after" }
    );

    if (!updated) {
      throw new AppError("Booking state changed concurrently. Please refresh.", 409, "CONFLICT");
    }

    if (nextStatus === "completed") {
      await createNotification({
        userId: String(updated.customerId),
        title: "Event Completed — Payment Ready",
        message: `Your event (${updated.bookingCode}) is marked Completed. You can now securely pay BDT ${Number(updated.totalAmount).toLocaleString()} via SSLCommerz.`,
        type: "payment",
        link: `/dashboard/customer/bookings/${String(updated._id)}`,
      });
    } else {
      await createNotification({
        userId: String(updated.customerId),
        title: "Event Status Updated",
        message: `Your event (${updated.bookingCode}) is now "${nextStatus.replace("_", " ")}".`,
        type: "event",
        link: `/dashboard/customer/bookings/${String(updated._id)}`,
      });
    }

    sendSuccess(res, { ...updated, id: String(updated._id) });
  })
);

export default router;
