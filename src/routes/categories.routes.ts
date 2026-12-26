import { Router } from "express";
import { Collections } from "../config/database.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { AppError, asyncHandler, sendSuccess, toObjectId } from "../utils/errors.js";
import { createCategorySchema, updateCategorySchema } from "../validators/index.js";

const router = Router();

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

// Public: list active categories (admin can pass ?includeInactive=true)
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === "true";
    const filter = includeInactive ? {} : { isActive: true };
    const categories = await Collections.categories()
      .find(filter)
      .sort({ name: 1 })
      .toArray();

    // Attach published package counts per category
    const counts = await Collections.packages()
      .aggregate([
        { $match: { isPublished: true, isArchived: { $ne: true } } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      ])
      .toArray();
    const countMap = new Map(counts.map((c) => [String(c._id), Number(c.count)]));

    sendSuccess(
      res,
      categories.map((cat) => ({
        ...cat,
        id: String(cat._id),
        packageCount: countMap.get(String(cat._id)) || 0,
      }))
    );
  })
);

// Admin: create category
router.post(
  "/",
  requireAuth,
  requireRole("admin"),
  validateBody(createCategorySchema),
  asyncHandler(async (req, res) => {
    const { name, description, image, isActive } = req.body;
    const slug = slugify(name);
    const existing = await Collections.categories().findOne({ slug });
    if (existing) {
      throw new AppError("A category with this name already exists", 409, "DUPLICATE_CATEGORY");
    }

    const now = new Date();
    const doc = {
      name,
      slug,
      description,
      image,
      isActive: isActive ?? true,
      createdAt: now,
      updatedAt: now,
    };

    const result = await Collections.categories().insertOne(doc);
    sendSuccess(res, { ...doc, _id: result.insertedId, id: String(result.insertedId) }, 201);
  })
);

// Admin: update category
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin"),
  validateBody(updateCategorySchema),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Category ID");
    const update: Record<string, unknown> = { ...req.body, updatedAt: new Date() };
    if (typeof req.body.name === "string") {
      update.slug = slugify(req.body.name);
    }

    const result = await Collections.categories().findOneAndUpdate(
      { _id: id },
      { $set: update },
      { returnDocument: "after" }
    );
    if (!result) {
      throw new AppError("Category not found", 404, "NOT_FOUND");
    }
    sendSuccess(res, { ...result, id: String(result._id) });
  })
);

// Admin: delete category (if not referenced by packages)
router.delete(
  "/:id",
  requireAuth,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const id = toObjectId(req.params.id as string, "Category ID");
    const usedCount = await Collections.packages().countDocuments({
      categoryId: id,
      isArchived: { $ne: true },
    });
    if (usedCount > 0) {
      throw new AppError(
        `Cannot delete this category because ${usedCount} package(s) use it. Deactivate it instead.`,
        409,
        "CATEGORY_IN_USE"
      );
    }

    const deleted = await Collections.categories().deleteOne({ _id: id });
    if (deleted.deletedCount === 0) {
      throw new AppError("Category not found", 404, "NOT_FOUND");
    }
    sendSuccess(res, { deleted: true });
  })
);

export default router;
