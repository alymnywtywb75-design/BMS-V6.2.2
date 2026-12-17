// Customer intelligence is keyed by immutable customer IDs. Legacy name-only records
// are linked only when their normalized name identifies exactly one customer.
import { paidOf, balanceOf, dayNumber, isoDate, isInvoiceOverdue } from './analytics.js';

const key = value => String(value ?? '').trim().toLocaleLowerCase();
const r2 = value => Math.round(value * 100) / 100;

export function resolveLegacyCustomerId(record, customers) {
  if (record?.customerId) return customers.some(c => c.id === record.customerId) ? record.customerId : null;
  const matches = (customers || []).filter(c => key(c.name) && key(c.name) === key(record?.customer));
  return matches.length === 1 ? matches[0].id : null;
}

export function customerIntel(ws, now = new Date()) {
  const customers = Array.isArray(ws.customers) ? ws.customers : [];
  const today = isoDate(now), todayN = dayNumber(today);
  const rows = new Map();
  const create = (id, name, unresolved = false) => ({ customerId: id, name: String(name ?? '').trim(), unresolved,
    invoiced: 0, paid: 0, outstanding: 0, orders: 0, invoices: 0, overdue: 0, spans: [], lastN: null });
  for (const customer of customers) if (customer?.id) rows.set(customer.id, create(customer.id, customer.name));
  let unresolvedSequence = 0;
  const get = (record, type) => {
    const id = resolveLegacyCustomerId(record, customers);
    if (id) return rows.get(id);
    // Keep unresolved historical documents separate; never merge ambiguous duplicate names.
    // Temporary identity includes the record type, so an invoice and an order sharing an ID never merge.
    const orphanId = `unresolved:${type}:${record?.id ?? `seq-${++unresolvedSequence}`}`;
    if (!rows.has(orphanId)) rows.set(orphanId, create(null, record?.customer, true));
    return rows.get(orphanId);
  };
  const bump = (row, date) => { const d = dayNumber(date); if (d !== null && (row.lastN === null || d > row.lastN)) row.lastN = d; };
  for (const invoice of ws.invoices || []) {
    if (!invoice?.customerId && !key(invoice?.customer)) continue;
    const row = get(invoice, 'invoice');
    const total = Number(invoice.total);
    row.invoices++;
    if (Number.isFinite(total) && total > 0) row.invoiced += total;
    row.paid += paidOf(invoice); row.outstanding += balanceOf(invoice);
    if (isInvoiceOverdue(invoice, today)) row.overdue++;
    bump(row, invoice.date);
    for (const payment of Array.isArray(invoice.payments) ? invoice.payments : []) bump(row, payment?.date);
    if (balanceOf(invoice) === 0 && total > 0) {
      const dates = (invoice.payments || []).map(p => dayNumber(p?.date)).filter(d => d !== null);
      const start = dayNumber(invoice.date);
      if (dates.length && start !== null) row.spans.push(Math.max(0, Math.max(...dates) - start));
    }
  }
  for (const order of ws.orders || []) {
    if (!order?.customerId && !key(order?.customer)) continue;
    const row = get(order, 'order'); row.orders++; bump(row, order.date);
  }
  const totalInvoiced = [...rows.values()].reduce((sum, row) => sum + row.invoiced, 0);
  return [...rows.values()].map(row => {
    const avg = row.spans.length ? row.spans.reduce((a, b) => a + b, 0) / row.spans.length : null;
    let reliability = 'unknown';
    if (row.spans.length >= 2) reliability = row.overdue === 0 && avg <= 30 ? 'good' : row.overdue >= 2 || avg > 60 ? 'poor' : 'fair';
    return { ...row, invoiced: r2(row.invoiced), paid: r2(row.paid), outstanding: r2(row.outstanding),
      avgDaysToPay: avg === null ? null : Math.round(avg),
      lastActivityDays: row.lastN === null || todayN === null ? null : Math.max(0, todayN - row.lastN),
      contribution: totalInvoiced > 0 ? row.invoiced / totalInvoiced : 0, reliability };
  }).sort((a, b) => b.invoiced - a.invoiced);
}
