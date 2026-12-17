import { createContext, useContext } from 'react';

// English strings are the keys, so any string without a translation falls back to itself.
const ar = {
  Overview: 'نظرة عامة', Customers: 'العملاء', Orders: 'الطلبات', Services: 'الخدمات', Invoices: 'الفواتير',
  Expenses: 'المصروفات', Reports: 'التقارير', Settings: 'الإعدادات',
  'BUSINESS OVERVIEW': 'نظرة على العمل', RELATIONSHIPS: 'العلاقات', SALES: 'المبيعات', CATALOG: 'الكتالوج',
  BILLING: 'الفوترة', 'CASH FLOW': 'التدفق النقدي', ANALYTICS: 'التحليلات', CONFIGURATION: 'الإعدادات',
  'A clear snapshot of your business activity.': 'لمحة واضحة عن نشاط عملك.',
  'Manage customer contacts and account details.': 'إدارة جهات اتصال العملاء وبياناتهم.',
  'Track customer work, amounts and delivery progress.': 'تابع أعمال العملاء والمبالغ وتقدم التسليم.',
  'Maintain the items your business sells.': 'أدِر الأصناف التي يبيعها عملك.',
  'Issue invoices, track payment history and print customer copies.': 'أصدر الفواتير وتابع المدفوعات واطبع نسخ العملاء.',
  'Record operating costs and keep spending visible.': 'سجّل التكاليف التشغيلية وابقَ على اطلاع بالإنفاق.',
  'A summary calculated from your saved business records.': 'ملخص محسوب من سجلات عملك المحفوظة.',
  'Personalize the workspace and manage your business data.': 'خصّص مساحة العمل وأدِر بياناتك.',
  'New order': 'طلب جديد', 'Add customer': 'إضافة عميل', 'Create order': 'إنشاء طلب', 'Add service': 'إضافة خدمة',
  'New invoice': 'فاتورة جديدة', 'Add expense': 'إضافة مصروف', 'Services & products': 'الخدمات والمنتجات',
  'Business reports': 'تقارير العمل', 'Business settings': 'إعدادات العمل',
  'Completed sales': 'المبيعات المكتملة', 'Outstanding invoices': 'فواتير غير محصّلة', 'Recorded expenses': 'المصروفات المسجلة',
  'Completed orders': 'الطلبات المكتملة', Invoiced: 'المفوتر', 'Payments collected': 'المدفوعات المحصّلة',
  'Based on saved records': 'من السجلات المحفوظة',
  CUSTOMER: 'العميل', COMPANY: 'الشركة', PHONE: 'الهاتف', EMAIL: 'البريد', ADDED: 'تاريخ الإضافة', ACTIONS: 'إجراءات',
  ORDER: 'الطلب', ITEM: 'الصنف', QTY: 'الكمية', 'UNIT PRICE': 'سعر الوحدة', DATE: 'التاريخ', AMOUNT: 'المبلغ', STATUS: 'الحالة',
  INVOICE: 'الفاتورة', ISSUED: 'الإصدار', 'DUE DATE': 'الاستحقاق', TOTAL: 'الإجمالي', PAID: 'المدفوع', BALANCE: 'المتبقي',
  DESCRIPTION: 'الوصف', CATEGORY: 'الفئة',
  Paid: 'مدفوعة', Unpaid: 'غير مدفوعة', Overdue: 'متأخرة', 'Partially paid': 'مدفوعة جزئياً',
  Pending: 'قيد الانتظار', Completed: 'مكتمل', 'In progress': 'قيد التنفيذ', Active: 'نشط', Lead: 'محتمل', Inactive: 'غير نشط',
  'Export CSV': 'تصدير CSV', 'Search this list using the bar above': 'ابحث في هذه القائمة من شريط البحث بالأعلى',
  'No orders yet.': 'لا توجد طلبات بعد.', 'View all →': 'عرض الكل ←',
  WORKSPACE: 'مساحة العمل', Workspace: 'مساحة العمل', 'Private cloud workspace': 'مساحة سحابية خاصة',
  'MANAGEMENT SUITE': 'نظام إدارة الأعمال',
  'Your business, organized.': 'عملك، منظّم.',
  'Customers, orders, invoices and expenses in one secure workspace.': 'العملاء والطلبات والفواتير والمصروفات في مساحة واحدة آمنة.',
  // New modules
  lang_toggle: 'English', palette_hint: 'بحث سريع', palette_ph: 'ابحث عن عميل أو فاتورة أو أمر…', palette_empty: 'لا نتائج مطابقة',
  palette_nav: 'تنقل', palette_new: 'إنشاء', palette_records: 'السجلات', palette_foot: '↑↓ تنقل · Enter فتح · Esc إغلاق',
  new_customer: 'عميل جديد', new_invoice: 'فاتورة جديدة', new_order: 'طلب جديد', new_expense: 'مصروف جديد', new_service: 'خدمة جديدة',
  health_title: 'صحة العمل', health_excellent: 'ممتازة', health_good: 'جيدة', health_fair: 'متوسطة', health_attention: 'تحتاج انتباه',
  health_empty: 'أضف فواتير ومصروفات لتظهر لك درجة صحة العمل.', health_insufficient: 'البيانات الحالية غير كافية لحساب درجة موثوقة. أضف سجلات مالية إضافية.',
  f_collection: 'نسبة التحصيل', f_overdue: 'سلامة المستحقات', f_margin: 'هامش الربح', f_diversity: 'تنوع العملاء',
  insights_title: 'رؤى ذكية', insights_sub: 'تُحسب تلقائياً من سجلاتك',
  chart_title: 'التدفق النقدي', chart_sub: 'آخر 6 أشهر: المحصّل مقابل المصروفات', collected: 'المحصّل', spent: 'المصروفات', profit: 'الصافي',
  forecast_title: 'توقع الشهر القادم', forecast_sub: 'تقدير إحصائي مبني على آخر 6 أشهر فعلية', forecast_method: 'انحدار خطي إرشادي وليس ضماناً', forecast_insufficient: 'بيانات الأشهر المتاحة غير كافية لتوقع موثوق؛ تعامل مع الأرقام كتقديرات أولية فقط.', forecast_confidence_high: 'جودة البيانات: مرتفعة', forecast_confidence_medium: 'جودة البيانات: متوسطة', forecast_confidence_low: 'جودة البيانات: منخفضة', exp_collected: 'تحصيل متوقع', exp_expenses: 'مصروفات متوقعة',
  aging_title: 'أعمار الديون', aging_sub: 'المبالغ غير المحصّلة حسب التأخير', a_current: 'غير مستحقة', a_d30: '1–30 يوم', a_d60: '31–60', a_d90: '61–90', a_d90p: '+90',
  top_title: 'أفضل العملاء', top_sub: 'حسب إجمالي الفواتير', cat_title: 'توزيع المصروفات', cat_sub: 'حسب الفئة',
  collect_title: 'تحصيل المتأخرات', collect_sub: 'ذكّر العميل بواتساب بضغطة واحدة', remind: 'تذكير واتساب', no_phone: 'لا يوجد رقم', days_late: 'يوم تأخير',
  kpi_margin: 'هامش الربح', kpi_collect: 'نسبة التحصيل', kpi_days: 'متوسط أيام السداد', kpi_profit: 'صافي الربح', days: 'يوم', no_data: 'لا بيانات بعد',
  wa_msg: 'السلام عليكم {name}، تذكير ودّي بالفاتورة {id} والمتبقي منها {amount}، وكان استحقاقها {due}. شاكرين تعاونكم — {biz}',
  i_overdue: 'لديك {count} فاتورة متأخرة بإجمالي {amount}. ابدأ بالتحصيل من قسم التقارير.',
  i_burn: 'مصروفات هذا الشهر تتجاوز المحصّل بمقدار {gap}.',
  i_concentration: 'العميل {name} يمثل {pct}% من فواتيرك. تنويع العملاء يقلل المخاطر.',
  i_slow: 'متوسط سداد العملاء {days} يوماً. جرّب شروط دفع أقصر أو دفعة مقدمة.',
  i_growth: 'التحصيل هذا الشهر أعلى بـ {pct}% من الشهر الماضي. استمر!',
  i_drop: 'التحصيل هذا الشهر أقل بـ {pct}% من الشهر الماضي.',
  i_category: 'فئة «{name}» تستهلك {pct}% من مصروفاتك.',
  i_forecast: 'المتوقع تحصيله الشهر القادم نحو {amount} إن استمر الاتجاه الحالي.',
  i_margin: 'هامش ربحك {pct}% وهو ممتاز.',
  i_unusual_expense: 'مصروف غير معتاد: {name} بمبلغ {amount} (حوالي {times} أضعاف المصروف المعتاد). راجع صحته.',
  i_unstable: 'إيراداتك غير مستقرة (تذبذب {pct}% حول المتوسط خلال 6 أشهر). فكّر في تنويع مصادر الدخل.',
  i_collection_drop: 'انخفضت نسبة التحصيل من {from}% إلى {to}% مقارنة بالأشهر الثلاثة السابقة. تابع العملاء المتأخرين.',
  i_receivables: 'الذمم غير المحصّلة {amount} ({pct}% من الفواتير). أولوية: تحصيل الفواتير القديمة.',
  i_inactive: '{count} عميل سبق أن سدّد ولم يتعامل منذ 90 يوماً أو أكثر (الأطول {days} يوماً). تواصل معهم.',
  i_unusual_change: 'تحصيل هذا الشهر أقل بنسبة {pct}% من متوسط الأشهر السابقة. هذا مؤشر وليس توقعاً مؤكداً.',
  i_steady: 'لا تنبيهات حالياً. أداؤك مستقر.'
};

const en = {
  lang_toggle: 'العربية', palette_hint: 'Quick search', palette_ph: 'Search customers, invoices, orders, or type a command…', palette_empty: 'No matching results',
  palette_nav: 'Navigate', palette_new: 'Create', palette_records: 'Records', palette_foot: '↑↓ navigate · Enter open · Esc close',
  new_customer: 'New customer', new_invoice: 'New invoice', new_order: 'New order', new_expense: 'New expense', new_service: 'New service',
  health_title: 'Business health', health_excellent: 'Excellent', health_good: 'Good', health_fair: 'Fair', health_attention: 'Needs attention',
  health_empty: 'Add invoices and expenses to see your business health score.', health_insufficient: 'There is not enough information for a reliable score yet. Add more financial records.',
  f_collection: 'Collection rate', f_overdue: 'Receivables health', f_margin: 'Profit margin', f_diversity: 'Customer diversity',
  insights_title: 'Smart insights', insights_sub: 'Calculated automatically from your records',
  chart_title: 'Cash flow', chart_sub: 'Last 6 months: collected vs expenses', collected: 'Collected', spent: 'Expenses', profit: 'Net',
  forecast_title: 'Next-month estimate', forecast_sub: 'Statistical estimate based on the latest 6 actual months', forecast_method: 'Indicative linear regression, not a guarantee', forecast_insufficient: 'Available monthly data is insufficient for a reliable estimate. Treat these figures as preliminary only.', forecast_confidence_high: 'Data quality: high', forecast_confidence_medium: 'Data quality: medium', forecast_confidence_low: 'Data quality: low', exp_collected: 'Expected collections', exp_expenses: 'Expected expenses',
  aging_title: 'Receivables aging', aging_sub: 'Unpaid balances by days overdue', a_current: 'Not due', a_d30: '1–30 days', a_d60: '31–60', a_d90: '61–90', a_d90p: '90+',
  top_title: 'Top customers', top_sub: 'By total invoiced', cat_title: 'Expense breakdown', cat_sub: 'By category',
  collect_title: 'Collect overdue', collect_sub: 'Nudge customers on WhatsApp in one tap', remind: 'WhatsApp reminder', no_phone: 'No phone', days_late: 'days late',
  kpi_margin: 'Profit margin', kpi_collect: 'Collection rate', kpi_days: 'Avg. days to pay', kpi_profit: 'Net profit', days: 'days', no_data: 'No data yet',
  wa_msg: 'Hello {name}, a friendly reminder about invoice {id}. Remaining balance: {amount}, due {due}. Thank you — {biz}',
  i_overdue: 'You have {count} overdue invoice(s) totalling {amount}. Start collecting from Reports.',
  i_burn: "This month's expenses exceed collections by {gap}.",
  i_concentration: '{name} accounts for {pct}% of your invoicing. Diversifying reduces risk.',
  i_slow: 'Customers take {days} days on average to pay. Consider shorter terms or a deposit.',
  i_growth: 'Collections are up {pct}% vs last month. Keep going!',
  i_drop: 'Collections are down {pct}% vs last month.',
  i_category: '"{name}" takes {pct}% of your spending.',
  i_forecast: 'Expected collections next month: about {amount} if the trend holds.',
  i_margin: 'Your profit margin is {pct}% — excellent.',
  i_unusual_expense: 'Unusual expense: {name} for {amount} (about {times}x your typical expense). Please verify it.',
  i_unstable: 'Revenue looks unstable ({pct}% variation around the 6-month average). Consider diversifying income.',
  i_collection_drop: 'Collection rate fell from {from}% to {to}% versus the previous three months. Follow up on late payers.',
  i_receivables: 'Outstanding receivables are {amount} ({pct}% of invoiced). Prioritise collecting the oldest invoices.',
  i_inactive: '{count} customer(s) who paid before have had no activity for 90+ days (longest {days} days). Consider reaching out.',
  i_unusual_change: 'This month\'s collections are {pct}% below the average of previous months. This is an indicator, not a certain forecast.',
  i_steady: 'No alerts right now. Performance looks steady.'
};

export const LangContext = createContext({ lang: 'en', t: s => s, dir: 'ltr' });
export const useI18n = () => useContext(LangContext);

export function makeTranslator(lang) {
  const table = lang === 'ar' ? ar : en;
  return (key, params) => {
    let text = table[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v));
    return text;
  };
}

export function insightText(item, t, money) {
  const p = { ...item };
  if ('amount' in p) p.amount = money(p.amount);
  if ('gap' in p) p.gap = money(p.gap);
  return t(`i_${item.id}`, p);
}

// Arabic-friendly normalisation for search (diacritics, alef/yaa/taa-marbuta variants).
export const normalizeSearch = value => String(value ?? '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
