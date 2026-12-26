import { Router } from "express";
import { ObjectId } from "mongodb";
import { Collections } from "../config/database.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { AppError, asyncHandler, sendSuccess } from "../utils/errors.js";
import { escapeRegex } from "../utils/sanitize.js";
import {
  adminCreateManagerSchema,
  adminUpdateUserSchema,
  updateProfileSchema,
} from "../validators/index.js";

const router = Router();

function buildUserIdQuery(id: string) {
  const or: Record<string, unknown>[] = [{ id }];
  if (ObjectId.isValid(id)) {
    or.push({ _id: new ObjectId(id) });
  }
  return { $or: or };
}

function sanitizeUserDoc(doc: Record<string, unknown>) {
  return {
    id: doc.id ? String(doc.id) : String(doc._id),
    name: String(doc.name || ""),
    email: String(doc.email || ""),
    role: doc.role === "admin" || doc.role === "manager" ? doc.role : "customer",
    image: doc.image ? String(doc.image) : undefined,
    phone: doc.phone ? String(doc.phone) : undefined,
    address: doc.address ? String(doc.address) : undefined,
    accountStatus: doc.accountStatus || "active",
    businessName: doc.businessName ? String(doc.businessName) : undefined,
    businessDescription: doc.businessDescription ? String(doc.businessDescription) : undefined,
    businessLogo: doc.businessLogo ? String(doc.businessLogo) : undefined,
    businessAddress: doc.businessAddress ? String(doc.businessAddress) : undefined,
    createdAt: doc.createdAt,
  };
}

// Authenticated: get own profile
router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    sendSuccess(res, req.user);
  })
);

// Authenticated: update own profile (cannot modify role or accountStatus)
router.patch(
  "/me",
  requireAuth,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const allowedUpdates: Record<string, unknown> = { updatedAt: new Date() };
    const fields = [
      "name",
      "image",
      "phone",
      "address",
      ...(req.user!.role === "manager"
        ? ["businessName", "businessDescription", "businessLogo", "businessAddress"]
        : []),
    ];

    for (const field of fields) {
      if (req.body[field] !== undefined) {
        allowedUpdates[field] = req.body[field];
      }
    }

    const updated = await Collections.users().findOneAndUpdate(
      buildUserIdQuery(req.user!.id),
      { $set: allowedUpdates },
      { returnDocument: "after" }
    );

    if (!updated) {
      throw new AppError("User account not found", 404, "NOT_FOUND");
    }

    sendSuccess(res, sanitizeUserDoc(updated));
  })
);

// Admin: list managers with package and booking counts
router.get(
  "/admin/managers",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const filter: Record<string, unknown> = { role: "manager" };
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: rx }, { email: rx }, { businessName: rx }];
    }

    const managers = await Collections.users()
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    const [packageCounts, bookingCounts] = await Promise.all([
      Collections.packages()
        .aggregate([
          { $match: { isArchived: { $ne: true } } },
          { $group: { _id: "$managerId", count: { $sum: 1 } } },
        ])
        .toArray(),
      Collections.bookings()
        .aggregate([{ $group: { _id: "$managerId", count: { $sum: 1 } } }])
        .toArray(),
    ]);

    const pkgMap = new Map(packageCounts.map((c) => [String(c._id), Number(c.count)]));
    const bkMap = new Map(bookingCounts.map((c) => [String(c._id), Number(c.count)]));

    sendSuccess(
      res,
      managers.map((m) => {
        const clean = sanitizeUserDoc(m);
        return {
          ...clean,
          packageCount: pkgMap.get(clean.id) || 0,
          bookingCount: bkMap.get(clean.id) || 0,
        };
      })
    );
  })
);

// Admin: list customers with search
router.get(
  "/admin/customers",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const filter: Record<string, unknown> = {};
    if (req.query.role && typeof req.query.role === "string" && req.query.role !== "all") {
      filter.role = req.query.role;
    } else {
      filter.role = { $in: ["customer", "admin"] };
    }

    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: rx }, { email: rx }];
    }

    const users = await Collections.users()
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();

    sendSuccess(res, users.map(sanitizeUserDoc));
  })
);

// Admin: authorize/pre-create a catering manager profile
router.post(
  "/admin/managers",
  requireAuth,
  requireRole("admin"),
  validateBody(adminCreateManagerSchema),
  asyncHandler(async (req, res) => {
    const email = req.body.email.toLowerCase();
    const existing = await Collections.users().findOne({ email });

    if (existing) {
      // Promote existing account to manager with business profile
      const updated = await Collections.users().findOneAndUpdate(
        { _id: existing._id },
        {
          $set: {
            role: "manager",
            accountStatus: "active",
            businessName: req.body.businessName,
            businessDescription: req.body.businessDescription || existing.businessDescription || "",
            businessAddress: req.body.businessAddress || existing.businessAddress || "",
            phone: req.body.phone || existing.phone || "",
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" }
      );
      sendSuccess(res, sanitizeUserDoc(updated!));
      return;
    }

    const now = new Date();
    const newId = new ObjectId().toString();
    const doc = {
      id: newId,
      name: req.body.name,
      email,
      emailVerified: false,
      role: "manager",
      accountStatus: "active",
      phone: req.body.phone || "",
      businessName: req.body.businessName,
      businessDescription: req.body.businessDescription || "",
      businessAddress: req.body.businessAddress || "",
      createdAt: now,
      updatedAt: now,
    };

    await Collections.users().insertOne(doc);
    sendSuccess(res, sanitizeUserDoc(doc), 201);
  })
);

// Admin: update user role or account status (prevents self-demotion/self-lockout)
router.patch(
  "/admin/:id",
  requireAuth,
  requireRole("admin"),
  validateBody(adminUpdateUserSchema),
  asyncHandler(async (req, res) => {
    const targetId = req.params.id as string;

    if (targetId === req.user!.id) {
      throw new AppError(
        "You cannot change your own role or deactivate your own account.",
        400,
        "SELF_MODIFICATION_BLOCKED"
      );
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body.role) update.role = req.body.role;
    if (req.body.accountStatus) update.accountStatus = req.body.accountStatus;

    const updated = await Collections.users().findOneAndUpdate(
      buildUserIdQuery(targetId),
      { $set: update },
      { returnDocument: "after" }
    );

    if (!updated) {
      throw new AppError("User not found", 404, "NOT_FOUND");
    }

    sendSuccess(res, sanitizeUserDoc(updated));
  })
);

export default router;
