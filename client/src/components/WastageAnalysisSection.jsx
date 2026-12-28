import React, { useState, useMemo } from 'react';
import { Trash2, CheckCircle, Building2, Search } from 'lucide-react';

const BRANCH_COLORS = {
  mudranalaya: '#ef4444',
  head_office: '#f97316',
  blood_bank: '#f59e0b',
  ashtanga_yoga: '#10b981',
  samraksha: '#3b82f6',
  main_canteen: '#8b5cf6',
};

const CATEGORY_KN = {
  Breakfast: 'ಉಪಾಹಾರ',
  Lunch: 'ಮಧ್ಯಾಹ್ನದ ಊಟ',
  'Evening Snacks': 'ಸಂಜೆ ತಿಂಡಿ',
  Dinner: 'ರಾತ್ರಿ ಊಟ',
  Beverages: 'ಪಾನೀಯಗಳು',
  'Sweets & Desserts': 'ಸಿಹಿತಿಂಡಿಗಳು',
};

const REASON_KN = {
  'Surplus / Excess Preparation': 'ಹೆಚ್ಚುವರಿ ತಯಾರಿಕೆ',
  'Low Attendance / Rainy Day': 'ಕಡಿಮೆ ಹಾಜರಾತಿ / ಮಳೆಯ ದಿನ',
  'Plate Leftovers': 'ತಟ್ಟೆಯಲ್ಲಿ ಉಳಿದ ಆಹಾರ',
  'Quality Check / Overcooked Batch': 'ಗುಣಮಟ್ಟ ಪರಿಶೀಲನೆ / ಹೆಚ್ಚು ಬೆಂದಿದೆ',
  'Customer Leftover on Plate': 'ತಟ್ಟೆಯಲ್ಲಿ ಉಳಿದ ಆಹಾರ',
  'Cooking Spill / Quality Check Defect': 'ಅಡುಗೆ ಸೋರಿಕೆ / ಗುಣಮಟ್ಟ ದೋಷ',
  'Session Closed Early': 'ಅವಧಿ ಬೇಗ ಮುಚ್ಚಲಾಗಿದೆ',
};

const localizeReason = (reasonStr, isKn) => {
  if (!isKn || !reasonStr) return reasonStr;
  return reasonStr
    .split(',')
    .map((part) => {
      const trimmed = part.trim();
      return REASON_KN[trimmed] || trimmed;
    })
    .join(', ');
};

const UNIT_LABELS_KN = {
  kg: 'ಕೆ.ಜಿ',
  g: 'ಗ್ರಾಂ',
  l: 'ಲೀಟರ್',
  liters: 'ಲೀಟರ್',
  ml: 'ಮಿ.ಲೀ',
  pieces: 'ತುಂಡುಗಳು',
  piece: 'ತುಂಡು',
  plates: 'ಪ್ಲೇಟ್',
  portions: 'ಭಾಗಗಳು',
};

const formatUnitTotals = (unitTotals, fallbackQty = 0, fallbackUnit = 'kg', isKn = false) => {
  const entries = Object.entries(unitTotals || {}).filter(([, q]) => Number(q) > 0);
  if (entries.length === 0) {
    const label = isKn ? (UNIT_LABELS_KN[fallbackUnit] || fallbackUnit) : fallbackUnit;
    return `${fallbackQty} ${label}`;
  }
  return entries
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([u, q]) => {
      const label = isKn ? (UNIT_LABELS_KN[u] || u) : u;
      return `${Number(q).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${label}`;
    })
    .join(' + ');
};

const localizeCategory = (cat, isKn) => {
  if (!isKn || !cat) return cat;
  return CATEGORY_KN[cat] || cat;
};

export const WastageAnalysisSection = ({
  wastagePillar = {},
  currentLang = 'en',
  isFullTab = false,
}) => {
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const branchData = wastagePillar.wastageByBranch || [];
  const auditRecords = wastagePillar.wastageAuditRecords || [];
  const totalWaste = Number(wastagePillar.totalWastageQuantity || 0);

  // Filter audit records by branch + search + category
  const filteredAudit = useMemo(() => {
    return auditRecords.filter((rec) => {
      if (selectedBranchId !== 'all' && rec.branchId !== selectedBranchId) return false;
      if (categoryFilter !== 'All' && rec.category !== categoryFilter) return false;
      if (search.trim()) {
        const term = search.toLowerCase();
        const dishMatch = (rec.dishName || '').toLowerCase().includes(term) || (rec.dishNameKn || '').toLowerCase().includes(term);
        const branchMatch = (rec.branchNameEn || '').toLowerCase().includes(term);
        const reasonMatch = (rec.reason || '').toLowerCase().includes(term);
        if (!dishMatch && !branchMatch && !reasonMatch) return false;
      }
      return true;
    });
  }, [auditRecords, selectedBranchId, categoryFilter, search]);

  // Re-aggregate food-wise breakdown respecting selected branch filter
  const foodWiseRows = useMemo(() => {
    if (selectedBranchId === 'all' && categoryFilter === 'All' && !search.trim()) {
      return wastagePillar.topWastedDishes || [];
    }
    const map = new Map();
    let localTotal = 0;
    filteredAudit.forEach((rec) => {
      localTotal += Number(rec.quantity) || 0;
      const key = rec.dishName || 'Unknown Dish';
      if (!map.has(key)) {
        map.set(key, {
          dishName: key,
          dishNameKn: rec.dishNameKn || '',
          category: rec.category,
          quantity: 0,
          unit: rec.unit || 'kg',
          occurrences: 0,
          reasons: new Set(),
          branchMap: {},
        });
      }
      const d = map.get(key);
      const q = Number(rec.quantity) || 0;
      const u = (rec.unit || 'kg').trim().toLowerCase();
      d.quantity = Number((d.quantity + q).toFixed(2));
      if (!d.unitTotals) d.unitTotals = {};
      d.unitTotals[u] = Number(((d.unitTotals[u] || 0) + q).toFixed(2));
      d.occurrences += 1;
      if (rec.reason) d.reasons.add(rec.reason);
      if (!d.branchMap[rec.branchId]) {
        d.branchMap[rec.branchId] = {
          branchId: rec.branchId,
          branchNameEn: rec.branchNameEn,
          branchNameKn: rec.branchNameKn,
          quantity: 0,
          unitTotals: {},
          unit: u,
        };
      }
      d.branchMap[rec.branchId].quantity = Number((d.branchMap[rec.branchId].quantity + q).toFixed(2));
      d.branchMap[rec.branchId].unitTotals[u] = Number(((d.branchMap[rec.branchId].unitTotals[u] || 0) + q).toFixed(2));
    });
    return Array.from(map.values())
      .map((d) => ({
        ...d,
        sharePercent: localTotal > 0 ? Number(((d.quantity / localTotal) * 100).toFixed(1)) : 0,
        reasons: Array.from(d.reasons).join(', '),
        byBranch: Object.values(d.branchMap).sort((a, b) => b.quantity - a.quantity),
      }))
      .sort((a, b) => b.quantity - a.quantity);
  }, [wastagePillar.topWastedDishes, filteredAudit, selectedBranchId, categoryFilter, search]);

  // Re-aggregate reasons respecting selected branch filter (preserving exact units!)
  const reasonRows = useMemo(() => {
    if (selectedBranchId === 'all') return wastagePillar.wastageByReason || [];
    const map = {};
    let localTotal = 0;
    filteredAudit.forEach((rec) => {
      const r = rec.reason || 'Surplus / Excess Preparation';
      const q = Number(rec.quantity) || 0;
      const u = (rec.unit || 'kg').trim().toLowerCase();
      if (!map[r]) map[r] = { total: 0, unitTotals: {} };
      map[r].total = Number((map[r].total + q).toFixed(2));
      map[r].unitTotals[u] = Number(((map[r].unitTotals[u] || 0) + q).toFixed(2));
      localTotal += q;
    });
    return Object.entries(map)
      .map(([reason, obj]) => ({
        reason,
        quantity: Number(obj.total.toFixed(2)),
        unitTotals: obj.unitTotals,
        sharePercent: localTotal > 0 ? Number(((obj.total / localTotal) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.quantity - a.quantity);
  }, [wastagePillar.wastageByReason, filteredAudit, selectedBranchId]);

  const categories = useMemo(() => {
    const s = new Set(auditRecords.map((r) => r.category).filter(Boolean));
    return ['All', ...Array.from(s).sort()];
  }, [auditRecords]);

  const topBranch = branchData.find((b) => b.totalQuantity > 0) || null;
  const topDish = (wastagePillar.topWastedDishes || [])[0] || null;
  const topReason = (wastagePillar.wastageByReason || [])[0] || null;
  const maxBranchQty = Math.max(1, ...branchData.map((b) => b.totalQuantity || 0));
  const selectedBranchObj = branchData.find((b) => b.branchId === selectedBranchId) || null;

  if (totalWaste === 0) {
    return (
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px dashed var(--border-color)',
          borderRadius: '16px',
          padding: '2.5rem',
          textAlign: 'center',
          marginBottom: '1.5rem',
        }}
      >
        <CheckCircle size={36} style={{ color: '#16a34a', margin: '0 auto 0.5rem' }} />
        <div style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--status-instock)' }}>
          {currentLang === 'kn' ? 'ಅದ್ಭುತ! ಶೂನ್ಯ ಆಹಾರ ವ್ಯರ್ಥ' : 'Zero Food Wastage Logged!'}
        </div>
        <p style={{ margin: '4px 0 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          {currentLang === 'kn'
            ? 'ಈ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ಶಾಖೆ ಅಥವಾ ಖಾದ್ಯದಿಂದ ಆಹಾರ ವ್ಯರ್ಥ ದಾಖಲಾಗಿಲ್ಲ.'
            : 'No wastage recorded for any branch or dish during this period.'}
        </p>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      {/* KPI Summary Cards (full tab only) */}
      {isFullTab && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಒಟ್ಟು ಆಹಾರ ವ್ಯರ್ಥ' : 'Total Wastage'}
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--status-outofstock)', marginTop: '6px', lineHeight: 1.3 }}>
              {formatUnitTotals(wastagePillar.totalWastageByUnit, totalWaste, 'kg', currentLang === 'kn')}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {auditRecords.length} {currentLang === 'kn' ? 'ದಾಖಲೆಗಳು' : 'logged entries'}
            </div>
          </div>

          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಅತ್ಯಧಿಕ ವ್ಯರ್ಥವಾದ ಶಾಖೆ' : 'Highest Wastage Branch'}
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '6px' }}>
              {topBranch ? (currentLang === 'kn' ? topBranch.branchNameKn : topBranch.branchNameEn) : '—'}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--status-outofstock)', fontWeight: '600', marginTop: '2px' }}>
              {topBranch ? `${formatUnitTotals(topBranch.unitTotals, topBranch.totalQuantity, 'kg', currentLang === 'kn')} (${topBranch.sharePercent}% share)` : '—'}
            </div>
          </div>

          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಅತ್ಯಧಿಕ ವ್ಯರ್ಥವಾದ ಖಾದ್ಯ' : 'Most Wasted Dish'}
            </div>
            <div style={{ fontSize: '1.02rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '6px' }}>
              {topDish ? (currentLang === 'kn' && topDish.dishNameKn ? topDish.dishNameKn : topDish.dishName) : '—'}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--status-outofstock)', fontWeight: '600', marginTop: '2px' }}>
              {topDish ? `${formatUnitTotals(topDish.unitTotals, topDish.quantity, topDish.unit, currentLang === 'kn')} (${topDish.sharePercent}%)` : '—'}
            </div>
          </div>

          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಪ್ರಮುಖ ಕಾರಣ' : 'Top Cause'}
            </div>
            <div style={{ fontSize: '1.02rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '6px' }}>
              {topReason ? localizeReason(topReason.reason, currentLang === 'kn') : '—'}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: '600', marginTop: '2px' }}>
              {topReason ? `${formatUnitTotals(topReason.unitTotals, topReason.quantity, 'kg', currentLang === 'kn')} (${topReason.sharePercent}%)` : '—'}
            </div>
          </div>
        </div>
      )}

      {/* Row 1: Branch-wise Wastage Bar Breakdown + Wastage by Reason */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
        {/* Branch-wise Wastage */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            padding: '1.35rem 1.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <Building2 size={18} style={{ color: '#ef4444' }} />
                {currentLang === 'kn' ? 'ಶಾಖೆವಾರು ಆಹಾರ ವ್ಯರ್ಥ' : 'Branch-wise Wastage'}
              </h3>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                {currentLang === 'kn'
                  ? 'ಆ ಶಾಖೆಯ ಖಾದ್ಯಗಳ ವಿವರ ನೋಡಲು ಶಾಖೆ ಮೇಲೆ ಕ್ಲಿಕ್ ಮಾಡಿ'
                  : 'Click any branch bar to filter food-wise breakdown'}
              </span>
            </div>
            {selectedBranchId !== 'all' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: '0.72rem', padding: '3px 8px' }}
                onClick={() => setSelectedBranchId('all')}
              >
                {currentLang === 'kn' ? 'ಎಲ್ಲಾ ಶಾಖೆಗಳು' : 'Show All'}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {branchData.map((b) => {
              const isSelected = selectedBranchId === b.branchId;
              const pctWidth = Math.max(b.totalQuantity > 0 ? 4 : 0, (b.totalQuantity / maxBranchQty) * 100);
              const color = BRANCH_COLORS[b.branchId] || '#ef4444';
              return (
                <div
                  key={b.branchId}
                  onClick={() => setSelectedBranchId(isSelected ? 'all' : b.branchId)}
                  style={{
                    cursor: 'pointer',
                    padding: '0.55rem 0.7rem',
                    borderRadius: '10px',
                    background: isSelected ? 'var(--status-outofstock-bg)' : 'var(--bg-subtle)',
                    border: isSelected ? `1.5px solid ${color}` : '1px solid var(--border-color)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.83rem' }}>
                    <strong style={{ color: 'var(--text-main)' }}>
                      {currentLang === 'kn' ? b.branchNameKn : b.branchNameEn}
                    </strong>
                    <span style={{ whiteSpace: 'nowrap', fontWeight: '700', color: b.totalQuantity > 0 ? 'var(--status-outofstock)' : 'var(--text-muted)' }}>
                      {formatUnitTotals(b.unitTotals, b.totalQuantity, 'kg', currentLang === 'kn')} <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: '600' }}>({b.sharePercent}%)</span>
                    </span>
                  </div>
                  <div style={{ marginTop: '5px', height: '7px', background: 'var(--bg-surface)', borderRadius: '99px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                    <div style={{ width: `${pctWidth}%`, height: '100%', background: color, borderRadius: '99px', transition: 'width 0.3s ease' }} />
                  </div>
                  {b.topDish && (
                    <div style={{ marginTop: '4px', fontSize: '0.71rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <span>
                        {currentLang === 'kn' ? 'ಪ್ರಮುಖ ಖಾದ್ಯ:' : 'Top dish:'} <strong>{b.topDish.name}</strong> ({formatUnitTotals(b.topDish.unitTotals, b.topDish.quantity, 'kg', currentLang === 'kn')})
                      </span>
                      <span>{b.entriesCount} {currentLang === 'kn' ? 'ದಾಖಲೆಗಳು' : (b.entriesCount === 1 ? 'log' : 'logs')}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Wastage by Reason / Disposal */}
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            padding: '1.35rem 1.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-main)' }}>
                {currentLang === 'kn' ? 'ಆಹಾರ ವ್ಯರ್ಥದ ಪ್ರಮುಖ ಕಾರಣಗಳು' : 'Wastage by Reason / Disposal'}
                {selectedBranchObj ? ` — ${currentLang === 'kn' ? selectedBranchObj.branchNameKn : selectedBranchObj.branchNameEn}` : ''}
              </h3>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                {currentLang === 'kn' ? 'ಉಳಿಕೆಗೆ ಕಾರಣಗಳ ಪರಿಶೀಲನೆ' : 'Operational factors behind food surplus'}
              </span>
            </div>
            <Trash2 size={18} style={{ color: '#ef4444' }} />
          </div>

          {reasonRows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
              {currentLang === 'kn' ? 'ಯಾವುದೇ ವ್ಯರ್ಥದ ಕಾರಣ ದಾಖಲಾಗಿಲ್ಲ' : 'No wastage reasons recorded for this filter.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {reasonRows.map((r, ri) => (
                <div
                  key={ri}
                  style={{
                    padding: '0.6rem 0.85rem',
                    background: 'var(--bg-subtle)',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', fontWeight: '600', gap: '8px' }}>
                    <span style={{ color: 'var(--text-main)' }}>{localizeReason(r.reason, currentLang === 'kn')}</span>
                    <span style={{ color: 'var(--status-outofstock)', whiteSpace: 'nowrap' }}>
                      {formatUnitTotals(r.unitTotals, r.quantity, 'kg', currentLang === 'kn')} <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>({r.sharePercent}%)</span>
                    </span>
                  </div>
                  <div style={{ marginTop: '5px', height: '5px', background: 'var(--bg-surface)', borderRadius: '99px', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, r.sharePercent || 0)}%`, height: '100%', background: '#ef4444', borderRadius: '99px' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Food-wise Wasted Dishes Table (with per-branch pills) */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '1.35rem 1.5rem',
          marginBottom: isFullTab ? '1.25rem' : 0,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-main)' }}>
              {currentLang === 'kn' ? 'ಖಾದ್ಯವಾರು (ಆಹಾರವಾರು) ವ್ಯರ್ಥ ವಿಶ್ಲೇಷಣೆ' : 'Food-wise Wastage Breakdown'} ({foodWiseRows.length})
              {selectedBranchObj ? ` — ${currentLang === 'kn' ? selectedBranchObj.branchNameKn : selectedBranchObj.branchNameEn}` : ''}
            </h3>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {currentLang === 'kn' ? 'ಪ್ರತಿ ಖಾದ್ಯಕ್ಕೆ ಶಾಖೆವಾರು ವ್ಯರ್ಥದ ಹಂಚಿಕೆ' : 'Total wasted per dish with branch-by-branch breakdown'}
            </span>
          </div>

          <div className="no-print" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                className="form-input"
                placeholder={currentLang === 'kn' ? 'ಖಾದ್ಯ / ಕಾರಣ ಹುಡುಕಿ...' : 'Search dish or reason...'}
                style={{ paddingLeft: '30px', minHeight: '38px', height: 'auto', fontSize: '0.82rem', minWidth: '185px', lineHeight: 1.5 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="form-select"
              style={{ width: 'auto', minHeight: '38px', height: 'auto', fontSize: '0.82rem', padding: '6px 12px', lineHeight: 1.5 }}
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
            >
              <option value="all">{currentLang === 'kn' ? 'ಎಲ್ಲಾ ಶಾಖೆಗಳು' : 'All Branches'}</option>
              {branchData.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {currentLang === 'kn' ? b.branchNameKn : b.branchNameEn} ({formatUnitTotals(b.unitTotals, b.totalQuantity, 'kg', currentLang === 'kn')})
                </option>
              ))}
            </select>

            <select
              className="form-select"
              style={{ width: 'auto', minHeight: '38px', height: 'auto', fontSize: '0.82rem', padding: '6px 12px', lineHeight: 1.5 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'All' ? (currentLang === 'kn' ? 'ಎಲ್ಲಾ ವಿಭಾಗಗಳು' : 'All Categories') : localizeCategory(c, currentLang === 'kn')}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ fontSize: '0.82rem' }}>
            <thead>
              <tr>
                <th>{currentLang === 'kn' ? 'ಖಾದ್ಯ' : 'Dish'}</th>
                <th>{currentLang === 'kn' ? 'ವಿಭಾಗ' : 'Category'}</th>
                <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ವ್ಯರ್ಥ ಪ್ರಮಾಣ & ಪಾಲು' : 'Total Wasted & Share'}</th>
                <th>{currentLang === 'kn' ? 'ಶಾಖೆವಾರು ಹಂಚಿಕೆ' : 'Branch Breakdown'}</th>
                <th>{currentLang === 'kn' ? 'ಕಾರಣಗಳು' : 'Reasons'}</th>
              </tr>
            </thead>
            <tbody>
              {foodWiseRows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-secondary)' }}>
                    {currentLang === 'kn' ? 'ಈ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ದಾಖಲೆ ಇಲ್ಲ.' : 'No wastage records match this filter.'}
                  </td>
                </tr>
              ) : (
                foodWiseRows.map((dish, di) => (
                  <tr key={di}>
                    <td style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                      {currentLang === 'kn' && dish.dishNameKn ? dish.dishNameKn : dish.dishName}
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: '500' }}>
                        {dish.occurrences || 0} {currentLang === 'kn' ? 'ದಾಖಲೆಗಳು' : ((dish.occurrences || 0) === 1 ? 'entry' : 'entries')}
                      </div>
                    </td>
                    <td>
                      <span className="category-pill">{localizeCategory(dish.category, currentLang === 'kn')}</span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', minWidth: '125px' }}>
                      <div style={{ fontWeight: '800', color: 'var(--status-outofstock)' }}>
                        {formatUnitTotals(dish.unitTotals, dish.quantity, dish.unit, currentLang === 'kn')}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '5px', marginTop: '3px' }}>
                        <div style={{ width: '54px', height: '5px', background: 'var(--bg-subtle)', borderRadius: '99px', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, dish.sharePercent || 0)}%`, height: '100%', background: '#ef4444' }} />
                        </div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{dish.sharePercent || 0}%</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {(dish.byBranch || []).map((bb) => (
                          <span
                            key={bb.branchId}
                            onClick={() => setSelectedBranchId(selectedBranchId === bb.branchId ? 'all' : bb.branchId)}
                            title="Click to filter by this branch"
                            style={{
                              cursor: 'pointer',
                              fontSize: '0.7rem',
                              fontWeight: '600',
                              padding: '2px 7px',
                              borderRadius: '10px',
                              background: 'var(--bg-subtle)',
                              color: 'var(--text-main)',
                              border: `1px solid ${BRANCH_COLORS[bb.branchId] || 'var(--border-color)'}`,
                            }}
                          >
                            {currentLang === 'kn' ? bb.branchNameKn : bb.branchNameEn}: <strong>{formatUnitTotals(bb.unitTotals, bb.quantity, bb.unit, currentLang === 'kn')}</strong>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.76rem', maxWidth: '210px' }}>
                      {localizeReason(dish.reasons, currentLang === 'kn') || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 3: Detailed Wastage Audit Log (full tab only) */}
      {isFullTab && (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            padding: '1.35rem 1.5rem',
          }}
        >
          <h3 style={{ margin: '0 0 0.85rem 0', fontSize: '1.02rem', fontWeight: '800', color: 'var(--text-main)' }}>
            {currentLang === 'kn' ? 'ವಿವರವಾದ ಆಹಾರ ವ್ಯರ್ಥ ದಾಖಲೆಗಳು' : 'Detailed Wastage Log'} ({filteredAudit.length})
          </h3>
          <div style={{ overflowX: 'auto', maxHeight: '340px', overflowY: 'auto' }}>
            <table className="data-table" style={{ fontSize: '0.8rem' }}>
              <thead>
                <tr>
                  <th>{currentLang === 'kn' ? 'ದಿನಾಂಕ' : 'Date'}</th>
                  <th>{currentLang === 'kn' ? 'ಶಾಖೆ' : 'Branch'}</th>
                  <th>{currentLang === 'kn' ? 'ಖಾದ್ಯ' : 'Dish'}</th>
                  <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ಪ್ರಮಾಣ' : 'Qty'}</th>
                  <th>{currentLang === 'kn' ? 'ಕಾರಣ' : 'Reason'}</th>
                  <th>{currentLang === 'kn' ? 'ದಾಖಲಿಸಿದವರು' : 'Recorded By'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.slice(0, 100).map((rec, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>{rec.date}</td>
                    <td style={{ fontWeight: '600', color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                      {currentLang === 'kn' ? rec.branchNameKn : rec.branchNameEn}
                    </td>
                    <td style={{ color: 'var(--text-main)' }}>
                      {currentLang === 'kn' && rec.dishNameKn ? rec.dishNameKn : rec.dishName}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '700', color: 'var(--status-outofstock)', whiteSpace: 'nowrap' }}>
                      {rec.quantity} {rec.unit}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{localizeReason(rec.reason, currentLang === 'kn')}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{rec.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
