import { Router } from "express";
import { Collections } from "../config/database.js";
import { env } from "../config/env.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { createNotification } from "../services/notification.service.js";
import {
  initiateSSLCommerzPayment,
  validateSSLCommerzTransaction,
} from "../services/sslcommerz.service.js";
import {
  AppError,
  asyncHandler,
  generateTransactionId,
  sendSuccess,
  toObjectId,
} from "../utils/errors.js";
import { adminRefundSchema, initPaymentSchema } from "../validators/index.js";

const router = Router();

/**
 * Shared server-side verification & idempotent completion helper.
 * Used by BOTH /success callback and /ipn endpoint.
 */
async function verifyAndFinalizeTransaction(params: {
  tranId?: string;
  valId?: string;
}): Promise<{ ok: boolean; status: string; transactionId?: string }> {
  const tranId = String(params.tranId || "").trim();
  const valId = String(params.valId || "").trim();

  if (!tranId || !valId) {
    return { ok: false, status: "missing_params", transactionId: tranId };
  }

  const txn = await Collections.transactions().findOne({ transactionId: tranId });
  if (!txn) {
    return { ok: false, status: "transaction_not_found", transactionId: tranId };
  }

  // Idempotency: if already verified and paid, succeed safely without double-processing
  if (txn.status === "paid" && txn.verificationStatus === "verified") {
    return { ok: true, status: "already_paid", transactionId: tranId };
  }

  // Call SSLCommerz official validation server API
  const validation = await validateSSLCommerzTransaction(valId);

  const isValidStatus =
    validation.status === "VALID" || validation.status === "VALIDATED";
  const tranMatches = validation.tran_id === txn.transactionId;
  const currency = (validation.currency_type || validation.currency || "").toUpperCase();
  const currencyMatches = currency === "BDT";
  const paidAmount = Number(validation.currency_amount || validation.amount || 0);
  const expectedAmount = Number(txn.amount);
  const amountMatches = Math.abs(paidAmount - expectedAmount) <= 0.01;

  if (!isValidStatus || !tranMatches || !currencyMatches || !amountMatches) {
    await Collections.transactions().updateOne(
      { _id: txn._id, status: "pending" },
      {
        $set: {
          status: "failed",
          verificationStatus: "failed",
          gatewayResponse: {
            validationStatus: validation.status,
            tranMatches,
            currencyMatches,
            amountMatches,
            paidAmount,
            expectedAmount,
          },
          updatedAt: new Date(),
        },
      }
    );
    return { ok: false, status: "validation_failed", transactionId: tranId };
  }

  const booking = await Collections.bookings().findOne({ _id: txn.bookingId });
  if (!booking || booking.paymentStatus === "paid") {
    return { ok: true, status: "already_paid", transactionId: tranId };
  }

  const now = new Date();

  // Atomic update on transaction: only pending -> paid
  const txnUpdate = await Collections.transactions().findOneAndUpdate(
    { _id: txn._id, status: { $in: ["pending", "failed"] } },
    {
      $set: {
        status: "paid",
        verificationStatus: "verified",
        valId: validation.val_id,
        bankTranId: validation.bank_tran_id,
        paymentMethod: validation.card_brand || validation.card_type || "SSLCommerz",
        gatewayResponse: {
          status: validation.status,
          cardType: validation.card_type,
          cardBrand: validation.card_brand,
          cardIssuer: validation.card_issuer,
          tranDate: validation.tran_date,
          riskLevel: validation.risk_level,
        },
        verifiedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!txnUpdate) {
    return { ok: true, status: "already_paid", transactionId: tranId };
  }

  // Atomic update on booking: prevent duplicate paid status
  await Collections.bookings().updateOne(
    { _id: txn.bookingId, paymentStatus: { $ne: "paid" } },
    {
      $set: {
        paymentStatus: "paid",
        paidTransactionId: txn.transactionId,
        updatedAt: now,
      },
    }
  );

  // Notify customer and manager
  await Promise.all([
    createNotification({
      userId: String(txn.customerId),
      title: "Payment Successful",
      message: `Your payment of BDT ${expectedAmount.toLocaleString()} for booking ${txn.bookingCode} is verified.`,
      type: "payment",
      link: `/dashboard/customer/bookings/${String(txn.bookingId)}`,
    }),
    createNotification({
      userId: String(txn.managerId),
      title: "Payment Received",
      message: `Payment of BDT ${expectedAmount.toLocaleString()} received for booking ${txn.bookingCode}.`,
      type: "payment",
      link: "/dashboard/manager/payments",
    }),
  ]);

  return { ok: true, status: "paid", transactionId: tranId };
}

// Customer: initiate SSLCommerz payment for a COMPLETED & UNPAID booking ONLY
router.post(
  "/init",
  requireAuth,
  requireRole("customer"),
  validateBody(initPaymentSchema),
  asyncHandler(async (req, res) => {
    const bookingId = toObjectId(req.body.bookingId, "Booking ID");
    const booking = await Collections.bookings().findOne({ _id: bookingId });

    if (!booking) {
      throw new AppError("Booking not found", 404, "NOT_FOUND");
    }

    if (booking.customerId !== req.user!.id) {
      throw new AppError("You can only pay for your own bookings", 403, "FORBIDDEN");
    }

    // Strict business rule: Pay After Service Completion ONLY
    if (booking.bookingStatus !== "completed") {
      throw new AppError(
        "Payment is only available after the catering event has been marked Completed.",
        400,
        "EVENT_NOT_COMPLETED"
      );
    }

    if (booking.paymentStatus === "paid") {
      throw new AppError("This booking has already been paid.", 409, "ALREADY_PAID");
    }

    // Prevent concurrent/duplicate paid transactions
    const alreadyPaidTxn = await Collections.transactions().findOne({
      bookingId,
      status: "paid",
    });
    if (alreadyPaidTxn) {
      throw new AppError("A verified payment already exists for this booking.", 409, "ALREADY_PAID");
    }

    // Expire any stale pending transactions before creating a fresh retry attempt
    await Collections.transactions().updateMany(
      { bookingId, status: "pending" },
      { $set: { status: "cancelled", updatedAt: new Date() } }
    );

    const transactionId = generateTransactionId();
    // Authoritative server-side amount from MongoDB
    const amount = Number(booking.totalAmount);
    const now = new Date();

    const txnDoc = {
      transactionId,
      bookingId,
      bookingCode: String(booking.bookingCode),
      customerId: req.user!.id,
      customerName: req.user!.name,
      managerId: String(booking.managerId),
      amount,
      currency: "BDT",
      status: "pending" as const,
      verificationStatus: "unverified" as const,
      createdAt: now,
      updatedAt: now,
    };

    await Collections.transactions().insertOne(txnDoc);

    const sslResult = await initiateSSLCommerzPayment({
      transactionId,
      amount,
      productName: `${booking.packageSnapshot?.name || "Catering Package"} (${booking.bookingCode})`,
      productCategory: booking.packageSnapshot?.categoryName || "Catering",
      customerName: req.user!.name,
      customerEmail: req.user!.email,
      customerPhone: req.user!.phone || "01700000000",
      customerAddress: req.user!.address || booking.eventLocation || "Dhaka",
      bookingId: String(booking._id),
      bookingCode: String(booking.bookingCode),
    });

    await Collections.bookings().updateOne(
      { _id: bookingId, paymentStatus: { $ne: "paid" } },
      { $set: { paymentStatus: "pending", updatedAt: new Date() } }
    );

    sendSuccess(res, {
      gatewayPageURL: sslResult.gatewayPageURL,
      transactionId,
      amount,
      currency: "BDT",
    });
  })
);

// SSLCommerz Success Callback (server verifies with validation API before redirecting)
router.post(
  "/success",
  asyncHandler(async (req, res) => {
    const tranId = String(req.body?.tran_id || "");
    const valId = String(req.body?.val_id || "");

    const result = await verifyAndFinalizeTransaction({ tranId, valId });
    const redirectUrl = new URL(`${env.FRONTEND_URL}/dashboard/customer/payments/result`);
    redirectUrl.searchParams.set("status", result.ok ? "success" : "failed");
    if (tranId) redirectUrl.searchParams.set("tranId", tranId);
    if (!result.ok) redirectUrl.searchParams.set("reason", result.status);

    res.redirect(303, redirectUrl.toString());
  })
);

// SSLCommerz Fail Callback
router.post(
  "/fail",
  asyncHandler(async (req, res) => {
    const tranId = String(req.body?.tran_id || "");
    if (tranId) {
      const txn = await Collections.transactions().findOneAndUpdate(
        { transactionId: tranId, status: "pending" },
        {
          $set: {
            status: "failed",
            verificationStatus: "failed",
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" }
      );
      if (txn) {
        await Collections.bookings().updateOne(
          { _id: txn.bookingId, paymentStatus: "pending" },
          { $set: { paymentStatus: "failed", updatedAt: new Date() } }
        );
      }
    }

    const redirectUrl = new URL(`${env.FRONTEND_URL}/dashboard/customer/payments/result`);
    redirectUrl.searchParams.set("status", "failed");
    if (tranId) redirectUrl.searchParams.set("tranId", tranId);
    res.redirect(303, redirectUrl.toString());
  })
);

// SSLCommerz Cancel Callback
router.post(
  "/cancel",
  asyncHandler(async (req, res) => {
    const tranId = String(req.body?.tran_id || "");
    if (tranId) {
      const txn = await Collections.transactions().findOneAndUpdate(
        { transactionId: tranId, status: "pending" },
        { $set: { status: "cancelled", updatedAt: new Date() } },
        { returnDocument: "after" }
      );
      if (txn) {
        await Collections.bookings().updateOne(
          { _id: txn.bookingId, paymentStatus: "pending" },
          { $set: { paymentStatus: "unpaid", updatedAt: new Date() } }
        );
      }
    }

    const redirectUrl = new URL(`${env.FRONTEND_URL}/dashboard/customer/payments/result`);
    redirectUrl.searchParams.set("status", "cancelled");
    if (tranId) redirectUrl.searchParams.set("tranId", tranId);
    res.redirect(303, redirectUrl.toString());
  })
);

// SSLCommerz IPN (Instant Payment Notification) — server-to-server verification
router.post(
  "/ipn",
  asyncHandler(async (req, res) => {
    const tranId = String(req.body?.tran_id || "");
    const valId = String(req.body?.val_id || "");
    const status = String(req.body?.status || "");

    if (status === "VALID" || status === "VALIDATED") {
      const result = await verifyAndFinalizeTransaction({ tranId, valId });
      res.status(result.ok ? 200 : 400).json({ received: true, ...result });
      return;
    }

    if (status === "FAILED" || status === "CANCELLED") {
      await Collections.transactions().updateOne(
        { transactionId: tranId, status: "pending" },
        {
          $set: {
            status: status === "FAILED" ? "failed" : "cancelled",
            updatedAt: new Date(),
          },
        }
      );
    }

    res.status(200).json({ received: true, status });
  })
);

// Customer: own payment history
router.get(
  "/my",
  requireAuth,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const txns = await Collections.transactions()
      .find({ customerId: req.user!.id })
      .sort({ createdAt: -1 })
      .toArray();

    sendSuccess(
      res,
      txns.map((t) => ({ ...t, id: String(t._id) }))
    );
  })
);

// Manager: own payment records & revenue summary
router.get(
  "/manager",
  requireAuth,
  requireRole("manager"),
  asyncHandler(async (req, res) => {
    const [txns, awaitingBookings] = await Promise.all([
      Collections.transactions()
        .find({ managerId: req.user!.id })
        .sort({ createdAt: -1 })
        .toArray(),
      Collections.bookings()
        .find({
          managerId: req.user!.id,
          bookingStatus: "completed",
          paymentStatus: { $ne: "paid" },
        })
        .toArray(),
    ]);

    const revenueReceived = txns
      .filter((t) => t.status === "paid")
      .reduce((sum, t) => sum + Number(t.amount), 0);
    const successfulCount = txns.filter((t) => t.status === "paid").length;
    const pendingPaymentsAmount = awaitingBookings.reduce(
      (sum, b) => sum + Number(b.totalAmount),
      0
    );

    sendSuccess(res, {
      transactions: txns.map((t) => ({ ...t, id: String(t._id) })),
      summary: {
        revenueReceived,
        successfulCount,
        pendingPaymentsAmount,
        awaitingPaymentCount: awaitingBookings.length,
      },
    });
  })
);

// Admin: all transactions
router.get(
  "/admin",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const filter: Record<string, unknown> = {};
    if (status && status !== "all") {
      filter.status = status;
    }

    const txns = await Collections.transactions()
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(300)
      .toArray();

    sendSuccess(
      res,
      txns.map((t) => ({ ...t, id: String(t._id) }))
    );
  })
);

// Authorized transaction receipt lookup
router.get(
  "/receipt/:transactionId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const txn = await Collections.transactions().findOne({
      transactionId: req.params.transactionId,
    });
    if (!txn) {
      throw new AppError("Transaction not found", 404, "NOT_FOUND");
    }

    const isOwner = txn.customerId === req.user!.id;
    const isManager = txn.managerId === req.user!.id;
    const isAdmin = req.user!.role === "admin";
    if (!isOwner && !isManager && !isAdmin) {
      throw new AppError("You do not have access to this receipt", 403, "FORBIDDEN");
    }

    const booking = await Collections.bookings().findOne({ _id: txn.bookingId });
    sendSuccess(res, {
      ...txn,
      id: String(txn._id),
      booking: booking ? { ...booking, id: String(booking._id) } : null,
    });
  })
);

// Admin-controlled refund reconciliation
router.post(
  "/admin/:transactionId/refund",
  requireAuth,
  requireRole("admin"),
  validateBody(adminRefundSchema),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const txn = await Collections.transactions().findOneAndUpdate(
      { transactionId: req.params.transactionId, status: "paid" },
      {
        $set: {
          status: "refunded",
          gatewayResponse: {
            refundReason: req.body.reason,
            refundRef: req.body.refundRef,
            refundedBy: req.user!.id,
            refundedAt: now.toISOString(),
          },
          updatedAt: now,
        },
      },
      { returnDocument: "after" }
    );

    if (!txn) {
      throw new AppError(
        "Only verified paid transactions can be marked refunded.",
        400,
        "CANNOT_REFUND"
      );
    }

    await Collections.bookings().updateOne(
      { _id: txn.bookingId },
      { $set: { paymentStatus: "refunded", updatedAt: now } }
    );

    await createNotification({
      userId: String(txn.customerId),
      title: "Payment Refunded",
      message: `Transaction ${txn.transactionId} (${txn.bookingCode}) has been marked refunded (Ref: ${req.body.refundRef}).`,
      type: "payment",
      link: `/dashboard/customer/bookings/${String(txn.bookingId)}`,
    });

    sendSuccess(res, { ...txn, id: String(txn._id) });
  })
);

export default router;
