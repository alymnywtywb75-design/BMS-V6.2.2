import test from 'node:test';
import assert from 'node:assert/strict';
import { customerIntel } from '../src/lib/customerIntel.js';

const NOW = new Date(2026, 10, 23);

test('invoice and order with identical IDs stay in separate unresolved identities', () => {
  const ws = { customers: [], invoices: [{ id: 'X1', customer: 'Legacy Co', date: '2026-11-01', due: '2026-11-01', total: 100, payments: [] }],
    orders: [{ id: 'X1', customer: 'Legacy Co', date: '2026-11-02' }] };
  const rows = customerIntel(ws, NOW).filter(r => r.unresolved);
  assert.equal(rows.length, 2);
  assert.equal(rows.find(r => r.invoices === 1).orders, 0);
  assert.equal(rows.find(r => r.orders === 1).invoices, 0);
});

test('records without IDs never merge into one another', () => {
  const ws = { customers: [], invoices: [{ customer: 'A', date: '2026-11-01', total: 5, payments: [] }, { customer: 'A', date: '2026-11-01', total: 7, payments: [] }], orders: [] };
  assert.equal(customerIntel(ws, NOW).filter(r => r.unresolved).length, 2);
});

test('duplicate names with explicit customerId aggregate separately and unresolved legacy name stays unresolved', () => {
  const ws = { customers: [{ id: 'c1', name: 'Sam' }, { id: 'c2', name: 'Sam' }],
    invoices: [{ id: 'i1', customerId: 'c1', customer: 'Sam', date: '2026-11-01', due: '2026-11-01', total: 10, payments: [] },
      { id: 'i2', customerId: 'c2', customer: 'Sam', date: '2026-11-01', due: '2026-11-01', total: 20, payments: [] },
      { id: 'i3', customer: 'Sam', date: '2026-11-01', due: '2026-11-01', total: 40, payments: [] }], orders: [] };
  const rows = customerIntel(ws, NOW);
  assert.equal(rows.find(r => r.customerId === 'c1').invoiced, 10);
  assert.equal(rows.find(r => r.customerId === 'c2').invoiced, 20);
  assert.equal(rows.find(r => r.unresolved).invoiced, 40);
});
