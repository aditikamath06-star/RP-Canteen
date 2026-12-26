const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const User = require('../models/User');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const DEMO_REASON_PREFIX = 'Weekly purchase batch from';

// Category-appropriate suppliers so supplier comparison looks authentic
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

// Realistic price curve patterns (% delta relative to base unitPrice)
const RATE_PATTERNS = [
  // Strong upward trend (shows red hike badge & biggest hike KPI)
  { label: 'rising_sharp', multipliers: [0.92, 0.96, 1.0, 1.03, 1.08, 1.15], qtyMult: [1.0, 0.8, 1.2, 1.0, 0.9, 1.1] },
  // Volatile vegetable-style swing ending in drop (shows green drop badge)
  { label: 'dropping', multipliers: [1.14, 1.22, 1.08, 1.12, 1.02, 0.91], qtyMult: [0.8, 0.7, 1.1, 0.9, 1.2, 1.3] },
  // Gentle increase
  { label: 'rising_mild', multipliers: [0.96, 0.98, 0.97, 1.01, 1.03, 1.06], qtyMult: [1.0, 1.1, 0.9, 1.0, 1.2, 1.0] },
  // Dip then slight recovery (still lower than previous)
  { label: 'dip_recover', multipliers: [1.05, 1.02, 0.94, 0.97, 0.99, 0.95], qtyMult: [0.9, 1.0, 1.3, 1.1, 0.8, 1.0] },
  // Steady / minimal change
  { label: 'stable', multipliers: [1.0, 1.0, 0.99, 1.01, 1.0, 1.0], qtyMult: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0] },
  // Sharp drop (big savings!)
  { label: 'drop_sharp', multipliers: [1.18, 1.12, 1.08, 1.04, 0.98, 0.89], qtyMult: [0.7, 0.8, 1.0, 1.1, 1.2, 1.4] },
];

// Spread 6 purchase dates across the last 27 days (last 2 are within 7 days for Weekly view)
const DAYS_AGO_SLOTS = [27, 21, 15, 10, 5, 1];

function daysAgoDate(days, hourOffset = 9) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hourOffset, 15, 0, 0);
  return d;
}

function defaultBasePrice(item) {
  const cat = item.category || '';
  if (cat === 'Oils & Ghee') return 160;
  if (cat === 'Spices & Condiments') return 220;
  if (cat === 'Beverages & Tea') return 320;
  if (cat === 'Grains & Pulses') return 85;
  if (cat === 'Dairy') return 56;
  if (cat === 'Flours') return 52;
  if (cat === 'Vegetables') return 42;
  return 65;
}

function defaultBaseQty(item) {
  if (item.unit === 'l' || item.unit === 'kg') {
    if (item.category === 'Grains & Pulses' || item.category === 'Flours') return 25;
    if (item.category === 'Vegetables') return 15;
    if (item.category === 'Spices & Condiments') return 3;
    if (item.category === 'Beverages & Tea') return 5;
    return 10;
  }
  if (item.unit === 'g' || item.unit === 'ml') return 500;
  return 10;
}

async function run() {
  const isClear = process.argv.includes('--clear');
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('[Demo Seed] Connected to MongoDB:', mongoose.connection.name);

  if (isClear) {
    const res = await StockMovement.deleteMany({ reason: new RegExp(`^(\\[DEMO\\]\\s+)?${DEMO_REASON_PREFIX}`) });
    console.log(`[Demo Seed] Cleared ${res.deletedCount} seeded purchase movement records.`);
    await mongoose.disconnect();
    return;
  }

  // Always remove old seeded entries so re-running is idempotent
  const removed = await StockMovement.deleteMany({ reason: new RegExp(`^(\\[DEMO\\]\\s+)?${DEMO_REASON_PREFIX}`) });
  if (removed.deletedCount > 0) {
    console.log(`[Demo Seed] Removed ${removed.deletedCount} previous seeded entries.`);
  }

  const headUser = await User.findOne({ role: 'head' }).lean();
  if (!headUser) {
    throw new Error('No head user found in database.');
  }

  const allItems = await Inventory.find({ isArchived: { $ne: true } }).sort({ category: 1, name: 1 }).lean();
  if (allItems.length === 0) {
    throw new Error('No active inventory items found to seed rate history for.');
  }

  // Pick up to 14 diverse items across categories (max 3 per category first)
  const selected = [];
  const catCounts = {};
  for (const it of allItems) {
    if (selected.length >= 14) break;
    const cat = it.category || 'General Groceries';
    if ((catCounts[cat] || 0) < 2) {
      selected.push(it);
      catCounts[cat] = (catCounts[cat] || 0) + 1;
    }
  }
  for (const it of allItems) {
    if (selected.length >= 14) break;
    if (!selected.some((s) => s._id.toString() === it._id.toString())) {
      selected.push(it);
    }
  }

  const docs = [];

  selected.forEach((item, idx) => {
    const pattern = RATE_PATTERNS[idx % RATE_PATTERNS.length];
    const suppliers = SUPPLIERS_BY_CATEGORY[item.category] || SUPPLIERS_BY_CATEGORY['General Groceries'];
    const basePrice = Number(item.unitPrice) > 0 ? Number(item.unitPrice) : defaultBasePrice(item);
    const baseQty = defaultBaseQty(item);

    // Slight per-supplier price bias so one supplier clearly wins "Best Rate"
    const supplierBias = suppliers.map((_, sIdx) => (sIdx === 0 ? 0.96 : sIdx === 1 ? 1.03 : 1.0));

    let runningStock = Math.max(0, Number(item.currentQuantity) || 0);

    DAYS_AGO_SLOTS.forEach((daysAgo, slotIdx) => {
      const supIdx = (idx + slotIdx) % suppliers.length;
      const supplier = suppliers[supIdx];
      const rawRate = basePrice * pattern.multipliers[slotIdx] * supplierBias[supIdx];
      const rate = Number(Math.max(1, rawRate).toFixed(2));
      const qtyRaw = baseQty * pattern.qtyMult[slotIdx];
      const qty = Math.max(1, Math.round(qtyRaw));
      const totalCost = Number((rate * qty).toFixed(2));

      const prevQty = Math.max(0, Number(runningStock.toFixed(2)));
      const resQty = Number((prevQty + qty).toFixed(2));
      runningStock = Math.max(0, resQty - Math.round(qty * 0.85)); // keep simulated running balance realistic

      docs.push({
        inventoryItem: item._id,
        itemNameSnapshot: item.name,
        movementType: 'received',
        previousQuantity: prevQty,
        changeQuantity: qty,
        resultingQuantity: resQty,
        unit: item.unit,
        unitPrice: rate,
        totalCost,
        supplier,
        reason: `${DEMO_REASON_PREFIX} ${supplier}`,
        performedBy: headUser._id,
        performedByName: headUser.fullName || headUser.username,
        performedByRole: headUser.role,
        createdAt: daysAgoDate(daysAgo, 8 + (slotIdx % 4)),
        updatedAt: daysAgoDate(daysAgo, 8 + (slotIdx % 4)),
      });
    });
  });

  await StockMovement.insertMany(docs);
  console.log(`[Demo Seed] Inserted ${docs.length} purchase entries across ${selected.length} products:`);
  selected.forEach((it, idx) => {
    const p = RATE_PATTERNS[idx % RATE_PATTERNS.length];
    console.log(`  - ${it.name} (${it.category}, ${it.unit}) [${p.label}]`);
  });
  console.log('\n[Demo Seed] To remove these demo entries later, run:');
  console.log('  node server/scripts/seedRateAnalysisDemo.js --clear');

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('[Demo Seed Error]:', err);
  process.exit(1);
});
