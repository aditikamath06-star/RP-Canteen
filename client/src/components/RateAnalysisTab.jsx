import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../services/api';
import { RateTrendChart } from './RateTrendChart';
import {
  TrendingUp,
  TrendingDown,
  Search,
  FileSpreadsheet,
  Award,
  IndianRupee,
  RefreshCw,
} from 'lucide-react';

const CATEGORIES = [
  'All',
  'Grains & Pulses',
  'Vegetables',
  'Dairy',
  'Spices & Condiments',
  'Flours',
  'Oils & Ghee',
  'Beverages & Tea',
  'Bakery & Snacks',
  'General Groceries',
];

export const RateAnalysisTab = ({
  timeframe,
  customStart,
  customEnd,
  currentLang,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [useAllTime, setUseAllTime] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState('totalSpend'); // totalSpend | latestRate | rateChange | avgRate | qty | name
  const [selectedProductId, setSelectedProductId] = useState('');

  const effectiveTimeframe = useAllTime ? 'all' : timeframe;

  const loadRateAnalysis = async () => {
    setLoading(true);
    setError('');
    try {
      const params = { timeframe: effectiveTimeframe };
      if (effectiveTimeframe === 'custom' && customStart && customEnd) {
        params.startDate = customStart;
        params.endDate = customEnd;
      }
      const res = await api.getRateAnalysis(params);
      if (res.success) {
        setData(res);
        // Auto-select top product with purchases (or first product) if none selected
        setSelectedProductId((prev) => {
          if (prev && res.products.some((p) => p.itemId === prev)) return prev;
          const withHistory = res.products.find((p) => p.purchaseCount > 0);
          return withHistory?.itemId || res.products[0]?.itemId || '';
        });
      } else {
        setError(res.message || 'Failed to load rate-wise cost analysis.');
      }
    } catch (err) {
      setError(err.message || 'Error loading rate analysis.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (effectiveTimeframe !== 'custom' || (customStart && customEnd)) {
      loadRateAnalysis();
    }
  }, [effectiveTimeframe, customStart, customEnd]);

  const handleExportCsv = () => {
    const params = { timeframe: effectiveTimeframe };
    if (effectiveTimeframe === 'custom' && customStart && customEnd) {
      params.startDate = customStart;
      params.endDate = customEnd;
    }
    if (categoryFilter && categoryFilter !== 'All') {
      params.category = categoryFilter;
    }
    const token = localStorage.getItem('rp_canteen_token') || localStorage.getItem('token') || '';
    const url = api.getRateAnalysisCsvDownloadUrl(params);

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
        return res.blob();
      })
      .then((blob) => {
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = `RP_Canteen_Rate_Analysis_${data?.dateRange?.startDate?.replace(/\s+/g, '_') || 'all'}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
      })
      .catch((err) => alert('CSV download failed: ' + err.message));
  };

  const filteredProducts = useMemo(() => {
    const list = (data?.products || []).filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (search.trim()) {
        const term = search.toLowerCase();
        const nameMatch = p.name.toLowerCase().includes(term);
        const catMatch = p.category.toLowerCase().includes(term);
        const supMatch = (p.supplierNames || []).some((s) => s.toLowerCase().includes(term));
        if (!nameMatch && !catMatch && !supMatch) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'latestRate') return b.latestRate - a.latestRate;
      if (sortBy === 'avgRate') return b.avgRate - a.avgRate;
      if (sortBy === 'qty') return b.totalQtyPurchased - a.totalQtyPurchased;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'rateChange') {
        const aVal = a.rateChangePercent !== null ? a.rateChangePercent : -99999;
        const bVal = b.rateChangePercent !== null ? b.rateChangePercent : -99999;
        return bVal - aVal;
      }
      // default: totalSpend
      if (b.totalSpend !== a.totalSpend) return b.totalSpend - a.totalSpend;
      return b.currentStockValue - a.currentStockValue;
    });
    return sorted;
  }, [data, categoryFilter, search, sortBy]);

  const selectedProduct = useMemo(() => {
    return (data?.products || []).find((p) => p.itemId === selectedProductId) || null;
  }, [data, selectedProductId]);

  const summary = data?.summary || {};

  if (loading && !data) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
        <RefreshCw size={24} className="spin" style={{ marginBottom: '0.5rem' }} />
        <div>{currentLang === 'kn' ? 'ದರ-ಆಧಾರಿತ ವೆಚ್ಚ ವಿಶ್ಲೇಷಣೆ ಲೋಡ್ ಆಗುತ್ತಿದೆ...' : 'Loading rate-wise cost analysis...'}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          padding: '1.25rem',
          borderRadius: '12px',
          background: 'var(--status-outofstock-bg)',
          color: 'var(--status-outofstock)',
          border: '1px solid var(--status-outofstock)',
        }}
      >
        {error}
      </div>
    );
  }

  return (
    <div>
      {/* Header strip with All-Time toggle & CSV export */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: '800', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <IndianRupee size={18} style={{ color: 'var(--status-instock)' }} />
            {currentLang === 'kn'
              ? 'ಉತ್ಪನ್ನ-ಆಧಾರಿತ ದರ ಮತ್ತು ವೆಚ್ಚ ವಿಶ್ಲೇಷಣೆ'
              : 'Product-wise Rate & Cost Analysis'}
          </h3>
          <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            {currentLang === 'kn'
              ? 'ಖರೀದಿ ದರ ಬದಲಾವಣೆ, ಸರಾಸರಿ/ಕನಿಷ್ಠ/ಗರಿಷ್ಠ ದರ, ವೆಚ್ಚ ಶ್ರೇಯಾಂಕ ಮತ್ತು ಪೂರೈಕೆದಾರರ ಹೋಲಿಕೆ'
              : 'Track purchase rate trends, min/weighted-avg/max rates, spend ranking & supplier comparison'}
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              background: 'var(--bg-subtle)',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
            }}
          >
            <input
              type="checkbox"
              checked={useAllTime}
              onChange={(e) => setUseAllTime(e.target.checked)}
            />
            {currentLang === 'kn' ? 'ಸಂಪೂರ್ಣ ಇತಿಹಾಸ (All Time)' : 'All-Time History'}
          </label>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadRateAnalysis}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', height: '34px' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>{currentLang === 'kn' ? 'ನವೀಕರಿಸಿ' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleExportCsv}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', height: '34px' }}
          >
            <FileSpreadsheet size={14} />
            <span>{currentLang === 'kn' ? 'CSV ಡೌನ್‌ಲೋಡ್' : 'Export Rate CSV'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
            {currentLang === 'kn' ? 'ಒಟ್ಟು ಖರೀದಿ ವೆಚ್ಚ' : 'Total Purchase Spend'}
          </div>
          <div style={{ fontSize: '1.55rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '4px' }}>
            ₹{(summary.grandTotalSpend || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            {summary.productsWithPurchases || 0} / {summary.totalProducts || 0} {currentLang === 'kn' ? 'ಉತ್ಪನ್ನಗಳು ಖರೀದಿಸಲ್ಪಟ್ಟಿವೆ' : 'products restocked'}
          </div>
        </div>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
            {currentLang === 'kn' ? 'ಅತ್ಯಧಿಕ ವೆಚ್ಚದ ಉತ್ಪನ್ನ' : 'Top Spend Product'}
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '6px' }}>
            {summary.highestSpendProduct ? summary.highestSpendProduct.name : '—'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--status-instock)', fontWeight: '600', marginTop: '2px' }}>
            {summary.highestSpendProduct
              ? `₹${summary.highestSpendProduct.totalSpend.toLocaleString('en-IN')} (${summary.highestSpendProduct.spendSharePercent}% share)`
              : currentLang === 'kn' ? 'ಯಾವುದೇ ಖರೀದಿ ಇಲ್ಲ' : 'No purchases in period'}
          </div>
        </div>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
            {currentLang === 'kn' ? 'ದರ ಬದಲಾವಣೆಗಳು' : 'Rate Fluctuations'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '6px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '1.15rem', fontWeight: '800', color: '#ef4444' }}>
              <TrendingUp size={18} /> {summary.productsIncreased || 0}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '1.15rem', fontWeight: '800', color: '#16a34a' }}>
              <TrendingDown size={18} /> {summary.productsDecreased || 0}
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
            {currentLang === 'kn' ? 'ಏರಿಕೆಯಾದ / ಇಳಿಕೆಯಾದ ಉತ್ಪನ್ನಗಳು' : 'Products increased vs decreased'}
          </div>
        </div>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: '14px', padding: '1rem 1.15rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
            {currentLang === 'kn' ? 'ಅತಿ ಹೆಚ್ಚು ದರ ಏರಿಕೆ' : 'Biggest Price Hike'}
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-main)', marginTop: '6px' }}>
            {summary.biggestHikeProduct ? summary.biggestHikeProduct.name : '—'}
          </div>
          <div style={{ fontSize: '0.75rem', color: summary.biggestHikeProduct ? '#ef4444' : 'var(--text-secondary)', fontWeight: '600', marginTop: '2px' }}>
            {summary.biggestHikeProduct
              ? `+${summary.biggestHikeProduct.rateChangePercent}% (₹${summary.biggestHikeProduct.previousRate} → ₹${summary.biggestHikeProduct.latestRate})`
              : currentLang === 'kn' ? 'ಯಾವುದೇ ದರ ಏರಿಕೆ ಇಲ್ಲ' : 'No price hikes detected'}
          </div>
        </div>
      </div>

      {/* Interactive Rate Trend Chart Panel */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '1.25rem 1.5rem',
          marginBottom: '1.25rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: 'var(--text-main)' }}>
              {currentLang === 'kn' ? 'ಉತ್ಪನ್ನದ ದರ ಬದಲಾವಣೆ ಗ್ರಾಫ್' : 'Product Rate Trend Over Time'}
              {selectedProduct ? ` — ${selectedProduct.name}` : ''}
            </h4>
            {selectedProduct && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                {currentLang === 'kn' ? 'ಕನಿಷ್ಠ:' : 'Min:'} <strong>₹{selectedProduct.minRate.toFixed(2)}</strong> •{' '}
                {currentLang === 'kn' ? 'ಸರಾಸರಿ:' : 'Weighted Avg:'} <strong style={{ color: '#f59e0b' }}>₹{selectedProduct.avgRate.toFixed(2)}</strong> •{' '}
                {currentLang === 'kn' ? 'ಗರಿಷ್ಠ:' : 'Max:'} <strong>₹{selectedProduct.maxRate.toFixed(2)}</strong> •{' '}
                {currentLang === 'kn' ? 'ಇತ್ತೀಚಿನದು:' : 'Latest:'}{' '}
                <strong style={{ color: 'var(--status-instock)' }}>₹{selectedProduct.latestRate.toFixed(2)} / {selectedProduct.unit}</strong>
              </div>
            )}
          </div>

          <select
            className="form-select"
            style={{ width: 'auto', minWidth: '230px', fontSize: '0.84rem', minHeight: '40px', height: 'auto', padding: '6px 12px', lineHeight: 1.5 }}
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
          >
            {(data?.products || []).map((p) => (
              <option key={p.itemId} value={p.itemId}>
                {p.name} ({p.purchaseCount} {p.purchaseCount === 1 ? 'buy' : 'buys'} — ₹{p.latestRate}/{p.unit})
              </option>
            ))}
          </select>
        </div>

        <RateTrendChart
          history={selectedProduct?.history || []}
          unit={selectedProduct?.unit || 'kg'}
          avgRate={selectedProduct?.avgRate || 0}
          currentLang={currentLang}
        />

        {/* Supplier Comparison for Selected Product */}
        {selectedProduct && (selectedProduct.suppliers || []).length > 0 && (
          <div style={{ marginTop: '1rem' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-main)', marginBottom: '0.5rem' }}>
              {currentLang === 'kn' ? 'ಪೂರೈಕೆದಾರರ ದರ ಹೋಲಿಕೆ:' : 'Supplier Rate Comparison:'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
              {selectedProduct.suppliers.map((sup, idx) => {
                const isBest =
                  sup.supplier !== 'Unspecified' &&
                  selectedProduct.bestSupplier &&
                  sup.supplier === selectedProduct.bestSupplier.supplier &&
                  selectedProduct.suppliers.filter((s) => s.supplier !== 'Unspecified').length > 1;
                return (
                  <div
                    key={sup.supplier + idx}
                    style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: '10px',
                      background: 'var(--bg-subtle)',
                      border: isBest ? '1.5px solid #16a34a' : '1px solid var(--border-color)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <strong style={{ color: 'var(--text-main)' }}>{sup.supplier}</strong>
                      {isBest && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontSize: '0.68rem',
                            fontWeight: '700',
                            color: '#16a34a',
                            background: 'var(--status-instock-bg)',
                            padding: '1px 6px',
                            borderRadius: '8px',
                          }}
                        >
                          <Award size={11} /> Best Rate
                        </span>
                      )}
                    </div>
                    <div style={{ color: 'var(--text-secondary)', marginTop: '3px' }}>
                      Avg: <strong style={{ color: 'var(--text-main)' }}>₹{sup.avgRate.toFixed(2)}</strong> • Range: ₹{sup.minRate.toFixed(2)}–₹{sup.maxRate.toFixed(2)}
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.73rem', marginTop: '1px' }}>
                      {sup.purchaseCount} {sup.purchaseCount === 1 ? 'order' : 'orders'} • {sup.totalQty} {selectedProduct.unit} • ₹{sup.totalSpend.toLocaleString('en-IN')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Filters & Product-wise Cost Ranking Table */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '1.25rem 1.5rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: 'var(--text-main)' }}>
            {currentLang === 'kn' ? 'ಉತ್ಪನ್ನವಾರು ದರ ಮತ್ತು ವೆಚ್ಚ ಪಟ್ಟಿ' : 'Product-wise Rate & Cost Breakdown'} ({filteredProducts.length})
          </h4>

          <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                className="form-input"
                placeholder={currentLang === 'kn' ? 'ಉತ್ಪನ್ನ / ಪೂರೈಕೆದಾರ ಹುಡುಕಿ...' : 'Search product or supplier...'}
                style={{ paddingLeft: '30px', minHeight: '38px', height: 'auto', fontSize: '0.82rem', minWidth: '205px', lineHeight: 1.5 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="form-select"
              style={{ width: 'auto', minHeight: '38px', height: 'auto', fontSize: '0.82rem', padding: '6px 12px', lineHeight: 1.5 }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'All' ? (currentLang === 'kn' ? 'ಎಲ್ಲಾ ವಿಭಾಗಗಳು' : 'All Categories') : c}
                </option>
              ))}
            </select>

            <select
              className="form-select"
              style={{ width: 'auto', minHeight: '38px', height: 'auto', fontSize: '0.82rem', padding: '6px 12px', lineHeight: 1.5 }}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="totalSpend">{currentLang === 'kn' ? 'ವಿಂಗಡಿಸಿ: ಒಟ್ಟು ವೆಚ್ಚ' : 'Sort: Total Spend'}</option>
              <option value="latestRate">{currentLang === 'kn' ? 'ವಿಂಗಡಿಸಿ: ಇತ್ತೀಚಿನ ದರ' : 'Sort: Latest Rate'}</option>
              <option value="avgRate">{currentLang === 'kn' ? 'ವಿಂಗಡಿಸಿ: ಸರಾಸರಿ ದರ' : 'Sort: Weighted Avg Rate'}</option>
              <option value="rateChange">{currentLang === 'kn' ? 'ವಿಂಗಡಿಸಿ: ದರ ಬದಲಾವಣೆ %' : 'Sort: Rate Change %'}</option>
              <option value="qty">{currentLang === 'kn' ? 'ವಿಂಗಡಿಸಿ: ಖರೀದಿ ಪ್ರಮಾಣ' : 'Sort: Qty Purchased'}</option>
              <option value="name">{currentLang === 'kn' ? 'ವಿಂಗಡಿಸಿ: ಹೆಸರು' : 'Sort: Name (A–Z)'}</option>
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ fontSize: '0.82rem' }}>
            <thead>
              <tr>
                <th>{currentLang === 'kn' ? 'ಉತ್ಪನ್ನ' : 'Product'}</th>
                <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ಖರೀದಿಗಳು' : 'Buys / Qty'}</th>
                <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ಇತ್ತೀಚಿನ ದರ' : 'Latest Rate'}</th>
                <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ಕನಿಷ್ಠ / ಸರಾಸರಿ / ಗರಿಷ್ಠ' : 'Min / Avg / Max'}</th>
                <th style={{ textAlign: 'center' }}>{currentLang === 'kn' ? 'ಬದಲಾವಣೆ %' : 'Rate Change'}</th>
                <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ಒಟ್ಟು ವೆಚ್ಚ & ಪಾಲು' : 'Total Spend & Share'}</th>
                <th style={{ textAlign: 'right' }}>{currentLang === 'kn' ? 'ಪ್ರಸ್ತುತ ಮೌಲ್ಯ' : 'Stock Value'}</th>
                <th>{currentLang === 'kn' ? 'ಪೂರೈಕೆದಾರರು' : 'Suppliers'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                    {currentLang === 'kn' ? 'ಯಾವುದೇ ಉತ್ಪನ್ನ ಕಂಡುಬಂದಿಲ್ಲ.' : 'No products match your filter.'}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isSelected = p.itemId === selectedProductId;
                  const change = p.rateChangePercent;
                  return (
                    <tr
                      key={p.itemId}
                      onClick={() => setSelectedProductId(p.itemId)}
                      style={{
                        cursor: 'pointer',
                        background: isSelected ? 'var(--color-primary-muted)' : undefined,
                      }}
                    >
                      <td>
                        <div style={{ fontWeight: '700', color: 'var(--text-main)' }}>{p.name}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          {p.category} {p.brand ? `• ${p.brand}` : ''}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {p.purchaseCount > 0 ? (
                          <>
                            <div style={{ fontWeight: '700', color: 'var(--text-main)' }}>
                              {p.totalQtyPurchased} {p.unit}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                              {p.purchaseCount} {p.purchaseCount === 1 ? 'entry' : 'entries'}
                            </div>
                          </>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: '800', color: 'var(--text-main)' }}>
                          {p.latestRate > 0 ? `₹${p.latestRate.toFixed(2)}` : '—'}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                          per {p.unit}
                          {p.previousRate !== null && ` (prev ₹${p.previousRate.toFixed(2)})`}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                        {p.latestRate > 0 ? (
                          <span>
                            ₹{p.minRate.toFixed(0)} / <strong style={{ color: '#f59e0b' }}>₹{p.avgRate.toFixed(2)}</strong> / ₹{p.maxRate.toFixed(0)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {change === null ? (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>—</span>
                        ) : change > 0 ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '2px',
                              padding: '2px 8px',
                              borderRadius: '10px',
                              fontSize: '0.74rem',
                              fontWeight: '700',
                              background: 'var(--status-outofstock-bg)',
                              color: 'var(--status-outofstock)',
                            }}
                          >
                            <TrendingUp size={12} /> +{change}%
                          </span>
                        ) : change < 0 ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '2px',
                              padding: '2px 8px',
                              borderRadius: '10px',
                              fontSize: '0.74rem',
                              fontWeight: '700',
                              background: 'var(--status-instock-bg)',
                              color: 'var(--status-instock)',
                            }}
                          >
                            <TrendingDown size={12} /> {change}%
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: '600' }}>0%</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', minWidth: '130px' }}>
                        <div style={{ fontWeight: '800', color: p.totalSpend > 0 ? 'var(--text-main)' : 'var(--text-muted)' }}>
                          {p.totalSpend > 0 ? `₹${p.totalSpend.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                        </div>
                        {p.totalSpend > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '5px', marginTop: '3px' }}>
                            <div style={{ width: '56px', height: '5px', background: 'var(--bg-subtle)', borderRadius: '4px', overflow: 'hidden' }}>
                              <div style={{ width: `${Math.min(100, p.spendSharePercent)}%`, height: '100%', background: '#16a34a' }} />
                            </div>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{p.spendSharePercent}%</span>
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: '600', color: 'var(--status-instock)', whiteSpace: 'nowrap' }}>
                        ₹{p.currentStockValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td style={{ maxWidth: '160px' }}>
                        {(p.supplierNames || []).length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px' }}>
                            {p.supplierNames.map((s) => (
                              <span
                                key={s}
                                style={{
                                  fontSize: '0.7rem',
                                  padding: '1px 6px',
                                  borderRadius: '8px',
                                  background: p.bestSupplier?.supplier === s && p.supplierNames.length > 1
                                    ? 'var(--status-instock-bg)'
                                    : 'var(--bg-subtle)',
                                  color: p.bestSupplier?.supplier === s && p.supplierNames.length > 1
                                    ? 'var(--status-instock)'
                                    : 'var(--text-main)',
                                  border: '1px solid var(--border-color)',
                                }}
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
