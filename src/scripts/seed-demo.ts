import { ObjectId } from "mongodb";
import { closeDatabase, Collections, connectDatabase } from "../config/database.js";

const DEMO_CUSTOMERS = [
  {
    key: "nadia",
    name: "Nadia Rahman",
    email: "demo.nadia@caterpro.example",
    phone: "+880 1712-100201",
    address: "House 14, Road 7, Dhanmondi, Dhaka",
  },
  {
    key: "arif",
    name: "Arif Hossain",
    email: "demo.arif@caterpro.example",
    phone: "+880 1712-100202",
    address: "Apartment 5B, Gulshan 1, Dhaka",
  },
  {
    key: "samira",
    name: "Samira Chowdhury",
    email: "demo.samira@caterpro.example",
    phone: "+880 1712-100203",
    address: "Sector 4, Uttara, Dhaka",
  },
];

function monthsAgo(months: number, day = 15): Date {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  d.setDate(day);
  d.setHours(12, 0, 0, 0);
  return d;
}

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(18, 0, 0, 0);
  return d;
}

async function seedDemo() {
  await connectDatabase();
  const db = (await import("../config/database.js")).getDb();

  // Check if demo data already seeded
  const existingDemo = await Collections.bookings().countDocuments({
    bookingCode: { $regex: /^CP-DEMO-/ },
  });
  if (existingDemo > 0) {
    console.log(`Demo data already exists (${existingDemo} CP-DEMO-* bookings). Skipping duplicates.`);
    await closeDatabase();
    return;
  }

  // Load existing packages & categories
  const packages = await Collections.packages().find({ isArchived: { $ne: true } }).toArray();
  const categories = await Collections.categories().find({}).toArray();
  const catMap = new Map(categories.map((c) => [String(c._id), String(c.name)]));

  if (packages.length === 0) {
    console.error("No packages found. Run `npm run seed` first.");
    await closeDatabase();
    process.exit(1);
  }

  const managers = await Collections.users().find({ role: "manager" }).toArray();
  const mgrMap = new Map<string, Record<string, unknown>>();
  for (const m of managers) {
    if (m.id) mgrMap.set(String(m.id), m);
    mgrMap.set(String(m._id), m);
  }

  // 1. Seed Demo Customers (display/testing records)
  const customerMap: Record<string, { id: string; name: string; email: string }> = {};
  for (const dc of DEMO_CUSTOMERS) {
    const existing = await Collections.users().findOne({ email: dc.email });
    if (existing) {
      customerMap[dc.key] = {
        id: existing.id ? String(existing.id) : String(existing._id),
        name: String(existing.name),
        email: String(existing.email),
      };
    } else {
      const id = new ObjectId().toString();
      await Collections.users().insertOne({
        id,
        name: dc.name,
        email: dc.email,
        emailVerified: true,
        role: "customer",
        accountStatus: "active",
        phone: dc.phone,
        address: dc.address,
        createdAt: monthsAgo(3, 5),
        updatedAt: monthsAgo(3, 5),
      });
      customerMap[dc.key] = { id, name: dc.name, email: dc.email };
    }
  }

  const findPkg = (namePart: string) =>
    packages.find((p) => String(p.name).toLowerCase().includes(namePart.toLowerCase())) || packages[0];

  const demoSpecs = [
    {
      code: "CP-DEMO-1001",
      customer: customerMap.nadia,
      pkg: findPkg("Royal Shahi"),
      eventType: "Wedding Reception",
      eventDate: monthsAgo(2, 18),
      createdAt: monthsAgo(2, 2),
      eventLocation: "Radisson Blu Water Garden, Dhaka",
      guestCount: 150,
      bookingStatus: "completed",
      paymentStatus: "paid",
      tranId: "CPTXN-DEMO-1001",
      method: "VISA",
      review: {
        rating: 5,
        comment:
          "The Mutton Kacchi Biryani and Borhani were unforgettable. Every single guest praised the presentation and punctual buffet setup.",
      },
    },
    {
      code: "CP-DEMO-1002",
      customer: customerMap.arif,
      pkg: findPkg("Executive Corporate"),
      eventType: "Annual Summit Lunch",
      eventDate: monthsAgo(1, 20),
      createdAt: monthsAgo(1, 8),
      eventLocation: "Westin Ballroom, Gulshan 2, Dhaka",
      guestCount: 60,
      bookingStatus: "completed",
      paymentStatus: "paid",
      tranId: "CPTXN-DEMO-1002",
      method: "bKash",
      review: {
        rating: 5,
        comment:
          "Seamless corporate service from start to finish. Setup was completed early and the lemon butter fish was a huge hit.",
      },
    },
    {
      code: "CP-DEMO-1003",
      customer: customerMap.samira,
      pkg: findPkg("Garden BBQ"),
      eventType: "Anniversary Lawn Party",
      eventDate: monthsAgo(1, 26),
      createdAt: monthsAgo(1, 14),
      eventLocation: "Baridhara Diplomatic Zone Lawn, Dhaka",
      guestCount: 55,
      bookingStatus: "completed",
      paymentStatus: "paid",
      tranId: "CPTXN-DEMO-1003",
      method: "MasterCard",
      review: {
        rating: 4,
        comment:
          "Wonderful outdoor atmosphere with hot charcoal kebabs served live. Would definitely book Atelier Table again.",
      },
    },
    {
      code: "CP-DEMO-1004",
      customer: customerMap.nadia,
      pkg: findPkg("Heritage Family"),
      eventType: "Family Dawat",
      eventDate: monthsAgo(0, 8),
      createdAt: monthsAgo(0, 2),
      eventLocation: "House 14, Road 7, Dhanmondi, Dhaka",
      guestCount: 30,
      bookingStatus: "completed",
      paymentStatus: "paid",
      tranId: "CPTXN-DEMO-1004",
      method: "Nagad",
      review: null,
    },
    {
      code: "CP-DEMO-1005",
      customer: customerMap.arif,
      pkg: findPkg("Continental Wedding"),
      eventType: "Engagement Dinner",
      eventDate: monthsAgo(0, 12),
      createdAt: monthsAgo(0, 4),
      eventLocation: "Lakeshore Hotel Banani, Dhaka",
      guestCount: 90,
      bookingStatus: "completed",
      paymentStatus: "unpaid", // Completed awaiting payment!
      tranId: null,
      method: null,
      review: null,
    },
    {
      code: "CP-DEMO-1006",
      customer: customerMap.samira,
      pkg: findPkg("Birthday"),
      eventType: "30th Birthday Party",
      eventDate: daysFromNow(3),
      createdAt: monthsAgo(0, 18),
      eventLocation: "Uttara Club Rooftop, Dhaka",
      guestCount: 45,
      bookingStatus: "in_progress",
      paymentStatus: "unpaid",
      tranId: null,
      method: null,
      review: null,
    },
    {
      code: "CP-DEMO-1007",
      customer: customerMap.nadia,
      pkg: findPkg("Royal Shahi"),
      eventType: "Holud Night Feast",
      eventDate: daysFromNow(9),
      createdAt: monthsAgo(0, 20),
      eventLocation: "Army Golf Club, Dhaka",
      guestCount: 120,
      bookingStatus: "preparation",
      paymentStatus: "unpaid",
      tranId: null,
      method: null,
      review: null,
    },
    {
      code: "CP-DEMO-1008",
      customer: customerMap.arif,
      pkg: findPkg("Executive Corporate"),
      eventType: "Board Strategy Dinner",
      eventDate: daysFromNow(14),
      createdAt: new Date(),
      eventLocation: "Banani Corporate Tower, Dhaka",
      guestCount: 35,
      bookingStatus: "pending",
      paymentStatus: "unpaid",
      tranId: null,
      method: null,
      review: null,
    },
  ];

  for (const spec of demoSpecs) {
    const pkg = spec.pkg;
    const pricePerPerson = Number(pkg.pricePerPerson);
    const totalAmount = pricePerPerson * spec.guestCount;
    const mgr = mgrMap.get(String(pkg.managerId));

    const bookingDoc = {
      bookingCode: spec.code,
      customerId: spec.customer.id,
      customerName: spec.customer.name,
      customerEmail: spec.customer.email,
      managerId: String(pkg.managerId),
      packageId: pkg._id,
      packageSnapshot: {
        name: String(pkg.name),
        description: String(pkg.description),
        image: String(pkg.image),
        categoryName: catMap.get(String(pkg.categoryId)) || "Catering",
        pricePerPerson,
        minimumGuests: Number(pkg.minimumGuests),
        menuItems: Array.isArray(pkg.menuItems) ? pkg.menuItems : [],
        managerName: mgr ? String(mgr.name) : "Partner",
        businessName: mgr?.businessName ? String(mgr.businessName) : undefined,
      },
      eventType: spec.eventType,
      eventDate: spec.eventDate,
      eventLocation: spec.eventLocation,
      guestCount: spec.guestCount,
      specialInstructions: "Demo booking record for dashboard preview.",
      pricePerPerson,
      totalAmount,
      bookingStatus: spec.bookingStatus,
      paymentStatus: spec.paymentStatus,
      statusHistory: [
        {
          status: "pending",
          updatedAt: spec.createdAt,
          updatedBy: spec.customer.id,
          note: "Booking request submitted",
        },
        ...(spec.bookingStatus !== "pending"
          ? [
              {
                status: spec.bookingStatus,
                updatedAt: spec.eventDate,
                updatedBy: String(pkg.managerId),
                note: `Status updated to ${spec.bookingStatus.replace("_", " ")}`,
              },
            ]
          : []),
      ],
      ...(spec.tranId ? { paidTransactionId: spec.tranId } : {}),
      createdAt: spec.createdAt,
      updatedAt: spec.eventDate,
    };

    const bookingRes = await Collections.bookings().insertOne(bookingDoc);

    if (spec.paymentStatus === "paid" && spec.tranId) {
      await Collections.transactions().insertOne({
        transactionId: spec.tranId,
        bookingId: bookingRes.insertedId,
        bookingCode: spec.code,
        customerId: spec.customer.id,
        customerName: spec.customer.name,
        managerId: String(pkg.managerId),
        amount: totalAmount,
        currency: "BDT",
        paymentMethod: spec.method || "SSLCommerz",
        status: "paid",
        verificationStatus: "verified",
        valId: `DEMO-VAL-${spec.code}`,
        verifiedAt: spec.eventDate,
        createdAt: spec.eventDate,
        updatedAt: spec.eventDate,
      });
    }

    if (spec.review) {
      await Collections.reviews().insertOne({
        customerId: spec.customer.id,
        customerName: spec.customer.name,
        managerId: String(pkg.managerId),
        packageId: pkg._id,
        packageName: String(pkg.name),
        bookingId: bookingRes.insertedId,
        rating: spec.review.rating,
        comment: spec.review.comment,
        createdAt: spec.eventDate,
      });
    }
  }

  console.log(
    `Seeded demo data: ${DEMO_CUSTOMERS.length} customers, ${demoSpecs.length} bookings, 4 verified transactions, and 3 reviews.`
  );
  console.log("All demo bookings are prefixed with CP-DEMO-* for easy identification.");
  await closeDatabase();
  void db;
}

seedDemo().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});
