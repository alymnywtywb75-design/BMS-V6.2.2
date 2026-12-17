import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

let validUrl = false;
try {
  const parsed = new URL(url || '');
  validUrl = (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) && Boolean(parsed.hostname);
} catch {
  validUrl = false;
}

export const supabaseConfigured = Boolean(validUrl && key && !key.includes('YOUR_'));
export const supabase = supabaseConfigured ? createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce'
  },
}) : null;

export const EMPTY_WORKSPACE = {
  customers: [],
  orders: [],
  services: [],
  invoices: [],
  expenses: [],
  settings: {
    business: '', owner: '', email: '', phone: '', address: '',
    currency: 'USD', tax: 0, invoicePrefix: 'INV',
    paymentTerms: 'Due on receipt', notes: ''
  }
};
