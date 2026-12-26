import { Router } from "express";
import { Collections } from "../config/database.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, sendSuccess, toObjectId } from "../utils/errors.js";

const router = Router();

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const notifications = await Collections.notifications()
      .find({ userId: req.user!.id })
      .sort({ createdAt: -1 })
      .limit(30)
      .toArray();

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    sendSuccess(res, {
      notifications: notifications.map((n) => ({ ...n, id: String(n._id) })),
      unreadCount,
    });
  })
);

router.patch(
  "/read-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    await Collections.notifications().updateMany(
      { userId: req.user!.id, isRead: false },
      { $set: { isRead: true } }
    );
    sendSuccess(res, { updated: true });
  })
);

router.patch(
  "/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Notification ID");
    await Collections.notifications().updateOne(
      { _id: id, userId: req.user!.id },
      { $set: { isRead: true } }
    );
    sendSuccess(res, { updated: true });
  })
);

export default router;
