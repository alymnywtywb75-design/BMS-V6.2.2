// Dependency-free financial analytics. All monetary arithmetic is rounded to cents.
// Missing invoice due dates intentionally fall back to the invoice issue date.
const cents = value => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const money = value => cents(value) / 100;
const pad = n => String(n).padStart(2, '0');
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = value => {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})/.exec(value);
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2]}` : null;
};
export const dayNumber = iso => {
  if (typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.slice(0, 10));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
    ? Math.floor(date.getTime() / 86400000) : null;
};
const validAmount = value => Number.isFinite(Number(value)) && Number(value) >= 0;

export function validatePaymentAmount(value, remaining) {
  const amountCents = cents(value);
  const remainingCents = cents(remaining);
  if (!Number.isFinite(Number(value)) || amountCents <= 0 || remainingCents < 0 || amountCents > remainingCents) {
    return { valid: false, amount: null, reason: 'invalid-or-exceeds-balance' };
  }
  return { valid: true, amount: amountCents / 100, reason: null };
}

export const paidOf = invoice => {
  if (Array.isArray(invoice?.payments)) {
    return invoice.payments.reduce((sum, p) => {
      if (!p || typeof p !== 'object' || !validAmount(p.amount)) return sum;
      return sum + cents(p.amount);
    }, 0) / 100;
  }
  return validAmount(invoice?.paid) ? money(invoice.paid) : 0;
};
export const balanceOf = invoice => {
  const total = validAmount(invoice?.total) ? cents(invoice.total) : 0;
  return Math.max(0, total - cents(paidOf(invoice))) / 100;
};
export const invoiceDueDay = invoice =>
  invoice?.due !== undefined && invoice?.due !== null && String(invoice.due).trim() !== ''
    ? dayNumber(invoice.due)
    : dayNumber(invoice?.date);
export const isInvoiceOverdue = (invoice, today = isoDate()) => {
  const t = dayNumber(today), due = invoiceDueDay(invoice);
  return t !== null && due !== null && balanceOf(invoice) > 0 && t - due > 0;
};

export function lastMonths(count, now = new Date()) {
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  }
  return out;
}

export function monthlySeries(ws, count = 6, now = new Date()) {
  const months = lastMonths(count, now);
  const rows = new Map(months.map(key => [key, { key, invoiced: 0, collected: 0, expenses: 0, sales: 0 }]));
  for (const inv of ws.invoices || []) {
    const row = rows.get(monthKey(inv.date));
    if (row && validAmount(inv.total)) row.invoiced += money(inv.total);
    for (const p of Array.isArray(inv.payments) ? inv.payments : []) {
      const pr = rows.get(monthKey(p?.date));
      if (pr && validAmount(p?.amount)) pr.collected += money(p.amount);
    }
  }
  for (const e of ws.expenses || []) { const r = rows.get(monthKey(e.date)); if (r && validAmount(e.amount)) r.expenses += money(e.amount); }
  for (const o of ws.orders || []) { if (o.status === 'Completed') { const r = rows.get(monthKey(o.date)); if (r && validAmount(o.amount)) r.sales += money(o.amount); } }
  return months.map(key => { const r = rows.get(key); return { ...r, profit: money(r.collected - r.expenses) }; });
}

export function aging(invoices, today = isoDate()) {
  const buckets = [
    { key: 'current', min: -Infinity, max: 0, amount: 0, count: 0 },
    { key: 'd30', min: 1, max: 30, amount: 0, count: 0 },
    { key: 'd60', min: 31, max: 60, amount: 0, count: 0 },
    { key: 'd90', min: 61, max: 90, amount: 0, count: 0 },
    { key: 'd90p', min: 91, max: Infinity, amount: 0, count: 0 }
  ];
  const t = dayNumber(today);
  if (t === null) return buckets;
  for (const inv of invoices || []) {
    const bal = balanceOf(inv);
    if (bal <= 0) continue;
    const ref = invoiceDueDay(inv);
    if (ref === null) continue; // Invalid issue and due dates are excluded, not silently treated as current.
    const late = t - ref;
    const bucket = buckets.find(b => late >= b.min && late <= b.max);
    if (bucket) { bucket.amount = money(bucket.amount + bal); bucket.count += 1; }
  }
  return buckets;
}

export function overdueInvoices(invoices, today = isoDate()) {
  const t = dayNumber(today);
  if (t === null) return [];
  return (invoices || [])
    .map(inv => {
      const ref = invoiceDueDay(inv);
      return { inv, balance: balanceOf(inv), late: ref === null ? null : t - ref };
    })
    .filter(x => x.balance > 0 && x.late !== null && x.late > 0)
    .sort((a, b) => b.balance - a.balance);
}

export function topCustomers(ws, limit = 5) {
  const map = new Map();
  const get = name => { const k = String(name || '').trim(); if (!k) return null; if (!map.has(k)) map.set(k, { name: k, invoiced: 0, paid: 0, balance: 0, orders: 0 }); return map.get(k); };
  for (const inv of ws.invoices || []) { const c = get(inv.customer); if (c) { c.invoiced = money(c.invoiced + (validAmount(inv.total) ? money(inv.total) : 0)); c.paid = money(c.paid + paidOf(inv)); c.balance = money(c.balance + balanceOf(inv)); } }
  for (const o of ws.orders || []) { const c = get(o.customer); if (c) c.orders += 1; }
  const all = [...map.values()].sort((a, b) => b.invoiced - a.invoiced);
  const total = all.reduce((s, c) => s + c.invoiced, 0);
  return all.slice(0, limit).map(c => ({ ...c, share: total > 0 ? c.invoiced / total : 0 }));
}

export function expenseByCategory(expenses, limit = 5) {
  const map = new Map();
  for (const e of expenses || []) { if (!validAmount(e.amount)) continue; const k = String(e.category || 'General').trim() || 'General'; map.set(k, money((map.get(k) || 0) + money(e.amount))); }
  const all = [...map.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  const total = all.reduce((s, c) => s + c.amount, 0);
  const head = all.slice(0, limit);
  const rest = all.slice(limit).reduce((s, c) => s + c.amount, 0);
  if (rest > 0) head.push({ name: '…', amount: rest, other: true });
  return head.map(c => ({ ...c, share: total > 0 ? c.amount / total : 0 }));
}

export function avgDaysToPay(invoices) {
  const spans = [];
  for (const inv of invoices || []) {
    if (!(validAmount(inv.total) && Number(inv.total) > 0) || balanceOf(inv) > 0) continue;
    const dates = (inv.payments || []).map(p => dayNumber(p?.date)).filter(d => d !== null);
    const start = dayNumber(inv.date);
    if (dates.length && start !== null) spans.push(Math.max(0, Math.max(...dates) - start));
  }
  return spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : null;
}

// Least-squares estimate of the next point; it is a scenario, not a guarantee.
export function projectNext(values) {
  const clean = (Array.isArray(values) ? values : []).map(v => Number(v)).filter(Number.isFinite);
  const n = clean.length;
  if (!n) return 0;
  if (n === 1) return Math.max(0, money(clean[0]));
  const xs = clean.map((_, i) => i);
  const mx = (n - 1) / 2;
  const my = clean.reduce((a, b) => a + b, 0) / n;
  const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const slope = den ? xs.reduce((s, x, i) => s + (x - mx) * (clean[i] - my), 0) / den : 0;
  return money(Math.max(0, my + slope * (n - mx)));
}

function forecastQuality(values) {
  const clean = values.filter(Number.isFinite);
  const nonZero = clean.filter(v => v > 0).length;
  if (clean.length < 4 || nonZero < 2) return { level: 'low', sufficient: false, months: clean.length, nonZeroMonths: nonZero };
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  const variance = clean.reduce((s, v) => s + (v - mean) ** 2, 0) / clean.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : Infinity;
  return { level: cv < 0.35 && nonZero >= 5 ? 'high' : cv < 0.8 ? 'medium' : 'low', sufficient: true, months: clean.length, nonZeroMonths: nonZero };
}

export function kpis(ws, now = new Date()) {
  const invoices = ws.invoices || [];
  const invoiced = money(invoices.reduce((s, i) => s + (validAmount(i.total) ? cents(i.total) : 0), 0) / 100);
  const collected = money(invoices.reduce((s, i) => s + cents(paidOf(i)), 0) / 100);
  const outstanding = money(invoices.reduce((s, i) => s + cents(balanceOf(i)), 0) / 100);
  const expenses = money((ws.expenses || []).reduce((s, e) => s + (validAmount(e.amount) ? cents(e.amount) : 0), 0) / 100);
  const overdue = overdueInvoices(invoices, isoDate(now));
  const overdueAmount = money(overdue.reduce((s, x) => s + cents(x.balance), 0) / 100);
  const series = monthlySeries(ws, 6, now);
  const cur = series[series.length - 1];
  const prev = series[series.length - 2];
  const collectedQuality = forecastQuality(series.map(s => s.collected));
  const expenseQuality = forecastQuality(series.map(s => s.expenses));
  return {
    invoiced, collected, outstanding, expenses, overdueAmount, overdueCount: overdue.length,
    netProfit: money(collected - expenses),
    margin: collected > 0 ? (collected - expenses) / collected : null,
    collectionRate: invoiced > 0 ? collected / invoiced : null,
    avgDaysToPay: avgDaysToPay(invoices),
    series, current: cur, previous: prev,
    forecast: { collected: projectNext(series.map(s => s.collected)), expenses: projectNext(series.map(s => s.expenses)) },
    forecastMeta: { windowMonths: 6, method: 'linear-regression', collected: collectedQuality, expenses: expenseQuality,
      sufficient: collectedQuality.sufficient && expenseQuality.sufficient }
  };
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function healthScore(ws, now = new Date()) {
  const k = kpis(ws, now);
  const hasInvoices = (ws.invoices || []).length > 0;
  const hasExpenses = (ws.expenses || []).length > 0;
  if (!hasInvoices && !hasExpenses) return null;
  const top = topCustomers(ws, 1)[0];
  const factors = [
    { key: 'collection', weight: 35, value: k.collectionRate === null ? null : clamp(k.collectionRate) },
    { key: 'overdue', weight: 25, value: hasInvoices ? (k.outstanding > 0 ? clamp(1 - k.overdueAmount / k.outstanding) : 1) : null },
    { key: 'margin', weight: 25, value: hasInvoices && hasExpenses && k.margin !== null ? clamp(k.margin / 0.3) : null },
    { key: 'diversity', weight: 15, value: top ? clamp(1 - Math.max(0, top.share - 0.25) / 0.6) : null }
  ];
  const available = factors.filter(f => f.value !== null);
  if (available.length < 2) return { score: null, label: 'insufficient', factors, coverage: 0 };
  const weight = available.reduce((s, f) => s + f.weight, 0);
  const score = Math.round(available.reduce((s, f) => s + f.value * f.weight, 0) / weight);
  const label = score >= 80 ? 'excellent' : score >= 60 ? 'good' : score >= 40 ? 'fair' : 'attention';
  return { score, label, factors, coverage: weight };
}

export function insights(ws, now = new Date()) {
  const out = [];
  const k = kpis(ws, now);
  const top = topCustomers(ws, 1)[0];
  if (k.overdueCount > 0) out.push({ id: 'overdue', tone: 'bad', count: k.overdueCount, amount: k.overdueAmount });
  if (k.current && k.current.expenses > k.current.collected && k.current.expenses > 0) out.push({ id: 'burn', tone: 'bad', gap: money(k.current.expenses - k.current.collected) });
  if (top && top.share > 0.5 && (ws.invoices || []).length >= 3) out.push({ id: 'concentration', tone: 'warn', name: top.name, pct: Math.round(top.share * 100) });
  if (k.avgDaysToPay !== null && k.avgDaysToPay > 30) out.push({ id: 'slow', tone: 'warn', days: Math.round(k.avgDaysToPay) });
  if (k.previous && k.previous.collected > 0 && k.current) {
    const change = (k.current.collected - k.previous.collected) / k.previous.collected;
    if (change >= 0.1) out.push({ id: 'growth', tone: 'good', pct: Math.round(change * 100) });
    else if (change <= -0.2) out.push({ id: 'drop', tone: 'warn', pct: Math.round(Math.abs(change) * 100) });
  }
  const cats = expenseByCategory(ws.expenses || [], 5);
  if (cats[0] && cats[0].share > 0.4 && (ws.expenses || []).length >= 4) out.push({ id: 'category', tone: 'info', name: cats[0].name, pct: Math.round(cats[0].share * 100) });
  if (k.forecastMeta.sufficient) out.push({ id: 'forecast', tone: 'info', amount: k.forecast.collected, confidence: k.forecastMeta.collected.level });
  if (k.margin !== null && k.margin >= 0.25) out.push({ id: 'margin', tone: 'good', pct: Math.round(k.margin * 100) });
  if (!out.length) out.push({ id: 'steady', tone: 'info' });
  return out;
}
