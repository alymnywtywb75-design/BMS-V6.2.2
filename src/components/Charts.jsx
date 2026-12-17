import React, { useState } from 'react';

const W = 640, H = 250, PAD = { l: 8, r: 8, t: 14, b: 28 };
const monthLabel = (key, lang) => {
  const [y, m] = key.split('-').map(Number);
  try { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', { month: 'short' }).format(new Date(y, m - 1, 1)); }
  catch { return key.slice(5); }
};
const compact = value => {
  try { return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value); }
  catch { return String(Math.round(value)); }
};

export function CashflowChart({ series, money, t, lang }) {
  const [hover, setHover] = useState(null);
  const innerW = W - PAD.l - PAD.r, innerH = H - PAD.t - PAD.b;
  const max = Math.max(1, ...series.flatMap(s => [s.collected, s.expenses, Math.max(0, s.profit)]));
  const min = Math.min(0, ...series.map(s => s.profit));
  const span = max - min || 1;
  const y = v => PAD.t + innerH - ((v - min) / span) * innerH;
  const slot = innerW / series.length, barW = Math.min(26, slot * 0.28);
  const zero = y(0);
  const points = series.map((s, i) => [PAD.l + slot * i + slot / 2, y(s.profit)]);
  const line = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => min + span * f);
  const active = hover === null ? null : series[hover];
  return <div className="chart-box">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('chart_title')} className="cf-svg" onMouseLeave={() => setHover(null)}>
      <defs>
        <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent)" stopOpacity=".35" /></linearGradient>
        <linearGradient id="gExp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6a66d" /><stop offset="1" stopColor="#e6a66d" stopOpacity=".35" /></linearGradient>
      </defs>
      {ticks.map((v, i) => <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray={i === 0 ? '' : '3 5'} /><text x={W - PAD.r} y={y(v) - 3} textAnchor="end" className="cf-tick">{compact(v)}</text></g>)}
      <line x1={PAD.l} x2={W - PAD.r} y1={zero} y2={zero} stroke="var(--muted)" strokeOpacity=".5" />
      {series.map((s, i) => {
        const cx = PAD.l + slot * i + slot / 2;
        return <g key={s.key} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}>
          <rect x={cx - slot / 2} y={PAD.t} width={slot} height={innerH} fill={hover === i ? 'var(--hover)' : 'transparent'} opacity=".55" rx="8" />
          <rect x={cx - barW - 2} y={y(s.collected)} width={barW} height={Math.max(2, zero - y(s.collected))} rx="4" fill="url(#gCol)" />
          <rect x={cx + 2} y={y(s.expenses)} width={barW} height={Math.max(2, zero - y(s.expenses))} rx="4" fill="url(#gExp)" />
          <text x={cx} y={H - 8} textAnchor="middle" className="cf-label">{monthLabel(s.key, lang)}</text>
        </g>;
      })}
      <path d={line} fill="none" stroke="#82c5ed" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {points.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={hover === i ? 5 : 3.2} fill="var(--panel)" stroke="#82c5ed" strokeWidth="2" />)}
    </svg>
    <div className="cf-legend"><span><i style={{ background: 'var(--accent)' }} />{t('collected')}</span><span><i style={{ background: '#e6a66d' }} />{t('spent')}</span><span><i style={{ background: '#82c5ed' }} />{t('profit')}</span></div>
    {active && <div className="cf-tip"><b>{monthLabel(active.key, lang)} {active.key.slice(0, 4)}</b><span>{t('collected')}: {money(active.collected)}</span><span>{t('spent')}: {money(active.expenses)}</span><span>{t('profit')}: {money(active.profit)}</span></div>}
  </div>;
}

export function ScoreRing({ score, label, size = 132 }) {
  const r = 52, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(100, score));
  const color = pct >= 80 ? '#48cd91' : pct >= 60 ? 'var(--accent)' : pct >= 40 ? '#e6a66d' : '#e57373';
  return <div className="ring" style={{ width: size, height: size }}>
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={`${pct}/100`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--line)" strokeWidth="10" />
      <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 60 60)" style={{ transition: 'stroke-dasharray .8s cubic-bezier(.2,.75,.25,1)' }} />
    </svg>
    <div className="ring-center"><b>{pct}</b><small>{label}</small></div>
  </div>;
}

const PALETTE = ['var(--accent)', '#82c5ed', '#e6a66d', '#c3a0f2', '#e57373', '#8b9b96'];
export function Donut({ slices, money, size = 150 }) {
  const total = slices.reduce((s, x) => s + x.amount, 0);
  const r = 54, c = 2 * Math.PI * r;
  let offset = 0;
  return <div className="donut-wrap">
    <svg viewBox="0 0 140 140" width={size} height={size} role="img">
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--line)" strokeWidth="18" />
      {total > 0 && slices.map((s, i) => { const len = (s.amount / total) * c; const el = <circle key={i} cx="70" cy="70" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="18" strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />; offset += len; return el; })}
    </svg>
    <ul className="donut-legend">{slices.map((s, i) => <li key={i}><i style={{ background: PALETTE[i % PALETTE.length] }} /><span>{s.name}</span><b>{Math.round(s.share * 100)}%</b></li>)}</ul>
  </div>;
}
