import { Router } from "express";
import { Collections } from "../config/database.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler, sendSuccess } from "../utils/errors.js";

const router = Router();

// Customer dashboard overview
router.get(
  "/customer",
  requireAuth,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const customerId = req.user!.id;

    const [bookingStats, paidAgg, recentBookings, upcomingEvent] = await Promise.all([
      Collections.bookings()
        .aggregate([
          { $match: { customerId } },
          { $group: { _id: "$bookingStatus", count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.transactions()
        .aggregate([
          { $match: { customerId, status: "paid" } },
          { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.bookings()
        .find({ customerId })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
      Collections.bookings()
        .findOne(
          {
            customerId,
            bookingStatus: { $in: ["confirmed", "preparation", "in_progress"] },
            eventDate: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) },
          },
          { sort: { eventDate: 1 } }
        ),
    ]);

    const statusCounts: Record<string, number> = {};
    let totalBookings = 0;
    for (const row of bookingStats) {
      statusCounts[String(row._id)] = Number(row.count);
      totalBookings += Number(row.count);
    }

    sendSuccess(res, {
      totalBookings,
      pendingRequests: statusCounts.pending || 0,
      confirmedBookings:
        (statusCounts.confirmed || 0) +
        (statusCounts.preparation || 0) +
        (statusCounts.in_progress || 0),
      completedEvents: statusCounts.completed || 0,
      totalAmountPaid: paidAgg[0]?.total ? Number(paidAgg[0].total) : 0,
      successfulPayments: paidAgg[0]?.count ? Number(paidAgg[0].count) : 0,
      statusDistribution: Object.entries(statusCounts).map(([status, count]) => ({
        status,
        count,
      })),
      recentBookings: recentBookings.map((b) => ({ ...b, id: String(b._id) })),
      upcomingEvent: upcomingEvent
        ? { ...upcomingEvent, id: String(upcomingEvent._id) }
        : null,
    });
  })
);

// Manager dashboard overview (strictly distinguishes revenue received vs pending)
router.get(
  "/manager",
  requireAuth,
  requireRole("manager"),
  asyncHandler(async (req, res) => {
    const managerId = req.user!.id;

    const [
      totalPackages,
      bookingStats,
      revenueAgg,
      awaitingPaymentAgg,
      monthlyRevenue,
      recentBookings,
    ] = await Promise.all([
      Collections.packages().countDocuments({
        managerId,
        isArchived: { $ne: true },
      }),
      Collections.bookings()
        .aggregate([
          { $match: { managerId } },
          { $group: { _id: "$bookingStatus", count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.transactions()
        .aggregate([
          { $match: { managerId, status: "paid" } },
          { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.bookings()
        .aggregate([
          {
            $match: {
              managerId,
              bookingStatus: "completed",
              paymentStatus: { $ne: "paid" },
            },
          },
          { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.transactions()
        .aggregate([
          { $match: { managerId, status: "paid" } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$verifiedAt" } },
              revenue: { $sum: "$amount" },
              transactions: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      Collections.bookings()
        .find({ managerId })
        .sort({ createdAt: -1 })
        .limit(6)
        .toArray(),
    ]);

    const statusCounts: Record<string, number> = {};
    let totalBookingRequests = 0;
    for (const row of bookingStats) {
      statusCounts[String(row._id)] = Number(row.count);
      totalBookingRequests += Number(row.count);
    }

    sendSuccess(res, {
      totalPackages,
      totalBookingRequests,
      pendingRequests: statusCounts.pending || 0,
      confirmedBookings:
        (statusCounts.confirmed || 0) +
        (statusCounts.preparation || 0) +
        (statusCounts.in_progress || 0),
      completedEvents: statusCounts.completed || 0,
      revenueReceived: revenueAgg[0]?.total ? Number(revenueAgg[0].total) : 0,
      successfulTransactions: revenueAgg[0]?.count ? Number(revenueAgg[0].count) : 0,
      awaitingPaymentCount: awaitingPaymentAgg[0]?.count ? Number(awaitingPaymentAgg[0].count) : 0,
      pendingPaymentsAmount: awaitingPaymentAgg[0]?.total ? Number(awaitingPaymentAgg[0].total) : 0,
      monthlyRevenue: monthlyRevenue.map((m) => ({
        month: m._id || "Unknown",
        revenue: Number(m.revenue),
        transactions: Number(m.transactions),
      })),
      recentBookings: recentBookings.map((b) => ({ ...b, id: String(b._id) })),
    });
  })
);

// Admin platform-wide analytics & Recharts series
router.get(
  "/admin",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (_req, res) => {
    const [
      totalCustomers,
      totalManagers,
      totalPackages,
      totalBookings,
      completedEvents,
      revenueAgg,
      statusAgg,
      monthlyRevenueAgg,
      bookingTrendsAgg,
      popularPackagesAgg,
    ] = await Promise.all([
      Collections.users().countDocuments({ role: "customer" }),
      Collections.users().countDocuments({ role: "manager" }),
      Collections.packages().countDocuments({ isArchived: { $ne: true } }),
      Collections.bookings().countDocuments({}),
      Collections.bookings().countDocuments({ bookingStatus: "completed" }),
      Collections.transactions()
        .aggregate([
          { $match: { status: "paid" } },
          { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.bookings()
        .aggregate([{ $group: { _id: "$bookingStatus", count: { $sum: 1 } } }])
        .toArray(),
      Collections.transactions()
        .aggregate([
          { $match: { status: "paid", verifiedAt: { $type: "date" } } },
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$verifiedAt" } },
              revenue: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      Collections.bookings()
        .aggregate([
          {
            $group: {
              _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
              bookings: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      Collections.bookings()
        .aggregate([
          {
            $group: {
              _id: "$packageId",
              name: { $first: "$packageSnapshot.name" },
              bookings: { $sum: 1 },
              totalValue: { $sum: "$totalAmount" },
            },
          },
          { $sort: { bookings: -1 } },
          { $limit: 6 },
        ])
        .toArray(),
    ]);

    sendSuccess(res, {
      summary: {
        totalCustomers,
        totalManagers,
        totalPackages,
        totalBookings,
        completedEvents,
        totalRevenueReceived: revenueAgg[0]?.total ? Number(revenueAgg[0].total) : 0,
        successfulTransactions: revenueAgg[0]?.count ? Number(revenueAgg[0].count) : 0,
      },
      bookingStatusDistribution: statusAgg.map((s) => ({
        status: String(s._id),
        count: Number(s.count),
      })),
      monthlyRevenue: monthlyRevenueAgg.map((m) => ({
        month: String(m._id),
        revenue: Number(m.revenue),
        transactions: Number(m.count),
      })),
      bookingTrends: bookingTrendsAgg.map((b) => ({
        month: String(b._id),
        bookings: Number(b.bookings),
      })),
      popularPackages: popularPackagesAgg.map((p) => ({
        packageId: String(p._id),
        name: String(p.name || "Package"),
        bookings: Number(p.bookings),
        totalValue: Number(p.totalValue),
      })),
    });
  })
);

export default router;
