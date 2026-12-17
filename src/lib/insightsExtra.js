// Additional rule-based insights (V6.2.1). Pure, dependency-free, derived from actual records only.
// Each alert carries its reason (amount/percent). Rules are conservative to avoid false positives
// and none of them claims predictive certainty.
import { kpis, monthlySeries, paidOf, balanceOf, dayNumber, isoDate } from './analytics.js';

const round = n => Math.round(n * 100) / 100;
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
const median = a => { const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

export function extraInsights(ws, now = new Date()) {
  const out = [];
  const k = kpis(ws, now);
  const series = monthlySeries(ws, 6, now);
  const today = dayNumber(isoDate(now));

  // 1. Unusual expense: a single expense well above the typical (median) expense. Needs >= 6 records.
  const exp = (ws.expenses || []).map(e => ({ e, a: Number(e.amount) })).filter(x => Number.isFinite(x.a) && x.a > 0);
  if (exp.length >= 6) {
    const med = median(exp.map(x => x.a));
    const recent = exp.filter(x => { const d = dayNumber(x.e.date); return d !== null && today - d >= 0 && today - d <= 30; });
    const big = recent.filter(x => x.a >= med * 4 && x.a >= med + 1).sort((a, b) => b.a - a.a)[0];
    if (big) out.push({ id: 'unusual_expense', tone: 'warn', amount: round(big.a), name: big.e.category || big.e.title || big.e.id || '', times: round(big.a / med) });
  }

  // 2. Revenue instability: needs >= 5 non-zero months; coefficient of variation > 0.6.
  const col = series.map(s => s.collected);
  const nz = col.filter(v => v > 0).length;
  if (nz >= 5 && mean(col) > 0 && sd(col) / mean(col) > 0.6) out.push({ id: 'unstable', tone: 'warn', pct: Math.round(sd(col) / mean(col) * 100) });

  // 3. Declining collection rate: collected / invoiced, last 3 months vs previous 3 (both must have invoicing).
  const a = series.slice(0, 3), b = series.slice(3);
  const inv = x => x.reduce((s, m) => s + m.invoiced, 0), cl = x => x.reduce((s, m) => s + m.collected, 0);
  if (inv(a) > 0 && inv(b) > 0) {
    const before = cl(a) / inv(a), after = cl(b) / inv(b);
    if (before - after >= 0.2) out.push({ id: 'collection_drop', tone: 'warn', from: Math.round(before * 100), to: Math.round(after * 100) });
  }

  // 4. Excessive receivables: outstanding > 50% of invoiced and invoicing >= 3 invoices.
  if ((ws.invoices || []).length >= 3 && k.invoiced > 0 && k.outstanding / k.invoiced > 0.5)
    out.push({ id: 'receivables', tone: 'bad', amount: k.outstanding, pct: Math.round(k.outstanding / k.invoiced * 100) });

  // 5. Customer inactivity: customers with paid history but no invoice/order for 90+ days.
  const last = new Map();
  const touch = (name, date) => { const d = dayNumber(date); if (!name || d === null) return; const key = String(name).trim().toLowerCase(); if (!last.has(key) || last.get(key) < d) last.set(key, d); };
  for (const i of ws.invoices || []) touch(i.customer, i.date);
  for (const o of ws.orders || []) touch(o.customer, o.date);
  const inactive = [];
  for (const [key, d] of last) if (today - d >= 90) inactive.push({ key, days: today - d });
  const paying = new Set((ws.invoices || []).filter(i => paidOf(i) > 0).map(i => String(i.customer || '').trim().toLowerCase()));
  const real = inactive.filter(x => paying.has(x.key));
  if (real.length) out.push({ id: 'inactive', tone: 'info', count: real.length, days: Math.max(...real.map(x => x.days)) });

  // 6. Unusual change: current month net vs prior-5-month average (needs 3 prior months with data).
  const prior = series.slice(0, 5).map(s => s.collected).filter(v => v > 0);
  const cur = series[5].collected;
  if (prior.length >= 3 && series[5].collected !== undefined) {
    const m = mean(prior);
    if (m > 0 && cur >= 0 && (cur / m < 0.4)) out.push({ id: 'unusual_change', tone: 'warn', pct: Math.round((1 - cur / m) * 100) });
  }
  return out;
}
