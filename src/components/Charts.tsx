import React from 'react';
import type { PersonGroup, PersonSummary } from '../types';

export const MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export const MONTHS_SHORT = [
  'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
  'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara',
];

export type ChartKind = 'area' | 'bar' | 'heatmap' | 'donut';

interface ChartsProps {
  kind: ChartKind;
  monthlyTotals: number[];
  people: PersonSummary[];
  groups: PersonGroup[];
  onSelectPerson: (name: string) => void;
}

export const InteractiveChart: React.FC<ChartsProps> = ({
  kind,
  monthlyTotals,
  people,
  groups,
  onSelectPerson,
}) => {
  const maxMonth = Math.max(...monthlyTotals, 1);
  const grandTotal = monthlyTotals.reduce((a, b) => a + b, 0);

  if (grandTotal === 0) {
    return (
      <div className="h-48 flex items-center justify-center text-sm c-3">
        Seçili filtreler için gösterilecek veri bulunamadı
      </div>
    );
  }

  if (kind === 'area') {
    const pts = monthlyTotals.map((v, i) => ({
      x: 24 + i * 54,
      y: 140 - Math.round((v / maxMonth) * 114),
      v,
      label: MONTHS_SHORT[i],
    }));
    const lineD = pts.map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `L${p.x},${p.y}`)).join(' ');
    const areaD = `${lineD} L${pts[11].x},144 L${pts[0].x},144 Z`;

    return (
      <svg viewBox="0 0 640 170" className="w-full h-48 overflow-visible">
        <defs>
          <linearGradient id="cinegyAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--blue)" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <line x1="16" y1="144" x2="626" y2="144" stroke="var(--hair)" />
        <path d={areaD} fill="url(#cinegyAreaGrad)" />
        <path d={lineD} fill="none" stroke="var(--blue)" strokeWidth="2.5" strokeLinejoin="round" />
        {pts.map((p, idx) => (
          <g key={idx}>
            <circle
              cx={p.x}
              cy={p.y}
              r="4.5"
              fill="var(--surface)"
              stroke={p.v === maxMonth && p.v > 0 ? 'var(--red)' : 'var(--blue)'}
              strokeWidth="2.4"
            />
            <text x={p.x} y={p.y - 10} textAnchor="middle" fill="var(--ink-2)" fontSize="11">
              {p.v}
            </text>
            <text x={p.x} y="162" textAnchor="middle" fill="var(--ink-3)" fontSize="11">
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (kind === 'bar') {
    return (
      <div className="grid grid-cols-12 gap-2.5 items-end h-48 pt-6">
        {monthlyTotals.map((v, i) => {
          const h = Math.max(6, Math.round((v / maxMonth) * 100));
          const peak = v === maxMonth && v > 0;
          return (
            <div
              key={i}
              className="flex flex-col items-center gap-2 h-full justify-end"
              data-tip={`${MONTHS[i]}: ${v} kayıt`}
            >
              <span className={`text-xs tabular ${peak ? 'font-semibold c-1' : 'c-3'}`}>{v}</span>
              <div
                className="w-full rounded-t-lg transition-opacity"
                style={{
                  height: `${h}%`,
                  background: peak ? 'var(--red)' : 'var(--blue)',
                  opacity: v === 0 ? 0.14 : peak ? 1 : 0.72,
                }}
              />
              <span className="text-xs c-2">{MONTHS_SHORT[i]}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (kind === 'heatmap') {
    const topPeople = people.slice(0, 7);
    const maxCell = Math.max(...topPeople.flatMap((p) => p.counts), 1);
    return (
      <div className="overflow-x-auto scroll-clean">
        <div className="min-w-[540px] space-y-2 pt-1">
          <div
            className="grid gap-1 text-[11px] c-3"
            style={{ gridTemplateColumns: '160px repeat(12, 1fr)' }}
          >
            <span>Kişi</span>
            {MONTHS_SHORT.map((m) => (
              <span key={m} className="text-center">
                {m}
              </span>
            ))}
          </div>
          {topPeople.map((p) => (
            <button
              key={p.name}
              onClick={() => onSelectPerson(p.name)}
              className="w-full grid gap-1 items-center text-left hover:opacity-85 cursor-pointer"
              style={{ gridTemplateColumns: '160px repeat(12, 1fr)' }}
            >
              <span className="text-xs font-medium c-1 truncate pr-2">{p.name}</span>
              {p.counts.map((c, idx) => {
                const op = c === 0 ? 0.07 : 0.18 + (c / maxCell) * 0.82;
                return (
                  <span
                    key={idx}
                    data-tip={`${p.name} · ${MONTHS[idx]}: ${c}`}
                    className="h-7 rounded-md flex items-center justify-center text-[11px] tabular"
                    style={{
                      background: `rgba(224, 49, 49, ${op.toFixed(2)})`,
                      color: op > 0.52 ? '#fff' : 'var(--ink-1)',
                    }}
                  >
                    {c > 0 ? c : ''}
                  </span>
                );
              })}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Donut: top 4 people or group breakdown
  const slices = people.slice(0, 4);
  const others = Math.max(0, grandTotal - slices.reduce((s, p) => s + p.total, 0));
  const colors = ['var(--red)', 'var(--blue)', 'var(--amber)', 'var(--indigo)', 'var(--teal)'];
  const items = [
    ...slices.map((s, i) => ({ label: s.name, value: s.total, color: colors[i] })),
    ...(others > 0 ? [{ label: 'Diğer Kişiler', value: others, color: colors[4] }] : []),
  ];
  const circumference = 2 * Math.PI * 60;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-around gap-6 py-2">
      <svg viewBox="0 0 160 160" className="w-44 h-44 shrink-0">
        <circle cx="80" cy="80" r="60" fill="none" stroke="var(--subtle)" strokeWidth="18" />
        {items.map((it, idx) => {
          const frac = it.value / grandTotal;
          const dash = Math.max(2, frac * circumference - 2);
          const currentOffset = offset;
          offset += frac * circumference;
          return (
            <circle
              key={idx}
              cx="80"
              cy="80"
              r="60"
              fill="none"
              stroke={it.color}
              strokeWidth="18"
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={-currentOffset}
              transform="rotate(-90 80 80)"
            />
          );
        })}
        <text x="80" y="76" textAnchor="middle" fill="var(--ink-1)" fontSize="19" fontWeight="600">
          {grandTotal.toLocaleString('tr-TR')}
        </text>
        <text x="80" y="95" textAnchor="middle" fill="var(--ink-3)" fontSize="11">
          Toplam Kayıt
        </text>
      </svg>

      <div className="space-y-2.5 text-xs w-full max-w-[270px]">
        {items.map((it, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 truncate c-1">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: it.color }} />
              <span className="truncate">{it.label}</span>
            </span>
            <span className="font-semibold tabular shrink-0 c-1">
              {it.value} ({Math.round((it.value / grandTotal) * 100)}%)
            </span>
          </div>
        ))}
        {groups.length > 0 && (
          <div className="pt-2 border-t b-hair c-3">
            Tanımlı özel gruplar: {groups.map((g) => g.name).join(', ')}
          </div>
        )}
      </div>
    </div>
  );
};
