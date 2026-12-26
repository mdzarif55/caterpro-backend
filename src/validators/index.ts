import { z } from "zod";

export const safeUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine(
    (val) => val.startsWith("https://") || val.startsWith("http://"),
    "URL must use http or https protocol"
  );

export const menuItemSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(2, "Menu item name is required").max(120),
  image: safeUrlSchema.optional().or(z.literal("")),
  description: z.string().trim().min(4, "Menu item description is required").max(500),
  foodCategory: z.enum(["Appetizer", "Main Course", "Dessert", "Beverage"]),
});

export const createPackageSchema = z.object({
  name: z.string().trim().min(3, "Package name must be at least 3 characters").max(150),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(2500),
  categoryId: z.string().min(1, "Category is required"),
  image: safeUrlSchema,
  gallery: z.array(safeUrlSchema).max(6).optional().default([]),
  pricePerPerson: z.coerce
    .number()
    .finite()
    .positive("Price per person must be positive")
    .max(100000),
  minimumGuests: z.coerce
    .number()
    .int()
    .min(5, "Minimum guests must be at least 5")
    .max(10000),
  menuItems: z.array(menuItemSchema).min(1, "Add at least one menu item").max(50),
  additionalInfo: z.string().trim().max(1500).optional().default(""),
  isFeatured: z.boolean().optional().default(false),
  isPublished: z.boolean().optional().default(true),
});

export const updatePackageSchema = createPackageSchema.partial();

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(500),
  image: safeUrlSchema,
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createBookingSchema = z.object({
  packageId: z.string().min(1, "Package ID is required"),
  eventType: z.string().trim().min(2, "Event type is required").max(100),
  eventDate: z
    .string()
    .refine((val) => !Number.isNaN(Date.parse(val)), "Invalid event date")
    .refine((val) => {
      const date = new Date(val);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return date >= today;
    }, "Event date must be today or in the future"),
  eventLocation: z.string().trim().min(5, "Event location is required").max(300),
  guestCount: z.coerce.number().int().positive("Guest count must be positive").max(20000),
  specialInstructions: z.string().trim().max(1000).optional().default(""),
});

export const managerBookingActionSchema = z.object({
  action: z.enum(["accept", "reject"]),
  note: z.string().trim().max(500).optional(),
});

export const updateEventStatusSchema = z.object({
  status: z.enum(["preparation", "in_progress", "completed"]),
  note: z.string().trim().max(500).optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  image: safeUrlSchema.optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  businessName: z.string().trim().max(120).optional(),
  businessDescription: z.string().trim().max(1200).optional(),
  businessLogo: safeUrlSchema.optional().or(z.literal("")),
  businessAddress: z.string().trim().max(300).optional(),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(["admin", "manager", "customer"]).optional(),
  accountStatus: z.enum(["active", "inactive", "suspended"]).optional(),
});

export const adminCreateManagerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  phone: z.string().trim().max(30).optional(),
  businessName: z.string().trim().min(2).max(120),
  businessDescription: z.string().trim().max(1200).optional(),
  businessAddress: z.string().trim().max(300).optional(),
});

export const createReviewSchema = z.object({
  bookingId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(10, "Review must be at least 10 characters").max(1000),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(150),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  subject: z.string().trim().min(3).max(150),
  message: z.string().trim().min(10).max(2000),
});

export const aiChatSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty").max(1000, "Message is too long"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1500),
      })
    )
    .max(12)
    .optional()
    .default([]),
});

export const initPaymentSchema = z.object({
  bookingId: z.string().min(1, "Booking ID is required"),
});

export const adminRefundSchema = z.object({
  reason: z.string().trim().min(5, "Refund reason is required").max(500),
  refundRef: z.string().trim().min(3, "Provider refund reference is required").max(150),
});
