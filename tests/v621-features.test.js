import test from 'node:test';
import assert from 'node:assert/strict';
import { extraInsights } from '../src/lib/insightsExtra.js';
import { customerIntel } from '../src/lib/customerIntel.js';
import { dataQuality } from '../src/lib/dataQuality.js';
import { validateBackup, restorePlan, mergeMissing } from '../src/lib/backup.js';

const NOW = new Date(2026, 10, 23);
const inv = (id, customer, date, total, paid = 0, payDate = date) => ({ id, customer, date, due: date, total, payments: paid ? [{ amount: paid, date: payDate }] : [] });

test('no alerts on empty workspace (no false positives)', () => assert.deepEqual(extraInsights({}, NOW), []));

test('unusual expense needs history and flags 4x median within 30 days', () => {
  const base = [10, 12, 11, 10, 12].map((a, i) => ({ id: `e${i}`, amount: a, date: '2026-09-01', category: 'Rent' }));
  assert.equal(extraInsights({ expenses: base }, NOW).some(x => x.id === 'unusual_expense'), false);
  const ws = { expenses: [...base, { id: 'big', amount: 500, date: '2026-11-15', category: 'Repairs' }] };
  const hit = extraInsights(ws, NOW).find(x => x.id === 'unusual_expense');
  assert.ok(hit); assert.equal(hit.amount, 500); assert.equal(hit.name, 'Repairs');
});

test('excessive receivables warns with amount and percent', () => {
  const ws = { invoices: [inv('1', 'A', '2026-10-01', 100), inv('2', 'B', '2026-10-02', 100), inv('3', 'C', '2026-10-03', 100, 20)] };
  const r = extraInsights(ws, NOW).find(x => x.id === 'receivables');
  assert.ok(r); assert.equal(r.amount, 280); assert.equal(r.pct, 93);
});

test('customer inactivity only for customers that actually paid before', () => {
  const ws = { invoices: [inv('1', 'Old', '2026-05-01', 100, 100), inv('2', 'NeverPaid', '2026-05-01', 100)] };
  const r = extraInsights(ws, NOW).find(x => x.id === 'inactive');
  assert.equal(r.count, 1);
});

test('customer intelligence computed from records; reliability unknown with little history', () => {
  const ws = { customers: [{ id: 'c', name: 'Ali' }], orders: [{ customer: 'ali', date: '2026-11-20' }],
    invoices: [inv('1', 'Ali', '2026-10-01', 200, 50, '2026-10-10')] };
  const [c] = customerIntel(ws, NOW);
  assert.equal(c.invoiced, 200); assert.equal(c.paid, 50); assert.equal(c.outstanding, 150);
  assert.equal(c.orders, 1); assert.equal(c.reliability, 'unknown'); assert.equal(c.lastActivityDays, 3); assert.equal(c.contribution, 1);
});

test('data quality reports problems but never mutates records', () => {
  const ws = { customers: [{ id: '1', name: 'Ali' }, { id: '2', name: ' ali' }, { id: '3', name: '' }],
    invoices: [{ id: 'I', customer: 'Ali', date: '2026-13-40', total: 100, payments: [{ amount: 150, date: '2026-10-01' }] }],
    expenses: [{ id: 'E', amount: -5, date: '2026-10-01' }] };
  const snapshot = JSON.stringify(ws);
  const types = dataQuality(ws).map(x => x.type);
  for (const t of ['duplicate_customer', 'missing_name', 'invalid_date', 'overpaid', 'missing_payment_ref', 'invalid_amount', 'incomplete']) assert.ok(types.includes(t), t);
  assert.equal(JSON.stringify(ws), snapshot);
});

const good = () => ({ app: 'Business Management Suite', version: 5, customers: [{ id: 'a' }], orders: [], services: [], invoices: [{ id: 'i', total: 10, payments: [] }], expenses: [], settings: {} });
test('backup validation rejects malformed or incompatible files', () => {
  assert.equal(validateBackup(good()).ok, true);
  assert.equal(validateBackup(null).ok, false);
  assert.equal(validateBackup({ ...good(), version: 99 }).ok, false);
  assert.equal(validateBackup({ ...good(), app: 'Other' }).ok, false);
  assert.equal(validateBackup({ ...good(), customers: 'x' }).ok, false);
  assert.equal(validateBackup({ ...good(), customers: [{ id: 'a' }, { id: 'a' }] }).ok, false);
  assert.equal(validateBackup({ ...good(), invoices: [{ id: 'i', total: 'NaN' }] }).ok, false);
});
test('restore plan reports what replace would remove; merge keeps all current records', () => {
  const cur = { ...good(), customers: [{ id: 'a' }, { id: 'newer' }] };
  const plan = restorePlan(cur, good());
  assert.equal(plan.customers.removedByReplace, 1);
  const merged = mergeMissing(cur, { ...good(), customers: [{ id: 'a', x: 1 }, { id: 'b' }] });
  assert.deepEqual(merged.customers.map(r => r.id), ['a', 'newer', 'b']);
  assert.equal(merged.customers[0].x, undefined); // existing record is never overwritten
});

test('stable customer IDs separate duplicate names and survive customer renames', async () => {
  const ws = {
    customers: [{ id: 'c1', name: 'Same Name' }, { id: 'c2', name: 'Same Name' }],
    invoices: [
      { id: 'i1', customerId: 'c1', customer: 'Same Name', date: '2026-11-01', total: 100, payments: [] },
      { id: 'i2', customerId: 'c2', customer: 'Same Name', date: '2026-11-02', total: 250, payments: [] }
    ], orders: []
  };
  const rows = customerIntel(ws, NOW);
  assert.equal(rows.find(row => row.customerId === 'c1').invoiced, 100);
  assert.equal(rows.find(row => row.customerId === 'c2').invoiced, 250);
  ws.customers[0].name = 'Renamed Customer';
  assert.equal(customerIntel(ws, NOW).find(row => row.customerId === 'c1').invoiced, 100);
});

test('unique legacy name resolves, ambiguous legacy name remains unresolved', async () => {
  const unique = customerIntel({ customers: [{ id: 'one', name: 'Unique' }], invoices: [inv('u1', 'Unique', '2026-11-01', 40)] }, NOW);
  assert.equal(unique.find(row => row.customerId === 'one').invoiced, 40);
  const ambiguous = customerIntel({ customers: [{ id: 'a', name: 'Twin' }, { id: 'b', name: 'Twin' }], invoices: [inv('t1', 'Twin', '2026-11-01', 90)] }, NOW);
  assert.equal(ambiguous.filter(row => row.customerId === 'a' || row.customerId === 'b').reduce((sum, row) => sum + row.invoiced, 0), 0);
  assert.equal(ambiguous.some(row => row.unresolved && row.invoiced === 90), true);
});

test('deleted customer reference is not reassigned by name', () => {
  const rows = customerIntel({ customers: [{ id: 'other', name: 'Ali' }], invoices: [{ ...inv('gone', 'Ali', '2026-11-01', 75), customerId: 'deleted-id' }] }, NOW);
  assert.equal(rows.find(row => row.customerId === 'other').invoiced, 0);
  assert.equal(rows.some(row => row.unresolved && row.invoiced === 75), true);
});

test('backup validation rejects missing IDs, malformed dates, negative payments and excessive nesting', () => {
  assert.equal(validateBackup({ ...good(), customers: [{ name: 'no id' }] }).ok, false);
  assert.equal(validateBackup({ ...good(), invoices: [{ id: 'bad-date', date: '2026-99-99', total: 10, payments: [] }] }).ok, false);
  assert.equal(validateBackup({ ...good(), invoices: [{ id: 'bad-pay', total: 10, payments: [{ amount: -1 }] }] }).ok, false);
  let nested = {}; let cursor = nested;
  for (let i = 0; i < 15; i++) { cursor.child = {}; cursor = cursor.child; }
  assert.equal(validateBackup({ ...good(), settings: nested }).ok, false);
});

test('restore plan distinguishes matching IDs and conflicting records', () => {
  const current = { ...good(), customers: [{ id: 'a', name: 'old' }, { id: 'stay', name: 'keep' }] };
  const backup = { ...good(), customers: [{ id: 'a', name: 'new' }] };
  const plan = restorePlan(current, backup);
  assert.equal(plan.customers.matching, 1);
  assert.equal(plan.customers.conflicts, 1);
  assert.equal(plan.customers.removedByReplace, 1);
  assert.deepEqual(mergeMissing(current, backup).customers[0], { id: 'a', name: 'old' });
});

test('backup validation rejects impossible calendar dates and invalid numeric fields', () => {
  assert.equal(validateBackup({ ...good(), expenses: [{ id: 'e', amount: -10, date: '2026-11-01' }] }).ok, false);
  assert.equal(validateBackup({ ...good(), orders: [{ id: 'o', amount: 'NaN', date: '2026-11-01' }] }).ok, false);
  assert.equal(validateBackup({ ...good(), invoices: [{ id: 'i', date: '2026-02-30', total: 10, payments: [] }] }).ok, false);
});
