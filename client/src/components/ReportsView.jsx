import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import { RateAnalysisTab } from './RateAnalysisTab';
import { WastageAnalysisSection } from './WastageAnalysisSection';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Users,
  Trash2,
  Package,
  Calendar,
  Download,
  Printer,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  Building2,
  PieChart as PieIcon,
  BarChart2,
  FileSpreadsheet,
} from 'lucide-react';

export const ReportsView = () => {
  const { i18n } = useTranslation();
  const currentLang = i18n.language?.startsWith('kn') ? 'kn' : 'en';

  const [timeframe, setTimeframe] = useState('month'); // 'day' | 'week' | 'month' | 'year' | 'custom'
  const [dinersChartMode, setDinersChartMode] = useState('daily'); // 'daily' | 'monthly'
  const [selectedDinersMonth, setSelectedDinersMonth] = useState(''); // 'YYYY-MM' drill-down filter for day-wise view
  const [hoveredBarKey, setHoveredBarKey] = useState(null);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'inventory_cost' | 'diners' | 'wastage' | 'consumption_rate'

  // Search in consumption rates table
  const [consumptionSearch, setConsumptionSearch] = useState('');

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const params = { timeframe };
      if (timeframe === 'custom' && customStart && customEnd) {
        params.startDate = customStart;
        params.endDate = customEnd;
      }
      const res = await api.getReportAnalytics(params);
      if (res.success) {
        setReportData(res);
      } else {
        setError(res.message || 'Failed to load analytics.');
      }
    } catch (err) {
      setError(err.message || 'Error connecting to report server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (timeframe !== 'custom' || (customStart && customEnd)) {
      loadAnalytics();
    }
  }, [timeframe]);

  const handleExportCsv = () => {
    const params = { timeframe };
    if (timeframe === 'custom' && customStart && customEnd) {
      params.startDate = customStart;
      params.endDate = customEnd;
    }
    const token = localStorage.getItem('rp_canteen_token') || localStorage.getItem('token') || '';
    const url = api.getReportCsvDownloadUrl(params);

    // Fetch as blob with auth header and trigger browser download
    fetch(url, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.message || `Download failed with HTTP ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const err = await res.json();
          throw new Error(err.message || 'Server returned error instead of CSV');
        }
        return res.blob();
      })
      .then((blob) => {
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = `RP_Canteen_Report_${reportData?.dateRange?.startDate || 'export'}_to_${reportData?.dateRange?.endDate || 'today'}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
      })
      .catch((err) => alert('CSV download failed: ' + err.message));
  };

  const handlePrint = () => {
    window.print();
  };

  const cards = reportData?.summaryCards || {};
  const invPillar = reportData?.inventoryPillar || {};
  const dinersPillar = reportData?.dinersPillar || {};
  const wastagePillar = reportData?.wastagePillar || {};

  // Filter consumption rates
  const filteredConsumptionRates = (invPillar.consumptionRates || []).filter((item) => {
    if (!consumptionSearch.trim()) return true;
    const term = consumptionSearch.toLowerCase();
    return (
      (item.name && item.name.toLowerCase().includes(term)) ||
      (item.category && item.category.toLowerCase().includes(term))
    );
  });

  return (
    <div className="reports-container" style={{ paddingBottom: '3rem' }}>
      {/* Top Action Bar & Date Range Controls */}
      <div
        className="no-print"
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '1.25rem 1.5rem',
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.3rem', fontWeight: '800', margin: 0, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BarChart2 size={24} style={{ color: '#15803d' }} />
            {currentLang === 'kn' ? 'ಕ್ಯಾಂಟೀನ್ ಸಮಗ್ರ ವರದಿಗಳು ಮತ್ತು ಅಂಕಿಅಂಶಗಳು' : 'Comprehensive Canteen Reports & Analytics'}
          </h2>
          <p style={{ margin: '3px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            {reportData?.dateRange
              ? `${currentLang === 'kn' ? 'ವರದಿ ಅವಧಿ:' : 'Report Period:'} ${reportData.dateRange.startDate} ${currentLang === 'kn' ? 'ರಿಂದ' : 'to'} ${reportData.dateRange.endDate} (${reportData.dateRange.daysInPeriod} ${currentLang === 'kn' ? 'ದಿನಗಳು' : 'days'})`
              : currentLang === 'kn' ? 'ಅವಧಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ' : 'Select timeframe to analyze'}
          </p>
        </div>

        {/* Timeframe Buttons & Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Preset Buttons */}
          <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: '10px', padding: '3px' }}>
            {[
              { id: 'day', labelEn: 'Daily (Today)', labelKn: 'ದೈನಂದಿನ (ಇಂದು)' },
              { id: 'week', labelEn: 'Weekly (7d)', labelKn: 'ವಾರ (೭ ದಿನ)' },
              { id: 'month', labelEn: 'Monthly (30d)', labelKn: 'ಮಾಸಿಕ (೩೦ ದಿನ)' },
              { id: 'year', labelEn: 'Yearly (365d)', labelKn: 'ವಾರ್ಷಿಕ (೧ ವರ್ಷ)' },
              { id: 'custom', labelEn: 'Custom', labelKn: 'ಕಸ್ಟಮ್' },
            ].map((tf) => (
              <button
                key={tf.id}
                type="button"
                style={{
                  fontSize: '0.8rem',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: timeframe === tf.id ? '#ffffff' : 'transparent',
                  color: timeframe === tf.id ? '#15803d' : '#64748b',
                  fontWeight: timeframe === tf.id ? '700' : '500',
                  boxShadow: timeframe === tf.id ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onClick={() => {
                  setTimeframe(tf.id);
                  setDinersChartMode(tf.id === 'year' ? 'monthly' : 'daily');
                  setSelectedDinersMonth('');
                  setHoveredBarKey(null);
                }}
              >
                {currentLang === 'kn' ? tf.labelKn : tf.labelEn}
              </button>
            ))}
          </div>

          {/* Custom Date Inputs */}
          {timeframe === 'custom' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input
                type="date"
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '4px 8px', height: '34px' }}
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span style={{ fontSize: '0.8rem', color: '#64748b' }}>-</span>
              <input
                type="date"
                className="form-input"
                style={{ fontSize: '0.8rem', padding: '4px 8px', height: '34px' }}
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadAnalytics}
                style={{ fontSize: '0.78rem', height: '34px' }}
              >
                {currentLang === 'kn' ? 'ಅನ್ವಯಿಸಿ' : 'Apply'}
              </button>
            </div>
          )}

          {/* Export to CSV */}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleExportCsv}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', height: '36px' }}
            title={currentLang === 'kn' ? 'ಎಕ್ಸೆಲ್ / CSV ಗೆ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ' : 'Export complete report to Excel / CSV'}
          >
            <FileSpreadsheet size={15} style={{ color: '#16a34a' }} />
            <span>{currentLang === 'kn' ? 'CSV ರಫ್ತು' : 'Export CSV'}</span>
          </button>

          {/* Print / Save PDF */}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handlePrint}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', height: '36px' }}
            title={currentLang === 'kn' ? 'ವರದಿಯನ್ನು ಮುದ್ರಿಸಿ' : 'Print / Save PDF Report'}
          >
            <Printer size={15} />
            <span>{currentLang === 'kn' ? 'ಮುದ್ರಿಸಿ' : 'Print Report'}</span>
          </button>

          {/* Refresh */}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadAnalytics}
            disabled={loading}
            style={{ fontSize: '0.8rem', height: '36px', padding: '0 10px' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* Printable Institution Header (Only visible during print) */}
      <div className="only-print" style={{ display: 'none', marginBottom: '20px', textAlign: 'center' }}>
        <h1 style={{ fontSize: '20px', margin: 0 }}>ರಾಷ್ಟ್ರೋತ್ಥಾನ ಪರಿಷತ್ • RASHTROTTHANA CANTEEN</h1>
        <h2 style={{ fontSize: '15px', margin: '4px 0 0 0', color: '#475569' }}>
          Official Management Analytics & Audit Report ({reportData?.dateRange?.startDate} to {reportData?.dateRange?.endDate})
        </h2>
      </div>

      {error && (
        <div style={{ padding: '1rem', background: '#fee2e2', color: '#b91c1c', borderRadius: '10px', marginBottom: '1.5rem' }}>
          ⚠️ {error}
        </div>
      )}

      {/* 4 HIGH-LEVEL KPI METRIC CARDS */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* KPI 1: Cost of Inventory */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            borderLeft: '4px solid #16a34a',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ದಾಸ್ತಾನು ಒಟ್ಟು ಮೌಲ್ಯ' : 'Current Store Inventory'}
            </span>
            <DollarSign size={18} style={{ color: '#16a34a' }} />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#0f172a' }}>
            ₹{Number(cards.totalInventoryValuation || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
            {currentLang === 'kn' ? 'ಅಡುಗೆಮನೆಯಲ್ಲಿರುವ ಸಾಮಗ್ರಿಗಳು' : `${cards.activeInventoryItemsCount || 0} active stock ingredients`}
          </div>
        </div>

        {/* KPI 2: Spend & Cooking Consumption */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            borderLeft: '4px solid #0284c7',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಬಳಕೆಯಾದ ಸಾಮಗ್ರಿಗಳ ವೆಚ್ಚ' : 'Consumption Cost'}
            </span>
            <TrendingDown size={18} style={{ color: '#0284c7' }} />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#0f172a' }}>
            ₹{Number(cards.totalConsumptionCost || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
            {currentLang === 'kn'
              ? `ಮರುಪೂರಣ ವೆಚ್ಚ: ₹${Number(cards.totalRestockSpend || 0).toLocaleString('en-IN')}`
              : `Restock Spend: ₹${Number(cards.totalRestockSpend || 0).toLocaleString('en-IN')}`}
          </div>
        </div>

        {/* KPI 3: People Eating in Canteen */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            borderLeft: '4px solid #ea580c',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಊಟ ಸೇವಿಸಿದ ಜನರ ಸಂಖ್ಯೆ' : 'Total People Fed'}
            </span>
            <Users size={18} style={{ color: '#ea580c' }} />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: '800', color: '#0f172a' }}>
            {Number(cards.totalPeopleFed || 0).toLocaleString('en-IN')}{' '}
            <span style={{ fontSize: '0.85rem', fontWeight: 'normal', color: '#64748b' }}>
              {currentLang === 'kn' ? 'ಜನರು' : 'meals'}
            </span>
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
            {currentLang === 'kn' ? '೫ ಶಾಖೆಗಳು & ಸಮಾರಂಭಗಳು' : 'Across 5 branches & banquets'}
          </div>
        </div>

        {/* KPI 4: Food Wastage */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            borderLeft: '4px solid #ef4444',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
              {currentLang === 'kn' ? 'ಒಟ್ಟು ಆಹಾರ ವ್ಯರ್ಥ / ಉಳಿಕೆ' : 'Total Food Wastage'}
            </span>
            <Trash2 size={18} style={{ color: '#ef4444' }} />
          </div>
          <div style={{ fontSize: Object.keys(wastagePillar.totalWastageByUnit || {}).length > 1 ? '1.18rem' : '1.75rem', fontWeight: '800', color: '#0f172a', lineHeight: 1.25 }}>
            {(() => {
              const unitMap = wastagePillar.totalWastageByUnit || {};
              const entries = Object.entries(unitMap).filter(([, q]) => Number(q) > 0).sort((a, b) => a[0].localeCompare(b[0]));
              if (entries.length === 0) {
                return (
                  <>
                    {Number(cards.totalWastageQuantity || 0).toLocaleString('en-IN')}{' '}
                    <span style={{ fontSize: '0.85rem', fontWeight: 'normal', color: '#64748b' }}>kg</span>
                  </>
                );
              }
              return entries.map(([u, q], idx) => (
                <React.Fragment key={u}>
                  {idx > 0 && <span style={{ fontSize: '0.95rem', color: '#64748b', fontWeight: '600' }}> + </span>}
                  {Number(q).toLocaleString('en-IN', { maximumFractionDigits: 2 })}{' '}
                  <span style={{ fontSize: '0.85rem', fontWeight: 'normal', color: '#64748b' }}>{u}</span>
                </React.Fragment>
              ));
            })()}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
            {cards.totalWastageQuantity === 0
              ? currentLang === 'kn' ? '✓ ಶೂನ್ಯ ವ್ಯರ್ಥ (ಉತ್ತಮ ನಿಯಂತ್ರಣ)' : '✓ Zero Waste (Optimum preparation)'
              : currentLang === 'kn' ? 'ದಾಖಲಾದ ದೈನಂದಿನ ಉಳಿಕೆ' : 'Logged from kitchen excess'}
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          gap: '8px',
          marginBottom: '1.5rem',
          borderBottom: '2px solid #e2e8f0',
          paddingBottom: '8px',
          overflowX: 'auto',
        }}
      >
        {[
          { id: 'overview', labelEn: 'Executive Summary', labelKn: 'ಒಟ್ಟಾರೆ ಸಾರಾಂಶ' },
          { id: 'rate_analysis', labelEn: 'Rate-wise Cost Analysis', labelKn: 'ದರ-ಆಧಾರಿತ ವೆಚ್ಚ ವಿಶ್ಲೇಷಣೆ' },
          { id: 'consumption_rate', labelEn: 'Inventory Consumption & Burn Rate', labelKn: 'ದಾಸ್ತಾನು ಬಳಕೆ ಮತ್ತು ದೈನಂದಿನ ವೇಗ' },
          { id: 'diners', labelEn: 'People Eating in Canteen', labelKn: 'ಶಾಖೆಗಳ ಊಟದ ವಿವರಗಳು' },
          { id: 'wastage', labelEn: 'Food Wastage Analysis', labelKn: 'ಆಹಾರ ವ್ಯರ್ಥದ ವಿಶ್ಲೇಷಣೆ' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            style={{
              padding: '8px 16px',
              fontSize: '0.85rem',
              fontWeight: activeTab === tab.id ? '700' : '500',
              color: activeTab === tab.id ? '#15803d' : '#64748b',
              background: activeTab === tab.id ? '#dcfce7' : 'transparent',
              border: activeTab === tab.id ? '1px solid #86efac' : '1px solid transparent',
              borderRadius: '8px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
            onClick={() => setActiveTab(tab.id)}
          >
            {currentLang === 'kn' ? tab.labelKn : tab.labelEn}
          </button>
        ))}
      </div>

      {/* =========================================================================
          TAB: RATE-WISE COST ANALYSIS (PRODUCT-WISE)
          ========================================================================= */}
      {activeTab === 'rate_analysis' && (
        <RateAnalysisTab
          timeframe={timeframe}
          customStart={customStart}
          customEnd={customEnd}
          currentLang={currentLang}
        />
      )}

      {/* =========================================================================
          TAB 1: EXECUTIVE SUMMARY (CHARTS + OVERVIEW)
          ========================================================================= */}
      {(activeTab === 'overview' || activeTab === 'diners') && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem', marginBottom: '1.5rem' }}>
          {/* Chart 1: Diners Trend (Month-wise & Day-wise with Drill-Down) */}
          {(() => {
            const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
            const formatMonthShort = (ym) => {
              if (!ym || ym.length < 7) return ym || '';
              const y = ym.slice(2, 4);
              const m = parseInt(ym.slice(5, 7), 10) - 1;
              return `${MONTH_SHORT[m] || ym.slice(5)} '${y}`;
            };
            const formatMonthFull = (ym) => {
              if (!ym || ym.length < 7) return ym || '';
              const y = ym.slice(0, 4);
              const m = parseInt(ym.slice(5, 7), 10) - 1;
              return `${MONTH_FULL[m] || ym.slice(5)} ${y}`;
            };
            const formatDayLabel = (dStr) => {
              if (!dStr || dStr.length < 10) return dStr || '';
              const m = parseInt(dStr.slice(5, 7), 10) - 1;
              const d = dStr.slice(8, 10);
              return `${d} ${MONTH_SHORT[m] || ''}`.trim();
            };

            const rawSeries = dinersPillar.dailyDinersTimeSeries || [];
            const availableMonths = Array.from(
              new Set(rawSeries.map((s) => (s.date ? s.date.slice(0, 7) : '')).filter(Boolean))
            ).sort((a, b) => b.localeCompare(a)); // newest first

            const showMonthDropdown = rawSeries.length > 31 && dinersChartMode === 'daily';
            const activeMonthFilter = showMonthDropdown
              ? (selectedDinersMonth && availableMonths.includes(selectedDinersMonth)
                  ? selectedDinersMonth
                  : availableMonths[0] || '')
              : '';

            const isMonthlyView = rawSeries.length > 31 && dinersChartMode === 'monthly';
            let chartData = rawSeries;

            if (isMonthlyView) {
              const monthMap = {};
              rawSeries.forEach((s) => {
                const key = s.date ? s.date.slice(0, 7) : 'Unknown';
                if (!monthMap[key]) {
                  monthMap[key] = { date: key, total: 0, breakfast: 0, lunch: 0, snacks: 0, dinner: 0, activeDays: 0, byBranch: {} };
                }
                monthMap[key].total += s.total || 0;
                monthMap[key].breakfast += s.breakfast || 0;
                monthMap[key].lunch += s.lunch || 0;
                monthMap[key].snacks += s.snacks || 0;
                monthMap[key].dinner += s.dinner || 0;
                if ((s.total || 0) > 0) monthMap[key].activeDays += 1;
                Object.values(s.byBranch || {}).forEach((br) => {
                  const bKey = br.branchId || br.name;
                  if (!monthMap[key].byBranch[bKey]) {
                    monthMap[key].byBranch[bKey] = {
                      branchId: br.branchId,
                      name: br.name,
                      nameKn: br.nameKn,
                      breakfast: 0,
                      lunch: 0,
                      snacks: 0,
                      dinner: 0,
                      total: 0,
                    };
                  }
                  monthMap[key].byBranch[bKey].breakfast += br.breakfast || 0;
                  monthMap[key].byBranch[bKey].lunch += br.lunch || 0;
                  monthMap[key].byBranch[bKey].snacks += br.snacks || 0;
                  monthMap[key].byBranch[bKey].dinner += br.dinner || 0;
                  monthMap[key].byBranch[bKey].total += br.total || 0;
                });
              });
              chartData = Object.values(monthMap).sort((a, b) => a.date.localeCompare(b.date));
            } else if (activeMonthFilter) {
              chartData = rawSeries.filter((s) => s.date && s.date.startsWith(activeMonthFilter));
            }

            const activeBars = chartData.filter((s) => (s.total || 0) > 0);
            const totalInView = activeBars.reduce((sum, s) => sum + (s.total || 0), 0);
            const avgInView = activeBars.length > 0 ? Math.round(totalInView / activeBars.length) : 0;
            const peakItem = activeBars.reduce((best, s) => (!best || s.total > best.total ? s : best), null);
            const focusedBar = (hoveredBarKey && chartData.find((b) => b.date === hoveredBarKey)) || peakItem || chartData[chartData.length - 1] || null;

            const maxDiners = Math.max(10, ...chartData.map((s) => s.total || 0));
            const svgWidth = 520;
            const svgHeight = 210;
            const marginLeft = 42;
            const marginRight = 16;
            const marginTop = 24;
            const marginBottom = 40;
            const plotWidth = svgWidth - marginLeft - marginRight;
            const plotHeight = svgHeight - marginTop - marginBottom;

            const count = chartData.length;
            const slotWidth = plotWidth / (count || 1);
            const barWidth = Math.max(6, Math.min(30, slotWidth * 0.65));

            return (
              <div
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '16px',
                  padding: '1.35rem 1.5rem',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  overflow: 'hidden',
                  boxSizing: 'border-box',
                }}
              >
                {/* Header + Clear Mode Switcher */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-main)' }}>
                      {isMonthlyView
                        ? (currentLang === 'kn' ? 'ತಿಂಗಳುವಾರು ಊಟದ ಪ್ರವೃತ್ತಿ' : 'Diners Trend — Month-wise')
                        : activeMonthFilter
                        ? (currentLang === 'kn' ? `${formatMonthFull(activeMonthFilter)} — ದಿನವಾರು` : `Diners Trend — ${formatMonthFull(activeMonthFilter)}`)
                        : (currentLang === 'kn' ? 'ದಿನವಾರು ಊಟದ ಪ್ರವೃತ್ತಿ' : 'Diners Trend — Day-wise')}
                    </h3>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {isMonthlyView
                        ? (currentLang === 'kn' ? 'ಶಾಖೆವಾರು ವಿವರ ನೋಡಲು ಹೋವರ್ ಮಾಡಿ / ದಿನವಾರು ನೋಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ' : 'Hover for meal & branch breakdown • Click any month for day-wise view')
                        : (currentLang === 'kn' ? 'ಊಟ ಹಾಗೂ ಶಾಖೆವಾರು ವಿಭಜನೆ ನೋಡಲು ಯಾವುದೇ ದಿನದ ಬಾರ್ ಮೇಲೆ ಕ್ಲಿಕ್ / ಹೋವರ್ ಮಾಡಿ' : 'Hover or click any bar to inspect meal-wise & branch-wise breakdown')}
                    </span>
                  </div>

                  {/* Clean Toggle: Month-wise | Day-wise (only when range > 31 days) */}
                  {rawSeries.length > 31 && (
                    <div
                      className="no-print"
                      style={{
                        display: 'inline-flex',
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '8px',
                        padding: '2px',
                      }}
                    >
                      {[
                        { id: 'monthly', labelEn: 'Month-wise', labelKn: 'ತಿಂಗಳುವಾರು' },
                        { id: 'daily', labelEn: 'Day-wise', labelKn: 'ದಿನವಾರು' },
                      ].map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            setDinersChartMode(mode.id);
                            setHoveredBarKey(null);
                            if (mode.id === 'daily' && !selectedDinersMonth && availableMonths.length > 0) {
                              setSelectedDinersMonth(availableMonths[0]);
                            }
                          }}
                          style={{
                            padding: '5px 11px',
                            fontSize: '0.75rem',
                            fontWeight: dinersChartMode === mode.id ? '700' : '500',
                            borderRadius: '6px',
                            border: 'none',
                            cursor: 'pointer',
                            background: dinersChartMode === mode.id ? 'var(--bg-surface)' : 'transparent',
                            color: dinersChartMode === mode.id ? 'var(--status-instock)' : 'var(--text-secondary)',
                            boxShadow: dinersChartMode === mode.id ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                          }}
                        >
                          {currentLang === 'kn' ? mode.labelKn : mode.labelEn}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Month Drill-Down Bar (shown when in Yearly -> Day-wise mode) */}
                {showMonthDropdown && (
                  <div
                    className="no-print"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginBottom: '0.75rem',
                      padding: '0.45rem 0.7rem',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '10px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setDinersChartMode('monthly');
                        setHoveredBarKey(null);
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: '2px 4px',
                        fontSize: '0.76rem',
                        fontWeight: '700',
                        color: 'var(--status-instock)',
                        cursor: 'pointer',
                      }}
                    >
                      ← {currentLang === 'kn' ? 'ಎಲ್ಲಾ ತಿಂಗಳುಗಳು' : 'Back to All Months'}
                    </button>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {currentLang === 'kn' ? 'ತಿಂಗಳು ಆಯ್ಕೆಮಾಡಿ:' : 'Select Month:'}
                      </span>
                      <select
                        className="form-select"
                        style={{ width: 'auto', minHeight: '36px', height: 'auto', fontSize: '0.8rem', padding: '5px 12px', lineHeight: 1.5 }}
                        value={activeMonthFilter}
                        onChange={(e) => {
                          setSelectedDinersMonth(e.target.value);
                          setHoveredBarKey(null);
                        }}
                      >
                        {availableMonths.map((ym) => (
                          <option key={ym} value={ym}>
                            {formatMonthFull(ym)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {rawSeries.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                    {currentLang === 'kn' ? 'ಯಾವುದೇ ಡೇಟಾ ಲಭ್ಯವಿಲ್ಲ' : 'No dining data in this timeframe.'}
                  </div>
                ) : (
                  <div style={{ width: '100%' }}>
                    <svg
                      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                      style={{ width: '100%', height: 'auto', display: 'block' }}
                    >
                      {/* Horizontal Grid lines & Y-Axis values */}
                      {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                        const y = marginTop + plotHeight - pct * plotHeight;
                        const val = Math.round(pct * maxDiners);
                        return (
                          <g key={i}>
                            <line
                              x1={marginLeft}
                              y1={y}
                              x2={svgWidth - marginRight}
                              y2={y}
                              stroke="var(--border-color)"
                              strokeWidth="1"
                              strokeDasharray={pct > 0 ? '3 3' : 'none'}
                            />
                            <text
                              x={marginLeft - 6}
                              y={y + 3}
                              textAnchor="end"
                              fontSize="9"
                              fill="var(--text-secondary)"
                              fontWeight="500"
                            >
                              {val}
                            </text>
                          </g>
                        );
                      })}

                      {/* Bars */}
                      {chartData.map((item, idx) => {
                        const x = marginLeft + idx * slotWidth + (slotWidth - barWidth) / 2;
                        const barH = item.total > 0 ? Math.max(3, (item.total / maxDiners) * plotHeight) : 2;
                        const y = marginTop + plotHeight - barH;
                        const isFocused = focusedBar && focusedBar.date === item.date;

                        const dateLabel = isMonthlyView
                          ? formatMonthShort(item.date)
                          : activeMonthFilter
                          ? item.date.slice(8, 10)
                          : formatDayLabel(item.date);

                        const showLabel = isMonthlyView
                          ? true
                          : (count <= 16 || idx % Math.ceil(count / 10) === 0 || idx === count - 1);

                        return (
                          <g
                            key={item.date || idx}
                            style={{ cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredBarKey(item.date)}
                            onClick={() => {
                              if (isMonthlyView) {
                                setSelectedDinersMonth(item.date);
                                setDinersChartMode('daily');
                                setHoveredBarKey(null);
                              } else {
                                setHoveredBarKey(item.date);
                              }
                            }}
                          >
                            <rect
                              x={x}
                              y={y}
                              width={barWidth}
                              height={barH}
                              rx="3"
                              fill={item.total > 0 ? (isFocused ? '#15803d' : '#16a34a') : 'var(--border-color)'}
                              opacity={item.total > 0 ? (isFocused ? 1 : 0.85) : 0.45}
                            >
                              <title>
                                {(() => {
                                  const brLines = Object.values(item.byBranch || {})
                                    .filter((br) => (br.total || 0) > 0)
                                    .sort((a, b) => b.total - a.total)
                                    .map((br) => `${currentLang === 'kn' && br.nameKn ? br.nameKn : br.name}: ${br.total}`)
                                    .join(', ');
                                  const header = isMonthlyView
                                    ? `${formatMonthFull(item.date)}: ${item.total} diners`
                                    : `${formatDayLabel(item.date)}: ${item.total} diners (B: ${item.breakfast}, L: ${item.lunch}, S: ${item.snacks}, D: ${item.dinner})`;
                                  return brLines ? `${header}\n${brLines}` : header;
                                })()}
                              </title>
                            </rect>

                            {/* Date Tick below X Axis */}
                            {showLabel && (
                              <text
                                x={x + barWidth / 2}
                                y={marginTop + plotHeight + 16}
                                textAnchor="middle"
                                fontSize={isMonthlyView ? '8' : '8'}
                                fontWeight={isFocused ? '700' : '500'}
                                fill={isFocused ? 'var(--text-main)' : 'var(--text-secondary)'}
                              >
                                {dateLabel}
                              </text>
                            )}

                            {/* Headcount Number above bar */}
                            {item.total > 0 && (slotWidth >= 18 || isFocused) && (
                              <text
                                x={x + barWidth / 2}
                                y={y - 5}
                                textAnchor="middle"
                                fontSize={isMonthlyView ? '8.5' : '7.5'}
                                fontWeight="700"
                                fill="var(--status-instock)"
                              >
                                {item.total}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>

                    {/* Live Selected / Hovered Breakdown Strip (Meal-wise + Branch-wise) */}
                    {focusedBar && (() => {
                      const branchList = Object.values(focusedBar.byBranch || {})
                        .filter((br) => (br.total || 0) > 0)
                        .sort((a, b) => b.total - a.total);
                      const branchColors = {
                        head_office: '#0ea5e9',
                        mudranalaya: '#a855f7',
                        blood_bank: '#f43f5e',
                        samraksha: '#14b8a6',
                        ashtanga_yoga: '#f59e0b',
                        main_canteen: '#8b5cf6',
                      };

                      return (
                        <div
                          style={{
                            marginTop: '0.65rem',
                            padding: '0.65rem 0.9rem',
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '10px',
                            fontSize: '0.78rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '0.5rem',
                            }}
                          >
                            <div>
                              <strong style={{ color: 'var(--text-main)' }}>
                                {isMonthlyView ? formatMonthFull(focusedBar.date) : formatDayLabel(focusedBar.date)}
                              </strong>
                              <span style={{ color: 'var(--status-instock)', fontWeight: '800', marginLeft: '8px' }}>
                                {(focusedBar.total || 0).toLocaleString('en-IN')} {currentLang === 'kn' ? 'ಜನರು' : 'diners'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', color: 'var(--text-secondary)', fontSize: '0.74rem' }}>
                              <span>🌅 {focusedBar.breakfast || 0}</span>
                              <span>🍛 {focusedBar.lunch || 0}</span>
                              <span>☕ {focusedBar.snacks || 0}</span>
                              <span>🌙 {focusedBar.dinner || 0}</span>
                            </div>
                          </div>

                          {branchList.length > 0 && (
                            <div
                              style={{
                                marginTop: '0.5rem',
                                paddingTop: '0.5rem',
                                borderTop: '1px solid var(--border-color)',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              <span style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', fontWeight: '600', marginRight: '2px' }}>
                                {currentLang === 'kn' ? 'ಶಾಖೆವಾರು:' : 'By branch:'}
                              </span>
                              {branchList.map((br) => {
                                const bColor = branchColors[br.branchId] || '#16a34a';
                                return (
                                  <span
                                    key={br.branchId || br.name}
                                    title={`${currentLang === 'kn' && br.nameKn ? br.nameKn : br.name} — B: ${br.breakfast || 0}, L: ${br.lunch || 0}, S: ${br.snacks || 0}, D: ${br.dinner || 0}`}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      padding: '2px 8px',
                                      borderRadius: '10px',
                                      fontSize: '0.72rem',
                                      background: 'var(--bg-surface)',
                                      border: `1px solid ${bColor}`,
                                      color: 'var(--text-main)',
                                    }}
                                  >
                                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: bColor }} />
                                    <span>{currentLang === 'kn' && br.nameKn ? br.nameKn : br.name}:</span>
                                    <strong style={{ color: bColor }}>{(br.total || 0).toLocaleString('en-IN')}</strong>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Quick Summary Row */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '0.55rem', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                      <span>
                        {isMonthlyView ? (currentLang === 'kn' ? 'ಒಟ್ಟು:' : 'Total:') : (currentLang === 'kn' ? 'ಈ ಅವಧಿಯಲ್ಲಿ ಒಟ್ಟು:' : 'Period total:')}{' '}
                        <strong style={{ color: 'var(--text-main)' }}>{totalInView.toLocaleString('en-IN')}</strong>
                      </span>
                      <span>
                        {isMonthlyView ? (currentLang === 'kn' ? 'ಸರಾಸರಿ / ತಿಂಗಳು:' : 'Avg / month:') : (currentLang === 'kn' ? 'ಸರಾಸರಿ / ದಿನ:' : 'Avg / day:')}{' '}
                        <strong style={{ color: 'var(--text-main)' }}>{avgInView.toLocaleString('en-IN')}</strong>
                      </span>
                      {peakItem && (
                        <span>
                          {currentLang === 'kn' ? 'ಗರಿಷ್ಠ:' : 'Peak:'}{' '}
                          <strong style={{ color: 'var(--status-instock)' }}>
                            {peakItem.total.toLocaleString('en-IN')}
                          </strong>{' '}
                          ({isMonthlyView ? formatMonthShort(peakItem.date) : formatDayLabel(peakItem.date)})
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Chart 2: Branch Headcounts Share (Donut / Distribution) */}
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '1.5rem',
              boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
              overflow: 'hidden',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '700', color: 'var(--text-main)' }}>
                  {currentLang === 'kn' ? 'ಶಾಖಾವಾರು ಊಟದ ಹಂಚಿಕೆ' : 'Branch Dining Distribution'}
                </h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {currentLang === 'kn' ? '೫ ಶಾಖೆಗಳು & ನೇರ ಊಟದ ಪ್ರಮಾಣ' : 'Meal shares across 5 branches & walk-ins'}
                </span>
              </div>
              <Building2 size={20} style={{ color: '#0ea5e9' }} />
            </div>

            {/* Branch Share List with visual percentage bars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(dinersPillar.branchBreakdown || []).map((b, i) => {
                const totalFed = dinersPillar.totalPeopleFed || 1;
                const pct = Math.round((b.total / totalFed) * 100) || 0;
                const colors = ['#0ea5e9', '#a855f7', '#f43f5e', '#14b8a6', '#f59e0b', '#8b5cf6'];
                const color = colors[i % colors.length];

                return (
                  <div
                    key={i}
                    style={{
                      padding: '10px 12px',
                      background: 'var(--bg-subtle)',
                      borderRadius: '10px',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', gap: '8px' }}>
                      <span style={{ fontWeight: '700', fontSize: '0.88rem', color: 'var(--text-main)' }}>
                        {currentLang === 'kn' && b.nameKn ? b.nameKn : b.name}
                      </span>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color, whiteSpace: 'nowrap' }}>
                        {b.total} {currentLang === 'kn' ? 'ಜನರು' : 'people'} ({pct}%)
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div style={{ width: '100%', height: '7px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: color, borderRadius: '4px', transition: 'width 0.3s ease' }} />
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '5px', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                      <span>{currentLang === 'kn' ? 'ಉಪಾಹಾರ' : 'Breakfast'}: <strong style={{ color: 'var(--text-main)' }}>{b.breakfast || 0}</strong></span>
                      <span>•</span>
                      <span>{currentLang === 'kn' ? 'ಮಧ್ಯಾಹ್ನ' : 'Lunch'}: <strong style={{ color: 'var(--text-main)' }}>{b.lunch || 0}</strong></span>
                      <span>•</span>
                      <span>{currentLang === 'kn' ? 'ತಿಂಡಿ' : 'Snacks'}: <strong style={{ color: 'var(--text-main)' }}>{b.snacks || 0}</strong></span>
                      <span>•</span>
                      <span>{currentLang === 'kn' ? 'ರಾತ್ರಿ' : 'Dinner'}: <strong style={{ color: 'var(--text-main)' }}>{b.dinner || 0}</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: INVENTORY CONSUMPTION & RATE OF CONSUMPTION
          ========================================================================= */}
      {(activeTab === 'overview' || activeTab === 'consumption_rate') && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            padding: '1.5rem',
            marginBottom: '1.5rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#0f172a' }}>
                {currentLang === 'kn' ? 'ದಾಸ್ತಾನು ಬಳಕೆ ಮತ್ತು ದೈನಂದಿನ ವೇಗ (Burn Rate)' : 'Rate of Consumption of Inventory Items & Burn Rate'}
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                {currentLang === 'kn'
                  ? 'ಸಾಮಗ್ರಿಗಳ ಬಳಕೆಯ ವೇಗ, ಅಡುಗೆಮನೆಯಲ್ಲಿ ಉಳಿದಿರುವ ದಿನಗಳು ಹಾಗೂ ಮರುಆದೇಶ ಅಗತ್ಯತೆಯ ವಿಶ್ಲೇಷಣೆ.'
                  : 'Daily usage velocity, remaining stock days before runout, and reordering urgency.'}
              </p>
            </div>

            {/* Search Box */}
            <input
              type="text"
              className="form-input no-print"
              style={{ maxWidth: '240px', fontSize: '0.8rem', padding: '4px 10px' }}
              placeholder={currentLang === 'kn' ? 'ಸಾಮಗ್ರಿ ಹುಡುಕಿ...' : 'Search ingredient...'}
              value={consumptionSearch}
              onChange={(e) => setConsumptionSearch(e.target.value)}
            />
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ fontSize: '0.85rem' }}>
              <thead>
                <tr>
                  <th>{currentLang === 'kn' ? 'ಸಾಮಗ್ರಿ ಹೆಸರು' : 'Ingredient Name'}</th>
                  <th>{currentLang === 'kn' ? 'ವಿಭಾಗ' : 'Category'}</th>
                  <th>{currentLang === 'kn' ? 'ಅವಧಿಯಲ್ಲಿ ಬಳಕೆ' : 'Used in Period'}</th>
                  <th>{currentLang === 'kn' ? 'ದೈನಂದಿನ ಬಳಕೆಯ ವೇಗ' : 'Daily Burn Rate'}</th>
                  <th>{currentLang === 'kn' ? 'ಪ್ರಸ್ತುತ ದಾಸ್ತಾನು' : 'Current Stock'}</th>
                  <th>{currentLang === 'kn' ? 'ದಾಸ್ತಾನು ಮುಗಿಯುವ ದಿನಗಳು' : 'Stock Remaining'}</th>
                  <th>{currentLang === 'kn' ? 'ಸ್ಥಿತಿ' : 'Urgency Status'}</th>
                  <th>{currentLang === 'kn' ? 'ಬಳಕೆಯ ಮೌಲ್ಯ' : 'Consumption Cost'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredConsumptionRates.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                      {currentLang === 'kn' ? 'ಈ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ಬಳಕೆಯ ದಾಖಲೆಗಳಿಲ್ಲ' : 'No ingredient consumption recorded in this timeframe.'}
                    </td>
                  </tr>
                ) : (
                  filteredConsumptionRates.map((item, idx) => {
                    const isCritical = item.stockStatus === 'Critical';
                    const isLow = item.stockStatus === 'Low';

                    return (
                      <tr key={idx} style={{ background: isCritical ? '#fff1f2' : isLow ? '#fffbeb' : 'transparent' }}>
                        <td>
                          <div style={{ fontWeight: '700', color: '#1e293b' }}>{item.name}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>₹{item.unitPrice || 0} / {item.unit}</div>
                        </td>
                        <td>
                          <span className="category-pill">{item.category}</span>
                        </td>
                        <td style={{ fontWeight: '700', color: '#0f172a' }}>
                          {item.consumedQty} {item.unit}
                        </td>
                        <td style={{ color: '#0369a1', fontWeight: '600' }}>
                          {item.dailyBurnRate} {item.unit} / {currentLang === 'kn' ? 'ದಿನ' : 'day'}
                        </td>
                        <td style={{ fontWeight: '600' }}>
                          {item.currentStock} {item.unit}
                        </td>
                        <td>
                          <span style={{ fontWeight: '700', color: isCritical ? '#dc2626' : isLow ? '#d97706' : '#16a34a' }}>
                            {item.daysRemaining > 90 ? '> 90 days' : `${item.daysRemaining} ${currentLang === 'kn' ? 'ದಿನಗಳು' : 'days'}`}
                          </span>
                        </td>
                        <td>
                          {isCritical ? (
                            <span style={{ background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: '10px', fontSize: '0.72rem', fontWeight: '700' }}>
                              ⚠️ {currentLang === 'kn' ? 'ತುರ್ತು ಮರುಆದೇಶ' : 'Critical Depletion'}
                            </span>
                          ) : isLow ? (
                            <span style={{ background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '10px', fontSize: '0.72rem', fontWeight: '700' }}>
                              ⚡ {currentLang === 'kn' ? 'ಕಡಿಮೆ ದಾಸ್ತಾನು' : 'Low Stock'}
                            </span>
                          ) : (
                            <span style={{ background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '10px', fontSize: '0.72rem', fontWeight: '700' }}>
                              ✓ {currentLang === 'kn' ? 'ಸಾಕಷ್ಟಿದೆ' : 'Adequate'}
                            </span>
                          )}
                        </td>
                        <td style={{ fontWeight: '700', color: '#0f172a' }}>
                          ₹{Number(item.consumedCost || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 3: FOOD WASTAGE ANALYSIS (BRANCH-WISE & FOOD-WISE)
          ========================================================================= */}
      {(activeTab === 'overview' || activeTab === 'wastage') && (
        <WastageAnalysisSection
          wastagePillar={wastagePillar}
          currentLang={currentLang}
          isFullTab={activeTab === 'wastage'}
        />
      )}

      {/* Special Events Catering Summary Table in Period */}
      {(dinersPillar.specialEvents || []).length > 0 && (() => {
        const SESSION_KN = {
          Breakfast: 'ಉಪಾಹಾರ',
          Lunch: 'ಮಧ್ಯಾಹ್ನದ ಊಟ',
          'Evening Snacks': 'ಸಂಜೆ ತಿಂಡಿ',
          Dinner: 'ರಾತ್ರಿ ಊಟ',
        };
        const STATUS_LABELS = {
          approved: { en: 'Approved', kn: 'ಅನುಮೋದಿತ', bg: 'var(--status-instock-bg)', color: 'var(--status-instock)' },
          stock_deducted: { en: 'Stock Deducted', kn: 'ದಾಸ್ತಾನು ಕಡಿತ', bg: 'var(--status-instock-bg)', color: 'var(--status-instock)' },
          pending: { en: 'Pending', kn: 'ಬಾಕಿ ಇದೆ', bg: 'var(--status-lowstock-bg)', color: 'var(--status-lowstock)' },
          rejected: { en: 'Rejected', kn: 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ', bg: 'var(--status-outofstock-bg)', color: 'var(--status-outofstock)' },
        };
        const EVENT_NAME_KN = {
          'Annual Parishat Trust Review Meeting': 'ವಾರ್ಷಿಕ ಪರಿಷತ್ ಟ್ರಸ್ಟ್ ಪರಿಶೀಲನಾ ಸಭೆ',
          'Voluntary Blood Donation Camp Refreshments': 'ಸ್ವಯಂಪ್ರೇರಿತ ರಕ್ತದಾನ ಶಿಬಿರದ ಲಘು ಉಪಾಹಾರ',
          'Ashtanga Yoga Teacher Training Lunch': 'ಅಷ್ಟಾಂಗ ಯೋಗ ಶಿಕ್ಷಕರ ತರಬೇತಿ ಊಟ',
          'Mudranalaya Staff Foundation Day Bhojana': 'ಮುದ್ರಣಾಲಯ ಸಿಬ್ಬಂದಿ ಸಂಸ್ಥಾಪನಾ ದಿನದ ಭೋಜನ',
        };

        return (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '1.5rem',
              marginBottom: '1.5rem',
              boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            }}
          >
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', fontWeight: '700', color: 'var(--text-main)' }}>
              {currentLang === 'kn' ? 'ಈ ಅವಧಿಯ ವಿಶೇಷ ಸಮಾರಂಭದ ಔತಣಕೂಟಗಳು' : 'Special Event Functions in Period'}
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ fontSize: '0.85rem' }}>
                <thead>
                  <tr>
                    <th>{currentLang === 'kn' ? 'ಸಮಾರಂಭದ ಹೆಸರು' : 'Event Name'}</th>
                    <th>{currentLang === 'kn' ? 'ಶಾಖೆ' : 'Branch'}</th>
                    <th>{currentLang === 'kn' ? 'ದಿನಾಂಕ & ಅವಧಿ' : 'Date & Session'}</th>
                    <th>{currentLang === 'kn' ? 'ಜನರ ಸಂಖ್ಯೆ' : 'Headcount'}</th>
                    <th>{currentLang === 'kn' ? 'ಖಾದ್ಯಗಳು' : 'Requested Dishes'}</th>
                    <th>{currentLang === 'kn' ? 'ಸ್ಥಿತಿ' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(dinersPillar.specialEvents || []).map((ev) => {
                    const st = STATUS_LABELS[ev.status] || { en: ev.status, kn: ev.status, bg: 'var(--status-instock-bg)', color: 'var(--status-instock)' };
                    const sessionText = currentLang === 'kn' ? (SESSION_KN[ev.mealSession] || ev.mealSession) : ev.mealSession;
                    const eventTitle = currentLang === 'kn' ? (EVENT_NAME_KN[ev.eventName] || ev.eventName) : ev.eventName;

                    return (
                      <tr key={ev.id}>
                        <td style={{ fontWeight: '700', color: 'var(--text-main)' }}>{eventTitle}</td>
                        <td style={{ color: 'var(--text-main)' }}>{currentLang === 'kn' && ev.branchNameKn ? ev.branchNameKn : ev.branchNameEn}</td>
                        <td style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{ev.eventDate} ({sessionText})</td>
                        <td style={{ fontWeight: '700', color: 'var(--text-main)', whiteSpace: 'nowrap' }}>{ev.peopleCount} {currentLang === 'kn' ? 'ಜನರು' : 'people'}</td>
                        <td>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                            {(ev.requestedDishes || []).map((d, di) => (
                              <span
                                key={di}
                                style={{
                                  background: 'var(--bg-subtle)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--text-main)',
                                  padding: '3px 9px',
                                  borderRadius: '10px',
                                  fontSize: '0.74rem',
                                  fontWeight: '500',
                                  lineHeight: 1.4,
                                }}
                              >
                                {currentLang === 'kn' && d.dishNameKn ? d.dishNameKn : d.dishName}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              background: st.bg,
                              color: st.color,
                              border: `1px solid ${st.color}`,
                              padding: '3px 9px',
                              borderRadius: '10px',
                              fontWeight: '700',
                              fontSize: '0.72rem',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {currentLang === 'kn' ? st.kn : st.en}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

