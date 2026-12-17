import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
};

const encoder = new TextEncoder();
const VERSION = 1;
const ENVELOPE_TYPE = 'bms-managed-key-envelope';

function allowedOrigin(origin: string) {
  return (Deno.env.get('BMS_ALLOWED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean).includes(origin);
}

function jsonResponse(body: unknown, status: number, origin: string | null) {
  const allowed = (Deno.env.get('BMS_ALLOWED_ORIGINS') || '')
    .split(',').map(value => value.trim()).filter(Boolean);
  const corsOrigin = origin && allowed.includes(origin) ? origin : 'null';
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Access-Control-Allow-Origin': corsOrigin, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff' }
  });
}

function toBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64(value: string) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('Invalid key material.');
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function getKeyring() {
  const raw = Deno.env.get('BMS_KMS_KEYS_JSON');
  const activeVersion = Number(Deno.env.get('BMS_KMS_ACTIVE_KEY_VERSION') || '1');
  if (!raw || !Number.isSafeInteger(activeVersion) || activeVersion < 1) throw new Error('Server keyring is not configured.');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Server keyring format is invalid.');
  const encoded = parsed[String(activeVersion)];
  if (typeof encoded !== 'string') throw new Error('Active server key version is missing.');
  const bytes = fromBase64(encoded);
  if (bytes.byteLength !== 32) throw new Error('Server master key must be exactly 32 bytes.');
  return { activeVersion, keys: parsed };
}

async function importWrappingKey(encoded: string) {
  const bytes = fromBase64(encoded);
  if (bytes.byteLength !== 32) throw new Error('Invalid server master key.');
  try {
    return await crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } finally {
    bytes.fill(0);
  }
}

function aad(userId: string, keyVersion: number) {
  return encoder.encode(`BMS:MANAGED-KEY:${VERSION}:${keyVersion}:${userId}`);
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  if (request.method === 'OPTIONS') {
    if (!origin || !allowedOrigin(origin)) return jsonResponse({ ok: false, error: 'Origin not allowed.' }, 403, origin);
    return jsonResponse({ ok: true }, 200, origin);
  }
  if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, origin);

  const allowed = (Deno.env.get('BMS_ALLOWED_ORIGINS') || '')
    .split(',').map(value => value.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return jsonResponse({ ok: false, error: 'Origin not allowed.' }, 403, origin);

  try {
    if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
      return jsonResponse({ ok: false, error: 'Content-Type must be application/json.' }, 415, origin);
    }
    const authorization = request.headers.get('Authorization') || '';
    const match = /^Bearer\s+([A-Za-z0-9._~-]+)$/i.exec(authorization);
    const token = match?.[1];
    if (!token) return jsonResponse({ ok: false, error: 'Authentication required.' }, 401, origin);
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (contentLength > 16_384) return jsonResponse({ ok: false, error: 'Request is too large.' }, 413, origin);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !anonKey) throw new Error('Supabase function environment is incomplete.');
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData?.user?.id) return jsonResponse({ ok: false, error: 'Invalid or expired session.' }, 401, origin);
    const userId = authData.user.id;

    let body: any;
    try {
      const rawBody = await request.text();
      if (rawBody.length > 16_384) return jsonResponse({ ok: false, error: 'Request is too large.' }, 413, origin);
      body = JSON.parse(rawBody);
    } catch { return jsonResponse({ ok: false, error: 'Malformed JSON request.' }, 400, origin); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') {
      return jsonResponse({ ok: false, error: 'Invalid request body.' }, 400, origin);
    }
    const action = body.action;
    if (action === 'create' && Object.keys(body).some(key => key !== 'action')) return jsonResponse({ ok: false, error: 'Invalid create request.' }, 400, origin);
    if (action === 'unlock' && (Object.keys(body).some(key => !['action', 'keyEnvelope'].includes(key)))) return jsonResponse({ ok: false, error: 'Invalid unlock request.' }, 400, origin);
    if (action !== 'create' && action !== 'unlock') return jsonResponse({ ok: false, error: 'Unsupported action.' }, 400, origin);

    // Shared atomic database counter: fail closed if the distributed limiter is unavailable.
    const actionLimit = action === 'create' ? 10 : 30;
    const { data: allowedByRateLimit, error: rateLimitError } = await authClient.rpc('bms_consume_rate_limit', {
      p_user_id: userId, p_action: action, p_window_seconds: 60, p_limit: actionLimit
    });
    if (rateLimitError || typeof allowedByRateLimit !== 'boolean') {
      console.error('BMS vault rate limiter unavailable.');
      return jsonResponse({ ok: false, error: 'Secure service temporarily unavailable.' }, 503, origin);
    }
    if (!allowedByRateLimit) return jsonResponse({ ok: false, error: 'Too many requests. Try again shortly.' }, 429, origin);

    const keyring = getKeyring();

    if (action === 'create') {
      const rawDataKey = crypto.getRandomValues(new Uint8Array(32));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      try {
        const wrappingKey = await importWrappingKey(keyring.keys[String(keyring.activeVersion)]);
        const wrapped = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData: aad(userId, keyring.activeVersion), tagLength: 128 },
          wrappingKey,
          rawDataKey
        );
        return jsonResponse({
          ok: true,
          dataKey: toBase64Url(rawDataKey),
          keyEnvelope: {
            type: ENVELOPE_TYPE,
            version: VERSION,
            algorithm: 'AES-256-GCM',
            keyVersion: keyring.activeVersion,
            iv: btoa(String.fromCharCode(...iv)),
            wrappedKey: btoa(String.fromCharCode(...new Uint8Array(wrapped)))
          }
        }, 200, origin);
      } finally {
        rawDataKey.fill(0);
      }
    }

    if (action === 'unlock') {
      const envelope = body?.keyEnvelope;
      if (!envelope || envelope.type !== ENVELOPE_TYPE || envelope.version !== VERSION ||
          envelope.algorithm !== 'AES-256-GCM' || !Number.isSafeInteger(envelope.keyVersion) || envelope.keyVersion < 1 ||
          typeof envelope.iv !== 'string' || envelope.iv.length > 64 ||
          typeof envelope.wrappedKey !== 'string' || envelope.wrappedKey.length > 256) {
        return jsonResponse({ ok: false, error: 'Invalid key envelope.' }, 400, origin);
      }
      const encodedMaster = keyring.keys[String(envelope.keyVersion)];
      if (typeof encodedMaster !== 'string') return jsonResponse({ ok: false, error: 'This workspace uses an unavailable server key version.' }, 409, origin);
      const iv = fromBase64(envelope.iv);
      const wrapped = fromBase64(envelope.wrappedKey);
      if (iv.byteLength !== 12 || wrapped.byteLength !== 48) return jsonResponse({ ok: false, error: 'Invalid key envelope size.' }, 400, origin);
      const wrappingKey = await importWrappingKey(encodedMaster);
      const rawDataKey = new Uint8Array(await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: aad(userId, envelope.keyVersion), tagLength: 128 },
        wrappingKey,
        wrapped
      ));
      if (rawDataKey.byteLength !== 32) {
        rawDataKey.fill(0);
        return jsonResponse({ ok: false, error: 'Invalid data key.' }, 400, origin);
      }
      try {
        return jsonResponse({ ok: true, dataKey: toBase64Url(rawDataKey) }, 200, origin);
      } finally {
        rawDataKey.fill(0);
      }
    }

    return jsonResponse({ ok: false, error: 'Unsupported action.' }, 400, origin);
  } catch (error) {
    // Never log request bodies, credentials, key material, or raw crypto errors.
    console.error('smart-handler secure operation failed.');
    return jsonResponse({ ok: false, error: 'Secure key operation failed. Check server configuration.' }, 500, origin);
  }
});
