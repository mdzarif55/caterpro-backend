import { ObjectId } from "mongodb";

export type UserRole = "admin" | "manager" | "customer";
export type AccountStatus = "active" | "inactive" | "suspended";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "preparation"
  | "in_progress"
  | "completed"
  | "rejected"
  | "cancelled";

export type PaymentStatus = "unpaid" | "pending" | "paid" | "failed" | "refunded";
export type TransactionStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";
export type FoodCategory = "Appetizer" | "Main Course" | "Dessert" | "Beverage";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  image?: string;
  phone?: string;
  address?: string;
  accountStatus: AccountStatus;
  businessName?: string;
  businessDescription?: string;
  businessLogo?: string;
  businessAddress?: string;
}

export interface MenuItem {
  id: string;
  name: string;
  image?: string;
  description: string;
  foodCategory: FoodCategory;
}

export interface CategoryDoc {
  _id?: ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CateringPackageDoc {
  _id?: ObjectId;
  name: string;
  description: string;
  categoryId: ObjectId;
  managerId: string;
  image: string;
  gallery?: string[];
  pricePerPerson: number;
  minimumGuests: number;
  menuItems: MenuItem[];
  additionalInfo?: string;
  isFeatured: boolean;
  isPublished: boolean;
  isArchived?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PackageSnapshot {
  name: string;
  description: string;
  image: string;
  categoryName: string;
  pricePerPerson: number;
  minimumGuests: number;
  menuItems: MenuItem[];
  managerName: string;
  businessName?: string;
}

export interface StatusHistoryEntry {
  status: BookingStatus;
  updatedAt: Date;
  updatedBy: string;
  note?: string;
}

export interface BookingDoc {
  _id?: ObjectId;
  bookingCode: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  managerId: string;
  packageId: ObjectId;
  packageSnapshot: PackageSnapshot;
  eventType: string;
  eventDate: Date;
  eventLocation: string;
  guestCount: number;
  specialInstructions?: string;
  pricePerPerson: number;
  totalAmount: number;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  statusHistory: StatusHistoryEntry[];
  paidTransactionId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TransactionDoc {
  _id?: ObjectId;
  transactionId: string;
  bookingId: ObjectId;
  bookingCode: string;
  customerId: string;
  customerName: string;
  managerId: string;
  amount: number;
  currency: string;
  paymentMethod?: string;
  status: TransactionStatus;
  verificationStatus: "unverified" | "verified" | "failed";
  gatewayResponse?: Record<string, unknown>;
  valId?: string;
  bankTranId?: string;
  verifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewDoc {
  _id?: ObjectId;
  customerId: string;
  customerName: string;
  customerImage?: string;
  managerId: string;
  packageId: ObjectId;
  packageName: string;
  bookingId: ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface NotificationDoc {
  _id?: ObjectId;
  userId: string;
  title: string;
  message: string;
  type: "booking" | "payment" | "event" | "system";
  link?: string;
  isRead: boolean;
  createdAt: Date;
}

// Valid event workflow transitions
export const VALID_BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["preparation"],
  preparation: ["in_progress"],
  in_progress: ["completed"],
  completed: [],
  rejected: [],
  cancelled: [],
};

// Express Request augmentation
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
