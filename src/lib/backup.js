// Pure backup validation and planning. These functions never mutate workspace data.
const TABLES = ['customers', 'orders', 'services', 'invoices', 'expenses'];
export const SUPPORTED_BACKUP_VERSIONS = [2, 3, 4, 5, 6];
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
const DATE_FIELDS = new Set(['date', 'due', 'joined', 'createdAt', 'updatedAt', 'exportedAt']);
const NUMERIC_FIELDS = new Set(['amount', 'total', 'subtotal', 'tax', 'paid', 'price', 'unitPrice', 'quantity']);
function validDateField(name, value) {
  if (typeof value !== 'string') return false;
  if (['date', 'due', 'joined'].includes(name)) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]);
  }
  return Number.isFinite(Date.parse(value));
}

function inspectValue(value, path, errors, depth = 0) {
  if (depth > 12) { errors.push(`too-deep-${path}`); return; }
  if (typeof value === 'number' && !Number.isFinite(value)) errors.push(`non-finite-${path}`);
  if (value && typeof value === 'object') {
    if (Array.isArray(value)) {
      if (value.length > 10000) errors.push(`too-large-array-${path}`);
      value.forEach((item, index) => inspectValue(item, `${path}-${index}`, errors, depth + 1));
    } else {
      const entries = Object.entries(value);
      if (entries.length > 200) errors.push(`too-many-fields-${path}`);
      for (const [name, child] of entries) {
        if (DATE_FIELDS.has(name) && child !== null && child !== '' && !validDateField(name, child)) errors.push(`invalid-date-${path}-${name}`);
        if (NUMERIC_FIELDS.has(name) && child !== null && child !== '' && (!Number.isFinite(Number(child)) || Number(child) < 0)) errors.push(`invalid-number-${path}-${name}`);
        inspectValue(child, `${path}-${name}`, errors, depth + 1);
      }
    }
  }
}

export function validateBackup(data, options = {}) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['not-an-object'] };
  if (options.byteLength != null && (!Number.isFinite(options.byteLength) || options.byteLength > MAX_BACKUP_BYTES)) errors.push('backup-too-large');
  if (data.app !== 'Business Management Suite') errors.push('wrong-app');
  if (!SUPPORTED_BACKUP_VERSIONS.includes(data.version)) errors.push('unsupported-version');
  for (const table of TABLES) {
    if (!Array.isArray(data[table])) { errors.push(`missing-${table}`); continue; }
    if (data[table].length > 10000) errors.push(`too-many-${table}`);
    const ids = new Set();
    data[table].forEach((row, index) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) { errors.push(`bad-row-${table}-${index}`); return; }
      if (typeof row.id !== 'string' && typeof row.id !== 'number' || String(row.id ?? '').trim() === '') errors.push(`missing-id-${table}-${index}`);
      else if (ids.has(String(row.id))) errors.push(`duplicate-id-${table}-${row.id}`);
      else ids.add(String(row.id));
      inspectValue(row, `${table}-${index}`, errors);
    });
  }
  if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) errors.push('bad-settings');
  else inspectValue(data.settings, 'settings', errors);
  for (const invoice of Array.isArray(data.invoices) ? data.invoices : []) {
    if (invoice && invoice.total !== undefined && (!Number.isFinite(Number(invoice.total)) || Number(invoice.total) < 0)) errors.push(`invalid-total-${invoice.id}`);
    if (invoice?.payments !== undefined && !Array.isArray(invoice.payments)) errors.push(`bad-payments-${invoice.id}`);
    for (const payment of Array.isArray(invoice?.payments) ? invoice.payments : []) {
      if (!payment || typeof payment !== 'object' || Array.isArray(payment) || !Number.isFinite(Number(payment.amount)) || Number(payment.amount) <= 0) errors.push(`invalid-payment-${invoice.id}`);
    }
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)].slice(0, 50) };
}

export function restorePlan(current = {}, backup = {}) {
  const plan = {};
  for (const table of TABLES) {
    const currentRows = Array.isArray(current[table]) ? current[table] : [];
    const incoming = Array.isArray(backup[table]) ? backup[table] : [];
    const have = new Map(currentRows.filter(row => row?.id != null).map(row => [String(row.id), row]));
    const ids = new Set(incoming.filter(row => row?.id != null).map(row => String(row.id)));
    const added = incoming.filter(row => row?.id == null || !have.has(String(row.id))).length;
    const conflicts = incoming.filter(row => row?.id != null && have.has(String(row.id)) && JSON.stringify(have.get(String(row.id))) !== JSON.stringify(row)).length;
    plan[table] = { current: currentRows.length, backup: incoming.length, added,
      matching: incoming.filter(row => row?.id != null && have.has(String(row.id))).length,
      conflicts, changed: conflicts,
      removedByReplace: [...have.keys()].filter(id => !ids.has(id)).length };
  }
  return plan;
}

// Safe merge: current wins on every ID conflict; missing/invalid IDs are not imported.
export function mergeMissing(current = {}, backup = {}) {
  const out = {};
  for (const table of TABLES) {
    const existing = Array.isArray(current[table]) ? current[table] : [];
    const have = new Set(existing.filter(row => row?.id != null).map(row => String(row.id)));
    out[table] = [...existing, ...(Array.isArray(backup[table]) ? backup[table].filter(row => row?.id != null && !have.has(String(row.id))) : [])];
  }
  return out;
}
