import React from 'react';
import { TrendingUp, TrendingDown, Sparkles, AlertCircle, CheckCircle2, Info, MessageCircle, Clock, Percent, Wallet, Target } from 'lucide-react';
import { CashflowChart, ScoreRing, Donut } from './Charts.jsx';
import { kpis, healthScore, insights, aging, overdueInvoices, topCustomers, expenseByCategory, isoDate } from '../lib/analytics.js';
import { insightText } from '../i18n.js';
import { extraInsights } from '../lib/insightsExtra.js';

const toneIcon = { good: CheckCircle2, warn: AlertCircle, bad: AlertCircle, info: Info };

export function waLink(phone, text) {
  let digits = String(phone || '').trim();
  const plus = digits.startsWith('+');
  digits = digits.replace(/\D/g, '');
  if (!plus && digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 7 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function CashflowPanel({ ws, money, t, lang }) {
  const k = kpis(ws);
  const hasData = k.series.some(s => s.collected || s.expenses);
  return <section className="panel chart-panel">
    <div className="panel-heading"><div><h3>{t('chart_title')}</h3><p>{t('chart_sub')}</p></div></div>
    {hasData ? <CashflowChart series={k.series} money={money} t={t} lang={lang} /> : <div className="empty"><TrendingUp size={26} /><p>{t('no_data')}</p></div>}
  </section>;
}

export function HealthPanel({ ws, t }) {
  const h = healthScore(ws);
  return <section className="panel health-panel">
    <div className="panel-heading"><div><h3>{t('health_title')}</h3><p>{h ? t(`health_${h.label}`) : ''}</p></div></div>
    {h?.score !== null && h?.score !== undefined ? <div className="health-body">
      <ScoreRing score={h.score} label={t(`health_${h.label}`)} />
      <ul className="factor-list">{h.factors.map(f => <li key={f.key}><div><span>{t(`f_${f.key}`)}</span><b>{f.value === null ? '—' : `${Math.round(f.value * 100)}%`}</b></div><div className="meter"><i style={{ width: `${f.value === null ? 0 : Math.round(f.value * 100)}%` }} /></div></li>)}</ul>
    </div> : <div className="empty"><Target size={26} /><p>{t(h ? 'health_insufficient' : 'health_empty')}</p></div>}
  </section>;
}

export function InsightsPanel({ ws, money, t }) {
  const base = insights(ws), extra = extraInsights(ws);
  const list = extra.length ? [...base.filter(x => x.id !== 'steady'), ...extra] : base;
  return <section className="panel insights-panel">
    <div className="panel-heading"><div><h3><Sparkles size={14} /> {t('insights_title')}</h3><p>{t('insights_sub')}</p></div></div>
    <ul className="insight-list">{list.map(item => { const Icon = toneIcon[item.tone] || Info; return <li key={item.id} className={`insight ${item.tone}`}><Icon size={16} /><span>{insightText(item, t, money)}</span></li>; })}</ul>
  </section>;
}

function Kpi({ icon: Icon, label, value, sub, tone }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className={`stat-icon ${tone}`}><Icon size={18} /></div></div><div className="stat-value">{value}</div><div className="stat-foot"><span>{sub}</span></div></div>;
}
