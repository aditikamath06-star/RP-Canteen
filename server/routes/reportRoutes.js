const express = require('express');
const router = express.Router();
const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const BranchOrder = require('../models/BranchOrder');
const Menu = require('../models/Menu');
const { authenticate, requireHead } = require('../middleware/auth');

/**
 * Helper: Format a Date object as local YYYY-MM-DD (avoids UTC off-by-one shift in IST +05:30)
 */
function toLocalDateStr(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

/**
 * Helper: Parse YYYY-MM-DD string as local midnight or end-of-day
 */
function parseLocalDate(str, endOfDay = false) {
  const parts = String(str || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return null;
  const [y, m, d] = parts;
  return endOfDay
    ? new Date(y, m - 1, d, 23, 59, 59, 999)
    : new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Helper: Resolve start and end dates based on timeframe parameter
 */
function resolveDateRange(timeframe, customStart, customEnd) {
  const now = new Date();
  let endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (timeframe === 'day' || timeframe === 'today') {
    // Today only (startDate & endDate already set to today 00:00:00 - 23:59:59)
  } else if (timeframe === 'week') {
    startDate.setDate(startDate.getDate() - 6); // 7 days inclusive
  } else if (timeframe === 'month') {
    startDate.setDate(startDate.getDate() - 29); // 30 days inclusive
  } else if (timeframe === 'year') {
    startDate.setFullYear(startDate.getFullYear() - 1); // 365 days
  } else if (timeframe === 'custom' && customStart && customEnd) {
    const parsedStart = parseLocalDate(customStart, false);
    const parsedEnd = parseLocalDate(customEnd, true);
    if (parsedStart && parsedEnd) {
      startDate = parsedStart;
      endDate = parsedEnd;
      if (startDate > endDate) {
        const tmp = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 23, 59, 59, 999);
        startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 0, 0, 0, 0);
        endDate = tmp;
      }
    }
  } else {
    // Default to month
    startDate.setDate(startDate.getDate() - 29);
  }

  return { startDate, endDate };
}

// @route   GET /api/reports/analytics
// @desc    Generate comprehensive canteen report metrics across all 4 pillars
// @access  Protected (Head only)
router.get('/analytics', authenticate, requireHead, async (req, res) => {
  try {
    const { timeframe = 'month', startDate: qStart, endDate: qEnd } = req.query;
    const { startDate, endDate } = resolveDateRange(timeframe, qStart, qEnd);
    const daysInPeriod = Math.max(1, Math.round((endDate - startDate) / (1000 * 60 * 60 * 24)));

    // 1. INVENTORY VALUATION & CURRENT STATUS
    const inventoryItems = await Inventory.find({ isArchived: false }).lean();
    let totalInventoryValuation = 0;
    const categoryValuationMap = {};

    inventoryItems.forEach((item) => {
      const price = Number(item.unitPrice) || 0;
      const qty = Number(item.currentQuantity) || 0;
      const val = Number((price * qty).toFixed(2));
      totalInventoryValuation += val;

      const cat = item.category || 'General Groceries';
      if (!categoryValuationMap[cat]) {
        categoryValuationMap[cat] = { category: cat, totalValue: 0, itemsCount: 0 };
      }
      categoryValuationMap[cat].totalValue += val;
      categoryValuationMap[cat].itemsCount += 1;
    });

    // 2. STOCK MOVEMENTS & INVENTORY CONSUMPTION IN TIMEFRAME
    const movements = await StockMovement.find({
      createdAt: { $gte: startDate, $lte: endDate },
    }).lean();

    let totalRestockSpend = 0;
    let totalConsumptionCost = 0;
    const itemConsumptionMap = new Map();

    movements.forEach((m) => {
      const invId = m.inventoryItem ? m.inventoryItem.toString() : null;
      const matchedInv = inventoryItems.find((i) => i._id.toString() === invId);
      const fallbackUnitPrice = matchedInv ? (Number(matchedInv.unitPrice) || 0) : 0;
      const unitPrice = (m.movementType === 'received' && m.unitPrice !== null && m.unitPrice !== undefined && Number(m.unitPrice) > 0)
        ? Number(m.unitPrice)
        : fallbackUnitPrice;
      const qty = Math.abs(Number(m.changeQuantity) || 0);
      const cost = (m.movementType === 'received' && m.totalCost !== null && m.totalCost !== undefined && Number(m.totalCost) > 0)
        ? Number(Number(m.totalCost).toFixed(2))
        : Number((qty * unitPrice).toFixed(2));

      if (m.movementType === 'received') {
        totalRestockSpend += cost;
      } else if (m.movementType === 'consumed') {
        totalConsumptionCost += cost;

        const key = m.itemNameSnapshot || (matchedInv ? matchedInv.name : 'Unknown Item');
        if (!itemConsumptionMap.has(key)) {
          itemConsumptionMap.set(key, {
            name: key,
            category: matchedInv ? matchedInv.category : 'General Groceries',
            unit: m.unit || (matchedInv ? matchedInv.unit : 'kg'),
            consumedQty: 0,
            consumedCost: 0,
            currentStock: matchedInv ? matchedInv.currentQuantity : 0,
            unitPrice,
            minThreshold: matchedInv ? matchedInv.minThreshold : 5,
          });
        }
        const record = itemConsumptionMap.get(key);
        record.consumedQty = Number((record.consumedQty + qty).toFixed(2));
        record.consumedCost = Number((record.consumedCost + cost).toFixed(2));
      }
    });

    // Compute consumption rates, daily burn rate, and days of stock remaining
    const consumptionRateList = [];
    itemConsumptionMap.forEach((val) => {
      const dailyBurnRate = Number((val.consumedQty / daysInPeriod).toFixed(2));
      const daysRemaining = dailyBurnRate > 0 ? Number((val.currentStock / dailyBurnRate).toFixed(1)) : 999;
      let stockStatus = 'Adequate';
      if (daysRemaining <= 3) stockStatus = 'Critical';
      else if (daysRemaining <= 7) stockStatus = 'Low';

      consumptionRateList.push({
        ...val,
        dailyBurnRate,
        daysRemaining,
        stockStatus,
      });
    });

    // Sort consumption list by burn rate descending
    consumptionRateList.sort((a, b) => b.consumedQty - a.consumedQty);

    // 3. PEOPLE EATING IN CANTEEN (DINERS & HEADCOUNTS)
    const branchOrders = await BranchOrder.find({}).lean();
    let totalPeopleFed = 0;
    const sessionTotals = { breakfast: 0, lunch: 0, snacks: 0, dinner: 0 };
    const branchHeadcountsMap = {
      head_office: { name: 'Head Office', nameKn: 'ಪ್ರಧಾನ ಕಚೇರಿ', breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 },
      mudranalaya: { name: 'Mudranalaya', nameKn: 'ಮುದ್ರಣಾಲಯ', breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 },
      blood_bank: { name: 'Blood Bank', nameKn: 'ರಕ್ತನಿಧಿ', breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 },
      samraksha: { name: 'Samraksha', nameKn: 'ಸಂರಕ್ಷಾ', breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 },
      ashtanga_yoga: { name: 'Ashtanga Yoga', nameKn: 'ಅಷ್ಟಾಂಗ ಯೋಗ', breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 },
      main_canteen: { name: 'Main Canteen / Walk-in', nameKn: 'ಮುಖ್ಯ ಕ್ಯಾಂಟೀನ್ / ನೇರ', breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 },
    };

    // Build day-by-day time series map using local YYYY-MM-DD (avoids IST/UTC off-by-1)
    const startStr = toLocalDateStr(startDate);
    const endStr = toLocalDateStr(endDate);
    const dailyDinersTimeSeriesMap = {};
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
      const dStr = toLocalDateStr(d);
      dailyDinersTimeSeriesMap[dStr] = { date: dStr, breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0, byBranch: {} };
    }

    const addBranchToDay = (dateStr, branchId, branchNameEn, branchNameKn, sess, count) => {
      const dayEntry = dailyDinersTimeSeriesMap[dateStr];
      if (!dayEntry) return;
      if (dayEntry[sess] !== undefined) {
        dayEntry[sess] += count;
      }
      dayEntry.total += count;
      if (!dayEntry.byBranch[branchId]) {
        dayEntry.byBranch[branchId] = {
          branchId,
          name: branchNameEn,
          nameKn: branchNameKn,
          breakfast: 0,
          lunch: 0,
          snacks: 0,
          dinner: 0,
          total: 0,
        };
      }
      if (dayEntry.byBranch[branchId][sess] !== undefined) {
        dayEntry.byBranch[branchId][sess] += count;
      }
      dayEntry.byBranch[branchId].total += count;
    };

    // Process recurring deductions history and active headcounts
    branchOrders.forEach((bo) => {
      if (bo.orderType === 'daily_recurring' && bo.dailyRecurring) {
        const dr = bo.dailyRecurring;
        const bId = bo.branchId;
        const bTarget = branchHeadcountsMap[bId] || { name: bo.branchNameEn, nameKn: bo.branchNameKn, breakfast: 0, lunch: 0, snacks: 0, dinner: 0, total: 0 };

        // Deductions in range
        (dr.deductionsHistory || []).forEach((dh) => {
          if (dh.date && dh.date >= startStr && dh.date <= endStr) {
            const count = Number(dh.peopleCount) || 0;
            const rawSess = (dh.mealSession || 'Lunch').toLowerCase();
            const sess = rawSess.includes('snack') ? 'snacks' : rawSess;
            totalPeopleFed += count;

            if (sessionTotals[sess] !== undefined) sessionTotals[sess] += count;
            if (bTarget[sess] !== undefined) bTarget[sess] += count;
            bTarget.total += count;

            addBranchToDay(
              dh.date,
              bId,
              bTarget.name || bo.branchNameEn || bId,
              bTarget.nameKn || bo.branchNameKn || '',
              sess,
              count
            );
          }
        });
      }
    });

    // Special event orders approved in timeframe
    const specialEventsList = [];
    branchOrders.forEach((bo) => {
      if (bo.orderType === 'special_event' && bo.specialEvent) {
        const se = bo.specialEvent;
        if (se.eventDate && se.eventDate >= startStr && se.eventDate <= endStr) {
          const count = Number(se.peopleCount) || 0;
          if (bo.status === 'stock_deducted' || bo.status === 'approved') {
            totalPeopleFed += count;
            const rawSess = (se.mealSession || 'Lunch').toLowerCase();
            const sess = rawSess.includes('snack') ? 'snacks' : rawSess;
            if (sessionTotals[sess] !== undefined) sessionTotals[sess] += count;

            const evBId = bo.branchId || 'special_event';
            const evTarget = branchHeadcountsMap[evBId] || { name: bo.branchNameEn, nameKn: bo.branchNameKn };
            addBranchToDay(
              se.eventDate,
              evBId,
              evTarget.name || bo.branchNameEn || evBId,
              evTarget.nameKn || bo.branchNameKn || '',
              sess,
              count
            );
          }

          specialEventsList.push({
            id: bo._id,
            eventName: se.eventName,
            branchNameEn: bo.branchNameEn,
            branchNameKn: bo.branchNameKn,
            eventDate: se.eventDate,
            mealSession: se.mealSession,
            peopleCount: count,
            status: bo.status,
            requestedDishes: se.requestedDishes || [],
          });
        }
      }
    });

    // 4. FOOD WASTAGE — BRANCH-WISE & FOOD-WISE ANALYSIS
    const menus = await Menu.find({
      date: { $gte: startStr, $lte: endStr },
    }).lean();

    const WASTAGE_BRANCH_DEFAULTS = {
      head_office: { branchId: 'head_office', branchNameEn: 'Head Office', branchNameKn: 'ಪ್ರಧಾನ ಕಚೇರಿ' },
      mudranalaya: { branchId: 'mudranalaya', branchNameEn: 'Mudranalaya', branchNameKn: 'ಮುದ್ರಣಾಲಯ' },
      blood_bank: { branchId: 'blood_bank', branchNameEn: 'Blood Centre', branchNameKn: 'ರಕ್ತನಿಧಿ' },
      samraksha: { branchId: 'samraksha', branchNameEn: 'Samraksha', branchNameKn: 'ಸಂರಕ್ಷಾ' },
      ashtanga_yoga: { branchId: 'ashtanga_yoga', branchNameEn: 'Ashtanga Yoga', branchNameKn: 'ಅಷ್ಟಾಂಗ ಯೋಗ' },
      main_canteen: { branchId: 'main_canteen', branchNameEn: 'Main Canteen / General', branchNameKn: 'ಮುಖ್ಯ ಕ್ಯಾಂಟೀನ್ / ಸಾಮಾನ್ಯ' },
    };

    let totalWastageQuantity = 0;
    const totalWastageByUnit = {};
    const addUnitQty = (targetObj, u, q) => {
      const unitKey = (u || 'kg').trim().toLowerCase();
      targetObj[unitKey] = Number(((targetObj[unitKey] || 0) + q).toFixed(2));
    };

    const dishWastageMap = new Map();
    const branchWastageMap = {};
    Object.values(WASTAGE_BRANCH_DEFAULTS).forEach((b) => {
      branchWastageMap[b.branchId] = {
        ...b,
        totalQuantity: 0,
        unitTotals: {},
        sharePercent: 0,
        entriesCount: 0,
        dishesMap: new Map(), // dishName -> { total, unitTotals }
        reasonsMap: {},
      };
    });
    const wastageReasonsMap = {}; // reason -> { total, unitTotals }
    const wastageAuditRecords = [];

    const recordWasteSlice = (menuDate, dish, entry) => {
      const qty = Number(entry.quantity) || 0;
      if (qty <= 0) return;

      const unit = (entry.unit || 'kg').trim().toLowerCase();
      const reason = (entry.reason || '').trim() || 'Surplus / Excess Preparation';
      const bId = WASTAGE_BRANCH_DEFAULTS[entry.branchId] ? entry.branchId : 'main_canteen';
      const bInfo = WASTAGE_BRANCH_DEFAULTS[bId];
      const dName = dish.nameEn || dish.name || dish.nameKn || 'Unknown Dish';
      const dNameKn = dish.nameKn || '';

      totalWastageQuantity += qty;
      addUnitQty(totalWastageByUnit, unit, qty);

      if (!wastageReasonsMap[reason]) {
        wastageReasonsMap[reason] = { total: 0, unitTotals: {} };
      }
      wastageReasonsMap[reason].total = Number((wastageReasonsMap[reason].total + qty).toFixed(2));
      addUnitQty(wastageReasonsMap[reason].unitTotals, unit, qty);

      // Aggregate by branch
      const bTarget = branchWastageMap[bId];
      bTarget.totalQuantity = Number((bTarget.totalQuantity + qty).toFixed(2));
      addUnitQty(bTarget.unitTotals, unit, qty);
      bTarget.entriesCount += 1;

      if (!bTarget.dishesMap.has(dName)) {
        bTarget.dishesMap.set(dName, { total: 0, unitTotals: {} });
      }
      const bDishRec = bTarget.dishesMap.get(dName);
      bDishRec.total = Number((bDishRec.total + qty).toFixed(2));
      addUnitQty(bDishRec.unitTotals, unit, qty);

      if (!bTarget.reasonsMap[reason]) {
        bTarget.reasonsMap[reason] = { total: 0, unitTotals: {} };
      }
      bTarget.reasonsMap[reason].total = Number((bTarget.reasonsMap[reason].total + qty).toFixed(2));
      addUnitQty(bTarget.reasonsMap[reason].unitTotals, unit, qty);

      // Aggregate by dish (with per-branch map & unit totals)
      if (!dishWastageMap.has(dName)) {
        dishWastageMap.set(dName, {
          dishName: dName,
          dishNameKn: dNameKn,
          category: dish.category,
          quantity: 0,
          unitTotals: {},
          sharePercent: 0,
          unit,
          occurrences: 0,
          reasons: new Set(),
          branchMap: {},
        });
      }
      const dw = dishWastageMap.get(dName);
      dw.quantity = Number((dw.quantity + qty).toFixed(2));
      addUnitQty(dw.unitTotals, unit, qty);
      dw.occurrences += 1;
      dw.reasons.add(reason);
      if (!dw.branchMap[bId]) {
        dw.branchMap[bId] = { ...bInfo, quantity: 0, unitTotals: {}, unit };
      }
      dw.branchMap[bId].quantity = Number((dw.branchMap[bId].quantity + qty).toFixed(2));
      addUnitQty(dw.branchMap[bId].unitTotals, unit, qty);

      wastageAuditRecords.push({
        date: menuDate,
        branchId: bId,
        branchNameEn: bInfo.branchNameEn,
        branchNameKn: bInfo.branchNameKn,
        dishName: dName,
        dishNameKn: dNameKn,
        category: dish.category,
        quantity: Number(qty.toFixed(2)),
        unit,
        reason,
        recordedBy: entry.recordedBy || 'Canteen Staff',
      });
    };

    menus.forEach((menu) => {
      (menu.items || []).forEach((dish) => {
        const w = dish.wastage;
        if (!w) return;
        const entries = Array.isArray(w.branchEntries) && w.branchEntries.length > 0
          ? w.branchEntries
          : null;

        if (entries) {
          entries.forEach((be) => recordWasteSlice(menu.date, dish, be));
        } else if (Number(w.quantity) > 0) {
          recordWasteSlice(menu.date, dish, {
            branchId: 'main_canteen',
            quantity: w.quantity,
            unit: w.unit || 'kg',
            reason: w.reason || '',
            recordedBy: w.recordedBy || 'Canteen Staff',
          });
        }
      });
    });

    const totalWasteRounded = Number(totalWastageQuantity.toFixed(2));

    const topWastedDishes = Array.from(dishWastageMap.values())
      .map((d) => ({
        dishName: d.dishName,
        dishNameKn: d.dishNameKn,
        category: d.category,
        quantity: d.quantity,
        unitTotals: d.unitTotals,
        sharePercent: totalWasteRounded > 0 ? Number(((d.quantity / totalWasteRounded) * 100).toFixed(1)) : 0,
        unit: Object.keys(d.unitTotals).length === 1 ? Object.keys(d.unitTotals)[0] : d.unit,
        occurrences: d.occurrences,
        reasons: Array.from(d.reasons).join(', '),
        byBranch: Object.values(d.branchMap).sort((a, b) => b.quantity - a.quantity),
      }))
      .sort((a, b) => b.quantity - a.quantity);

    const wastageByBranch = Object.values(branchWastageMap)
      .map((b) => {
        const topDishEntry = Array.from(b.dishesMap.entries()).sort((a, c) => c[1].total - a[1].total)[0] || null;
        const topReasonEntry = Object.entries(b.reasonsMap).sort((a, c) => c[1].total - a[1].total)[0] || null;
        return {
          branchId: b.branchId,
          branchNameEn: b.branchNameEn,
          branchNameKn: b.branchNameKn,
          totalQuantity: Number(b.totalQuantity.toFixed(2)),
          unitTotals: b.unitTotals,
          sharePercent: totalWasteRounded > 0 ? Number(((b.totalQuantity / totalWasteRounded) * 100).toFixed(1)) : 0,
          entriesCount: b.entriesCount,
          dishesCount: b.dishesMap.size,
          topDish: topDishEntry ? { name: topDishEntry[0], quantity: topDishEntry[1].total, unitTotals: topDishEntry[1].unitTotals } : null,
          topReason: topReasonEntry ? { reason: topReasonEntry[0], quantity: topReasonEntry[1].total, unitTotals: topReasonEntry[1].unitTotals } : null,
        };
      })
      .sort((a, b) => b.totalQuantity - a.totalQuantity);

    const wastageByReason = Object.keys(wastageReasonsMap)
      .map((r) => ({
        reason: r,
        quantity: Number(wastageReasonsMap[r].total.toFixed(2)),
        unitTotals: wastageReasonsMap[r].unitTotals,
        sharePercent: totalWasteRounded > 0 ? Number(((wastageReasonsMap[r].total / totalWasteRounded) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.quantity - a.quantity);

    res.json({
      success: true,
      timeframe,
      dateRange: {
        startDate: startStr,
        endDate: endStr,
        daysInPeriod,
      },
      summaryCards: {
        totalInventoryValuation: Number(totalInventoryValuation.toFixed(2)),
        totalRestockSpend: Number(totalRestockSpend.toFixed(2)),
        totalConsumptionCost: Number(totalConsumptionCost.toFixed(2)),
        totalPeopleFed,
        totalWastageQuantity: Number(totalWastageQuantity.toFixed(2)),
        activeInventoryItemsCount: inventoryItems.length,
      },
      inventoryPillar: {
        totalInventoryValuation: Number(totalInventoryValuation.toFixed(2)),
        totalRestockSpend: Number(totalRestockSpend.toFixed(2)),
        totalConsumptionCost: Number(totalConsumptionCost.toFixed(2)),
        categoryValuation: Object.values(categoryValuationMap),
        consumptionRates: consumptionRateList,
      },
      dinersPillar: {
        totalPeopleFed,
        sessionTotals,
        branchBreakdown: Object.values(branchHeadcountsMap),
        dailyDinersTimeSeries: Object.values(dailyDinersTimeSeriesMap),
        specialEvents: specialEventsList,
      },
      wastagePillar: {
        totalWastageQuantity: totalWasteRounded,
        totalWastageByUnit,
        wastageByBranch,
        topWastedDishes,
        wastageByReason,
        wastageAuditRecords: wastageAuditRecords.sort((a, b) => new Date(b.date) - new Date(a.date)),
      },
    });
  } catch (error) {
    console.error('[Reports Analytics Error]:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @route   GET /api/reports/export-csv
// @desc    Download formatted CSV spreadsheet report
// @access  Protected (Head only)
router.get('/export-csv', authenticate, requireHead, async (req, res) => {
  try {
    const { timeframe = 'month', startDate: qStart, endDate: qEnd } = req.query;
    const { startDate, endDate } = resolveDateRange(timeframe, qStart, qEnd);
    // CSV Export date range
    const startStr = toLocalDateStr(startDate);
    const endStr = toLocalDateStr(endDate);

    // Fetch data
    const inventoryItems = await Inventory.find({ isArchived: false }).lean();
    const movements = await StockMovement.find({ createdAt: { $gte: startDate, $lte: endDate } }).lean();
    const menus = await Menu.find({ date: { $gte: startStr, $lte: endStr } }).lean();
    const branchOrders = await BranchOrder.find({}).lean();

    // Summary calculations
    let totalInvVal = 0;
    inventoryItems.forEach((it) => {
      totalInvVal += (Number(it.unitPrice) || 0) * (Number(it.currentQuantity) || 0);
    });

    let totalRestock = 0;
    let totalConsumed = 0;
    movements.forEach((m) => {
      const inv = inventoryItems.find((i) => i._id.toString() === (m.inventoryItem ? m.inventoryItem.toString() : ''));
      const price = inv ? (Number(inv.unitPrice) || 0) : 0;
      const qty = Math.abs(Number(m.changeQuantity) || 0);
      if (m.movementType === 'received') totalRestock += qty * price;
      else if (m.movementType === 'consumed') totalConsumed += qty * price;
    });

    let totalDiners = 0;
    const branchCounts = {
      head_office: { name: 'Head Office', total: 0, b: 0, l: 0, s: 0, d: 0 },
      mudranalaya: { name: 'Mudranalaya', total: 0, b: 0, l: 0, s: 0, d: 0 },
      blood_bank: { name: 'Blood Bank', total: 0, b: 0, l: 0, s: 0, d: 0 },
      samraksha: { name: 'Samraksha', total: 0, b: 0, l: 0, s: 0, d: 0 },
      ashtanga_yoga: { name: 'Ashtanga Yoga', total: 0, b: 0, l: 0, s: 0, d: 0 },
      main_canteen: { name: 'Main Canteen / Walk-in', total: 0, b: 0, l: 0, s: 0, d: 0 },
    };

    branchOrders.forEach((bo) => {
      if (bo.orderType === 'daily_recurring' && bo.dailyRecurring?.deductionsHistory) {
        const b = branchCounts[bo.branchId] || { name: bo.branchNameEn || bo.branchId, total: 0, b: 0, l: 0, s: 0, d: 0 };
        bo.dailyRecurring.deductionsHistory.forEach((dh) => {
          if (dh.date >= startStr && dh.date <= endStr) {
            const c = Number(dh.peopleCount) || 0;
            totalDiners += c;
            b.total += c;
            const sess = (dh.mealSession || '').toLowerCase();
            if (sess === 'breakfast') b.b += c;
            else if (sess === 'lunch') b.l += c;
            else if (sess.includes('snack')) b.s += c;
            else if (sess === 'dinner') b.d += c;
          }
        });
      }
    });

    let totalWaste = 0;
    menus.forEach((menu) => {
      (menu.items || []).forEach((d) => {
        if (d.wastage && Number(d.wastage.quantity) > 0) totalWaste += Number(d.wastage.quantity);
      });
    });

    // Excel-compatible UTF-8 BOM
    let csv = '\uFEFF';
    csv += `RASHTROTTHANA PARISHAT - CANTEEN MANAGEMENT AUDIT REPORT\n`;
    csv += `Period,${startStr} to ${endStr} (${timeframe.toUpperCase()})\n`;
    csv += `Generated On,${new Date().toLocaleString()}\n\n`;

    // Executive Summary
    csv += `EXECUTIVE SUMMARY\n`;
    csv += `Current Store Inventory Valuation (INR),${totalInvVal.toFixed(2)}\n`;
    csv += `Restock Purchase Spend in Period (INR),${totalRestock.toFixed(2)}\n`;
    csv += `Cooking Ingredient Consumption Cost (INR),${totalConsumed.toFixed(2)}\n`;
    csv += `Total People Fed (Diners),${totalDiners}\n`;
    csv += `Total Food Wastage Recorded (kg),${totalWaste.toFixed(2)}\n\n`;

    // 1. Inventory Consumption & Cost of Items
    csv += `1. INVENTORY CONSUMPTION & COST OF ITEMS\n`;
    csv += `Item Name,Category,Unit,Current Stock,Used in Period,Unit Price (INR),Total Consumed Cost (INR)\n`;
    inventoryItems.forEach((inv) => {
      const itemMovements = movements.filter(
        (m) => m.inventoryItem && m.inventoryItem.toString() === inv._id.toString() && m.movementType === 'consumed'
      );
      const usedQty = itemMovements.reduce((sum, m) => sum + Math.abs(m.changeQuantity || 0), 0);
      const cost = usedQty * (inv.unitPrice || 0);
      csv += `"${inv.name}","${inv.category}","${inv.unit}",${inv.currentQuantity},${usedQty.toFixed(2)},${inv.unitPrice || 0},${cost.toFixed(2)}\n`;
    });
    csv += `\n`;

    // 2. Branch Dining Headcounts
    csv += `2. BRANCH DINING DISTRIBUTION & PEOPLE FED\n`;
    csv += `Branch Name,Breakfast,Lunch,Evening Snacks,Dinner,Total Meals Served\n`;
    Object.values(branchCounts).forEach((bc) => {
      csv += `"${bc.name}",${bc.b},${bc.l},${bc.s},${bc.d},${bc.total}\n`;
    });
    csv += `\n`;

    // 3. Food Wastage Records (Branch-wise & Food-wise)
    csv += `3. FOOD WASTAGE RECORDS (BRANCH-WISE & FOOD-WISE)\n`;
    csv += `Date,Branch,Dish Name,Category,Quantity Wasted,Unit,Reason,Recorded By\n`;
    menus.forEach((menu) => {
      (menu.items || []).forEach((dish) => {
        const w = dish.wastage;
        if (!w) return;
        const dishLabel = dish.nameEn || dish.name || dish.nameKn || 'Unknown Dish';
        if (Array.isArray(w.branchEntries) && w.branchEntries.length > 0) {
          w.branchEntries.forEach((be) => {
            if (Number(be.quantity) > 0) {
              csv += `"${menu.date}","${be.branchNameEn || be.branchId}","${dishLabel}","${dish.category}",${be.quantity},"${be.unit || 'kg'}","${(be.reason || '').replace(/"/g, '""')}","${be.recordedBy || ''}"\n`;
            }
          });
        } else if (Number(w.quantity) > 0) {
          csv += `"${menu.date}","Main Canteen / General","${dishLabel}","${dish.category}",${w.quantity},"${w.unit || 'kg'}","${(w.reason || '').replace(/"/g, '""')}","${w.recordedBy || ''}"\n`;
        }
      });
    });

    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.attachment(`RP_Canteen_Report_${startStr}_to_${endStr}.csv`);
    return res.send(Buffer.from('\uFEFF' + csv, 'utf-8'));
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * Helper: Build supplier comparison summary from purchase entries
 */
function buildSupplierBreakdown(entries) {
  const map = new Map();
  entries.forEach((e) => {
    const supName = (e.supplier || '').trim() || 'Unspecified';
    if (!map.has(supName)) {
      map.set(supName, {
        supplier: supName,
        purchaseCount: 0,
        totalQty: 0,
        totalSpend: 0,
        minRate: Infinity,
        maxRate: 0,
        latestRate: 0,
        latestDate: null,
        weightedSum: 0,
        weightedQty: 0,
      });
    }
    const rec = map.get(supName);
    rec.purchaseCount += 1;
    rec.totalQty += e.quantity;
    rec.totalSpend += e.totalCost;
    if (e.rate > 0) {
      rec.minRate = Math.min(rec.minRate, e.rate);
      rec.maxRate = Math.max(rec.maxRate, e.rate);
      rec.weightedSum += e.rate * e.quantity;
      rec.weightedQty += e.quantity;
      if (!rec.latestDate || new Date(e.date) >= new Date(rec.latestDate)) {
        rec.latestDate = e.date;
        rec.latestRate = e.rate;
      }
    }
  });

  return Array.from(map.values())
    .map((s) => ({
      supplier: s.supplier,
      purchaseCount: s.purchaseCount,
      totalQty: Number(s.totalQty.toFixed(2)),
      totalSpend: Number(s.totalSpend.toFixed(2)),
      minRate: s.minRate === Infinity ? 0 : Number(s.minRate.toFixed(2)),
      maxRate: Number(s.maxRate.toFixed(2)),
      avgRate: s.weightedQty > 0 ? Number((s.weightedSum / s.weightedQty).toFixed(2)) : 0,
      latestRate: Number(s.latestRate.toFixed(2)),
      latestDate: s.latestDate,
    }))
    .sort((a, b) => {
      if (a.avgRate > 0 && b.avgRate > 0) return a.avgRate - b.avgRate;
      if (a.avgRate > 0) return -1;
      if (b.avgRate > 0) return 1;
      return b.totalSpend - a.totalSpend;
    });
}

/**
 * Helper: Build product-wise rate & cost analysis dataset
 */
async function buildRateAnalysisData({ timeframe, qStart, qEnd }) {
  const isAllTime = timeframe === 'all';
  const { startDate, endDate } = isAllTime
    ? { startDate: new Date('2020-01-01T00:00:00Z'), endDate: new Date() }
    : resolveDateRange(timeframe, qStart, qEnd);
  const startStr = isAllTime ? 'All Time' : toLocalDateStr(startDate);
  const endStr = toLocalDateStr(endDate);

  const [inventoryItems, receivedMovements] = await Promise.all([
    Inventory.find({ isArchived: false }).sort({ name: 1 }).lean(),
    StockMovement.find({
      movementType: 'received',
      ...(isAllTime ? {} : { createdAt: { $gte: startDate, $lte: endDate } }),
    })
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const invById = new Map();
  inventoryItems.forEach((it) => invById.set(it._id.toString(), it));

  const movsByItem = new Map();
  receivedMovements.forEach((m) => {
    if (!m.inventoryItem) return;
    const id = m.inventoryItem.toString();
    if (!movsByItem.has(id)) movsByItem.set(id, []);
    movsByItem.get(id).push(m);
  });

  let grandTotalSpend = 0;
  let totalStockValuation = 0;
  let productsIncreased = 0;
  let productsDecreased = 0;
  let productsWithPurchases = 0;
  const allSuppliersSet = new Set();

  const products = inventoryItems.map((item) => {
    const id = item._id.toString();
    const itemMovs = movsByItem.get(id) || [];
    const currentUnitPrice = Number(item.unitPrice) || 0;
    const currentStock = Number(item.currentQuantity) || 0;
    const currentStockValue = Number((currentStock * currentUnitPrice).toFixed(2));
    totalStockValuation += currentStockValue;

    const history = itemMovs.map((m) => {
      const qty = Math.abs(Number(m.changeQuantity) || 0);
      const hasRecordedRate = m.unitPrice !== null && m.unitPrice !== undefined && Number(m.unitPrice) > 0;
      const hasRecordedTotal = m.totalCost !== null && m.totalCost !== undefined && Number(m.totalCost) > 0;

      let rate = 0;
      let totalCost = 0;
      let isEstimated = false;

      if (hasRecordedRate) {
        rate = Number(m.unitPrice);
        totalCost = hasRecordedTotal ? Number(m.totalCost) : Number((rate * qty).toFixed(2));
      } else if (hasRecordedTotal && qty > 0) {
        totalCost = Number(m.totalCost);
        rate = Number((totalCost / qty).toFixed(2));
      } else {
        rate = currentUnitPrice;
        totalCost = Number((rate * qty).toFixed(2));
        isEstimated = currentUnitPrice > 0;
      }

      const sup = (m.supplier || '').trim();
      if (sup) allSuppliersSet.add(sup);

      return {
        id: m._id,
        date: m.createdAt,
        dateStr: toLocalDateStr(new Date(m.createdAt)),
        quantity: Number(qty.toFixed(2)),
        unit: m.unit || item.unit,
        rate: Number(rate.toFixed(2)),
        totalCost: Number(totalCost.toFixed(2)),
        supplier: sup,
        reason: m.reason || '',
        performedByName: m.performedByName || '',
        isEstimated,
      };
    });

    const totalQtyPurchased = Number(history.reduce((s, h) => s + h.quantity, 0).toFixed(2));
    const totalSpend = Number(history.reduce((s, h) => s + h.totalCost, 0).toFixed(2));
    grandTotalSpend += totalSpend;

    const ratedHistory = history.filter((h) => h.rate > 0);
    const hasPurchases = history.length > 0;
    if (hasPurchases) productsWithPurchases += 1;

    const minRate = ratedHistory.length > 0
      ? Math.min(...ratedHistory.map((h) => h.rate))
      : currentUnitPrice;
    const maxRate = ratedHistory.length > 0
      ? Math.max(...ratedHistory.map((h) => h.rate))
      : currentUnitPrice;

    const weightedSum = ratedHistory.reduce((s, h) => s + h.rate * h.quantity, 0);
    const weightedQty = ratedHistory.reduce((s, h) => s + h.quantity, 0);
    const avgRate = weightedQty > 0
      ? Number((weightedSum / weightedQty).toFixed(2))
      : currentUnitPrice;

    const latestRate = ratedHistory.length > 0
      ? ratedHistory[ratedHistory.length - 1].rate
      : currentUnitPrice;
    const previousRate = ratedHistory.length >= 2
      ? ratedHistory[ratedHistory.length - 2].rate
      : null;

    let rateChangeAmount = null;
    let rateChangePercent = null;
    if (previousRate !== null && previousRate > 0) {
      rateChangeAmount = Number((latestRate - previousRate).toFixed(2));
      rateChangePercent = Number((((latestRate - previousRate) / previousRate) * 100).toFixed(1));
      if (rateChangeAmount > 0) productsIncreased += 1;
      else if (rateChangeAmount < 0) productsDecreased += 1;
    }

    const suppliers = buildSupplierBreakdown(history);
    const bestSupplier = suppliers.find((s) => s.supplier !== 'Unspecified' && s.avgRate > 0) || null;
    const uniqueSupplierNames = suppliers
      .map((s) => s.supplier)
      .filter((s) => s !== 'Unspecified');

    return {
      itemId: id,
      name: item.name,
      category: item.category || 'General Groceries',
      brand: item.brand || '',
      unit: item.unit,
      currentStock,
      currentUnitPrice: Number(currentUnitPrice.toFixed(2)),
      currentStockValue,
      purchaseCount: history.length,
      totalQtyPurchased,
      totalSpend,
      spendSharePercent: 0, // filled below
      minRate: Number(minRate.toFixed(2)),
      maxRate: Number(maxRate.toFixed(2)),
      avgRate: Number(avgRate.toFixed(2)),
      latestRate: Number(latestRate.toFixed(2)),
      previousRate: previousRate !== null ? Number(previousRate.toFixed(2)) : null,
      rateChangeAmount,
      rateChangePercent,
      hasEstimatedRates: history.some((h) => h.isEstimated),
      suppliers,
      bestSupplier,
      supplierNames: uniqueSupplierNames,
      lastPurchaseDate: history.length > 0 ? history[history.length - 1].date : null,
      history,
    };
  });

  // Fill spendSharePercent
  products.forEach((p) => {
    p.spendSharePercent = grandTotalSpend > 0
      ? Number(((p.totalSpend / grandTotalSpend) * 100).toFixed(1))
      : 0;
  });

  // Default ranking: highest total spend first, then highest current stock value
  products.sort((a, b) => {
    if (b.totalSpend !== a.totalSpend) return b.totalSpend - a.totalSpend;
    if (b.currentStockValue !== a.currentStockValue) return b.currentStockValue - a.currentStockValue;
    return b.latestRate - a.latestRate;
  });

  const highestSpendProduct = products.find((p) => p.totalSpend > 0) || null;
  const highestRateProduct = [...products].sort((a, b) => b.latestRate - a.latestRate)[0] || null;
  const biggestHikeProduct = [...products]
    .filter((p) => p.rateChangePercent !== null && p.rateChangePercent > 0)
    .sort((a, b) => b.rateChangePercent - a.rateChangePercent)[0] || null;

  return {
    timeframe,
    dateRange: { startDate: startStr, endDate: endStr },
    summary: {
      totalProducts: products.length,
      productsWithPurchases,
      grandTotalSpend: Number(grandTotalSpend.toFixed(2)),
      totalStockValuation: Number(totalStockValuation.toFixed(2)),
      productsIncreased,
      productsDecreased,
      totalSuppliers: allSuppliersSet.size,
      highestSpendProduct: highestSpendProduct
        ? { name: highestSpendProduct.name, totalSpend: highestSpendProduct.totalSpend, spendSharePercent: highestSpendProduct.spendSharePercent }
        : null,
      highestRateProduct: highestRateProduct && highestRateProduct.latestRate > 0
        ? { name: highestRateProduct.name, latestRate: highestRateProduct.latestRate, unit: highestRateProduct.unit }
        : null,
      biggestHikeProduct: biggestHikeProduct
        ? { name: biggestHikeProduct.name, rateChangePercent: biggestHikeProduct.rateChangePercent, previousRate: biggestHikeProduct.previousRate, latestRate: biggestHikeProduct.latestRate, unit: biggestHikeProduct.unit }
        : null,
    },
    suppliersList: Array.from(allSuppliersSet).sort(),
    products,
  };
}

// @route   GET /api/reports/rate-analysis
// @desc    Product-wise rate history, price change %, spend ranking & supplier comparison (Head only)
// @access  Protected (Head only)
router.get('/rate-analysis', authenticate, requireHead, async (req, res) => {
  try {
    const { timeframe = 'month', startDate: qStart, endDate: qEnd } = req.query;
    const data = await buildRateAnalysisData({ timeframe, qStart, qEnd });
    res.json({ success: true, ...data });
  } catch (error) {
    console.error('[Rate Analysis Error]:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @route   GET /api/reports/rate-analysis/export-csv
// @desc    Export product-wise rate cost analysis to CSV (Head only)
// @access  Protected (Head only)
router.get('/rate-analysis/export-csv', authenticate, requireHead, async (req, res) => {
  try {
    const { timeframe = 'month', startDate: qStart, endDate: qEnd, category } = req.query;
    const data = await buildRateAnalysisData({ timeframe, qStart, qEnd });

    let rows = data.products;
    if (category && category !== 'All') {
      rows = rows.filter((p) => p.category === category);
    }

    let csv = '\uFEFF';
    csv += `RASHTROTTHANA PARISHAT - PRODUCT-WISE RATE & COST ANALYSIS\n`;
    csv += `Period,${data.dateRange.startDate} to ${data.dateRange.endDate} (${timeframe.toUpperCase()})\n`;
    csv += `Generated On,${new Date().toLocaleString()}\n\n`;
    csv += `Product Name,Category,Unit,Purchases Count,Total Qty Purchased,Latest Rate (INR),Previous Rate (INR),Min Rate (INR),Weighted Avg Rate (INR),Max Rate (INR),Rate Change %,Total Spend (INR),Spend Share %,Current Stock,Current Stock Value (INR),Suppliers,Best Rate Supplier\n`;

    rows.forEach((p) => {
      const safeName = (p.name || '').replace(/"/g, '""');
      const safeCat = (p.category || '').replace(/"/g, '""');
      const safeSups = p.supplierNames.join('; ').replace(/"/g, '""');
      const bestSup = p.bestSupplier ? `${p.bestSupplier.supplier} (Rs ${p.bestSupplier.avgRate}/${p.unit})` : '';
      csv += `"${safeName}","${safeCat}","${p.unit}",${p.purchaseCount},${p.totalQtyPurchased},${p.latestRate},${p.previousRate !== null ? p.previousRate : ''},${p.minRate},${p.avgRate},${p.maxRate},${p.rateChangePercent !== null ? p.rateChangePercent : ''},${p.totalSpend},${p.spendSharePercent},${p.currentStock},${p.currentStockValue},"${safeSups}","${bestSup.replace(/"/g, '""')}"\n`;
    });

    const filename = `RP_Canteen_Rate_Analysis_${data.dateRange.startDate.replace(/\s+/g, '_')}_to_${data.dateRange.endDate}.csv`;
    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.attachment(filename);
    return res.send(Buffer.from(csv, 'utf-8'));
  } catch (error) {
    console.error('[Rate Analysis CSV Error]:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @route   GET /api/reports/rate-history/:itemId
// @desc    Full purchase rate history & supplier comparison for a single inventory item (Head only)
// @access  Protected (Head only)
router.get('/rate-history/:itemId', authenticate, requireHead, async (req, res) => {
  try {
    const item = await Inventory.findById(req.params.itemId).lean();
    if (!item) {
      return res.status(404).json({ success: false, message: 'Inventory item not found.' });
    }

    const movements = await StockMovement.find({
      inventoryItem: item._id,
      movementType: 'received',
    })
      .sort({ createdAt: 1 })
      .lean();

    const currentUnitPrice = Number(item.unitPrice) || 0;
    const history = movements.map((m) => {
      const qty = Math.abs(Number(m.changeQuantity) || 0);
      const hasRecordedRate = m.unitPrice !== null && m.unitPrice !== undefined && Number(m.unitPrice) > 0;
      const hasRecordedTotal = m.totalCost !== null && m.totalCost !== undefined && Number(m.totalCost) > 0;

      let rate = 0;
      let totalCost = 0;
      let isEstimated = false;

      if (hasRecordedRate) {
        rate = Number(m.unitPrice);
        totalCost = hasRecordedTotal ? Number(m.totalCost) : Number((rate * qty).toFixed(2));
      } else if (hasRecordedTotal && qty > 0) {
        totalCost = Number(m.totalCost);
        rate = Number((totalCost / qty).toFixed(2));
      } else {
        rate = currentUnitPrice;
        totalCost = Number((rate * qty).toFixed(2));
        isEstimated = currentUnitPrice > 0;
      }

      return {
        id: m._id,
        date: m.createdAt,
        dateStr: toLocalDateStr(new Date(m.createdAt)),
        quantity: Number(qty.toFixed(2)),
        unit: m.unit || item.unit,
        rate: Number(rate.toFixed(2)),
        totalCost: Number(totalCost.toFixed(2)),
        supplier: (m.supplier || '').trim(),
        reason: m.reason || '',
        performedByName: m.performedByName || '',
        isEstimated,
      };
    });

    const ratedHistory = history.filter((h) => h.rate > 0);
    const totalQtyPurchased = Number(history.reduce((s, h) => s + h.quantity, 0).toFixed(2));
    const totalSpend = Number(history.reduce((s, h) => s + h.totalCost, 0).toFixed(2));
    const minRate = ratedHistory.length > 0 ? Math.min(...ratedHistory.map((h) => h.rate)) : currentUnitPrice;
    const maxRate = ratedHistory.length > 0 ? Math.max(...ratedHistory.map((h) => h.rate)) : currentUnitPrice;
    const weightedSum = ratedHistory.reduce((s, h) => s + h.rate * h.quantity, 0);
    const weightedQty = ratedHistory.reduce((s, h) => s + h.quantity, 0);
    const avgRate = weightedQty > 0 ? Number((weightedSum / weightedQty).toFixed(2)) : currentUnitPrice;
    const latestRate = ratedHistory.length > 0 ? ratedHistory[ratedHistory.length - 1].rate : currentUnitPrice;
    const previousRate = ratedHistory.length >= 2 ? ratedHistory[ratedHistory.length - 2].rate : null;

    let rateChangeAmount = null;
    let rateChangePercent = null;
    if (previousRate !== null && previousRate > 0) {
      rateChangeAmount = Number((latestRate - previousRate).toFixed(2));
      rateChangePercent = Number((((latestRate - previousRate) / previousRate) * 100).toFixed(1));
    }

    const suppliers = buildSupplierBreakdown(history);

    res.json({
      success: true,
      item: {
        _id: item._id,
        name: item.name,
        category: item.category,
        brand: item.brand || '',
        unit: item.unit,
        currentQuantity: item.currentQuantity,
        currentUnitPrice,
        currentStockValue: Number(((item.currentQuantity || 0) * currentUnitPrice).toFixed(2)),
      },
      stats: {
        purchaseCount: history.length,
        totalQtyPurchased,
        totalSpend,
        minRate: Number(minRate.toFixed(2)),
        maxRate: Number(maxRate.toFixed(2)),
        avgRate: Number(avgRate.toFixed(2)),
        latestRate: Number(latestRate.toFixed(2)),
        previousRate: previousRate !== null ? Number(previousRate.toFixed(2)) : null,
        rateChangeAmount,
        rateChangePercent,
        hasEstimatedRates: history.some((h) => h.isEstimated),
      },
      suppliers,
      history,
    });
  } catch (error) {
    console.error('[Rate History Error]:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// @route   GET /api/reports/suppliers
// @desc    List distinct previously recorded supplier names for autocomplete (Head only)
// @access  Protected (Head only)
router.get('/suppliers', authenticate, requireHead, async (req, res) => {
  try {
    const raw = await StockMovement.distinct('supplier', { supplier: { $nin: ['', null] } });
    const suppliers = raw.map((s) => (s || '').trim()).filter(Boolean).sort();
    res.json({ success: true, suppliers });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;

