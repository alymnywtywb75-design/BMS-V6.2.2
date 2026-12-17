import React from 'react';
import { TrendingUp, TrendingDown, MessageCircle, Clock, Percent, Wallet } from 'lucide-react';
import { CashflowPanel, waLink } from './Dashboard.jsx';
import { kpis, aging, overdueInvoices, topCustomers, expenseByCategory, isoDate } from '../lib/analytics.js';
import { Donut } from './Charts.jsx';

function Kpi({ icon: Icon, label, value, sub, tone }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className={`stat-icon ${tone}`}><Icon size={18} /></div></div><div className="stat-value">{value}</div><div className="stat-foot"><span>{sub}</span></div></div>;
}

export function AnalyticsDashboard({ ws, money, t, lang, business }) {
  const k = kpis(ws);
  const buckets = aging(ws.invoices);
  const maxBucket = Math.max(1, ...buckets.map(b => b.amount));
  const top = topCustomers(ws, 5);
  const cats = expenseByCategory(ws.expenses, 5);
  const late = overdueInvoices(ws.invoices).slice(0, 6);
  const phoneOf = name => (ws.customers || []).find(c => String(c.name || '').trim().toLowerCase() === String(name || '').trim().toLowerCase())?.phone;
  const pct = v => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);
  return <>
    <div className="stats-grid">
      <Kpi icon={Wallet} label={t('kpi_profit')} value={money(k.netProfit)} sub={`${t('collected')} − ${t('spent')}`} tone={k.netProfit >= 0 ? 'green' : 'orange'} />
      <Kpi icon={Percent} label={t('kpi_margin')} value={pct(k.margin)} sub="" tone="blue" />
      <Kpi icon={TrendingUp} label={t('kpi_collect')} value={pct(k.collectionRate)} sub={money(k.outstanding)} tone="green" />
      <Kpi icon={Clock} label={t('kpi_days')} value={k.avgDaysToPay === null ? '—' : `${Math.round(k.avgDaysToPay)} ${t('days')}`} sub="" tone="purple" />
    </div>
    <div className="overview-grid">
      <CashflowPanel ws={ws} money={money} t={t} lang={lang} />
      <section className="panel forecast-panel">
        <div className="panel-heading"><div><h3>{t('forecast_title')}</h3><p>{t('forecast_sub')}</p><p className="muted">{t('forecast_method')} · {t('forecast_confidence_' + (k.forecastMeta.collected.level === 'high' && k.forecastMeta.expenses.level === 'high' ? 'high' : k.forecastMeta.sufficient ? 'medium' : 'low'))}</p></div></div>
        {!k.forecastMeta.sufficient && <p className="muted">{t('forecast_insufficient')}</p>}
        <div className="forecast-row"><span>{t('exp_collected')}</span><b className="positive"><TrendingUp size={14} /> {money(k.forecast.collected)}</b></div>
        <div className="forecast-row"><span>{t('exp_expenses')}</span><b className="neg"><TrendingDown size={14} /> {money(k.forecast.expenses)}</b></div>
        <div className="forecast-row total"><span>{t('profit')}</span><b>{money(k.forecast.collected - k.forecast.expenses)}</b></div>
      </section>
    </div>
    <div className="triple-grid">
      <section className="panel"><div className="panel-heading"><div><h3>{t('aging_title')}</h3><p>{t('aging_sub')}</p></div></div>
        <ul className="hbars">{buckets.map(b => <li key={b.key}><div><span>{t(`a_${b.key}`)}</span><b>{money(b.amount)}</b></div><div className="meter"><i className={b.key === 'current' ? '' : 'warn'} style={{ width: `${(b.amount / maxBucket) * 100}%` }} /></div></li>)}</ul></section>
      <section className="panel"><div className="panel-heading"><div><h3>{t('top_title')}</h3><p>{t('top_sub')}</p></div></div>
        {top.length ? <ul className="hbars">{top.map(c => <li key={c.name}><div><span>{c.name}</span><b>{money(c.invoiced)}</b></div><div className="meter"><i style={{ width: `${Math.round(c.share * 100)}%` }} /></div></li>)}</ul> : <div className="empty"><p>{t('no_data')}</p></div>}</section>
      <section className="panel"><div className="panel-heading"><div><h3>{t('cat_title')}</h3><p>{t('cat_sub')}</p></div></div>
        {cats.length ? <Donut slices={cats} money={money} /> : <div className="empty"><p>{t('no_data')}</p></div>}</section>
    </div>
    {late.length > 0 && <section className="panel collect-panel">
      <div className="panel-heading"><div><h3><MessageCircle size={14} /> {t('collect_title')}</h3><p>{t('collect_sub')}</p></div></div>
      <ul className="collect-list">{late.map(({ inv, balance, late: days }) => {
        const link = waLink(phoneOf(inv.customer), t('wa_msg', { name: inv.customer, id: inv.id, amount: money(balance), due: inv.due || isoDate(), biz: business || '' }));
        return <li key={inv.id}><div><b>{inv.customer}</b><small>{inv.id} · {days} {t('days_late')}</small></div><strong>{money(balance)}</strong>
          {link ? <a className="primary-btn wa-btn" href={link} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} />{t('remind')}</a> : <span className="muted">{t('no_phone')}</span>}</li>;
      })}</ul>
    </section>}
  </>;
}
