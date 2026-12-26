import { ObjectId } from "mongodb";
import { closeDatabase, Collections, connectDatabase } from "../config/database.js";

const DEFAULT_CATEGORIES = [
  {
    name: "Wedding Catering",
    slug: "wedding-catering",
    description:
      "Grand multi-course banquets, traditional royal feasts, and live culinary stations crafted for unforgettable wedding celebrations.",
    image:
      "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80",
    isActive: true,
  },
  {
    name: "Corporate Catering",
    slug: "corporate-catering",
    description:
      "Executive luncheons, conference dining, and refined refreshment spreads designed for seamless business events.",
    image:
      "https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=80",
    isActive: true,
  },
  {
    name: "Birthday Catering",
    slug: "birthday-catering",
    description:
      "Vibrant appetizers, crowd-pleasing mains, and artisanal dessert spreads tailored for milestone birthdays.",
    image:
      "https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?auto=format&fit=crop&w=1200&q=80",
    isActive: true,
  },
  {
    name: "Outdoor Catering",
    slug: "outdoor-catering",
    description:
      "Garden soirées, live grill stations, and weather-ready buffet setups for open-air gatherings and estates.",
    image:
      "https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=1200&q=80",
    isActive: true,
  },
  {
    name: "Family Gatherings",
    slug: "family-gatherings",
    description:
      "Warm, comforting heritage menus and intimate family-style platters made for cherished home celebrations.",
    image:
      "https://images.unsplash.com/photo-1547573854-74d2a71d0826?auto=format&fit=crop&w=1200&q=80",
    isActive: true,
  },
];

const PARTNER_PROFILES = [
  {
    key: "royal-feast",
    email: "partner.royalfeast@caterpro.example",
    name: "Tariq Mahmud",
    businessName: "Royal Feast Catering",
    businessDescription:
      "Dhaka's signature heritage wedding and grand banquet caterer specializing in slow-cooked Mughlai & Bengali royal spreads.",
    businessAddress: "Banani Road 11, Dhaka 1213",
    phone: "+880 1711-000101",
  },
  {
    key: "atelier-table",
    email: "partner.ateliertable@caterpro.example",
    name: "Farhana Ahmed",
    businessName: "Atelier Table Events",
    businessDescription:
      "Modern corporate dining, garden soirées, and boutique buffet curation with refined presentation and attentive staff.",
    businessAddress: "Gulshan 2, Dhaka 1212",
    phone: "+880 1711-000102",
  },
];

function buildPackages(categoryIds: Record<string, ObjectId>, partnerIds: Record<string, string>) {
  return [
    {
      name: "Royal Shahi Wedding Banquet",
      description:
        "An opulent traditional wedding feast featuring slow-cooked Mutton Kacchi Biryani, aromatic kebabs, saffron-infused desserts, and full silver-chafing banquet presentation.",
      categoryId: categoryIds["wedding-catering"],
      managerId: partnerIds["royal-feast"],
      image:
        "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80",
      gallery: [
        "https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=1200&q=80",
      ],
      pricePerPerson: 1250,
      minimumGuests: 100,
      isFeatured: true,
      isPublished: true,
      additionalInfo:
        "Includes buffet setup, chafing dishes, uniformed service staff, and complimentary menu tasting cards.",
      menuItems: [
        {
          id: "w1-1",
          name: "Chicken Shami Kebab & Mint Chutney",
          description: "Spiced tender chicken patties seared golden with fresh coriander-mint dip.",
          foodCategory: "Appetizer",
        },
        {
          id: "w1-2",
          name: "Signature Mutton Kacchi Biryani",
          description: "Basmati rice layered with marinated mutton, saffron, fried onions, and spiced potatoes.",
          foodCategory: "Main Course",
        },
        {
          id: "w1-3",
          name: "Chicken Roast (Biye Bari Style)",
          description: "Creamy slow-braised chicken quarters infused with cardamom, ghee, and rose water.",
          foodCategory: "Main Course",
        },
        {
          id: "w1-4",
          name: "Shahi Jorda & Firni Duo",
          description: "Saffron-tinted sweet rice garnished with nuts alongside chilled earthen-pot firni.",
          foodCategory: "Dessert",
        },
        {
          id: "w1-5",
          name: "Classic Borhani",
          description: "Chilled spiced yogurt drink blended with mint, roasted cumin, and black salt.",
          foodCategory: "Beverage",
        },
      ],
    },
    {
      name: "Grand Continental Wedding Buffet",
      description:
        "A contemporary wedding dining experience blending herb-roasted continental mains, artisan starters, and an elegant pastry dessert table.",
      categoryId: categoryIds["wedding-catering"],
      managerId: partnerIds["atelier-table"],
      image:
        "https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=1200&q=80",
      gallery: [],
      pricePerPerson: 1450,
      minimumGuests: 80,
      isFeatured: true,
      isPublished: true,
      additionalInfo: "Ideal for indoor ballroom receptions and modern lawn weddings.",
      menuItems: [
        {
          id: "w2-1",
          name: "Smoked Chicken Canapés & Bruschetta",
          description: "Toasted artisan baguette topped with smoked chicken mousse and roasted tomato basil.",
          foodCategory: "Appetizer",
        },
        {
          id: "w2-2",
          name: "Herb-Crusted Grilled Chicken & Beef Medallions",
          description: "Served with black pepper jus, garlic mashed potatoes, and seasonal buttered greens.",
          foodCategory: "Main Course",
        },
        {
          id: "w2-3",
          name: "Creamy Alfredo Penne Pasta",
          description: "Al dente penne tossed in aged parmesan cream sauce with sautéed mushrooms.",
          foodCategory: "Main Course",
        },
        {
          id: "w2-4",
          name: "Belgian Chocolate Mousse & Cheesecake Bites",
          description: "Assorted chilled mousse cups paired with berry-glazed mini cheesecakes.",
          foodCategory: "Dessert",
        },
        {
          id: "w2-5",
          name: "Sparkling Mint Lime Cooler",
          description: "Refreshing citrus spritz garnished with fresh mint leaves.",
          foodCategory: "Beverage",
        },
      ],
    },
    {
      name: "Executive Corporate Luncheon",
      description:
        "Designed for board meetings, seminars, and corporate summits. Clean, punctual buffet service with balanced gourmet flavors.",
      categoryId: categoryIds["corporate-catering"],
      managerId: partnerIds["atelier-table"],
      image:
        "https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1200&q=80",
      gallery: [],
      pricePerPerson: 750,
      minimumGuests: 25,
      isFeatured: true,
      isPublished: true,
      additionalInfo: "Zero-hassle setup completed 45 minutes prior to scheduled lunch break.",
      menuItems: [
        {
          id: "c1-1",
          name: "Crispy Chicken Spring Rolls",
          description: "Golden pastry rolls stuffed with spiced julienne vegetables and chicken.",
          foodCategory: "Appetizer",
        },
        {
          id: "c1-2",
          name: "Fragrant Fried Rice & Chili Chicken",
          description: "Wok-tossed basmati rice served with savory chili chicken and mixed vegetables.",
          foodCategory: "Main Course",
        },
        {
          id: "c1-3",
          name: "Lemon Butter Grilled Fish",
          description: "Delicate white fish fillet finished in citrus herb butter sauce.",
          foodCategory: "Main Course",
        },
        {
          id: "c1-4",
          name: "Caramel Custard Pudding",
          description: "Silky baked vanilla custard with rich amber caramel glaze.",
          foodCategory: "Dessert",
        },
        {
          id: "c1-5",
          name: "Iced Lemon Tea & Bottled Water",
          description: "Chilled brewed black tea infused with fresh lemon.",
          foodCategory: "Beverage",
        },
      ],
    },
    {
      name: "Milestone Birthday Celebration Spread",
      description:
        "A lively, crowd-pleasing buffet loaded with finger foods, rich mains, and indulgent sweet treats crafted for unforgettable birthday parties.",
      categoryId: categoryIds["birthday-catering"],
      managerId: partnerIds["royal-feast"],
      image:
        "https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?auto=format&fit=crop&w=1200&q=80",
      gallery: [],
      pricePerPerson: 650,
      minimumGuests: 30,
      isFeatured: true,
      isPublished: true,
      additionalInfo: "Great for rooftop parties, home celebrations, and banquet halls.",
      menuItems: [
        {
          id: "b1-1",
          name: "Peri-Peri Chicken Wings & Loaded Fries",
          description: "Crisp glazed wings served alongside seasoned golden potato fries.",
          foodCategory: "Appetizer",
        },
        {
          id: "b1-2",
          name: "Hyderabadi Chicken Dum Biryani",
          description: "Slow-steamed spiced chicken and long-grain rice served with raita.",
          foodCategory: "Main Course",
        },
        {
          id: "b1-3",
          name: "Classic Beef Lasagna",
          description: "Oven-baked pasta layers with savory meat ragù and melted mozzarella.",
          foodCategory: "Main Course",
        },
        {
          id: "b1-4",
          name: "Fudge Brownie Bites & Vanilla Cream",
          description: "Rich dark chocolate squares served with whipped cream.",
          foodCategory: "Dessert",
        },
        {
          id: "b1-5",
          name: "Strawberry Mint Mocktail",
          description: "Chilled fruity refresher perfect for all ages.",
          foodCategory: "Beverage",
        },
      ],
    },
    {
      name: "Garden BBQ & Outdoor Soirée",
      description:
        "A vibrant open-air grill buffet featuring charcoal-seared skewers, warm flatbreads, fresh salads, and chilled coolers for outdoor evenings.",
      categoryId: categoryIds["outdoor-catering"],
      managerId: partnerIds["atelier-table"],
      image:
        "https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?auto=format&fit=crop&w=1200&q=80",
      gallery: [],
      pricePerPerson: 950,
      minimumGuests: 40,
      isFeatured: true,
      isPublished: true,
      additionalInfo: "Live charcoal BBQ station included for open lawns, terraces, and resorts.",
      menuItems: [
        {
          id: "o1-1",
          name: "Grilled Corn & Herb Garlic Bread",
          description: "Char-grilled sweet corn buttered with lime and roasted garlic baguettes.",
          foodCategory: "Appetizer",
        },
        {
          id: "o1-2",
          name: "Charcoal Chicken Reshmi & Beef Seekh Kebabs",
          description: "Skewered over live coals and served hot with garlic naan and tamarind chutney.",
          foodCategory: "Main Course",
        },
        {
          id: "o1-3",
          name: "Smoked Vegetable Pulao",
          description: "Aromatic rice infused with roasted whole spices and garden vegetables.",
          foodCategory: "Main Course",
        },
        {
          id: "o1-4",
          name: "Warm Gulab Jamun",
          description: "Soft milk dumplings steeped in fragrant cardamom rose syrup.",
          foodCategory: "Dessert",
        },
        {
          id: "o1-5",
          name: "Fresh Watermelon Basil Cooler",
          description: "Pressed chilled watermelon juice with a hint of sweet basil.",
          foodCategory: "Beverage",
        },
      ],
    },
    {
      name: "Intimate Heritage Family Feast",
      description:
        "Warm, comforting homestyle Bengali & Mughlai classics crafted for anniversary dinners, dawat gatherings, and cherished family reunions.",
      categoryId: categoryIds["family-gatherings"],
      managerId: partnerIds["royal-feast"],
      image:
        "https://images.unsplash.com/photo-1547573854-74d2a71d0826?auto=format&fit=crop&w=1200&q=80",
      gallery: [],
      pricePerPerson: 580,
      minimumGuests: 20,
      isFeatured: true,
      isPublished: true,
      additionalInfo: "Delivered hot in insulated chafing trays with full serving utensils.",
      menuItems: [
        {
          id: "f1-1",
          name: "Crispy Beguni & Potato Chops",
          description: "Classic homestyle fritters served fresh with tangy kasundi dip.",
          foodCategory: "Appetizer",
        },
        {
          id: "f1-2",
          name: "Aromatic Morog Polao",
          description: "Fragrant ghee-cooked chinigura rice layered with spiced tender chicken.",
          foodCategory: "Main Course",
        },
        {
          id: "f1-3",
          name: "Slow-Cooked Beef Bhuna",
          description: "Rich dark-spiced beef simmered until melt-in-the-mouth tender.",
          foodCategory: "Main Course",
        },
        {
          id: "f1-4",
          name: "Sweet Mishti Doi",
          description: "Traditional caramelized yogurt set in clay pots.",
          foodCategory: "Dessert",
        },
        {
          id: "f1-5",
          name: "Chilled Mango Lassi",
          description: "Creamy yogurt blended with ripe sweet mango.",
          foodCategory: "Beverage",
        },
      ],
    },
  ];
}

async function seed() {
  await connectDatabase();
  const now = new Date();

  // 1. Seed Categories
  const categoryIds: Record<string, ObjectId> = {};
  for (const cat of DEFAULT_CATEGORIES) {
    const existing = await Collections.categories().findOne({ slug: cat.slug });
    if (existing) {
      categoryIds[cat.slug] = existing._id as ObjectId;
    } else {
      const inserted = await Collections.categories().insertOne({
        ...cat,
        createdAt: now,
        updatedAt: now,
      });
      categoryIds[cat.slug] = inserted.insertedId;
    }
  }

  // 2. Seed Partner business profiles (no login passwords — safe catalog display profiles)
  const partnerIds: Record<string, string> = {};
  for (const p of PARTNER_PROFILES) {
    const existing = await Collections.users().findOne({ email: p.email });
    if (existing) {
      partnerIds[p.key] = existing.id ? String(existing.id) : String(existing._id);
    } else {
      const newId = new ObjectId().toString();
      await Collections.users().insertOne({
        id: newId,
        name: p.name,
        email: p.email,
        emailVerified: true,
        role: "manager",
        accountStatus: "active",
        phone: p.phone,
        businessName: p.businessName,
        businessDescription: p.businessDescription,
        businessAddress: p.businessAddress,
        createdAt: now,
        updatedAt: now,
      });
      partnerIds[p.key] = newId;
    }
  }

  // 3. Seed Catering Packages (idempotent by name)
  const packagesToSeed = buildPackages(categoryIds, partnerIds);
  let insertedCount = 0;
  for (const pkg of packagesToSeed) {
    const exists = await Collections.packages().findOne({ name: pkg.name });
    if (!exists) {
      await Collections.packages().insertOne({
        ...pkg,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
      insertedCount++;
    }
  }

  console.log(`Verified ${DEFAULT_CATEGORIES.length} categories and ${packagesToSeed.length} catering packages (${insertedCount} newly added).`);
  console.log("No fake reviews, bookings, transactions, or passwords were seeded.");

  await closeDatabase();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
