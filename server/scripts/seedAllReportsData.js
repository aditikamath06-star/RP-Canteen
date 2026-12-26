const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const BranchOrder = require('../models/BranchOrder');
const Menu = require('../models/Menu');
const User = require('../models/User');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const SUPPLIERS_BY_CATEGORY = {
  'Grains & Pulses': ['Sri Lakshmi Traders', 'Annapurna Agro Mills', 'Metro Cash & Carry'],
  Vegetables: ['KR Market Wholesale', 'Hopcoms Fresh', 'Local Farm Direct'],
  Dairy: ['Nandini Dairy Depot', 'Sri Ganesh Milk Agency'],
  'Oils & Ghee': ['Metro Cash & Carry', 'Sri Lakshmi Traders', 'KMF Wholesale'],
  'Spices & Condiments': ['Byadgi Spice Mart', 'Sri Lakshmi Traders', 'Metro Cash & Carry'],
  Flours: ['Annapurna Agro Mills', 'Sri Lakshmi Traders'],
  'Beverages & Tea': ['Chikmagalur Estate Traders', 'Metro Cash & Carry'],
  'Bakery & Snacks': ['Sri Balaji Distributors', 'Metro Cash & Carry'],
  'General Groceries': ['Sri Lakshmi Traders', 'Metro Cash & Carry', 'KR Market Wholesale'],
};

function getPastDate(now, daysAgo, hour = 10) {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 10 + Math.floor(Math.random() * 40), 0, 0);
  return d;
}

function toDateStr(d) {
  return d.toISOString().split('T')[0];
}

async function seedAllReports() {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('[Reports Seed] Connected to MongoDB:', mongoose.connection.name);

  const headUser = (await User.findOne({ role: 'head' })) || (await User.findOne({}));
  if (!headUser) throw new Error('No head user found.');

  const invItems = await Inventory.find({ isArchived: { $ne: true } }).sort({ category: 1, name: 1 }).lean();
  if (invItems.length === 0) throw new Error('No active inventory items found.');

  const now = new Date();
  const performedByName = headUser.fullName || headUser.username || 'Head of Canteen';

  // -------------------------------------------------------------------------
  // 1. CONSUMPTION & HISTORICAL PURCHASE MOVEMENTS
  //    Keep the 78 recent "Weekly purchase batch from ..." entries intact!
  // -------------------------------------------------------------------------
  const delConsumed = await StockMovement.deleteMany({
    reason: {
      $in: [
        'Daily kitchen food preparation',
        'Kitchen cooking batch consumption',
        'Routine canteen meal preparation',
        'Monthly inventory replenishment from trusted supplier',
        'Bulk replenishment delivery from verified vendor',
        'Authorized weekly kitchen restock replenishment',
      ],
    },
  });
  console.log(`[Reports Seed] Cleared ${delConsumed.deletedCount} old generic report movements.`);

  // Also ensure we don't duplicate older yearly purchases on re-run
  await StockMovement.deleteMany({ reason: /^Scheduled monthly procurement from/ });

  const movements = [];

  // Pick 12 key items for rich, consistent consumption & burn-rate rows
  const focusItems = invItems.slice(0, Math.min(14, invItems.length));

  // Weekly consumption (days 1 to 6) - daily entries for realistic burn rates
  for (let d = 1; d <= 6; d++) {
    for (let k = 0; k < 5; k++) {
      const it = focusItems[(d * 3 + k) % focusItems.length];
      const baseQty = Math.max(1, Math.min(6, Math.ceil((it.currentQuantity || 10) * 0.08)));
      const qty = Math.max(1, baseQty + (k % 3));
      const pDate = getPastDate(now, d, 11 + (k % 5));
      movements.push({
        inventoryItem: it._id,
        itemNameSnapshot: it.name,
        movementType: 'consumed',
        previousQuantity: (it.currentQuantity || 0) + qty,
        changeQuantity: -qty,
        resultingQuantity: Math.max(0, it.currentQuantity || 0),
        unit: it.unit,
        reason: 'Daily kitchen food preparation',
        performedBy: headUser._id,
        performedByName,
        performedByRole: 'head',
        createdAt: pDate,
        updatedAt: pDate,
      });
    }
  }

  // Monthly consumption (days 7 to 29)
  for (let d = 7; d <= 29; d += 2) {
    for (let k = 0; k < 4; k++) {
      const it = focusItems[(d + k * 2) % focusItems.length];
      const baseQty = Math.max(1, Math.min(8, Math.ceil((it.currentQuantity || 12) * 0.1)));
      const qty = Math.max(1, baseQty + (d % 3));
      const pDate = getPastDate(now, d, 12 + (k % 4));
      movements.push({
        inventoryItem: it._id,
        itemNameSnapshot: it.name,
        movementType: 'consumed',
        previousQuantity: (it.currentQuantity || 0) + qty,
        changeQuantity: -qty,
        resultingQuantity: Math.max(0, it.currentQuantity || 0),
        unit: it.unit,
        reason: 'Kitchen cooking batch consumption',
        performedBy: headUser._id,
        performedByName,
        performedByRole: 'head',
        createdAt: pDate,
        updatedAt: pDate,
      });
    }
  }

  // Yearly consumption + monthly historical purchases (days 35 to 335, every 30 days)
  // Gives real multi-month trend lines in Yearly (365d) and All-Time Rate Analysis!
  for (let mIdx = 1; mIdx <= 11; mIdx++) {
    const daysAgo = 30 * mIdx + 5;
    const seasonalFactor = 0.88 + (mIdx % 5) * 0.045; // smooth seasonal price fluctuation

    focusItems.forEach((it, i) => {
      const cDate = getPastDate(now, daysAgo - 2, 13);
      const cQty = Math.max(4, Math.round(((it.currentQuantity || 15) * 0.25) + (i % 4) * 3));
      movements.push({
        inventoryItem: it._id,
        itemNameSnapshot: it.name,
        movementType: 'consumed',
        previousQuantity: (it.currentQuantity || 0) + cQty,
        changeQuantity: -cQty,
        resultingQuantity: Math.max(0, it.currentQuantity || 0),
        unit: it.unit,
        reason: 'Routine canteen meal preparation',
        performedBy: headUser._id,
        performedByName,
        performedByRole: 'head',
        createdAt: cDate,
        updatedAt: cDate,
      });

      const suppliers = SUPPLIERS_BY_CATEGORY[it.category] || SUPPLIERS_BY_CATEGORY['General Groceries'];
      const sup = suppliers[(mIdx + i) % suppliers.length];
      const basePrice = Number(it.unitPrice) > 0 ? Number(it.unitPrice) : 75;
      const histRate = Number((basePrice * seasonalFactor * (0.95 + ((i + mIdx) % 3) * 0.035)).toFixed(2));
      const pQty = Math.max(5, Math.round(cQty * 1.15));
      const pDate = getPastDate(now, daysAgo, 9);
      movements.push({
        inventoryItem: it._id,
        itemNameSnapshot: it.name,
        movementType: 'received',
        previousQuantity: Math.max(0, (it.currentQuantity || 0) - Math.round(pQty * 0.3)),
        changeQuantity: pQty,
        resultingQuantity: (it.currentQuantity || 0) + Math.round(pQty * 0.7),
        unit: it.unit,
        unitPrice: histRate,
        totalCost: Number((histRate * pQty).toFixed(2)),
        supplier: sup,
        reason: `Scheduled monthly procurement from ${sup}`,
        performedBy: headUser._id,
        performedByName,
        performedByRole: 'head',
        createdAt: pDate,
        updatedAt: pDate,
      });
    });
  }

  await StockMovement.insertMany(movements);
  console.log(`[Reports Seed] Inserted ${movements.length} consumption & historical procurement movements.`);

  // -------------------------------------------------------------------------
  // 2. BRANCH ORDER DEDUCTIONS HISTORY (Weekly, Monthly, Yearly diners!)
  // -------------------------------------------------------------------------
  const branchOrders = await BranchOrder.find({ orderType: 'daily_recurring' });

  for (const bo of branchOrders) {
    const dr = bo.dailyRecurring || {};
    const bBase = dr.breakfastCount || 10;
    const lBase = dr.lunchCount || 25;
    const sBase = dr.snacksCount || 10;
    const dBase = dr.dinnerCount || 0;

    const history = [];
    // Daily entries for the last 29 days (full Weekly & Monthly charts!)
    for (let d = 0; d <= 29; d++) {
      const dateObj = getPastDate(now, d, 8);
      // Skip Sundays lightly (reduced attendance)
      const isSunday = dateObj.getDay() === 0;
      const mult = isSunday ? 0.35 : 0.9 + ((d + bo.branchId.length) % 5) * 0.05;
      const dStr = toDateStr(dateObj);

      if (bBase > 0) {
        history.push({
          date: dStr,
          mealSession: 'Breakfast',
          peopleCount: Math.max(2, Math.round(bBase * mult)),
          deductedAt: getPastDate(now, d, 8),
        });
      }
      if (lBase > 0) {
        history.push({
          date: dStr,
          mealSession: 'Lunch',
          peopleCount: Math.max(4, Math.round(lBase * mult)),
          deductedAt: getPastDate(now, d, 13),
        });
      }
      if (sBase > 0) {
        history.push({
          date: dStr,
          mealSession: 'Evening Snacks',
          peopleCount: Math.max(2, Math.round(sBase * mult)),
          deductedAt: getPastDate(now, d, 16),
        });
      }
      if (dBase > 0) {
        history.push({
          date: dStr,
          mealSession: 'Dinner',
          peopleCount: Math.max(2, Math.round(dBase * mult)),
          deductedAt: getPastDate(now, d, 20),
        });
      }
    }

    // Monthly aggregate points for days 35 to 360 so Yearly trend bars look full
    for (let d = 35; d <= 360; d += 7) {
      const dateObj = getPastDate(now, d, 13);
      const dStr = toDateStr(dateObj);
      const mult = 0.85 + ((d + bo.branchId.length) % 4) * 0.08;
      if (bBase > 0) {
        history.push({ date: dStr, mealSession: 'Breakfast', peopleCount: Math.round(bBase * mult), deductedAt: dateObj });
      }
      if (lBase > 0) {
        history.push({ date: dStr, mealSession: 'Lunch', peopleCount: Math.round(lBase * mult), deductedAt: dateObj });
      }
      if (sBase > 0) {
        history.push({ date: dStr, mealSession: 'Evening Snacks', peopleCount: Math.round(sBase * mult), deductedAt: dateObj });
      }
    }

    bo.dailyRecurring.deductionsHistory = history;
    await bo.save();
  }
  console.log(`[Reports Seed] Updated dining headcount history for ${branchOrders.length} branches.`);

  // -------------------------------------------------------------------------
  // 3. SPECIAL EVENT ORDERS IN PERIOD (Last 30 days)
  // -------------------------------------------------------------------------
  const sampleEventNames = [
    'Annual Parishat Trust Review Meeting',
    'Voluntary Blood Donation Camp Refreshments',
    'Ashtanga Yoga Teacher Training Lunch',
    'Mudranalaya Staff Foundation Day Bhojana',
  ];
  await BranchOrder.deleteMany({
    orderType: 'special_event',
    'specialEvent.eventName': { $in: sampleEventNames },
  });

  const specialEvents = [
    {
      branchId: 'head_office',
      branchNameEn: 'Rashtrotthana Head Office',
      branchNameKn: 'ಪ್ರಧಾನ ಕಚೇರಿ',
      orderType: 'special_event',
      status: 'approved',
      specialEvent: {
        eventName: sampleEventNames[0],
        eventDate: toDateStr(getPastDate(now, 4)),
        mealSession: 'Lunch',
        peopleCount: 45,
        requestedDishes: [
          { dishName: 'Bisi Bele Bath & Kara Boondi', dishNameKn: 'ಬಿಸಿಬೇಳೆ ಬಾತ್' },
          { dishName: 'Payasa', dishNameKn: 'ಪಾಯಸ' },
          { dishName: 'Curd Rice', dishNameKn: 'ಮೊಸರನ್ನ' },
        ],
      },
      createdBy: headUser._id,
      approvalDetails: { approvedBy: headUser._id, approvedAt: getPastDate(now, 5) },
    },
    {
      branchId: 'blood_bank',
      branchNameEn: 'Rashtrotthana Blood Centre',
      branchNameKn: 'ರಕ್ತನಿಧಿ',
      orderType: 'special_event',
      status: 'approved',
      specialEvent: {
        eventName: sampleEventNames[1],
        eventDate: toDateStr(getPastDate(now, 11)),
        mealSession: 'Evening Snacks',
        peopleCount: 80,
        requestedDishes: [
          { dishName: 'Vegetable Pulav', dishNameKn: 'ತರಕಾರಿ ಪಲಾವ್' },
          { dishName: 'Mysore Bonda & Chutney', dishNameKn: 'ಮೈಸೂರು ಬೋಂಡಾ' },
        ],
      },
      createdBy: headUser._id,
      approvalDetails: { approvedBy: headUser._id, approvedAt: getPastDate(now, 12) },
    },
    {
      branchId: 'ashtanga_yoga',
      branchNameEn: 'Rashtrotthana Ashtanga Yoga',
      branchNameKn: 'ಅಷ್ಟಾಂಗ ಯೋಗ',
      orderType: 'special_event',
      status: 'approved',
      specialEvent: {
        eventName: sampleEventNames[2],
        eventDate: toDateStr(getPastDate(now, 18)),
        mealSession: 'Breakfast',
        peopleCount: 35,
        requestedDishes: [
          { dishName: 'Ragi Idli & Sambar', dishNameKn: 'ರಾಗಿ ಇಡ್ಲಿ' },
          { dishName: 'Fresh Fruits & Kashaya', dishNameKn: 'ಹಣ್ಣುಗಳು ಮತ್ತು ಕಷಾಯ' },
        ],
      },
      createdBy: headUser._id,
      approvalDetails: { approvedBy: headUser._id, approvedAt: getPastDate(now, 19) },
    },
    {
      branchId: 'mudranalaya',
      branchNameEn: 'Rashtrotthana Mudranalaya',
      branchNameKn: 'ಮುದ್ರಣಾಲಯ',
      orderType: 'special_event',
      status: 'stock_deducted',
      specialEvent: {
        eventName: sampleEventNames[3],
        eventDate: toDateStr(getPastDate(now, 24)),
        mealSession: 'Lunch',
        peopleCount: 65,
        requestedDishes: [
          { dishName: 'Full South Indian Bhojana', dishNameKn: 'ಸಂಪೂರ್ಣ ದಕ್ಷಿಣ ಭಾರತೀಯ ಊಟ' },
          { dishName: 'Holige with Ghee', dishNameKn: 'ಹೋಳಿಗೆ' },
        ],
      },
      createdBy: headUser._id,
      approvalDetails: { approvedBy: headUser._id, approvedAt: getPastDate(now, 25), deductedAt: getPastDate(now, 24) },
    },
  ];
  await BranchOrder.insertMany(specialEvents);
  console.log(`[Reports Seed] Inserted ${specialEvents.length} special event records in the last 30 days.`);

  // -------------------------------------------------------------------------
  // 4. PUBLISHED MENUS WITH REALISTIC FOOD WASTAGE (Weekly, Monthly, Yearly)
  //    Never overwrites today's menu if it already exists!
  // -------------------------------------------------------------------------
  const todayStr = toDateStr(now);
  const sampleDishes = [
    { name: 'Thatte Idli & Crispy Medu Vada', nameKn: 'ತಟ್ಟೆ ಇಡ್ಲಿ ಮತ್ತು ಮೆದು ವಡೆ', category: 'Breakfast' },
    { name: 'Masala Dosa with Potato Palya', nameKn: 'ಮಸಾಲ ದೋಸೆ ಮತ್ತು ಆಲೂಗಡ್ಡೆ ಪಲ್ಯ', category: 'Breakfast' },
    { name: 'Full South Indian Bhojana', nameKn: 'ಸಂಪೂರ್ಣ ದಕ್ಷಿಣ ಭಾರತೀಯ ಊಟ', category: 'Lunch' },
    { name: 'Bisi Bele Bath with Kara Boondi', nameKn: 'ಬಿಸಿಬೇಳೆ ಬಾತ್ ಮತ್ತು ಖಾರಾ ಬೂಂದಿ', category: 'Lunch' },
    { name: 'Curd Rice with Pomegranate Tadka', nameKn: 'ಮೊಸರನ್ನ ದಾಳಿಂಬೆ ಒಗ್ಗರಣೆಯೊಂದಿಗೆ', category: 'Lunch' },
    { name: 'Mysore Bonda with Coconut Chutney', nameKn: 'ಮೈಸೂರು ಬೋಂಡಾ ತೆಂಗಿನಕಾಯಿ ಚಟ್ನಿ', category: 'Evening Snacks' },
  ];

  const wastageReasons = [
    'Surplus / Excess Preparation',
    'Low Attendance / Rainy Day',
    'Plate Leftovers',
    'Quality Check / Overcooked Batch',
  ];

  const wastageBranches = [
    { branchId: 'mudranalaya', branchNameEn: 'Mudranalaya', branchNameKn: 'ಮುದ್ರಣಾಲಯ', weight: 1.5 },
    { branchId: 'head_office', branchNameEn: 'Head Office', branchNameKn: 'ಪ್ರಧಾನ ಕಚೇರಿ', weight: 1.1 },
    { branchId: 'blood_bank', branchNameEn: 'Blood Centre', branchNameKn: 'ರಕ್ತನಿಧಿ', weight: 0.9 },
    { branchId: 'ashtanga_yoga', branchNameEn: 'Ashtanga Yoga', branchNameKn: 'ಅಷ್ಟಾಂಗ ಯೋಗ', weight: 0.65 },
    { branchId: 'samraksha', branchNameEn: 'Samraksha', branchNameKn: 'ಸಂರಕ್ಷಾ', weight: 0.5 },
    { branchId: 'main_canteen', branchNameEn: 'Main Canteen / General', branchNameKn: 'ಮುಖ್ಯ ಕ್ಯಾಂಟೀನ್ / ಸಾಮಾನ್ಯ', weight: 0.8 },
  ];

  const menuDays = [];
  for (let d = 1; d <= 6; d++) menuDays.push(d);
  for (let d = 8; d <= 29; d += 3) menuDays.push(d);
  for (let d = 40; d <= 340; d += 25) menuDays.push(d);

  let menusCreated = 0;
  let menusUpdated = 0;
  for (const d of menuDays) {
    const dStr = toDateStr(getPastDate(now, d));
    if (dStr === todayStr) continue;

    const buildBranchEntries = (idx) => {
      const count = 1 + ((d + idx) % 3); // 1–3 branches per wasted dish
      const entries = [];
      for (let b = 0; b < count; b++) {
        const branch = wastageBranches[(d + idx + b * 2) % wastageBranches.length];
        if (entries.some((e) => e.branchId === branch.branchId)) continue;
        const qty = Number((Math.max(0.3, (0.5 + ((d + idx + b) % 5) * 0.35) * branch.weight)).toFixed(1));
        entries.push({
          branchId: branch.branchId,
          branchNameEn: branch.branchNameEn,
          branchNameKn: branch.branchNameKn,
          quantity: qty,
          unit: 'kg',
          reason: wastageReasons[(d + idx + b) % wastageReasons.length],
          recordedAt: getPastDate(now, d, 16),
          recordedBy: performedByName,
        });
      }
      return entries;
    };

    const items = sampleDishes.map((dish, idx) => {
      const hasWaste = ((d + idx) % 3) !== 0;
      const branchEntries = hasWaste ? buildBranchEntries(idx) : [];
      const totalQty = Number(branchEntries.reduce((s, e) => s + e.quantity, 0).toFixed(2));
      const combinedReason = Array.from(new Set(branchEntries.map((e) => e.reason))).join(', ');
      return {
        ...dish,
        nameEn: dish.name,
        isAvailable: true,
        isVegetarian: true,
        displayOrder: idx + 1,
        wastage: {
          quantity: totalQty,
          unit: 'kg',
          reason: combinedReason,
          recordedBy: performedByName,
          recordedAt: getPastDate(now, d, 16),
          branchEntries,
        },
      };
    });

    const existing = await Menu.findOne({ date: dStr });
    if (!existing) {
      await Menu.create({
        date: dStr,
        status: 'published',
        publishedAt: getPastDate(now, d, 6),
        items,
      });
      menusCreated += 1;
    } else {
      // Backfill branchEntries on previously seeded past menus
      const hasBranchEntries = (existing.items || []).some(
        (i) => Array.isArray(i.wastage?.branchEntries) && i.wastage.branchEntries.length > 0
      );
      if (!hasBranchEntries) {
        existing.items = existing.items.map((it, idx) => {
          const hasWaste = Number(it.wastage?.quantity) > 0 || ((d + idx) % 3) !== 0;
          const branchEntries = hasWaste ? buildBranchEntries(idx) : [];
          const totalQty = Number(branchEntries.reduce((s, e) => s + e.quantity, 0).toFixed(2));
          const combinedReason = Array.from(new Set(branchEntries.map((e) => e.reason))).join(', ');
          return {
            ...it.toObject(),
            nameEn: it.nameEn || it.name,
            wastage: {
              quantity: totalQty,
              unit: 'kg',
              reason: combinedReason,
              recordedBy: performedByName,
              recordedAt: getPastDate(now, d, 16),
              branchEntries,
            },
          };
        });
        await existing.save();
        menusUpdated += 1;
      }
    }
  }
  console.log(`[Reports Seed] Menus processed: ${menusCreated} created, ${menusUpdated} updated with wastage logs.`);
  console.log('\n[Reports Seed] Complete! All report tabs now have fresh data for Weekly, Monthly, Yearly & All-Time views.');

  await mongoose.disconnect();
}

seedAllReports().catch((err) => {
  console.error('[Reports Seed Error]:', err);
  process.exit(1);
});
