import React, { useState } from 'react';

export const RateTrendChart = ({
  history = [],
  unit = 'kg',
  avgRate = 0,
  currentLang = 'en',
  height = 220,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const rated = (history || []).filter((h) => Number(h.rate) > 0);

  if (rated.length === 0) {
    return (
      <div
        style={{
          textAlign: 'center',
          padding: '2.5rem 1rem',
          color: 'var(--text-secondary)',
          fontSize: '0.85rem',
          background: 'var(--bg-subtle)',
          borderRadius: '12px',
          border: '1px dashed var(--border-color)',
        }}
      >
        {currentLang === 'kn'
          ? 'ಈ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ದರದ ಇತಿಹಾಸ ದಾಖಲಾಗಿಲ್ಲ.'
          : 'No purchase rate history recorded in this period.'}
      </div>
    );
  }

  const svgWidth = 640;
  const svgHeight = height;
  const padLeft = 56;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 42;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  const rates = rated.map((h) => Number(h.rate));
  const rawMin = Math.min(...rates, avgRate > 0 ? avgRate : Infinity);
  const rawMax = Math.max(...rates, avgRate > 0 ? avgRate : 0);
  const spread = rawMax - rawMin;
  const padding = spread > 0 ? spread * 0.2 : Math.max(5, rawMax * 0.15);
  const minY = Math.max(0, rawMin - padding);
  const maxY = rawMax + padding;
  const rangeY = Math.max(1, maxY - minY);

  const getX = (idx) => {
    if (rated.length === 1) return padLeft + chartW / 2;
    return padLeft + (idx / (rated.length - 1)) * chartW;
  };
  const getY = (val) => padTop + chartH - ((val - minY) / rangeY) * chartH;

  const points = rated.map((item, idx) => ({
    ...item,
    x: getX(idx),
    y: getY(Number(item.rate)),
  }));

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
      : '';

  const yTicks = 4;
  const tickValues = Array.from({ length: yTicks + 1 }, (_, i) => minY + (rangeY * i) / yTicks);

  const avgY = avgRate > 0 ? getY(avgRate) : null;
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  const formatShortDate = (dateVal) => {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return String(dateVal).slice(0, 10);
    return d.toLocaleDateString(currentLang === 'kn' ? 'kn-IN' : 'en-IN', {
      day: '2-digit',
      month: 'short',
    });
  };

  return (
    <div>
      <div style={{ width: '100%', overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          style={{ width: '100%', height: 'auto', minWidth: '340px', display: 'block' }}
        >
          <defs>
            <linearGradient id="rpRateAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16a34a" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#16a34a" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines & Y-Axis Labels */}
          {tickValues.map((tv, i) => {
            const y = getY(tv);
            return (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="var(--border-color)"
                  strokeWidth="1"
                  strokeDasharray={i === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-secondary)"
                >
                  ₹{tv.toFixed(tv >= 100 ? 0 : 1)}
                </text>
              </g>
            );
          })}

          {/* Weighted Average Reference Line */}
          {avgY !== null && rated.length > 1 && (
            <g>
              <line
                x1={padLeft}
                y1={avgY}
                x2={svgWidth - padRight}
                y2={avgY}
                stroke="#f59e0b"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <text
                x={svgWidth - padRight}
                y={avgY - 5}
                textAnchor="end"
                fontSize="10"
                fontWeight="700"
                fill="#f59e0b"
              >
                {currentLang === 'kn' ? 'ಸರಾಸರಿ' : 'Avg'}: ₹{Number(avgRate).toFixed(2)}
              </text>
            </g>
          )}

          {/* Area Fill */}
          {areaPath && <path d={areaPath} fill="url(#rpRateAreaGrad)" />}

          {/* Trend Line */}
          {points.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#16a34a"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Data Points */}
          {points.map((p, idx) => {
            const isHovered = hoveredIdx === idx;
            const prevRate = idx > 0 ? Number(points[idx - 1].rate) : null;
            const dotColor =
              prevRate !== null && Number(p.rate) > prevRate
                ? '#ef4444'
                : prevRate !== null && Number(p.rate) < prevRate
                ? '#16a34a'
                : '#16a34a';

            const showDateLabel =
              points.length <= 8 ||
              idx === 0 ||
              idx === points.length - 1 ||
              idx % Math.ceil(points.length / 6) === 0;

            return (
              <g
                key={p.id || idx}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setHoveredIdx(idx)}
              >
                <circle cx={p.x} cy={p.y} r="12" fill="transparent" />
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isHovered ? 6.5 : 4.5}
                  fill={dotColor}
                  stroke="var(--bg-surface)"
                  strokeWidth="2"
                />
                {(isHovered || points.length <= 6) && (
                  <text
                    x={p.x}
                    y={p.y - 10}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="var(--text-main)"
                  >
                    ₹{Number(p.rate).toFixed(2)}
                  </text>
                )}
                {showDateLabel && (
                  <text
                    x={p.x}
                    y={svgHeight - 14}
                    textAnchor="middle"
                    fontSize="9.5"
                    fill="var(--text-secondary)"
                  >
                    {formatShortDate(p.date)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected / Latest Point Details Bar */}
      {activePoint && (
        <div
          style={{
            marginTop: '0.5rem',
            padding: '0.6rem 0.9rem',
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            fontSize: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--text-main)' }}>
              {formatShortDate(activePoint.date)}
            </strong>
            <span style={{ color: 'var(--status-instock)', fontWeight: '700' }}>
              ₹{Number(activePoint.rate).toFixed(2)} / {unit}
            </span>
            <span style={{ color: 'var(--text-secondary)' }}>
              • {activePoint.quantity} {activePoint.unit || unit} (₹{Number(activePoint.totalCost).toFixed(2)})
            </span>
            {activePoint.isEstimated && (
              <span
                style={{
                  fontSize: '0.7rem',
                  padding: '1px 6px',
                  borderRadius: '8px',
                  background: 'rgba(245, 158, 11, 0.15)',
                  color: '#d97706',
                  fontWeight: '600',
                }}
              >
                {currentLang === 'kn' ? 'ಅಂದಾಜು (ಹಳೆಯ ದಾಖಲೆ)' : 'Current rate used'}
              </span>
            )}
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            {activePoint.supplier ? (
              <span>
                {currentLang === 'kn' ? 'ಪೂರೈಕೆದಾರರು:' : 'Supplier:'}{' '}
                <strong style={{ color: 'var(--text-main)' }}>{activePoint.supplier}</strong>
              </span>
            ) : (
              <span>{currentLang === 'kn' ? 'ಪೂರೈಕೆದಾರರು ನಮೂದಾಗಿಲ್ಲ' : 'Supplier not specified'}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
