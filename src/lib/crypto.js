const VERSION = 1;
const MAX_WORKSPACE_BYTES = 10 * 1024 * 1024;
const ITERATIONS = 600000;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function cryptoAPI() {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
    throw new Error('Web Crypto API is unavailable.');
  }
  return globalThis.crypto;
}

function randomBytes(length) {
  return cryptoAPI().getRandomValues(new Uint8Array(length));
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error('Invalid encoded data.');
  }
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  if (toBase64(bytes) !== value) throw new Error('Invalid encoded data.');
  return bytes;
}

function aad(label, userId) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new Error('A valid account ID is required.');
  }
  return encoder.encode(`BMS:${VERSION}:${label}:${userId}`);
}

async function deriveWrappingKey(recoveryKey, salt, iterations) {
  if (typeof recoveryKey !== 'string' || recoveryKey.length < 40) {
    throw new Error('Invalid recovery key.');
  }

  const material = await cryptoAPI().subtle.importKey(
    'raw',
    encoder.encode(recoveryKey),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return cryptoAPI().subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function validateKeyEnvelope(envelope) {
  if (
    !envelope ||
    envelope.type !== 'bms-key-envelope' ||
    envelope.version !== VERSION ||
    envelope.kdf !== 'PBKDF2-SHA256' ||
    envelope.algorithm !== 'AES-256-GCM' ||
    !Number.isInteger(envelope.iterations) ||
    envelope.iterations < 100000 ||
    envelope.iterations > 2000000
  ) {
    throw new Error('Unsupported or invalid key envelope.');
  }

  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  const wrappedKey = fromBase64(envelope.wrappedKey);
  if (salt.byteLength !== 16 || iv.byteLength !== 12 || wrappedKey.byteLength !== 48) {
    throw new Error('Invalid key envelope parameters.');
  }
}

function validateWorkspace(workspace) {
  if (
    !workspace ||
    typeof workspace !== 'object' ||
    Array.isArray(workspace)
  ) {
    throw new Error('Invalid workspace structure.');
  }

  const arrayFields = [
    'customers', 'orders', 'services',
    'invoices', 'expenses'
  ];

  for (const field of arrayFields) {
    if (!Array.isArray(workspace[field])) {
      throw new Error(`Invalid workspace field: ${field}`);
    }
  }

  if (
    !workspace.settings ||
    typeof workspace.settings !== 'object' ||
    Array.isArray(workspace.settings)
  ) {
    throw new Error('Invalid workspace settings.');
  }

  const serialized = JSON.stringify(workspace);

  if (typeof serialized !== 'string') {
    throw new Error('Workspace cannot be serialized.');
  }

  const size = encoder.encode(serialized).byteLength;

  if (size > MAX_WORKSPACE_BYTES) {
    throw new Error('Workspace exceeds the 10 MB encryption limit.');
  }

  return serialized;
}

export async function createVault(userId) {
  const rawDataKey = randomBytes(32);
  try {
    const recoveryKey = toBase64(randomBytes(32))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');

    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const wrappingKey = await deriveWrappingKey(recoveryKey, salt, ITERATIONS);
    const wrappedKey = await cryptoAPI().subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad('key', userId),
        tagLength: 128
      },
      wrappingKey,
      rawDataKey
    );

    const dataKey = await cryptoAPI().subtle.importKey(
      'raw',
      rawDataKey,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );

    return {
      recoveryKey,
      dataKey,
      keyEnvelope: {
        type: 'bms-key-envelope',
        version: VERSION,
        algorithm: 'AES-256-GCM',
        kdf: 'PBKDF2-SHA256',
        iterations: ITERATIONS,
        salt: toBase64(salt),
        iv: toBase64(iv),
        wrappedKey: toBase64(new Uint8Array(wrappedKey))
      }
    };
  } finally {
    rawDataKey.fill(0);
  }
}

export async function unlockVault(userId, recoveryKey, envelope) {
  validateKeyEnvelope(envelope);

  const wrappingKey = await deriveWrappingKey(
    recoveryKey,
    fromBase64(envelope.salt),
    envelope.iterations
  );

  const rawDataKey = await cryptoAPI().subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: fromBase64(envelope.iv),
      additionalData: aad('key', userId),
      tagLength: 128
    },
    wrappingKey,
    fromBase64(envelope.wrappedKey)
  );

  if (rawDataKey.byteLength !== 32) {
    throw new Error('Invalid data encryption key.');
  }

  try {
    return await cryptoAPI().subtle.importKey(
      'raw',
      rawDataKey,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    new Uint8Array(rawDataKey).fill(0);
  }
}

export async function encryptWorkspace(userId, workspace, dataKey) {
  const serialized = validateWorkspace(workspace);
  const plaintext = encoder.encode(serialized);
  const iv = randomBytes(12);

  try {
    const ciphertext = await cryptoAPI().subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad('workspace', userId),
        tagLength: 128
      },
      dataKey,
      plaintext
    );

    return {
      type: 'bms-encrypted-workspace',
      version: VERSION,
      algorithm: 'AES-256-GCM',
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext))
    };
  } finally {
    plaintext.fill(0);
  }
}

export async function decryptWorkspace(userId, envelope, dataKey) {
  if (
    !envelope ||
    envelope.type !== 'bms-encrypted-workspace' ||
    envelope.version !== VERSION ||
    envelope.algorithm !== 'AES-256-GCM'
  ) {
    throw new Error('Unsupported or invalid encrypted workspace.');
  }

  const iv = fromBase64(envelope.iv);
  const ciphertext = fromBase64(envelope.ciphertext);

  if (iv.byteLength !== 12) {
    throw new Error('Invalid workspace encryption IV.');
  }

  if (
    ciphertext.byteLength < 16 ||
    ciphertext.byteLength > MAX_WORKSPACE_BYTES + 16
  ) {
    throw new Error('Invalid encrypted workspace size.');
  }

  const plaintext = new Uint8Array(
    await cryptoAPI().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad('workspace', userId),
        tagLength: 128
      },
      dataKey,
      ciphertext
    )
  );

  try {
    const workspace = JSON.parse(decoder.decode(plaintext));
    validateWorkspace(workspace);
    return workspace;
  } finally {
    plaintext.fill(0);
  }
}
