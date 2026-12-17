
import { supabase } from './supabase';

function decodeBase64Url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('The secure key service returned an invalid key.');
  }

  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);

  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function invokeVault(action, keyEnvelope) {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !sessionData?.session) {
    throw new Error('An authenticated session is required.');
  }

  const { data: userData, error: userError } =
    await supabase.auth.getUser();

  if (userError || !userData?.user) {
    throw new Error('User authentication could not be verified.');
  }

  const body = keyEnvelope ? { action, keyEnvelope } : { action };

  const { data, error } = await supabase.functions.invoke(
    'smart-handler',
    { body }
  );

  if (error) {
    const detail = error.context?.json?.error || error.message;
    throw new Error(`Secure key service unavailable: ${detail}`);
  }

  if (!data || data.ok !== true || typeof data.dataKey !== 'string') {
    throw new Error(
      data?.error || 'Secure key service returned an invalid response.'
    );
  }

  const raw = decodeBase64Url(data.dataKey);

  try {
    if (raw.byteLength !== 32) {
      throw new Error('Secure key service returned an invalid key length.');
    }

    const key = await crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );

    return { key, keyEnvelope: data.keyEnvelope || keyEnvelope };
  } finally {
    raw.fill(0);
  }
}

export async function createManagedVault() {
  return invokeVault('create');
}

export async function unlockManagedVault(keyEnvelope) {
  if (!keyEnvelope || keyEnvelope.type !== 'bms-managed-key-envelope') {
    throw new Error('Unsupported managed key envelope.');
  }

  return invokeVault('unlock', keyEnvelope);
}

