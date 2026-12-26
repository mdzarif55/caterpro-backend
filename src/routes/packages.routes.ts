import { Router } from "express";
import { ObjectId } from "mongodb";
import { Collections } from "../config/database.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { AppError, asyncHandler, sendSuccess, toObjectId } from "../utils/errors.js";
import { escapeRegex } from "../utils/sanitize.js";
import { createPackageSchema, updatePackageSchema } from "../validators/index.js";

const router = Router();

async function hydratePackages(packages: Record<string, unknown>[]) {
  if (packages.length === 0) return [];

  const categoryIds = Array.from(
    new Set(packages.map((p) => String(p.categoryId)).filter((id) => ObjectId.isValid(id)))
  ).map((id) => new ObjectId(id));

  const managerIds = Array.from(new Set(packages.map((p) => String(p.managerId))));
  const managerObjectIds = managerIds.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));

  const [categories, managers] = await Promise.all([
    Collections.categories().find({ _id: { $in: categoryIds } }).toArray(),
    Collections.users()
      .find({
        $or: [
          { id: { $in: managerIds } },
          ...(managerObjectIds.length ? [{ _id: { $in: managerObjectIds } }] : []),
        ],
      })
      .project({ name: 1, id: 1, image: 1, businessName: 1, businessDescription: 1, businessLogo: 1, businessAddress: 1, phone: 1 })
      .toArray(),
  ]);

  const catMap = new Map(categories.map((c) => [String(c._id), c]));
  const mgrMap = new Map<string, Record<string, unknown>>();
  for (const m of managers) {
    if (m.id) mgrMap.set(String(m.id), m);
    mgrMap.set(String(m._id), m);
  }

  return packages.map((pkg) => {
    const cat = catMap.get(String(pkg.categoryId));
    const mgr = mgrMap.get(String(pkg.managerId));
    return {
      ...pkg,
      id: String(pkg._id),
      categoryId: String(pkg.categoryId),
      category: cat
        ? { id: String(cat._id), name: cat.name, slug: cat.slug }
        : { id: String(pkg.categoryId), name: "Catering", slug: "catering" },
      manager: mgr
        ? {
            id: mgr.id ? String(mgr.id) : String(mgr._id),
            name: String(mgr.name || "Catering Partner"),
            image: mgr.businessLogo || mgr.image || undefined,
            businessName: mgr.businessName ? String(mgr.businessName) : String(mgr.name || "Catering Partner"),
            businessDescription: mgr.businessDescription ? String(mgr.businessDescription) : undefined,
            businessAddress: mgr.businessAddress ? String(mgr.businessAddress) : undefined,
            phone: mgr.phone ? String(mgr.phone) : undefined,
          }
        : {
            id: String(pkg.managerId),
            name: "Verified Partner",
            businessName: "Verified Partner",
          },
    };
  });
}

// Public: search, filter, sort, and paginate published packages
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const featured = req.query.featured === "true";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "featured";
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 9));

    const filter: Record<string, unknown> = {
      isPublished: true,
      isArchived: { $ne: true },
    };

    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: rx }, { description: rx }];
    }

    if (category) {
      if (ObjectId.isValid(category)) {
        filter.categoryId = new ObjectId(category);
      } else {
        const catDoc = await Collections.categories().findOne({ slug: category.toLowerCase() });
        if (catDoc) {
          filter.categoryId = catDoc._id;
        } else {
          sendSuccess(res, [], 200, { total: 0, page, limit, totalPages: 0 });
          return;
        }
      }
    }

    if (minPrice !== undefined && Number.isFinite(minPrice) && minPrice >= 0) {
      filter.pricePerPerson = {
        ...((filter.pricePerPerson as Record<string, unknown>) || {}),
        $gte: minPrice,
      };
    }

    if (maxPrice !== undefined && Number.isFinite(maxPrice) && maxPrice >= 0) {
      filter.pricePerPerson = {
        ...((filter.pricePerPerson as Record<string, unknown>) || {}),
        $lte: maxPrice,
      };
    }

    if (featured) {
      filter.isFeatured = true;
    }

    let sortStage: Record<string, 1 | -1> = { isFeatured: -1, createdAt: -1 };
    if (sort === "price_asc") sortStage = { pricePerPerson: 1, createdAt: -1 };
    else if (sort === "price_desc") sortStage = { pricePerPerson: -1, createdAt: -1 };
    else if (sort === "newest") sortStage = { createdAt: -1 };

    const skip = (page - 1) * limit;

    const [total, rawPackages] = await Promise.all([
      Collections.packages().countDocuments(filter),
      Collections.packages().find(filter).sort(sortStage).skip(skip).limit(limit).toArray(),
    ]);

    const hydrated = await hydratePackages(rawPackages);

    sendSuccess(res, hydrated, 200, {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  })
);

// Public: featured packages for homepage
router.get(
  "/featured",
  asyncHandler(async (_req, res) => {
    const rawPackages = await Collections.packages()
      .find({ isPublished: true, isArchived: { $ne: true }, isFeatured: true })
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray();

    // Fallback to latest published if none explicitly featured yet
    const docs =
      rawPackages.length > 0
        ? rawPackages
        : await Collections.packages()
            .find({ isPublished: true, isArchived: { $ne: true } })
            .sort({ createdAt: -1 })
            .limit(6)
            .toArray();

    sendSuccess(res, await hydratePackages(docs));
  })
);

// Manager: list own packages
router.get(
  "/manager/my-packages",
  requireAuth,
  requireRole("manager"),
  asyncHandler(async (req, res) => {
    const docs = await Collections.packages()
      .find({ managerId: req.user!.id, isArchived: { $ne: true } })
      .sort({ createdAt: -1 })
      .toArray();

    sendSuccess(res, await hydratePackages(docs));
  })
);

// Admin: list all packages (including unpublished/archived filter)
router.get(
  "/admin/all",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "all";
    const filter: Record<string, unknown> = {};

    if (search) {
      filter.name = new RegExp(escapeRegex(search), "i");
    }
    if (status === "published") {
      filter.isPublished = true;
      filter.isArchived = { $ne: true };
    } else if (status === "hidden") {
      filter.isPublished = false;
      filter.isArchived = { $ne: true };
    } else if (status === "archived") {
      filter.isArchived = true;
    }

    const docs = await Collections.packages()
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    sendSuccess(res, await hydratePackages(docs));
  })
);

// Public: single package details + reviews
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Package ID");
    const doc = await Collections.packages().findOne({ _id: id });
    if (!doc || doc.isArchived) {
      throw new AppError("Catering package not found", 404, "NOT_FOUND");
    }

    const [hydrated] = await hydratePackages([doc]);
    const reviews = await Collections.reviews()
      .find({ packageId: id })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();

    sendSuccess(res, {
      ...hydrated,
      reviews: reviews.map((r) => ({ ...r, id: String(r._id) })),
    });
  })
);

// Manager: create package with inline menu builder
router.post(
  "/",
  requireAuth,
  requireRole("manager", "admin"),
  validateBody(createPackageSchema),
  asyncHandler(async (req, res) => {
    const categoryId = toObjectId(req.body.categoryId, "Category ID");
    const category = await Collections.categories().findOne({ _id: categoryId });
    if (!category) {
      throw new AppError("Selected category does not exist", 404, "CATEGORY_NOT_FOUND");
    }

    const now = new Date();
    const doc = {
      ...req.body,
      categoryId,
      managerId: req.user!.id,
      isArchived: false,
      isFeatured: req.user!.role === "admin" ? Boolean(req.body.isFeatured) : false,
      createdAt: now,
      updatedAt: now,
    };

    const result = await Collections.packages().insertOne(doc);
    const [hydrated] = await hydratePackages([{ ...doc, _id: result.insertedId }]);
    sendSuccess(res, hydrated, 201);
  })
);

// Manager (own) or Admin: update package
router.patch(
  "/:id",
  requireAuth,
  requireRole("manager", "admin"),
  validateBody(updatePackageSchema),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Package ID");
    const existing = await Collections.packages().findOne({ _id: id });
    if (!existing || existing.isArchived) {
      throw new AppError("Catering package not found", 404, "NOT_FOUND");
    }

    if (req.user!.role !== "admin" && existing.managerId !== req.user!.id) {
      throw new AppError("You can only modify your own packages", 403, "FORBIDDEN");
    }

    const update: Record<string, unknown> = {
      ...req.body,
      updatedAt: new Date(),
    };

    if (req.body.categoryId) {
      const catId = toObjectId(req.body.categoryId, "Category ID");
      const catExists = await Collections.categories().findOne({ _id: catId });
      if (!catExists) {
        throw new AppError("Selected category does not exist", 404, "CATEGORY_NOT_FOUND");
      }
      update.categoryId = catId;
    }

    // Only admin can control featured flag
    if (req.user!.role !== "admin") {
      delete update.isFeatured;
    }

    const updated = await Collections.packages().findOneAndUpdate(
      { _id: id },
      { $set: update },
      { returnDocument: "after" }
    );
    const [hydrated] = await hydratePackages([updated!]);
    sendSuccess(res, hydrated);
  })
);

// Manager (own) or Admin: archive package (preserves historical bookings!)
router.delete(
  "/:id",
  requireAuth,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Package ID");
    const existing = await Collections.packages().findOne({ _id: id });
    if (!existing) {
      throw new AppError("Catering package not found", 404, "NOT_FOUND");
    }

    if (req.user!.role !== "admin" && existing.managerId !== req.user!.id) {
      throw new AppError("You can only remove your own packages", 403, "FORBIDDEN");
    }

    // Soft-archive to preserve immutable historical bookings and transactions
    await Collections.packages().updateOne(
      { _id: id },
      { $set: { isPublished: false, isArchived: true, updatedAt: new Date() } }
    );

    sendSuccess(res, { archived: true });
  })
);

export default router;
