const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const BranchOrder = require('../models/BranchOrder');
const User = require('../models/User');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function toLocalDateStr(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

async function seedWalkIns() {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('[Walk-In Seed] Connected to MongoDB:', mongoose.connection.name);

  const headUser = (await User.findOne({ role: 'head' })) || (await User.findOne({}));
  if (!headUser) throw new Error('No head user found.');

  let order = await BranchOrder.findOne({ branchId: 'main_canteen', orderType: 'daily_recurring' });
  if (!order) {
    order = new BranchOrder({
      branchId: 'main_canteen',
      branchNameEn: 'Main Canteen / Walk-in (Non-Branch)',
      branchNameKn: 'ಮುಖ್ಯ ಕ್ಯಾಂಟೀನ್ / ನೇರ (ಶಾಖೇತರ)',
      orderType: 'daily_recurring',
      status: 'active',
      createdBy: headUser._id,
      dailyRecurring: {
        isActive: false, // Walk-ins never count as a standing branch unit
        breakfastCount: 0,
        lunchCount: 0,
        snacksCount: 0,
        dinnerCount: 0,
        notes: 'Direct walk-in canteen visitors not belonging to any branch.',
        deductionsHistory: [],
      },
    });
  }

  const now = new Date();
  const history = [];

  for (let d = 0; d <= 360; d++) {
    const dt = new Date(now);
    dt.setDate(dt.getDate() - d);
    const isSunday = dt.getDay() === 0;
    const dStr = toLocalDateStr(dt);

    const breakfast = isSunday ? 3 + (d % 4) : 8 + ((d * 3) % 10);
    const lunch = isSunday ? 6 + (d % 6) : 18 + ((d * 5) % 16);
    const snacks = isSunday ? 2 + (d % 3) : 6 + ((d * 2) % 9);

    history.push(
      { date: dStr, mealSession: 'Breakfast', peopleCount: breakfast, deductedAt: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 8, 30), deductedBy: headUser._id, movements: [] },
      { date: dStr, mealSession: 'Lunch', peopleCount: lunch, deductedAt: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 13, 15), deductedBy: headUser._id, movements: [] },
      { date: dStr, mealSession: 'Evening Snacks', peopleCount: snacks, deductedAt: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 16, 30), deductedBy: headUser._id, movements: [] }
    );
  }

  order.dailyRecurring.isActive = false;
  order.dailyRecurring.breakfastCount = 0;
  order.dailyRecurring.lunchCount = 0;
  order.dailyRecurring.snacksCount = 0;
  order.dailyRecurring.dinnerCount = 0;
  order.dailyRecurring.deductionsHistory = history;
  order.dailyRecurring.lastUpdated = new Date();
  await order.save();

  const todayStr = toLocalDateStr(now);
  const todayLogs = history.filter((h) => h.date === todayStr);
  console.log(`[Walk-In Seed] Saved ${history.length} walk-in meal entries across 361 days.`);
  console.log('[Walk-In Seed] Today:', todayLogs.map((t) => `${t.mealSession}: ${t.peopleCount}`).join(', '));

  await mongoose.disconnect();
}

seedWalkIns().catch((err) => {
  console.error('[Walk-In Seed Error]:', err);
  process.exit(1);
});
