// Data Quality Center: read-only detection. Nothing here edits or deletes records; each issue points to a record id so the
// UI can open the normal edit form (safe correction workflow).
import { dayNumber, paidOf } from './analytics.js';
// Same Arabic-aware normalisation as i18n.normalizeSearch (kept local so this module stays dependency-free).
const normalizeSearch = value => String(value ?? '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

const blank = v => v === undefined || v === null || String(v).trim() === '';
const bad = v => !Number.isFinite(Number(v)) || Number(v) < 0;

export function dataQuality(ws) {
  const issues = [];
  const add = (type, table, id, detail = '') => issues.push({ type, table, id, detail });
  const seen = new Map();
  for (const c of ws.customers || []) {
    if (blank(c.name)) { add('missing_name', 'customers', c.id); continue; }
    const k = normalizeSearch(c.name).replace(/\s+/g, ' ').trim();
    if (seen.has(k)) add('duplicate_customer', 'customers', c.id, seen.get(k)); else seen.set(k, c.id);
  }
  const customers = Array.isArray(ws.customers) ? ws.customers : [];
  const customerNames = new Map();
  for (const customer of customers) {
    const name = normalizeSearch(customer.name).replace(/\s+/g, ' ').trim();
    if (name) customerNames.set(name, [...(customerNames.get(name) || []), customer]);
  }
  const checkCustomerLink = (record, table) => {
    if (record.customerId && !customers.some(customer => customer.id === record.customerId)) add('orphan_customer_reference', table, record.id, record.customerId);
    else if (!record.customerId && !blank(record.customer)) {
      const matches = customerNames.get(normalizeSearch(record.customer).replace(/\s+/g, ' ').trim()) || [];
      if (matches.length !== 1) add('unresolved_customer_reference', table, record.id, matches.length ? 'ambiguous-name' : 'no-match');
    }
  };
  for (const i of ws.invoices || []) {
    checkCustomerLink(i, 'invoices');
    if (blank(i.customer)) add('missing_customer', 'invoices', i.id);
    if (dayNumber(i.date) === null) add('invalid_date', 'invoices', i.id, 'date');
    if (!blank(i.due) && dayNumber(i.due) === null) add('invalid_date', 'invoices', i.id, 'due');
    if (bad(i.total)) add('invalid_amount', 'invoices', i.id, 'total');
    const pays = Array.isArray(i.payments) ? i.payments : [];
    const paid = paidOf(i);
    if (Number.isFinite(Number(i.total)) && paid > Number(i.total) + 0.005) add('overpaid', 'invoices', i.id, String(paid));
    for (const p of pays) {
      if (bad(p?.amount)) add('invalid_amount', 'invoices', i.id, 'payment');
      else if (dayNumber(p?.date) === null) add('invalid_date', 'invoices', i.id, 'payment-date');
      else if (blank(p?.ref) && blank(p?.reference) && blank(p?.method)) add('missing_payment_ref', 'invoices', i.id);
    }
  }
  for (const e of ws.expenses || []) {
    if (bad(e.amount) || Number(e.amount) === 0) add('invalid_amount', 'expenses', e.id, 'amount');
    if (dayNumber(e.date) === null) add('invalid_date', 'expenses', e.id);
    if (blank(e.category)) add('incomplete', 'expenses', e.id, 'category');
  }
  for (const o of ws.orders || []) {
    checkCustomerLink(o, 'orders');
    if (blank(o.customer) || blank(o.item)) add('incomplete', 'orders', o.id);
    if (dayNumber(o.date) === null) add('invalid_date', 'orders', o.id);
  }
  return issues;
}
