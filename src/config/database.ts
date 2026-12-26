import { MongoClient, Db } from "mongodb";
import { env } from "./env.js";

let client: MongoClient | null = null;
let dbInstance: Db | null = null;

export async function connectDatabase(): Promise<Db> {
  if (dbInstance) {
    return dbInstance;
  }

  client = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
  });

  await client.connect();
  dbInstance = client.db(env.MONGODB_DB_NAME);

  await ensureIndexes(dbInstance);
  return dbInstance;
}

export function getDb(): Db {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call connectDatabase() first.");
  }
  return dbInstance;
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    dbInstance = null;
  }
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    // Categories
    db.collection("categories").createIndex({ slug: 1 }, { unique: true }),
    db.collection("categories").createIndex({ isActive: 1 }),

    // Catering packages
    db.collection("cateringPackages").createIndex({ managerId: 1 }),
    db.collection("cateringPackages").createIndex({ categoryId: 1 }),
    db.collection("cateringPackages").createIndex({ isPublished: 1, isFeatured: 1 }),
    db.collection("cateringPackages").createIndex({ pricePerPerson: 1 }),
    db.collection("cateringPackages").createIndex({ name: "text", description: "text" }),

    // Bookings
    db.collection("bookings").createIndex({ customerId: 1, createdAt: -1 }),
    db.collection("bookings").createIndex({ managerId: 1, createdAt: -1 }),
    db.collection("bookings").createIndex({ packageId: 1 }),
    db.collection("bookings").createIndex({ bookingStatus: 1, paymentStatus: 1 }),
    db.collection("bookings").createIndex({ eventDate: 1 }),

    // Transactions
    db.collection("transactions").createIndex({ transactionId: 1 }, { unique: true }),
    db.collection("transactions").createIndex({ bookingId: 1, createdAt: -1 }),
    db.collection("transactions").createIndex({ customerId: 1, createdAt: -1 }),
    db.collection("transactions").createIndex({ managerId: 1, createdAt: -1 }),
    db.collection("transactions").createIndex({ status: 1 }),

    // Reviews
    db.collection("reviews").createIndex({ bookingId: 1 }, { unique: true }),
    db.collection("reviews").createIndex({ packageId: 1, createdAt: -1 }),
    db.collection("reviews").createIndex({ managerId: 1 }),

    // Notifications
    db.collection("notifications").createIndex({ userId: 1, isRead: 1, createdAt: -1 }),
  ]);
}

export const Collections = {
  users: () => getDb().collection("user"),
  categories: () => getDb().collection("categories"),
  packages: () => getDb().collection("cateringPackages"),
  bookings: () => getDb().collection("bookings"),
  transactions: () => getDb().collection("transactions"),
  reviews: () => getDb().collection("reviews"),
  notifications: () => getDb().collection("notifications"),
  newsletterSubscribers: () => getDb().collection("newsletterSubscribers"),
  contactMessages: () => getDb().collection("contactMessages"),
};
