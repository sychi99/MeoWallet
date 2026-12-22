import { useState } from 'react';
import { formatCompactMoney, formatMoney } from '../../shared/format';
import type { Currency, DailySeriesPoint, Language } from '../../shared/types';

interface Props {
  series: DailySeriesPoint[];
  currency: Currency;
  lang: Language;
}

export function CashflowChart({ series, currency, lang }: Props) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = Math.max(
    100_000,
    ...series.map((d) => Math.max(d.income, d.expense)),
  );
  // Round ceiling to nice step
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const niceMax = Math.ceil(maxVal / magnitude) * magnitude;

  const width = 680;
  const height = 228;
  const padLeft = 64;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const groupW = innerW / Math.max(series.length, 1);
  const barW = Math.min(14, Math.max(5, groupW * 0.28));

  const hovered = hoveredIdx !== null ? series[hoveredIdx] : null;

  return (
    <div className="relative">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5"
            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--accent-emerald)' }} />
            {lang === 'id' ? 'Pemasukan' : 'Income'}
          </span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5"
            style={{ backgroundColor: 'var(--accent-red-soft)', color: 'var(--accent-red)' }}
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--accent-red)' }} />
            {lang === 'id' ? 'Pengeluaran' : 'Expense'}
          </span>
        </div>

        {hovered ? (
          <div
            className="flex items-center gap-2.5 text-xs font-mono-num font-bold rounded-full px-3 py-1"
            style={{ backgroundColor: 'var(--bg-subtle)', border: '1.5px solid var(--border-hairline)' }}
          >
            <span style={{ color: 'var(--text-muted)' }}>{hovered.label}</span>
            <span style={{ color: 'var(--accent-emerald)' }}>+{formatMoney(hovered.income, currency, lang)}</span>
            <span style={{ color: 'var(--accent-red)' }}>-{formatMoney(hovered.expense, currency, lang)}</span>
          </div>
        ) : (
          <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            {lang === 'id' ? 'Sentuh batang untuk detail harian~' : 'Hover over bars for daily breakdown~'}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label={lang === 'id' ? 'Grafik arus kas harian' : 'Daily cashflow chart'}
      >
        {ticks.map((ratio) => {
          const y = padTop + innerH * (1 - ratio);
          const val = Math.round(niceMax * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--border-hairline)"
                strokeDasharray={ratio === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
                className="font-mono-num"
              >
                {val === 0 ? '0' : formatCompactMoney(val, currency)}
              </text>
            </g>
          );
        })}

        {series.map((pt, idx) => {
          const cx = padLeft + idx * groupW + groupW / 2;
          const incH = Math.max(pt.income > 0 ? 3 : 0, (pt.income / niceMax) * innerH);
          const expH = Math.max(pt.expense > 0 ? 3 : 0, (pt.expense / niceMax) * innerH);
          const isHover = hoveredIdx === idx;
          const showLabel = series.length <= 8 || idx % 2 === 0 || idx === series.length - 1;

          return (
            <g
              key={pt.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={padLeft + idx * groupW}
                y={padTop}
                width={groupW}
                height={innerH}
                fill={isHover ? 'var(--bg-hover)' : 'transparent'}
                opacity={isHover ? 0.65 : 0}
                rx="8"
              />
              <rect
                x={cx - barW - 1.5}
                y={padTop + innerH - incH}
                width={barW}
                height={incH}
                rx="5"
                fill="var(--accent-emerald)"
                opacity={hoveredIdx === null || isHover ? 0.96 : 0.4}
              />
              <rect
                x={cx + 1.5}
                y={padTop + innerH - expH}
                width={barW}
                height={expH}
                rx="5"
                fill="var(--accent-red)"
                opacity={hoveredIdx === null || isHover ? 0.94 : 0.4}
              />
              {showLabel && (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10"
                  fill={isHover ? 'var(--text-primary)' : 'var(--text-muted)'}
                  fontWeight={isHover ? 600 : 400}
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
