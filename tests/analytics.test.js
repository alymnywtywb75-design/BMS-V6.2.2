import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlySeries, aging, topCustomers, projectNext, healthScore, insights, kpis, overdueInvoices, expenseByCategory, avgDaysToPay } from '../src/lib/analytics.js';

const now = new Date(2026, 10, 23); // 23 Nov 2026
const ws = {
  customers: [], orders: [{ id: 'o1', customer: 'Ali', status: 'Completed', amount: 500, date: '2026-11-02' }],
  invoices: [
    { id: 'I1', customer: 'Ali', total: 1000, date: '2026-10-01', due: '2026-10-15', payments: [{ amount: 1000, date: '2026-10-11' }] },
    { id: 'I2', customer: 'Ali', total: 800, date: '2026-11-01', due: '2026-11-10', payments: [{ amount: 300, date: '2026-11-05' }] },
    { id: 'I3', customer: 'Sara', total: 200, date: '2026-11-15', due: '2026-12-30', payments: [] }
  ],
  expenses: [{ title: 'Rent', category: 'Rent', amount: 400, date: '2026-11-03' }, { title: 'Ads', category: 'Ads', amount: 100, date: '2026-10-20' }],
  settings: {}
};

test('monthlySeries buckets by month and computes profit', () => {
  const s = monthlySeries(ws, 3, now);
  assert.deepEqual(s.map(x => x.key), ['2026-09', '2026-10', '2026-11']);
  assert.equal(s[1].collected, 1000); assert.equal(s[2].collected, 300);
  assert.equal(s[2].expenses, 400); assert.equal(s[2].profit, -100); assert.equal(s[2].sales, 500);
});
test('aging puts unpaid balances in the right bucket', () => {
  const a = aging(ws.invoices, '2026-11-23');
  assert.equal(a.find(b => b.key === 'd30').amount, 500); // I2: 13 days late
  assert.equal(a.find(b => b.key === 'current').amount, 200); // I3 not due
});
test('overdue list sorted by balance', () => {
  const o = overdueInvoices(ws.invoices, '2026-11-23');
  assert.equal(o.length, 1); assert.equal(o[0].inv.id, 'I2'); assert.equal(o[0].late, 13);
});
test('topCustomers shares sum sensibly', () => {
  const t = topCustomers(ws, 5);
  assert.equal(t[0].name, 'Ali'); assert.equal(Math.round(t[0].share * 100), 90);
});
test('projectNext follows trend and never goes negative', () => {
  assert.equal(Math.round(projectNext([100, 200, 300])), 400);
  assert.equal(projectNext([300, 200, 100]), 0);
  assert.equal(projectNext([]), 0);
});
test('avgDaysToPay only counts fully paid invoices', () => { assert.equal(avgDaysToPay(ws.invoices), 10); });
test('expenseByCategory groups and shares', () => {
  const c = expenseByCategory(ws.expenses); assert.equal(c[0].name, 'Rent'); assert.equal(Math.round(c[0].share * 100), 80);
});
test('healthScore is bounded and null on empty data', () => {
  assert.equal(healthScore({ invoices: [], expenses: [] }, now), null);
  const h = healthScore(ws, now); assert.ok(h.score >= 0 && h.score <= 100);
});
test('insights flag overdue + concentration', () => {
  const ids = insights(ws, now).map(i => i.id);
  assert.ok(ids.includes('overdue')); assert.ok(ids.includes('concentration'));
});
test('kpis handle empty workspace without NaN', () => {
  const k = kpis({}, now); assert.equal(k.invoiced, 0); assert.equal(k.margin, null); assert.ok(Number.isFinite(k.forecast.collected));
});

test('missing due date uses invoice date consistently in aging and overdue', async () => {
  const rows = [
    { id: 'missing-due-late', total: 100, date: '2026-10-01', payments: [] },
    { id: 'missing-due-future', total: 50, date: '2026-12-01', payments: [] },
    { id: 'fully-paid', total: 80, date: '2026-09-01', payments: [{ amount: 80, date: '2026-09-02' }] },
    { id: 'invalid-date', total: 40, date: '2026-02-30', payments: [] },
    { id: 'invalid-due', total: 25, date: '2026-10-01', due: '2026-02-30', payments: [] }
  ];
  const a = aging(rows, '2026-11-23');
  const o = overdueInvoices(rows, '2026-11-23');
  assert.equal(o.length, 1);
  assert.equal(o[0].inv.id, 'missing-due-late');
  assert.equal(o[0].late, 53);
  assert.equal(a.reduce((s, b) => s + b.count, 0), 2);
  assert.equal(a.find(b => b.key === 'd60').amount, 100);
});

test('partial payments, full payments and overpayment balances are safe', async () => {
  const { balanceOf, paidOf } = await import('../src/lib/analytics.js');
  assert.equal(balanceOf({ total: 100, payments: [{ amount: 35 }] }), 65);
  assert.equal(balanceOf({ total: 100, payments: [{ amount: 100 }] }), 0);
  assert.equal(balanceOf({ total: 100, payments: [{ amount: 120 }] }), 0);
  assert.equal(balanceOf({ total: -10, payments: [] }), 0);
  assert.equal(paidOf({ total: 100, payments: [{ amount: -5 }, { amount: Infinity }, { amount: 10.105 }] }), 10.11);
});

test('invalid today and invalid dates do not create overdue invoices', () => {
  assert.equal(overdueInvoices([{ total: 10, date: '2026-02-30' }], '2026-11-23').length, 0);
  assert.equal(overdueInvoices([{ total: 10, date: '2026-01-01' }], 'not-a-date').length, 0);
});

test('forecast quality reports insufficient data and handles irregular values', async () => {
  const { kpis } = await import('../src/lib/analytics.js');
  const short = kpis({ invoices: [{ total: 20, date: '2026-11-01', payments: [{ amount: 10, date: '2026-11-02' }] }] }, now);
  assert.equal(short.forecastMeta.windowMonths, 6);
  assert.equal(short.forecastMeta.collected.sufficient, false);
  assert.ok(Number.isFinite(projectNext([0, 100, -50, 0, 200, 0])));
  assert.equal(projectNext([0, 0, 0, 0, 0, 0]), 0);
});

test('payment validation rejects non-finite and over-balance amounts', async () => {
  const { validatePaymentAmount } = await import('../src/lib/analytics.js');
  assert.equal(validatePaymentAmount(25, 25).valid, true);
  assert.equal(validatePaymentAmount(25.01, 25).valid, false);
  assert.equal(validatePaymentAmount(Infinity, 25).valid, false);
  assert.equal(validatePaymentAmount(-1, 25).valid, false);
});
