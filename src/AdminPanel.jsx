import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, Building2,
  CalendarClock, CheckCircle2, ChevronDown, CircleHelp, CreditCard, Download,
  LayoutDashboard, LifeBuoy, LogOut, Menu, RefreshCw, Search, Settings,
  ShieldCheck, SlidersHorizontal, Users, X, Clock3, Database, FileText
} from 'lucide-react';
import { supabase } from './lib/supabase';

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'WORKSPACE' },
  { id: 'accounts', label: 'Accounts', icon: Users, group: 'WORKSPACE' },
  { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard, group: 'WORKSPACE' },
  { id: 'audit', label: 'Audit log', icon: ShieldCheck, group: 'OPERATIONS' },
  { id: 'system', label: 'System health', icon: Activity, group: 'OPERATIONS' },
  { id: 'settings', label: 'Platform settings', icon: Settings, group: 'CONFIGURATION' },
];
const PLANS = ['trial', 'basic', 'pro', 'enterprise'];
const STATUSES = ['trial', 'active', 'past_due', 'suspended', 'cancelled'];
const fmtDate = value => value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const fmtDateTime = value => value ? new Date(value).toLocaleString() : '—';

const getEffectiveStatus = account => {
  const status = account.status || 'unknown';
  if (status === 'active') {
    const expiry = account.current_period_end;
    if (!expiry || new Date(expiry).getTime() <= Date.now()) return 'expired';
  }
  if (status === 'trial') {
    const expiry = account.trial_ends_at;
    if (!expiry || new Date(expiry).getTime() <= Date.now()) return 'expired';
  }
  return status;
};

const titleCase = value => String(value || 'unknown').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());

export default function AdminPanel({ userEmail, onExit }) {
  const [active, setActive] = useState('overview');
  const [accounts, setAccounts] = useState([]);
  const [audit, setAudit] = useState([]);
  const [loading, setLoading] = useState(true);
  const [auditLoading, setAuditLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState('');
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [mobileNav, setMobileNav] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(null);

  const loadAccounts = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('bms_admin_list_accounts');
      if (rpcError) throw rpcError;
      setAccounts(Array.isArray(data) ? data : []);
      setLastRefresh(new Date());
    } catch (err) {
      setError(err?.message || 'Could not load account directory.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('bms_admin_list_audit', { result_limit: 100 });
      if (rpcError) throw rpcError;
      setAudit(Array.isArray(data) ? data : []);
    } catch (err) {
      setAudit([]);
      setError(err?.message || 'Audit log is not available yet.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => { loadAccounts(); }, [loadAccounts]);
  useEffect(() => { if (active === 'audit') loadAudit(); }, [active, loadAudit]);

  const metrics = useMemo(() => {
    const total = accounts.length;
    const activeCount = accounts.filter(a => getEffectiveStatus(a) === 'active').length;
    const trialCount = accounts.filter(a => getEffectiveStatus(a) === 'trial').length;
    const attention = accounts.filter(a => ['expired', 'past_due', 'suspended', 'cancelled'].includes(getEffectiveStatus(a))).length;
    const paid = accounts.filter(a => ['basic', 'pro', 'enterprise'].includes(a.plan) && getEffectiveStatus(a) === 'active').length;
    const rate = total ? Math.round((activeCount / total) * 100) : 0;
    return { total, activeCount, trialCount, attention, paid, rate };
  }, [accounts]);

  const filteredAccounts = useMemo(() => accounts.filter(a => {
    const matchesText = `${a.email || ''} ${a.user_id || ''}`.toLowerCase().includes(filter.toLowerCase());
    const matchesStatus = statusFilter === 'all' || getEffectiveStatus(a) === statusFilter;
    return matchesText && matchesStatus;
  }), [accounts, filter, statusFilter]);

  const updateSubscription = async (account, plan, status, endAt) => {
    if (status === 'trial' && plan !== 'trial') {
      setError('Trial status must use the Trial plan.'); return;
    }
    if (status !== 'trial' && plan === 'trial') {
      setError('A non-trial status must use a paid plan.'); return;
    }

    let expiry = null;
    if (status === 'active' || status === 'trial') {
      if (!endAt) {
        setError('Choose an expiry date and time before saving.'); return;
      }
      expiry = new Date(endAt);
      if (Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
        setError('Expiry date and time must be in the future.'); return;
      }
    }

    const periodEnd = status === 'active' ? expiry.toISOString() : null;
    const trialEnd = status === 'trial' ? expiry.toISOString() : null;
    setSaving(account.user_id); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.rpc('bms_admin_set_subscription', {
        target_user_id: account.user_id,
        new_plan: plan,
        new_status: status,
        period_end: periodEnd,
        trial_end: trialEnd
      });
      if (updateError) throw updateError;
      setNotice(`Subscription updated for ${account.email || account.user_id.slice(0, 8)}.`);
      await loadAccounts(true);
      if (active === 'audit') await loadAudit();
    } catch (err) {
      setError(err?.message || 'Subscription update failed.');
    } finally { setSaving(''); }
  };

  const exportAccounts = () => {
    const header = ['email', 'user_id', 'created_at', 'plan', 'status', 'trial_ends_at', 'current_period_end', 'workspace_updated_at'];
    const rows = accounts.map(a => header.map(k => csvCell(a[k])).join(','));
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = `bms-accounts-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  const currentNav = NAV.find(n => n.id === active);
  return <main className="v6-shell">
    <aside className={`v6-sidebar ${mobileNav ? 'is-open' : ''}`}>
      <div className="v6-brand"><div className="v6-brand-mark">B</div><div><strong>BMS <span>V6</span></strong><small>SUPER ADMIN CENTER</small></div><button className="v6-mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18}/></button></div>
      <div className="v6-owner-card"><div className="v6-avatar">{(userEmail || 'O').slice(0, 1).toUpperCase()}</div><div className="v6-owner-meta"><strong>Workspace owner</strong><span title={userEmail}>{userEmail}</span></div><span className="v6-online-dot"/></div>
      {['WORKSPACE', 'OPERATIONS', 'CONFIGURATION'].map(group => <div className="v6-nav-group" key={group}><div className="v6-nav-label">{group}</div>{NAV.filter(n => n.group === group).map(item => { const Icon = item.icon; return <button key={item.id} className={`v6-nav-item ${active === item.id ? 'active' : ''}`} onClick={() => { setActive(item.id); setMobileNav(false); setError(''); }}><Icon size={17}/><span>{item.label}</span>{item.id === 'accounts' && <b>{accounts.length}</b>}</button>; })}</div>)}
      <div className="v6-sidebar-bottom"><div className="v6-secure-note"><ShieldCheck size={16}/><div><strong>Protected control plane</strong><span>Server-verified permissions</span></div></div><button className="v6-nav-item" onClick={onExit}><Building2 size={17}/><span>Back to workspace</span></button><button className="v6-nav-item v6-signout" onClick={() => supabase.auth.signOut()}><LogOut size={17}/><span>Sign out</span></button></div>
    </aside>
    {mobileNav && <button className="v6-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)}/>}
    <section className="v6-main">
      <header className="v6-topbar"><div className="v6-top-left"><button className="v6-menu-button" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="v6-breadcrumb">BMS <span>/</span> {currentNav?.label || 'Overview'}</div></div><div className="v6-top-actions"><span className="v6-live"><i/> LIVE</span><span className="v6-top-date">{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span><button className="v6-icon-button" title="Refresh data" onClick={() => { loadAccounts(); if (active === 'audit') loadAudit(); }}><RefreshCw size={17}/></button><div className="v6-top-avatar">{(userEmail || 'O').slice(0, 1).toUpperCase()}</div></div></header>
      <div className="v6-content">
        <div className="v6-page-heading"><div><div className="v6-eyebrow">ADMINISTRATION / {active.toUpperCase()}</div><h1>{pageTitle(active)}</h1><p>{pageDescription(active)}</p></div><div className="v6-heading-actions"><span className="v6-refreshed">{lastRefresh ? `Updated ${lastRefresh.toLocaleTimeString()}` : 'Connecting…'}</span><button className="v6-button v6-button-secondary" onClick={() => { loadAccounts(); if (active === 'audit') loadAudit(); }}><RefreshCw size={15}/> Refresh</button></div></div>
        {error && <div className="v6-alert v6-alert-error"><AlertTriangle size={17}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={16}/></button></div>}
        {notice && <div className="v6-alert v6-alert-success"><CheckCircle2 size={17}/><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss"><X size={16}/></button></div>}
        {active === 'overview' && <Overview metrics={metrics} accounts={accounts} loading={loading} onNavigate={setActive}/>} 
        {active === 'accounts' && <Accounts accounts={filteredAccounts} total={accounts.length} loading={loading} filter={filter} setFilter={setFilter} statusFilter={statusFilter} setStatusFilter={setStatusFilter} saving={saving} onSave={updateSubscription} onExport={exportAccounts}/>}
        {active === 'subscriptions' && <Subscriptions accounts={accounts} loading={loading} saving={saving} onSave={updateSubscription}/>}
        {active === 'audit' && <AuditLog rows={audit} loading={auditLoading}/>}
        {active === 'system' && <SystemHealth accounts={accounts} lastRefresh={lastRefresh}/>}
        {active === 'settings' && <SettingsPanel/>}
        <footer className="v6-footer"><span>BMS V6 · SUPER ADMIN CONTROL CENTER</span><span>Owner access · All sensitive actions are server-validated</span></footer>
      </div>
    </section>
  </main>;
}

function csvCell(value) { const text = value == null ? '' : String(value); return `"${text.replaceAll('"', '""')}"`; }
function pageTitle(id) { return ({ overview: 'Command dashboard', accounts: 'Account management', subscriptions: 'Subscription center', audit: 'Administrative audit log', system: 'System health', settings: 'Platform settings' })[id]; }
function pageDescription(id) { return ({ overview: 'A live operational view of your BMS SaaS platform.', accounts: 'Review customer accounts and manage access entitlements.', subscriptions: 'Monitor customer plans, trials, and subscription states.', audit: 'Review privileged changes recorded by the database.', system: 'A read-only snapshot of the services and control plane.', settings: 'Platform-wide controls will be enabled through secured server-side settings.' })[id]; }

function Overview({ metrics, accounts, loading, onNavigate }) {
  const recent = [...accounts].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 6);
  const cards = [
    { label: 'Total accounts', value: metrics.total, icon: Users, hint: 'Registered customers', tone: 'blue' },
    { label: 'Active subscriptions', value: metrics.activeCount, icon: CheckCircle2, hint: `${metrics.rate}% of all accounts`, tone: 'green' },
    { label: 'Free trials', value: metrics.trialCount, icon: CalendarClock, hint: 'Trial status accounts', tone: 'violet' },
    { label: 'Needs attention', value: metrics.attention, icon: AlertTriangle, hint: 'Past due or restricted', tone: 'amber' },
  ];
  return <>
    <div className="v6-welcome-banner"><div><div className="v6-banner-tag"><span/> CONTROL PLANE OPERATIONAL</div><h2>Your platform, at a glance.</h2><p>Manage customer access, subscriptions, and operations from one secure workspace.</p></div><div className="v6-banner-art"><div className="v6-orbit orbit-one"/><div className="v6-orbit orbit-two"/><ShieldCheck size={54}/></div></div>
    <div className="v6-metric-grid">{cards.map(card => { const Icon = card.icon; return <article className="v6-metric-card" key={card.label}><div className={`v6-metric-icon ${card.tone}`}><Icon size={19}/></div><div className="v6-metric-label">{card.label}</div><div className="v6-metric-value">{loading ? '—' : card.value.toLocaleString()}</div><div className="v6-metric-hint">{card.hint}</div></article>; })}</div>
    <div className="v6-overview-grid"><section className="v6-panel v6-recent-panel"><div className="v6-panel-head"><div><h3>Recently registered</h3><p>Latest customer accounts</p></div><button className="v6-text-button" onClick={() => onNavigate('accounts')}>View all <ArrowUpRight size={14}/></button></div>{loading ? <div className="v6-empty">Loading account activity…</div> : recent.length ? <div className="v6-recent-list">{recent.map(a => <div className="v6-recent-row" key={a.user_id}><div className="v6-account-avatar">{(a.email || '?').slice(0,1).toUpperCase()}</div><div className="v6-recent-info"><strong>{a.email || 'Unknown account'}</strong><span>Joined {fmtDate(a.created_at)}</span></div><StatusPill status={getEffectiveStatus(a)}/><span className="v6-plan-label">{titleCase(a.plan)}</span></div>)}</div> : <div className="v6-empty">No accounts have registered yet.</div>}</section>
      <section className="v6-panel v6-quick-panel"><div className="v6-panel-head"><div><h3>Quick actions</h3><p>Common administration tasks</p></div></div><button className="v6-quick-action" onClick={() => onNavigate('accounts')}><span className="v6-quick-icon"><Users size={17}/></span><span><strong>Manage accounts</strong><small>Search and update customer access</small></span><ArrowUpRight size={15}/></button><button className="v6-quick-action" onClick={() => onNavigate('subscriptions')}><span className="v6-quick-icon purple"><CreditCard size={17}/></span><span><strong>Review subscriptions</strong><small>Inspect plans and account states</small></span><ArrowUpRight size={15}/></button><button className="v6-quick-action" onClick={() => onNavigate('audit')}><span className="v6-quick-icon green"><FileText size={17}/></span><span><strong>Open audit log</strong><small>Review recorded admin changes</small></span><ArrowUpRight size={15}/></button></section></div>
    <div className="v6-notice-strip"><ShieldCheck size={17}/><span><strong>Security reminder</strong> — Account permissions are checked by Supabase RPC and row-level security. Never share owner credentials.</span></div>
  </>;
}

function Accounts({ accounts, total, loading, filter, setFilter, statusFilter, setStatusFilter, saving, onSave, onExport }) {
  return <section className="v6-panel"><div className="v6-panel-head v6-table-head"><div><h3>Customer directory</h3><p>{accounts.length} shown · {total} total accounts</p></div><button className="v6-button v6-button-secondary" onClick={onExport}><Download size={15}/> Export CSV</button></div><div className="v6-filterbar"><div className="v6-search"><Search size={16}/><input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search by email or user ID…"/></div><div className="v6-select-wrap"><SlidersHorizontal size={15}/><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="expired">Expired</option>{STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}</select><ChevronDown size={14}/></div></div><div className="v6-table-wrap"><table className="v6-table"><thead><tr><th>Customer</th><th>Joined</th><th>Plan</th><th>Status</th><th>Trial ends</th><th>Workspace activity</th><th>Action</th></tr></thead><tbody>{loading ? <tr><td colSpan="7" className="v6-table-empty">Loading accounts…</td></tr> : accounts.length ? accounts.map(a => <AccountRow key={a.user_id} account={a} saving={saving === a.user_id} onSave={onSave}/>) : <tr><td colSpan="7" className="v6-table-empty">No matching accounts found.</td></tr>}</tbody></table></div></section>;
}

function toLocalDateTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);
}

function plusDaysLocal(days) {
  const date = new Date(Date.now() + days * 86400000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);
}

function expiryRemaining(value) {
  if (!value) return 'Choose an expiry date';
  const diff = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(diff)) return 'Invalid date';
  if (diff <= 0) return 'Expired';
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  return `${days}d ${hours}h remaining`;
}

function ExpiryEditor({ status, value, onChange }) {
  if (!['active', 'trial'].includes(status)) return null;
  return <div className="v6-expiry-editor">
    <label>{status === 'trial' ? 'Trial ends at' : 'Subscription ends at'}</label>
    <input
      type="datetime-local"
      value={value}
      onChange={e => onChange(e.target.value)}
    />
    <div className="v6-expiry-quick">
      {[7, 30, 90, 365].map(days =>
        <button type="button" key={days} onClick={() => onChange(plusDaysLocal(days))}>
          {days} days
        </button>
      )}
    </div>
    <small className="v6-expiry-remaining">{expiryRemaining(value)}</small>
  </div>;
}

function AccountRow({ account, saving, onSave }) {
  const [plan, setPlan] = useState(account.plan || 'trial');
  const [status, setStatus] = useState(account.status || 'trial');
  const initialExpiry = account.status === 'active'
    ? account.current_period_end
    : account.status === 'trial' ? account.trial_ends_at : null;
  const [endAt, setEndAt] = useState(toLocalDateTimeInput(initialExpiry));

  useEffect(() => {
    setPlan(account.plan || 'trial');
    setStatus(account.status || 'trial');
    const expiry = account.status === 'active'
      ? account.current_period_end
      : account.status === 'trial' ? account.trial_ends_at : null;
    setEndAt(toLocalDateTimeInput(expiry));
  }, [account.plan, account.status, account.current_period_end, account.trial_ends_at]);

  const originalExpiry = toLocalDateTimeInput(initialExpiry);
  const changed = plan !== account.plan || status !== account.status ||
    (['active', 'trial'].includes(status) && endAt !== originalExpiry);

  return <tr>
    <td><div className="v6-table-account">
      <div className="v6-account-avatar">{(account.email || '?').slice(0,1).toUpperCase()}</div>
      <div><strong>{account.email || 'Unknown account'}</strong><small>{account.user_id.slice(0, 12)}…</small></div>
    </div></td>
    <td>{fmtDate(account.created_at)}</td>
    <td><select className="v6-inline-select" value={plan} onChange={e => setPlan(e.target.value)}>
      {PLANS.map(p => <option key={p} value={p}>{titleCase(p)}</option>)}
    </select></td>
    <td><StatusPill status={getEffectiveStatus(account)}/><select className="v6-inline-select" value={status} onChange={e => setStatus(e.target.value)}>
      {STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}
    </select></td>
    <td>
      <ExpiryEditor status={status} value={endAt} onChange={setEndAt}/>
      {status !== 'trial' && fmtDate(account.trial_ends_at)}
    </td>
    <td>{fmtDate(account.workspace_updated_at)}</td>
    <td><button className="v6-save-button"
      disabled={saving || !changed}
      onClick={() => onSave(account, plan, status, endAt)}>
      {saving ? <RefreshCw size={14} className="v6-spin"/> : 'Save'}
    </button></td>
  </tr>;
}

function Subscriptions({ accounts, loading, saving, onSave }) {
  const buckets = [{ label: 'Trial', value: accounts.filter(a => getEffectiveStatus(a) === 'trial').length, color: 'violet' }, { label: 'Active', value: accounts.filter(a => getEffectiveStatus(a) === 'active').length, color: 'green' }, { label: 'Expired', value: accounts.filter(a => getEffectiveStatus(a) === 'expired').length, color: 'red' }, { label: 'Past due', value: accounts.filter(a => a.status === 'past_due').length, color: 'amber' }, { label: 'Suspended / cancelled', value: accounts.filter(a => ['suspended','cancelled'].includes(a.status)).length, color: 'red' }];
  return <><div className="v6-metric-grid v6-sub-metrics">{buckets.map(b => <article className="v6-metric-card" key={b.label}><div className="v6-metric-label">{b.label}</div><div className="v6-metric-value">{loading ? '—' : b.value}</div><div className={`v6-progress ${b.color}`}><i style={{ width: `${accounts.length ? b.value / accounts.length * 100 : 0}%` }}/></div></article>)}</div><section className="v6-panel"><div className="v6-panel-head"><div><h3>Subscription management</h3><p>Changes are validated and logged by the database.</p></div></div><div className="v6-table-wrap"><table className="v6-table"><thead><tr><th>Customer</th><th>Plan</th><th>Status</th><th>Trial end</th><th>Period end</th><th>Save</th></tr></thead><tbody>{loading ? <tr><td colSpan="6" className="v6-table-empty">Loading subscriptions…</td></tr> : accounts.map(a => <SubscriptionRow key={a.user_id} account={a} saving={saving === a.user_id} onSave={onSave}/>)}</tbody></table></div></section></>;
}
function SubscriptionRow({ account, saving, onSave }) {
  const [plan, setPlan] = useState(account.plan || 'trial');
  const [status, setStatus] = useState(account.status || 'trial');
  const getExpiry = a => a.status === 'active'
    ? a.current_period_end
    : a.status === 'trial' ? a.trial_ends_at : null;

  const [endAt, setEndAt] = useState(toLocalDateTimeInput(getExpiry(account)));

  useEffect(() => {
    setPlan(account.plan || 'trial');
    setStatus(account.status || 'trial');
    setEndAt(toLocalDateTimeInput(getExpiry(account)));
  }, [account.plan, account.status, account.current_period_end, account.trial_ends_at]);

  const originalExpiry = toLocalDateTimeInput(getExpiry(account));
  const changed = plan !== account.plan || status !== account.status ||
    (['active', 'trial'].includes(status) && endAt !== originalExpiry);

  return <tr>
    <td><strong>{account.email || 'Unknown'}</strong>
      <small className="v6-muted-block">{account.user_id.slice(0,8)}…</small>
    </td>
    <td><select className="v6-inline-select" value={plan} onChange={e => setPlan(e.target.value)}>
      {PLANS.map(p => <option key={p} value={p}>{titleCase(p)}</option>)}
    </select></td>
    <td><StatusPill status={getEffectiveStatus(account)}/><select className="v6-inline-select" value={status} onChange={e => setStatus(e.target.value)}>
      {STATUSES.map(s => <option key={s} value={s}>{titleCase(s)}</option>)}
    </select></td>
    <td>{fmtDate(account.trial_ends_at)}</td>
    <td>{fmtDate(account.current_period_end)}</td>
    <td>
      <ExpiryEditor status={status} value={endAt} onChange={setEndAt}/>
      <button className="v6-save-button" disabled={saving || !changed}
        onClick={() => onSave(account, plan, status, endAt)}>
        {saving ? 'Saving…' : 'Update'}
      </button>
    </td>
  </tr>;
}

function AuditLog({ rows, loading }) {
  const [selected, setSelected] = useState(null);

  return <>
    <section className="v6-panel">
      <div className="v6-panel-head">
        <div>
          <h3>Recent administrative events</h3>
          <p>Latest 100 entries recorded in bms_audit_log.</p>
        </div>
        <span className="v6-readonly-tag">READ ONLY</span>
      </div>
      {loading ? <div className="v6-empty">Loading audit events…</div> :
        rows.length ? <div className="v6-table-wrap">
          <table className="v6-table">
            <thead><tr>
              <th>Event</th><th>Actor</th><th>Target user</th>
              <th>Recorded details</th><th>Timestamp</th><th>View</th>
            </tr></thead>
            <tbody>{rows.map(r => <tr key={r.id}>
              <td><span className="v6-event-name">{r.action}</span></td>
              <td>{r.actor_email || (r.actor_user_id ? `${r.actor_user_id.slice(0,8)}…` : 'System')}</td>
              <td>{r.target_email || (r.target_user_id ? `${r.target_user_id.slice(0,8)}…` : '—')}</td>
              <td><code className="v6-json-preview">{JSON.stringify(r.details || {})}</code></td>
              <td>{fmtDateTime(r.created_at)}</td>
              <td><button type="button" className="v6-button v6-button-secondary"
                onClick={() => setSelected(r)}>Details</button></td>
            </tr>)}</tbody>
          </table>
        </div> : <div className="v6-empty">
          <FileText size={24}/>
          <strong>No audit events returned</strong>
          <span>Once administrative changes are made, recorded events will appear here.</span>
        </div>
      }
    </section>

    {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}>
      <section className="modal v6-audit-modal" role="dialog" aria-modal="true"
        aria-labelledby="v6-audit-title" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2 id="v6-audit-title">Audit event details</h2>
            <p>{selected.action || 'Administrative event'}</p>
          </div>
          <button type="button" className="v6-button v6-button-secondary"
            onClick={() => setSelected(null)} aria-label="Close details">
            <X size={17}/>
          </button>
        </div>

        <div className="v6-detail-grid">
          <div><small>Event ID</small><strong>{selected.id}</strong></div>
          <div><small>Action</small><strong>{selected.action || '—'}</strong></div>
          <div><small>Actor email</small><strong>{selected.actor_email || '—'}</strong></div>
          <div><small>Actor user ID</small><strong>{selected.actor_user_id || 'System'}</strong></div>
          <div><small>Target email</small><strong>{selected.target_email || '—'}</strong></div>
          <div><small>Target user ID</small><strong>{selected.target_user_id || '—'}</strong></div>
          <div><small>Timestamp</small><strong>{fmtDateTime(selected.created_at)}</strong></div>
        </div>

        <h3>Recorded details</h3>
        <pre className="v6-audit-json">{JSON.stringify(selected.details || {}, null, 2)}</pre>

        <h3>Complete event record</h3>
        <pre className="v6-audit-json">{JSON.stringify(selected, null, 2)}</pre>

        <div className="modal-actions">
          <button type="button" className="v6-button" onClick={() => setSelected(null)}>Close</button>
        </div>
      </section>
    </div>}
  </>;
}

function SystemHealth({ accounts, lastRefresh }) { const checks = [{ label: 'Supabase client', detail: 'Client initialized in the application', state: Boolean(supabase), icon: Database }, { label: 'Owner account directory', detail: `${accounts.length} account records loaded`, state: Boolean(lastRefresh), icon: Users }, { label: 'Subscription control RPC', detail: 'Existing V5.1 subscription RPC is used for updates', state: true, icon: CreditCard }, { label: 'Audit feed', detail: 'Requires the additive V6 audit RPC migration', state: false, icon: FileText }]; return <><div className="v6-health-banner"><div className="v6-health-icon"><Activity size={23}/></div><div><strong>Application-level status</strong><span>This page checks available client-side signals only. It is not a full infrastructure or uptime monitor.</span></div><span className="v6-readonly-tag">READ ONLY</span></div><section className="v6-panel"><div className="v6-panel-head"><div><h3>Service checks</h3><p>Signals available to the current owner session</p></div></div><div className="v6-check-list">{checks.map(c=>{const Icon=c.icon;return <div className="v6-check-row" key={c.label}><div className="v6-check-icon"><Icon size={17}/></div><div className="v6-check-copy"><strong>{c.label}</strong><span>{c.detail}</span></div><span className={`v6-check-state ${c.state?'ok':'pending'}`}><i/>{c.state?'Available':'Not configured'}</span></div>;})}</div></section><div className="v6-notice-strip"><AlertTriangle size={17}/><span><strong>Scope limitation</strong> — Database CPU, storage, backups, email delivery, and provider uptime require trusted monitoring integrations; this page does not fabricate those metrics.</span></div></>; }

function SettingsPanel() { return <section className="v6-panel v6-settings-panel"><div className="v6-settings-icon"><Settings size={24}/></div><h3>Platform settings are not enabled yet</h3><p>We will add settings storage and server-side mutation functions before exposing maintenance mode, feature flags, registration controls, or global limits. This avoids showing controls that do not actually affect the platform.</p><div className="v6-settings-list"><span><CheckCircle2 size={15}/> Current owner verification remains active</span><span><CheckCircle2 size={15}/> Existing customer workspace data is untouched</span><span><Clock3 size={15}/> V6 settings migration is a separate step</span></div></section>; }
function StatusPill({ status }) { const cls = ['active','trial'].includes(status) ? status : ['expired','past_due','suspended','cancelled'].includes(status) ? 'warning' : 'neutral'; return <span className={`v6-status-pill ${cls}`}><i/>{titleCase(status)}</span>; }
