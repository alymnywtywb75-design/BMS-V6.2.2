import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Users, ShoppingBag, BriefcaseBusiness, Settings, Receipt,
  Wallet, BarChart3, Search, Plus, Download, Moon, Sun, Menu, X, Trash2,
  Save, Printer, Upload, TrendingUp, CheckCircle2, AlertCircle, Building2,
  FileText, Pencil, CreditCard, CalendarDays, RefreshCw, LogOut, ShieldCheck, Languages, Command
} from 'lucide-react';
import { LangContext, makeTranslator, useI18n, normalizeSearch } from './i18n.js';
import { CashflowPanel, HealthPanel, InsightsPanel } from './components/Dashboard.jsx';

const AnalyticsDashboard = lazy(() => import('./components/AnalyticsDashboard.jsx'));
const CommandPalette = lazy(() => import('./components/CommandPalette.jsx'));
import { isInvoiceOverdue, validatePaymentAmount } from './lib/analytics.js';
import { validateBackup, restorePlan, mergeMissing } from './lib/backup.js';
import { dataQuality } from './lib/dataQuality.js';
import { customerIntel } from './lib/customerIntel.js';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const makeId = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`}`;
const defaultSettings = {
  business: '', owner: '', email: '', phone: '', address: '', currency: 'USD',
  tax: 0, invoicePrefix: 'INV', paymentTerms: 'Due on receipt', notes: ''
};
const nav = [
  ['Overview', LayoutDashboard], ['Customers', Users], ['Orders', ShoppingBag],
  ['Services', BriefcaseBusiness], ['Invoices', Receipt], ['Expenses', Wallet],
  ['Reports', BarChart3], ['Settings', Settings]
];
const currencyOptions = ['USD', 'YER', 'SAR', 'EUR', 'GBP', 'AED'];
const storageKey = (userId, field) => `biz_v2_user_${userId}_${field}`;
const safeRead = (key, fallback) => {
  try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); }
  catch { return fallback; }
};
const amount = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const sumPayments = invoice => Array.isArray(invoice.payments)
  ? invoice.payments.reduce((sum, payment) => sum + (payment && typeof payment === 'object' ? amount(payment.amount) : 0), 0)
  : amount(invoice.paid);
const normalizeInvoice = invoice => {
  const normalized = { ...invoice };
  if (!Array.isArray(normalized.payments)) {
    normalized.payments = amount(normalized.paid) > 0
      ? [{ id: makeId('PAY'), amount: amount(normalized.paid), date: normalized.date || today(), method: 'Legacy payment', note: 'Migrated from previous version' }]
      : [];
  } else {
    normalized.payments = normalized.payments
      .filter(payment => payment && typeof payment === 'object' && !Array.isArray(payment) && amount(payment.amount) > 0)
      .map(payment => ({ ...payment, id: payment.id || makeId('PAY'), amount: amount(payment.amount) }));
  }
  normalized.paid = sumPayments(normalized);
  normalized.subtotal = amount(normalized.subtotal ?? normalized.amount);
  normalized.tax = amount(normalized.tax);
  normalized.total = amount(normalized.total ?? (normalized.subtotal + normalized.tax));
  return normalized;
};
const invoiceStatus = invoice => {
  const paid = sumPayments(invoice);
  const total = amount(invoice.total);
  if (paid >= total && total > 0) return 'Paid';
  if (isInvoiceOverdue(invoice, today())) return 'Overdue';
  if (paid > 0) return 'Partially paid';
  return 'Unpaid';
};
const validateWorkspace = data => {
  const arrays = ['customers', 'orders', 'services', 'invoices', 'expenses'];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (arrays.some(key => !Array.isArray(data[key]) || data[key].length > 10000)) return false;
  if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) return false;
  const validRows = arrays.every(key => data[key].every(row =>
    row && typeof row === 'object' && !Array.isArray(row) &&
    Object.entries(row).length <= 100 &&
    Object.values(row).every(value => value === null || ['string', 'number', 'boolean'].includes(typeof value) ||
      (Array.isArray(value) && value.length <= 1000) ||
      (typeof value === 'object' && Object.keys(value).length <= 100))
  ));
  return validRows && Object.keys(data.settings).length <= 100;
};

function App({ userId, initialWorkspace, onWorkspaceChange }) {
  const darkKey = storageKey(userId, 'dark');
  const [page, setPage] = useState('Overview');
  const [mobile, setMobile] = useState(false);
  const [query, setQuery] = useState('');
  const [dark, setDark] = useState(() => safeRead(darkKey, true));
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const langKey = storageKey(userId, 'lang');
  const [lang, setLang] = useState(() => (safeRead(langKey, 'en') === 'ar' ? 'ar' : 'en'));
  const [palette, setPalette] = useState(false);
  const paymentInFlightRef = useRef(new Set());
  const t = makeTranslator(lang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  useEffect(() => {
    try { localStorage.setItem(langKey, JSON.stringify(lang)); } catch { /* language preference is optional */ }
    document.documentElement.lang = lang; document.documentElement.dir = dir;
  }, [lang, langKey, dir]);
  useEffect(() => {
    const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette(open => !open); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [customers, setCustomers] = useState(() => initialWorkspace?.customers ?? []);
  const [orders, setOrders] = useState(() => initialWorkspace?.orders ?? []);
  const [services, setServices] = useState(() => initialWorkspace?.services ?? []);
  const [invoices, setInvoices] = useState(() => (initialWorkspace?.invoices ?? []).map(normalizeInvoice));
  const [expenses, setExpenses] = useState(() => initialWorkspace?.expenses ?? []);
  const [settings, setSettings] = useState(() => ({
    ...defaultSettings,
    ...(initialWorkspace?.settings ?? {})
  }));

  useEffect(() => {
    try {
      localStorage.setItem(darkKey, JSON.stringify(dark));
    } catch {
      // Theme preference is optional; workspace data is never stored here.
    }
  }, [dark, darkKey]);

  // One-time safe legacy relationship backfill: only exact, unique customer-name matches.
  // Original customer text is retained on every historical document.
  const legacyBackfillDone = useRef(false);
  useEffect(() => {
    if (legacyBackfillDone.current) return;
    legacyBackfillDone.current = true;
    const byName = new Map();
    for (const customer of customers) {
      const key = String(customer.name || '').trim().toLowerCase();
      if (!key) continue;
      byName.set(key, [...(byName.get(key) || []), customer]);
    }
    const uniqueId = record => {
      if (record?.customerId) return null;
      const matches = byName.get(String(record?.customer || '').trim().toLowerCase()) || [];
      return matches.length === 1 ? matches[0].id : null;
    };
    if (orders.some(row => uniqueId(row))) setOrders(rows => rows.map(row => { const id = uniqueId(row); return id ? { ...row, customerId: id } : row; }));
    if (invoices.some(row => uniqueId(row))) setInvoices(rows => rows.map(row => { const id = uniqueId(row); return id ? { ...row, customerId: id } : row; }));
  }, [customers]);

  useEffect(() => {
    onWorkspaceChange?.({
      customers,
      orders,
      services,
      invoices,
      expenses,
      settings
    });
  }, [customers, orders, services, invoices, expenses, settings, onWorkspaceChange]);

  const notify = message => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const money = value => {
    const number = amount(value);
    const currency = currencyOptions.includes(settings.currency) ? settings.currency : 'USD';
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(number); }
    catch { return `${currency} ${number.toFixed(2)}`; }
  };
  const completedSales = orders.filter(order => order.status === 'Completed').reduce((sum, order) => sum + amount(order.amount), 0);
  const invoicedTotal = invoices.reduce((sum, invoice) => sum + amount(invoice.total), 0);
  const collectedTotal = invoices.reduce((sum, invoice) => sum + sumPayments(invoice), 0);
  const outstanding = invoices.reduce((sum, invoice) => sum + Math.max(0, amount(invoice.total) - sumPayments(invoice)), 0);
  const expensesTotal = expenses.reduce((sum, expense) => sum + amount(expense.amount), 0);
  const filtered = (rows, fields) => {
    const term = normalizeSearch(query.trim());
    if (!term) return rows;
    return rows.filter(row => fields.some(field => normalizeSearch(row[field]).includes(term)));
  };

  const download = (content, filename, type) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };
  const exportCSV = (rows, filename) => {
    if (!rows.length) return notify('There are no records to export.');
    if (!window.confirm('CSV files are exported as readable, unencrypted files. Anyone with the file can read its contents. Continue?')) return;
    const safe = value => {
      let text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
      // Spreadsheet applications may ignore leading whitespace/control characters
      // before formula prefixes, so inspect the first meaningful character.
      if (/^[\s\u0000-\u001F]*[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
    const csv = [columns.map(safe).join(','), ...rows.map(row => columns.map(key => safe(row[key])).join(','))].join('\r\n');
    download(`\ufeff${csv}`, filename, 'text/csv;charset=utf-8');
    notify('CSV export prepared.');
  };
  const backup = () => {
    if (!window.confirm('This JSON backup is NOT encrypted. It contains your business records in readable form. Store it in a secure location. Continue?')) return;
    const data = { app: 'Business Management Suite', version: 6, exportedAt: new Date().toISOString(), customers, orders, services, invoices, expenses, settings };
    download(JSON.stringify(data, null, 2), `business-suite-backup-${today()}.json`, 'application/json');
    notify('Backup downloaded. Keep it somewhere safe.');
  };
  const undoRef = useRef(null);
  const [canUndo, setCanUndo] = useState(false);
  const applyWorkspace = data => {
    setCustomers(data.customers); setOrders(data.orders); setServices(data.services);
    setInvoices(data.invoices.map(normalizeInvoice)); setExpenses(data.expenses);
    if (data.settings) setSettings({ ...defaultSettings, ...data.settings });
  };
  const restore = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { notify('Backup exceeds the 10 MB safety limit.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const check = validateBackup(data, { byteLength: file.size });
        if (!check.ok || !validateWorkspace(data)) throw new Error(check.errors.join(','));
        const current = { customers, orders, services, invoices, expenses, settings };
        const plan = restorePlan(current, data);
        const sum = k => Object.values(plan).reduce((s2, x) => s2 + x[k], 0);
        const summary = `Backup contains ${sum('backup')} records; ${sum('added')} are new, ${sum('matching')} IDs match, ${sum('conflicts')} records conflict, and ${sum('removedByReplace')} current records are absent from the backup.`;
        const merge = window.confirm(`${summary}\n\nOK = SAFE MERGE: keep all current records and add only the missing ones (nothing is overwritten).\nCancel = more options.`);
        let next = null;
        if (merge) next = { ...mergeMissing(current, data), settings };
        else if (window.confirm(`${summary}\n\nREPLACE everything with the backup? ${sum('removedByReplace')} current records would be removed. You can undo this until you close the app.`)) next = data;
        if (!next) { notify('Restore cancelled. Nothing was changed.'); return; }
        const snapshot = { customers, orders, services, invoices, expenses, settings };
        try {
          // Verify an independent in-memory recovery copy before mutating React state.
          const serialized = JSON.stringify(snapshot);
          const verified = JSON.parse(serialized);
          if (!verified || JSON.stringify(verified) !== serialized) throw new Error('snapshot verification failed');
          undoRef.current = verified;
        } catch { notify('Could not create a verified recovery snapshot. Restore cancelled.'); return; }
        setCanUndo(true);
        applyWorkspace(next);
        notify(merge ? 'Backup merged. Existing records were kept.' : 'Backup restored. You can undo from Settings.');
      } catch {
        notify('The backup file is invalid, damaged, or incompatible. Nothing was changed.');
      }
    };
    reader.onerror = () => notify('Could not read the backup file.');
    reader.readAsText(file);
  };
  const undoRestore = () => {
    if (!undoRef.current) return;
    applyWorkspace(undoRef.current); undoRef.current = null; setCanUndo(false);
    notify('Previous workspace restored. Recovery is available only until this page is closed or refreshed.');
  };
  const qualityIssues = React.useMemo(() => dataQuality({ customers, orders, invoices, expenses }), [customers, orders, invoices, expenses]);
  const intel = React.useMemo(() => new Map(customerIntel({ customers, orders, invoices }).filter(c => c.customerId).map(c => [c.customerId, c])), [customers, orders, invoices]);

  const openEdit = (type, record) => setModal({ type, record });
  const saveRecord = (type, data, existing) => {
    const isEdit = Boolean(existing?.id);
    if (type === 'customer') {
      if (!data.name?.trim()) { notify('Enter the customer name.'); return; }
      if (isEdit) {
        const oldKey = String(existing.name || '').trim().toLowerCase();
        const matches = customers.filter(row => String(row.name || '').trim().toLowerCase() === oldKey);
        if (matches.length === 1) {
          setInvoices(rows => rows.map(row => !row.customerId && String(row.customer || '').trim().toLowerCase() === oldKey ? { ...row, customerId: existing.id } : row));
          setOrders(rows => rows.map(row => !row.customerId && String(row.customer || '').trim().toLowerCase() === oldKey ? { ...row, customerId: existing.id } : row));
        }
      }
      setCustomers(rows => isEdit ? rows.map(row => row.id === existing.id ? { ...row, ...data, name: data.name.trim() } : row) : [{ ...data, name: data.name.trim(), id: makeId('CUS'), joined: today() }, ...rows]);
    }
    if (type === 'service') {
      const price = amount(data.price);
      if (!data.name?.trim() || !Number.isFinite(price) || price <= 0) { notify('Enter an item name and a price greater than zero.'); return; }
      setServices(rows => isEdit ? rows.map(row => row.id === existing.id ? { ...row, ...data, name: data.name.trim(), price } : row) : [{ ...data, name: data.name.trim(), id: makeId('SRV'), price, active: true }, ...rows]);
    }
    if (type === 'order') {
      const quantity = Number(data.quantity);
      const unitPrice = Number(data.unitPrice);
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
        notify('Enter a valid quantity and unit price greater than zero.');
        return;
      }
      const orderTotal = Math.round(quantity * unitPrice * 100) / 100;
      if (!Number.isFinite(orderTotal) || orderTotal <= 0 || orderTotal > 999999999999) {
        notify('The order total is outside the supported range.');
        return;
      }
      const linkedCustomer = customers.find(customer => customer.id === data.customerId);
      const order = { ...data, customerId: linkedCustomer?.id || null, customer: linkedCustomer?.name || data.customer, quantity, unitPrice, amount: orderTotal, date: data.date || today() };
      setOrders(rows => isEdit ? rows.map(row => row.id === existing.id ? { ...row, ...order } : row) : [{ ...order, id: makeId('ORD') }, ...rows]);
    }
    if (type === 'expense') {
      const expenseAmount = amount(data.amount);
      if (!data.title?.trim() || !Number.isFinite(expenseAmount) || expenseAmount <= 0) { notify('Enter an expense description and an amount greater than zero.'); return; }
      setExpenses(rows => isEdit ? rows.map(row => row.id === existing.id ? { ...row, ...data, title: data.title.trim(), amount: expenseAmount } : row) : [{ ...data, title: data.title.trim(), id: makeId('EXP'), amount: expenseAmount, date: data.date || today() }, ...rows]);
    }
    if (type === 'invoice') {
      const subtotal = amount(data.subtotal);
      if (!data.customer?.trim() || !data.item?.trim() || !Number.isFinite(subtotal) || subtotal <= 0) { notify('Enter a customer, invoice description, and subtotal greater than zero.'); return; }
      const taxRate = Math.min(100, Math.max(0, amount(settings.tax)));
      const tax = data.taxMode === 'custom' ? Math.max(0, amount(data.tax)) : subtotal * (taxRate / 100);
      const total = Math.round((subtotal + tax) * 100) / 100;
      if (!Number.isFinite(total) || total > 999999999999) { notify('The invoice total is outside the supported range.'); return; }
      if (existing && sumPayments(existing) > total + 0.00001) {
        notify('The invoice total cannot be lower than payments already received. Remove or reconcile payments first.');
        return;
      }
      const invoice = {
        ...(existing || {}), ...data,
        customerId: customers.find(customer => customer.id === data.customerId)?.id || null,
        customer: customers.find(customer => customer.id === data.customerId)?.name || data.customer,
        id: existing?.id || `${String(settings.invoicePrefix || 'INV').replace(/[^a-z0-9_-]/gi, '').slice(0, 12) || 'INV'}-${makeId('N').slice(-10)}`,
        subtotal, tax, total,
        payments: existing?.payments || [], date: existing?.date || today()
      };
      invoice.paid = sumPayments(invoice);
      setInvoices(rows => isEdit ? rows.map(row => row.id === existing.id ? invoice : row) : [invoice, ...rows]);
    }
    setModal(null);
    notify(isEdit ? 'Changes saved.' : 'Record created.');
  };
  const removeRecord = (setter, record, label) => {
    if (!window.confirm(`Delete ${label}? This action cannot be undone.`)) return;
    setter(rows => rows.filter(row => row.id !== record.id));
    notify(`${label} deleted.`);
  };
  const updateOrderStatus = (record, status) => {
    setOrders(rows => rows.map(row => row.id === record.id ? { ...row, status } : row));
    notify('Order status updated.');
  };
  const recordPayment = (invoice, payment) => {
    if (paymentInFlightRef.current.has(invoice.id)) return false;
    const currentPaid = sumPayments(invoice);
    const remaining = Math.max(0, Math.round((amount(invoice.total) - currentPaid) * 100) / 100);
    const checked = validatePaymentAmount(payment.amount, remaining);
    if (!checked.valid) {
      notify(`Enter an amount greater than zero and no more than ${money(remaining)}.`);
      return false;
    }
    paymentInFlightRef.current.add(invoice.id);
    const nextPayment = { id: makeId('PAY'), amount: checked.amount, date: payment.date || today(), method: payment.method || 'Other', note: payment.note || '' };
    setInvoices(rows => rows.map(row => {
      if (row.id !== invoice.id) return row;
      const payments = Array.isArray(row.payments) ? row.payments : [];
      const latestPaid = payments.reduce((sum, item) => sum + Math.round(amount(item.amount) * 100), 0) / 100;
      const latestRemaining = Math.max(0, Math.round((amount(row.total) - latestPaid) * 100) / 100);
      if (checked.amount > latestRemaining || payments.some(item => item.id === nextPayment.id)) return row;
      const nextPayments = [...payments, nextPayment];
      return { ...row, payments: nextPayments, paid: nextPayments.reduce((sum, item) => sum + amount(item.amount), 0) };
    }));
    window.setTimeout(() => paymentInFlightRef.current.delete(invoice.id), 0);
    notify('Payment added to the invoice history.');
    return true;
  };
  const deletePayment = (invoice, payment) => {
    if (!window.confirm('Remove this payment from the invoice?')) return;
    const payments = (invoice.payments || []).filter(item => item.id !== payment.id);
    const paid = payments.reduce((sum, item) => sum + amount(item.amount), 0);
    setInvoices(rows => rows.map(row => row.id === invoice.id ? { ...row, payments, paid } : row));
    setModal(current => current?.type === 'history' && current.record.id === invoice.id
      ? { ...current, record: { ...current.record, payments, paid } }
      : current);
    notify('Payment removed.');
  };
  const clearWorkspace = () => {
    const phrase = window.prompt('This permanently clears this account workspace. Type DELETE to confirm:');
    if (phrase !== 'DELETE') return;
    setCustomers([]); setOrders([]); setServices([]); setInvoices([]); setExpenses([]);
    setSettings(defaultSettings);
    notify('Workspace cleared.');
  };
  const title = settings.business || 'Your Business';
  const wsView = { customers, orders, services, invoices, expenses, settings };
  const commands = [
    ...nav.map(([name, Icon]) => ({ id: `nav-${name}`, group: 'nav', label: t(name), keywords: name, icon: Icon, run: () => { setPage(name); setQuery(''); } })),
    { id: 'act-theme', group: 'nav', label: dark ? 'Light mode' : 'Dark mode', keywords: 'theme dark light مظلم فاتح', icon: dark ? Sun : Moon, run: () => setDark(v => !v) },
    { id: 'act-lang', group: 'nav', label: t('lang_toggle'), keywords: 'language arabic english عربي لغة', icon: Languages, run: () => setLang(l => (l === 'ar' ? 'en' : 'ar')) },
    ...[['customer', 'new_customer', Users], ['invoice', 'new_invoice', Receipt], ['order', 'new_order', ShoppingBag], ['expense', 'new_expense', Wallet], ['service', 'new_service', BriefcaseBusiness]]
      .map(([type, key, Icon]) => ({ id: `new-${type}`, group: 'new', label: t(key), keywords: `${type} new add create`, icon: Icon, run: () => setModal({ type }) })),
    ...customers.slice(0, 500).map(c => ({ id: c.id, group: 'record', label: c.name, sub: [c.company, c.phone, c.email].filter(Boolean).join(' · '), icon: Users, run: () => { setPage('Customers'); openEdit('customer', c); } })),
    ...invoices.slice(0, 500).map(i => ({ id: i.id, group: 'record', label: `${i.id} · ${i.customer}`, sub: `${money(i.total)} · ${t(invoiceStatus(i))}`, icon: Receipt, run: () => { setPage('Invoices'); openEdit('invoice', i); } })),
    ...orders.slice(0, 500).map(o => ({ id: o.id, group: 'record', label: `${o.id} · ${o.customer}`, sub: `${o.item || ''} · ${money(o.amount)}`, icon: ShoppingBag, run: () => { setPage('Orders'); openEdit('order', o); } })),
    ...services.slice(0, 500).map(sv => ({ id: sv.id, group: 'record', label: sv.name, sub: money(sv.price), icon: BriefcaseBusiness, run: () => { setPage('Services'); openEdit('service', sv); } })),
    ...expenses.slice(0, 500).map(e => ({ id: e.id, group: 'record', label: e.title, sub: `${e.category || ''} · ${money(e.amount)}`, icon: Wallet, run: () => { setPage('Expenses'); openEdit('expense', e); } }))
  ];

  return <LangContext.Provider value={{ lang, t, dir }}><div className={`app ${dark ? 'dark' : 'light'}`} dir={dir}>
    <aside className={`sidebar ${mobile ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Building2 size={21} /></div><div><b>BUSINESS<span>.</span></b><small>{t('MANAGEMENT SUITE')}</small></div><button className="mobile-close icon-btn" onClick={() => setMobile(false)} aria-label="Close menu"><X size={18} /></button></div>
      <div className="workspace"><div className="workspace-avatar"><Building2 size={17} /></div><div><b>{title}</b><small>{t('Private cloud workspace')}</small></div></div>
      <div className="nav-label">{t('WORKSPACE')}</div>
      <nav>{nav.map(([name, Icon]) => <button key={name} className={`nav-item ${page === name ? 'selected' : ''}`} onClick={() => { setPage(name); setQuery(''); setMobile(false); }}><Icon size={18} /><span>{t(name)}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="upgrade-card"><div className="upgrade-icon"><ShieldCheck size={17} /></div><b>{t('Your business, organized.')}</b><p>{t('Customers, orders, invoices and expenses in one secure workspace.')}</p><span>VERSION 6.2.2</span></div><div className="profile"><div className="profile-avatar"><Building2 size={17} /></div><div><b>{settings.owner || 'Workspace owner'}</b><small>{settings.business || 'Business account'}</small></div></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><div className="top-left"><button className="icon-btn mobile-menu" onClick={() => setMobile(true)} aria-label="Open menu"><Menu size={20} /></button><div className="breadcrumb">{t('Workspace')} <span>/</span> <b>{t(page)}</b></div></div><div className="top-actions"><div className="searchbox"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={lang === 'ar' ? `ابحث في ${t(page)}…` : `Search ${page.toLowerCase()}...`} /></div><button className="icon-btn palette-btn" onClick={() => setPalette(true)} title={`${t('palette_hint')} (Ctrl+K)`} aria-label={t('palette_hint')}><Command size={17} /></button><button className="icon-btn lang-btn" onClick={() => setLang(l => (l === 'ar' ? 'en' : 'ar'))} title={t('lang_toggle')} aria-label={t('lang_toggle')}><Languages size={17} /></button><button className="icon-btn" onClick={() => setDark(value => !value)} title="Toggle theme" aria-label="Toggle theme">{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div></header>
      <div className="content">
        {page === 'Overview' && <>
          <Heading eyebrow="BUSINESS OVERVIEW" title={`${lang === 'ar' ? 'مرحباً' : 'Welcome'}${settings.owner ? `, ${settings.owner}` : ''}`} desc="A clear snapshot of your business activity." action="New order" click={() => setModal({ type: 'order' })} />
          <div className="stats-grid">
            <Stat label="Completed sales" value={money(completedSales)} icon={TrendingUp} tone="green" />
            <Stat label="Customers" value={customers.length} icon={Users} tone="blue" />
            <Stat label="Outstanding invoices" value={money(outstanding)} icon={Receipt} tone="orange" />
            <Stat label="Recorded expenses" value={money(expensesTotal)} icon={Wallet} tone="purple" />
          </div>
          <div className="overview-grid"><CashflowPanel ws={wsView} money={money} t={t} lang={lang} /><HealthPanel ws={wsView} t={t} /></div>
          <InsightsPanel ws={wsView} money={money} t={t} />
          <div className="overview-grid">
            <section className="panel"><div className="panel-heading"><div><h3>Recent orders</h3><p>Latest sales and delivery activity</p></div><button className="text-btn" onClick={() => setPage('Orders')}>View all →</button></div><OrdersTable rows={orders.slice(0, 5)} money={money} onEdit={record => openEdit('order', record)} onDelete={record => removeRecord(setOrders, record, 'this order')} onStatus={updateOrderStatus} />{!orders.length && <Empty text="No orders yet. Create your first order to get started." />}</section>
            <section className="panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Common business tasks</p></div></div><div className="quick-actions">{[['Add customer', 'customer', Users], ['Create invoice', 'invoice', Receipt], ['Record expense', 'expense', Wallet], ['Add service', 'service', BriefcaseBusiness]].map(([label, type, Icon]) => <button key={type} onClick={() => setModal({ type })}><span className="quick-icon blue"><Icon size={18} /></span><span><b>{label}</b><small>Create a new record</small></span><Plus size={16} /></button>)}</div></section>
          </div>
          <div className="demo-note"><AlertCircle size={16} /><span>Keep your business profile updated and download regular backups. Your workspace is private to this signed-in account.</span></div>
        </>}

        {page === 'Customers' && <><Heading eyebrow="RELATIONSHIPS" title="Customers" desc="Manage customer contacts and account details." action="Add customer" click={() => setModal({ type: 'customer' })} /><Panel><Tools export={() => exportCSV(filtered(customers, ['name', 'email', 'company', 'phone']), 'customers.csv')} /><DataTable heads={['CUSTOMER', 'COMPANY', 'PHONE', 'INVOICED', 'PAID', 'BALANCE', 'RELIABILITY', 'ACTIONS']} rows={filtered(customers, ['name', 'email', 'company', 'phone'])} empty="No customers found. Add your first customer." render={customer => <><td><b>{customer.name}</b></td><td>{customer.company || '—'}</td><td>{customer.phone || '—'}</td><td>{money(intel.get(customer.id)?.invoiced ?? 0)}</td><td>{money(intel.get(customer.id)?.paid ?? 0)}</td><td><b>{money(intel.get(customer.id)?.outstanding ?? 0)}</b></td><td>{intel.get(customer.id)?.reliability ?? 'unknown'}</td><td><RowActions onEdit={() => openEdit('customer', customer)} onDelete={() => removeRecord(setCustomers, customer, 'this customer')} /></td></>} /></Panel></>}

        {page === 'Orders' && <><Heading eyebrow="SALES" title="Orders" desc="Track customer work, amounts and delivery progress." action="Create order" click={() => setModal({ type: 'order' })} /><Panel><Tools export={() => exportCSV(filtered(orders, ['id', 'customer', 'item', 'status']), 'orders.csv')} /><OrdersTable rows={filtered(orders, ['id', 'customer', 'item', 'status'])} money={money} onEdit={record => openEdit('order', record)} onDelete={record => removeRecord(setOrders, record, 'this order')} onStatus={updateOrderStatus} empty="No orders found." /></Panel></>}

        {page === 'Services' && <><Heading eyebrow="CATALOG" title="Services & products" desc="Maintain the items your business sells." action="Add service" click={() => setModal({ type: 'service' })} /><div className="service-grid">{filtered(services, ['name', 'category']).map(service => <div className="panel service-card" key={service.id}><div className="service-card-top"><div className="service-symbol"><BriefcaseBusiness size={20} /></div><RowActions onEdit={() => openEdit('service', service)} onDelete={() => removeRecord(setServices, service, 'this item')} /></div><span className="eyebrow">{service.category || 'GENERAL'}</span><h3>{service.name}</h3><div className="service-price">{money(service.price)}</div><div className="service-meta">{service.delivery || 'No delivery details'}</div></div>)}</div>{!filtered(services, ['name', 'category']).length && <Empty text="Your catalog is empty. Add a service or product." />}</>}

        {page === 'Invoices' && <><Heading eyebrow="BILLING" title="Invoices" desc="Issue invoices, track payment history and print customer copies." action="New invoice" click={() => setModal({ type: 'invoice' })} /><Panel><Tools export={() => exportCSV(filtered(invoices, ['id', 'customer', 'status']), 'invoices.csv')} /><DataTable heads={['INVOICE', 'CUSTOMER', 'ISSUED', 'DUE DATE', 'TOTAL', 'PAID', 'BALANCE', 'STATUS', 'ACTIONS']} rows={filtered(invoices, ['id', 'customer', 'status'])} empty="No invoices created yet." render={invoice => { const paid = sumPayments(invoice); const status = invoiceStatus(invoice); return <><td><b>{invoice.id}</b></td><td>{invoice.customer}</td><td>{invoice.date || '—'}</td><td>{invoice.due || '—'}</td><td><b>{money(invoice.total)}</b></td><td>{money(paid)}</td><td><b>{money(Math.max(0, amount(invoice.total) - paid))}</b></td><td><StatusPill status={status} /></td><td><div className="row-actions"><button className="row-action" title="Record payment" onClick={() => setModal({ type: 'payment', record: invoice })}><CreditCard size={15} /></button><button className="row-action" title="Payment history" onClick={() => setModal({ type: 'history', record: invoice })}><CalendarDays size={15} /></button><button className="row-action" title="Edit invoice" onClick={() => openEdit('invoice', invoice)}><Pencil size={15} /></button><button className="row-action" title="Print invoice" onClick={() => printInvoice(invoice, settings, money)}><Printer size={15} /></button><button className="row-action" title="Delete invoice" onClick={() => removeRecord(setInvoices, invoice, 'this invoice')}><Trash2 size={15} /></button></div></td></>; }} /></Panel></>}

        {page === 'Expenses' && <><Heading eyebrow="CASH FLOW" title="Expenses" desc="Record operating costs and keep spending visible." action="Add expense" click={() => setModal({ type: 'expense' })} /><Panel><Tools export={() => exportCSV(filtered(expenses, ['title', 'category', 'date']), 'expenses.csv')} /><DataTable heads={['DESCRIPTION', 'CATEGORY', 'DATE', 'AMOUNT', 'ACTIONS']} rows={filtered(expenses, ['title', 'category'])} empty="No expenses recorded." render={expense => <><td><b>{expense.title}</b></td><td>{expense.category || '—'}</td><td>{expense.date || '—'}</td><td><b>{money(expense.amount)}</b></td><td><RowActions onEdit={() => openEdit('expense', expense)} onDelete={() => removeRecord(setExpenses, expense, 'this expense')} /></td></>} /></Panel></>}

        {page === 'Reports' && <><Heading eyebrow="ANALYTICS" title="Business reports" desc="A summary calculated from your saved business records." /><Suspense fallback={<div className="panel"><p>Loading reports…</p></div>}><AnalyticsDashboard ws={wsView} money={money} t={t} lang={lang} business={settings.business} /></Suspense><div className="stats-grid"><Stat label="Completed orders" value={money(completedSales)} icon={TrendingUp} tone="green" /><Stat label="Invoiced" value={money(invoicedTotal)} icon={Receipt} tone="blue" /><Stat label="Payments collected" value={money(collectedTotal)} icon={CreditCard} tone="purple" /><Stat label="Expenses" value={money(expensesTotal)} icon={Wallet} tone="orange" /></div><Panel><h3>Business totals</h3><div className="info-row"><span>Customers</span><b>{customers.length}</b></div><div className="info-row"><span>Orders / completed</span><b>{orders.length} / {orders.filter(order => order.status === 'Completed').length}</b></div><div className="info-row"><span>Services & products</span><b>{services.length}</b></div><div className="info-row"><span>Invoices issued</span><b>{invoices.length}</b></div><div className="info-row"><span>Payments collected</span><b>{money(collectedTotal)}</b></div><div className="info-row"><span>Outstanding balance</span><b>{money(outstanding)}</b></div><div className="info-row"><span>Net cash flow (collected − expenses)</span><b>{money(collectedTotal - expensesTotal)}</b></div><button className="outline-btn" onClick={() => exportCSV([{ completedSales, invoicedTotal, collectedTotal, outstanding, expenses: expensesTotal, netCashFlow: collectedTotal - expensesTotal, customers: customers.length, orders: orders.length, invoices: invoices.length }], 'business-summary.csv')}><Download size={15} />Export summary</button></Panel></>}

        {page === 'Settings' && <><Heading eyebrow="CONFIGURATION" title="Business settings" desc="Personalize the workspace and manage your business data." /><div className="settings-layout"><section className="panel settings-panel"><h3>Business profile</h3><p className="muted">These details appear on your printed invoices.</p>{[['business', 'Business / store name'], ['owner', 'Owner or contact name'], ['email', 'Business email'], ['phone', 'Phone / WhatsApp'], ['address', 'Business address']].map(([key, label]) => <label key={key}>{label}<input value={settings[key] || ''} onChange={event => setSettings(current => ({ ...current, [key]: event.target.value }))} placeholder={label} /></label>)}<label>Currency<select value={settings.currency} onChange={event => setSettings(current => ({ ...current, currency: event.target.value }))}>{currencyOptions.map(currency => <option key={currency}>{currency}</option>)}</select></label><label>Default tax (%)<input type="number" min="0" max="100" step="0.01" value={settings.tax} onChange={event => setSettings(current => ({ ...current, tax: event.target.value }))} /></label><label>Invoice prefix<input maxLength="12" value={settings.invoicePrefix} onChange={event => setSettings(current => ({ ...current, invoicePrefix: event.target.value }))} /></label><label>Default payment terms<input maxLength="80" value={settings.paymentTerms} onChange={event => setSettings(current => ({ ...current, paymentTerms: event.target.value }))} /></label><label>Invoice footer note<textarea rows="3" value={settings.notes} onChange={event => setSettings(current => ({ ...current, notes: event.target.value }))} placeholder="Thank you for your business." /></label><button className="primary-btn" onClick={() => notify('Business profile saved automatically.')}><Save size={16} />Save profile</button></section><section className="panel settings-panel"><h3>Data & backup</h3><p className="muted">Your records are synced to the cloud account you are signed in with.</p><button className="outline-btn full-btn" onClick={backup}><Download size={16} />Download full backup (JSON)</button><label className="file-label"><Upload size={16} />Restore from backup<input type="file" accept="application/json,.json" onChange={restore} /></label>{canUndo && <button className="outline-btn full-btn" onClick={undoRestore}>Undo last restore</button>}<button className="outline-btn full-btn" onClick={clearWorkspace}><Trash2 size={16} />Clear this workspace</button><div className="security-callout"><ShieldCheck size={17} /><span>Cloud data is encrypted before sync. CSV and JSON exports are plaintext files; protect them carefully.</span></div><div className="info-row"><span>Application</span><b>Business Management Suite</b></div><div className="info-row"><span>Version</span><b>6.2.2</b></div></section><section className="panel settings-panel"><h3>Data quality</h3><p className="muted">{qualityIssues.length ? `${qualityIssues.length} item(s) need review. Nothing is changed automatically.` : 'No data problems found.'}</p><ul className="dq-list">{qualityIssues.slice(0, 15).map((q, n) => <li key={n}><span><b>{q.type.replaceAll('_', ' ')}</b> · {q.table} · {q.id || '—'}{q.detail ? ` (${q.detail})` : ''}</span>{q.id && <button type="button" className="row-action" title="Review record" onClick={() => { const table = { customers, invoices, orders, expenses }[q.table]; const record = table?.find(row => row.id === q.id); const type = { customers: 'customer', invoices: 'invoice', orders: 'order', expenses: 'expense' }[q.table]; if (record && type) openEdit(type, record); }}>Review</button>}</li>)}</ul></section></div></>}
      </div>
      <footer className="footer"><span>© {new Date().getFullYear()} {settings.business || 'Business workspace'}</span><span><i className="status-dot" />Private cloud workspace</span></footer>
    </main>
    {modal && <RecordModal key={`${modal.type}-${modal.record?.id || 'new'}`} modal={modal} close={() => setModal(null)} save={saveRecord} addPayment={recordPayment} deletePayment={deletePayment} customers={customers} services={services} settings={settings} money={money} />}
    {palette && (
      <Suspense fallback={null}>
        <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} t={t} />
      </Suspense>
    )}
    {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
  </div></LangContext.Provider>;
}

function Heading({ eyebrow, title, desc, action, click }) {
  const { t } = useI18n();
  return <div className="page-heading"><div><div className="eyebrow">{t(eyebrow)}</div><h1>{t(title)}</h1><p>{t(desc)}</p></div>{action && <button className="primary-btn" onClick={click}><Plus size={17} />{t(action)}</button>}</div>;
}
function Stat({ label, value, icon: Icon, tone }) {
  const { t } = useI18n();
  return <div className="stat-card"><div className="stat-top"><span>{t(label)}</span><div className={`stat-icon ${tone}`}><Icon size={18} /></div></div><div className="stat-value">{value}</div><div className="stat-foot"><span>{t('Based on saved records')}</span></div></div>;
}
function Panel({ children }) { return <section className="panel table-panel">{children}</section>; }
function Tools({ export: onExport }) { const { t } = useI18n(); return <div className="table-tools"><span className="muted">{t('Search this list using the bar above')}</span><button className="outline-btn" onClick={onExport}><Download size={15} />{t('Export CSV')}</button></div>; }
function Empty({ text }) { const { t } = useI18n(); return <div className="empty"><FileText size={26} /><p>{t(text)}</p></div>; }
function RowActions({ onEdit, onDelete }) { return <div className="row-actions"><button className="row-action" title="Edit" onClick={onEdit}><Pencil size={15} /></button><button className="row-action" title="Delete" onClick={onDelete}><Trash2 size={15} /></button></div>; }
function StatusPill({ status }) { const { t } = useI18n(); return <span className={`status-pill ${status.toLowerCase().replaceAll(' ', '-')}`}>{t(status)}</span>; }
function DataTable({ heads, rows, render, empty }) {
  const { t } = useI18n();
  return <div className="table-wrap"><table><thead><tr>{heads.map(head => <th key={head}>{t(head)}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || index}>{render(row)}</tr>)}</tbody></table>{!rows.length && <Empty text={empty} />}</div>;
}
function OrdersTable({ rows, money, onEdit, onDelete, onStatus, empty = 'No orders yet.' }) {
  const { t } = useI18n();
  return <div className="table-wrap"><table><thead><tr><th>{t('ORDER')}</th><th>{t('CUSTOMER')}</th><th>{t('ITEM')}</th><th>{t('QTY')}</th><th>{t('UNIT PRICE')}</th><th>{t('DATE')}</th><th>{t('AMOUNT')}</th><th>{t('STATUS')}</th><th>{t('ACTIONS')}</th></tr></thead><tbody>{rows.map(order => <tr key={order.id}><td><b>{order.id}</b></td><td>{order.customer}</td><td>{order.item}</td><td>{Math.max(1, Math.floor(amount(order.quantity ?? 1)))}</td><td>{money(order.unitPrice ?? order.amount)}</td><td>{order.date}</td><td><b>{money(order.amount)}</b></td><td><select className="status-select" value={order.status} onChange={event => onStatus(order, event.target.value)}><option>Pending</option><option>In progress</option><option>Completed</option><option>Cancelled</option></select></td><td><RowActions onEdit={() => onEdit(order)} onDelete={() => onDelete(order)} /></td></tr>)}</tbody></table>{!rows.length && <Empty text={empty} />}</div>;
}

function RecordModal({ modal, close, save, addPayment, deletePayment, customers, services, settings, money }) {
  const { type, record } = modal;
  const initial = type === 'payment'
    ? { amount: '', date: today(), method: 'Bank transfer', note: '' }
    : type === 'invoice'
      ? { customer: record?.customer || customers[0]?.name || '', customerId: record?.customerId || (!record ? customers[0]?.id : '' ) || '', item: record?.item || services[0]?.name || '', subtotal: record?.subtotal ?? '', due: record?.due || '', taxMode: record ? 'custom' : 'default', tax: record?.tax ?? '', notes: record?.notes || '' }
      : type === 'customer'
        ? { name: record?.name || '', email: record?.email || '', phone: record?.phone || '', company: record?.company || '' }
        : type === 'service'
          ? { name: record?.name || '', category: record?.category || 'General', price: record?.price ?? '', delivery: record?.delivery || '' }
          : type === 'order'
            ? { customer: record?.customer || customers[0]?.name || '', customerId: record?.customerId || (!record ? customers[0]?.id : '' ) || '', item: record?.item || services[0]?.name || '', quantity: record?.quantity ?? 1, unitPrice: record?.unitPrice ?? record?.amount ?? '', date: record?.date || today(), status: record?.status || 'Pending', notes: record?.notes || '' }
            : { title: record?.title || '', category: record?.category || 'General', amount: record?.amount ?? '', date: record?.date || today(), notes: record?.notes || '' };
  const legacyMatches = customers.filter(customer => String(customer.name || '').trim().toLowerCase() === String(record?.customer || '').trim().toLowerCase());
  if (record && !initial.customerId && legacyMatches.length === 1) initial.customerId = legacyMatches[0].id;
  const [values, setValues] = useState(initial);
  const set = (key, value) => setValues(current => ({ ...current, [key]: value }));
  const field = (label, key, props = {}) => <label>{label}<input value={values[key] ?? ''} onChange={event => set(key, event.target.value)} {...props} /></label>;
  const selectCustomer = <label>Customer<select required value={values.customerId || ''} onChange={event => { const selected = customers.find(customer => customer.id === event.target.value); setValues(current => ({ ...current, customerId: selected?.id || '', customer: selected?.name || '' })); }}><option value="">Choose customer</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}{customer.company ? ` — ${customer.company}` : ''}{customer.phone ? ` (${customer.phone})` : ''}{customers.filter(other => String(other.name || '').trim().toLowerCase() === String(customer.name || '').trim().toLowerCase()).length > 1 ? ` · ID ${customer.id}` : ''}</option>)}</select></label>;
  const titles = { customer: ['Customer', 'Save customer'], service: ['Service or product', 'Save item'], order: ['Order', 'Save order'], invoice: ['Invoice', 'Save invoice'], expense: ['Expense', 'Save expense'], payment: ['Record payment', 'Add payment'], history: ['Payment history', 'Close'] };
  const submit = event => {
    event.preventDefault();
    if (type === 'payment') { if (addPayment(record, values)) close(); return; }
    save(type, values, record);
  };
  if (type === 'history') {
    const payments = record.payments || [];
    return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && close()}><section className="modal"><div className="modal-head"><div><span className="eyebrow">{record.id}</span><h2>Payment history</h2></div><button type="button" className="icon-btn" onClick={close}><X size={18} /></button></div><div className="payment-summary"><span>Invoice total <b>{money(record.total)}</b></span><span>Paid <b>{money(sumPayments(record))}</b></span><span>Balance <b>{money(Math.max(0, amount(record.total) - sumPayments(record)))}</b></span></div>{payments.length ? <div className="payment-list">{payments.map(payment => <div className="payment-item" key={payment.id}><div><b>{money(payment.amount)}</b><small>{payment.date} · {payment.method || 'Other'}{payment.note ? ` · ${payment.note}` : ''}</small></div><button className="row-action" title="Remove payment" onClick={() => deletePayment(record, payment)}><Trash2 size={15} /></button></div>)}</div> : <Empty text="No payments recorded for this invoice." />}<div className="modal-actions"><button type="button" className="primary-btn" onClick={close}>Done</button></div></section></div>;
  }
  return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && close()}><form className="modal" onSubmit={submit}><div className="modal-head"><div><span className="eyebrow">{record ? 'EDIT RECORD' : 'NEW RECORD'}</span><h2>{record ? `Edit ${titles[type][0].toLowerCase()}` : titles[type][0]}</h2></div><button type="button" className="icon-btn" onClick={close}><X size={18} /></button></div>
    {type === 'customer' && <>{field('Full name', 'name', { required: true, placeholder: 'Customer name' })}{field('Email address', 'email', { type: 'email', placeholder: 'name@example.com' })}{field('Phone / WhatsApp', 'phone')}{field('Company', 'company')}</>}
    {type === 'service' && <>{field('Name', 'name', { required: true })}{field('Category', 'category')}{field(`Price (${settings.currency})`, 'price', { type: 'number', min: '0.01', step: '0.01', required: true })}{field('Delivery / unit', 'delivery', { placeholder: 'e.g. 5 days, per month' })}</>}
    {type === 'order' && <>{customers.length ? selectCustomer : field('Customer name', 'customer', { required: true })}{services.length > 0 && <label>Choose from catalog (optional)<select value="" onChange={event => { const selected = services.find(service => service.id === event.target.value); if (selected) setValues(current => ({ ...current, item: selected.name, unitPrice: selected.price })); }}><option value="">Select a service or product</option>{services.map(service => <option key={service.id} value={service.id}>{service.name} — {money(service.price)}</option>)}</select></label>}{field('Item / service', 'item', { required: true, list: 'order-service-options' })}<datalist id="order-service-options">{services.map(service => <option key={service.id} value={service.name} />)}</datalist><div className="form-grid-two">{field('Quantity', 'quantity', { type: 'number', min: '1', max: '1000000', step: '1', required: true })}{field(`Unit price (${settings.currency})`, 'unitPrice', { type: 'number', min: '0.01', step: '0.01', required: true })}</div><div className="order-total-preview"><span>Calculated order total</span><b>{money(Math.round(Math.max(0, amount(values.quantity)) * Math.max(0, amount(values.unitPrice)) * 100) / 100)}</b></div>{field('Order date', 'date', { type: 'date', required: true })}<label>Status<select value={values.status} onChange={event => set('status', event.target.value)}><option>Pending</option><option>In progress</option><option>Completed</option><option>Cancelled</option></select></label>{field('Notes', 'notes')}</>}
    {type === 'invoice' && <>{customers.length ? selectCustomer : field('Customer name', 'customer', { required: true })}{field('Description / service', 'item', { required: true })}{field(`Subtotal (${settings.currency})`, 'subtotal', { type: 'number', min: '0.01', step: '0.01', required: true })}{field('Due date', 'due', { type: 'date' })}<label>Tax calculation<select value={values.taxMode} onChange={event => set('taxMode', event.target.value)}><option value="default">Use default tax ({amount(settings.tax)}%)</option><option value="custom">Enter custom tax amount</option></select></label>{values.taxMode === 'custom' && field(`Tax amount (${settings.currency})`, 'tax', { type: 'number', min: '0', step: '0.01' })}{field('Invoice note', 'notes')}</>}
    {type === 'expense' && <>{field('Expense description', 'title', { required: true })}{field('Category', 'category')}{field(`Amount (${settings.currency})`, 'amount', { type: 'number', min: '0.01', step: '0.01', required: true })}{field('Date', 'date', { type: 'date', required: true })}{field('Notes', 'notes')}</>}
    {type === 'payment' && <><div className="payment-summary"><span>Invoice <b>{record.id}</b></span><span>Remaining balance <b>{money(Math.max(0, amount(record.total) - sumPayments(record)))}</b></span></div>{field(`Amount received (${settings.currency})`, 'amount', { type: 'number', min: '0.01', max: Math.max(0, amount(record.total) - sumPayments(record)), step: '0.01', required: true, autoFocus: true })}{field('Payment date', 'date', { type: 'date', required: true })}<label>Payment method<select value={values.method} onChange={event => set('method', event.target.value)}><option>Bank transfer</option><option>Cash</option><option>Card</option><option>Online payment</option><option>Other</option></select></label>{field('Reference / note', 'note', { placeholder: 'Optional transaction reference' })}</>}
    <div className="modal-actions"><button type="button" className="outline-btn" onClick={close}>Cancel</button><button type="submit" className="primary-btn"><Plus size={16} />{record ? 'Save changes' : titles[type][1]}</button></div>
  </form></div>;
}

function printInvoice(invoice, settings, money) {
  const printWindow = window.open('', '_blank', 'width=850,height=900');
  if (!printWindow) return;
  const paid = sumPayments(invoice);
  const documentRef = printWindow.document;
  documentRef.title = `Invoice ${invoice.id || ''}`;
  const style = documentRef.createElement('style');
  style.textContent = `*{box-sizing:border-box}body{font:15px Arial,sans-serif;padding:42px;color:#17211f;max-width:850px;margin:auto}h1{font-size:30px;margin:0 0 8px}.muted{color:#68736f;line-height:1.6}.row{display:flex;justify-content:space-between;gap:20px;margin:18px 0}.total{font-size:22px;font-weight:bold;border-top:1px solid #ddd;padding-top:18px}.brand{font-size:12px;letter-spacing:2px;color:#68736f;margin-bottom:28px}.note{margin-top:34px;padding:18px;background:#f5f7f6;border-radius:8px}@media print{body{padding:18px}}`;
  documentRef.head.appendChild(style);
  const body = documentRef.body;
  const add = (tag, text, className) => { const element = documentRef.createElement(tag); element.textContent = String(text ?? ''); if (className) element.className = className; body.appendChild(element); return element; };
  add('div', 'BUSINESS MANAGEMENT SUITE', 'brand');
  add('h1', settings.business || 'Business');
  add('p', [settings.address, settings.email, settings.phone].filter(Boolean).join(' · '), 'muted');
  add('hr', '');
  const heading = documentRef.createElement('div'); heading.className = 'row';
  const label = documentRef.createElement('h2'); label.textContent = 'INVOICE';
  const number = documentRef.createElement('b'); number.textContent = String(invoice.id || '');
  heading.append(label, number); body.appendChild(heading);
  const row = (name, value, className = '') => { const element = documentRef.createElement('div'); element.className = `row ${className}`.trim(); const left = documentRef.createElement('span'); const right = documentRef.createElement('b'); left.textContent = String(name); right.textContent = String(value); element.append(left, right); body.appendChild(element); };
  row('Bill to', invoice.customer || '—'); row('Description', invoice.item || '—'); row('Issue date', invoice.date || '—'); row('Due date', invoice.due || '—');
  add('hr', ''); row('Subtotal', money(invoice.subtotal)); row('Tax', money(invoice.tax)); row('Total', money(invoice.total), 'total'); row('Payments received', money(paid)); row('Balance due', money(Math.max(0, amount(invoice.total) - paid)), 'total');
  if (invoice.notes || settings.notes) add('p', invoice.notes || settings.notes, 'note');
  add('p', settings.paymentTerms || 'Thank you for your business.', 'muted');
  printWindow.setTimeout(() => { try { printWindow.focus(); printWindow.print(); } catch { /* browser print dialog unavailable */ } }, 300);
}

export default App;
