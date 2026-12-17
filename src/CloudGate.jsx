import React, { cloneElement, useCallback, useEffect, useRef, useState } from 'react';
import { supabase, supabaseConfigured, EMPTY_WORKSPACE } from './lib/supabase';
const AdminPanel = React.lazy(() => import('./AdminPanel'));
import {
  createVault,
  unlockVault,
  encryptWorkspace,
  decryptWorkspace
} from './lib/crypto';
import { createManagedVault, unlockManagedVault } from './lib/managedVault';

const RECORD_TYPE = 'bms-encrypted-record';
const RECORD_VERSION = 1;

function normalizeWorkspace(workspace) {
  const source = workspace && typeof workspace === 'object' && !Array.isArray(workspace) ? workspace : {};
  return {
    customers: Array.isArray(source.customers) ? source.customers : [],
    orders: Array.isArray(source.orders) ? source.orders : [],
    services: Array.isArray(source.services) ? source.services : [],
    invoices: Array.isArray(source.invoices) ? source.invoices : [],
    expenses: Array.isArray(source.expenses) ? source.expenses : [],
    settings: source.settings && typeof source.settings === 'object' && !Array.isArray(source.settings)
      ? { ...EMPTY_WORKSPACE.settings, ...source.settings }
      : { ...EMPTY_WORKSPACE.settings }
  };
}


function isEncryptedRecord(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    value.type === RECORD_TYPE &&
    value.version === RECORD_VERSION &&
    ['bms-key-envelope', 'bms-managed-key-envelope'].includes(value.keyEnvelope?.type) &&
    value.payload?.type === 'bms-encrypted-workspace'
  );
}

function makeRecord(keyEnvelope, payload) {
  return {
    type: RECORD_TYPE,
    version: RECORD_VERSION,
    keyEnvelope,
    payload
  };
}

export default function CloudGate({ children }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [access, setAccess] = useState(null);
  const [accessUserId, setAccessUserId] = useState(null);
  const [accessError, setAccessError] = useState('');

  const syncState = useRef({ userId: null, updatedAt: null });
  const sessionUserId = useRef(null);
  const dataKeyRef = useRef(null);
  const workspaceRef = useRef(null);
  const pendingDataKeyRef = useRef(null);
  const expectedUpdatedAtRef = useRef(null);
  const rowExistsRef = useRef(false);
  const workspaceRevisionRef = useRef(0);
  const syncedRevisionRef = useRef(0);
  const [workspace, setWorkspace] = useState(null);
  const [vaultMode, setVaultMode] = useState('checking');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState('');
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [vaultActionBusy, setVaultActionBusy] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [vaultNotice, setVaultNotice] = useState('');
  const [vaultRecord, setVaultRecord] = useState(null);

  const [vaultUserId, setVaultUserId] = useState(null);

  const clearVault = useCallback(() => {
    dataKeyRef.current = null;
    pendingDataKeyRef.current = null;
    workspaceRef.current = null;
    expectedUpdatedAtRef.current = null;
    rowExistsRef.current = false;
    workspaceRevisionRef.current = 0;
    syncedRevisionRef.current = 0;
    syncState.current = { userId: null, updatedAt: null };
    setWorkspace(null);
    setLoadedUserId(null);
    setVaultMode('checking');
    setRecoveryKeyInput('');
    setPendingRecoveryKey('');
    setRecoveryConfirmed(false);
    setVaultRecord(null);
    setVaultUserId(null);
    setVaultError('');
    setVaultNotice('');
    setVaultActionBusy(false);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) {
      setReady(true);
      return undefined;
    }
    let active = true;
    let authEventVersion = 0;
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      authEventVersion += 1;
      setReady(true);
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setMode('update-password');
        setPassword('');
        setMessage('Choose a new password for your account.');
      }
      const nextUserId = nextSession?.user?.id || null;
      if (sessionUserId.current !== nextUserId) {
        clearVault();
        sessionUserId.current = nextUserId;
      }
      setSession(nextSession);
      if (event !== 'PASSWORD_RECOVERY') setMessage('');
    });

    const restoreVersion = authEventVersion;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || authEventVersion !== restoreVersion) return;
      if (error) setMessage(`Could not restore your session: ${error.message}`);
      const restoredSession = data?.session ?? null;
      const restoredUserId = restoredSession?.user?.id || null;
      if (sessionUserId.current !== restoredUserId) clearVault();
      sessionUserId.current = restoredUserId;
      setSession(restoredSession);
      setReady(true);
    }).catch(error => {
      if (!active || authEventVersion !== restoreVersion) return;
      setMessage(`Could not restore your session: ${error?.message || 'Unknown error'}`);
      setReady(true);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [clearVault]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      clearVault();
      return undefined;
    }

    if (accessUserId !== userId || !(access?.allowed || access?.is_admin)) {
      clearVault();
      return undefined;
    }

    let active = true;
    clearVault();
    setMessage('Checking your encrypted cloud workspace…');

    const activate = (key, loadedWorkspace, record, updatedAt) => {
      if (!active || sessionUserId.current !== userId) return;
      const normalized = normalizeWorkspace(loadedWorkspace);
      dataKeyRef.current = key;
      workspaceRef.current = normalized;
      expectedUpdatedAtRef.current = updatedAt;
      rowExistsRef.current = true;
      syncState.current = { userId, updatedAt };
      workspaceRevisionRef.current = 0;
      syncedRevisionRef.current = 0;
      setWorkspace(normalized);
      setVaultRecord(record);
      setVaultUserId(userId);
      setLoadedUserId(userId);
      setVaultMode('unlocked');
      setVaultError('');
      setVaultNotice('Your workspace is protected automatically. Encryption keys are managed by the secure server service.');
      setMessage('Encrypted workspace unlocked automatically.');
    };

    const createAndSaveManagedVault = async existingRow => {
      setVaultMode('creating');
      setVaultNotice('Creating your encrypted workspace automatically…');
      const created = await createManagedVault();
      if (!active || sessionUserId.current !== userId) throw new Error('Account changed during secure setup.');
      const emptyWorkspace = normalizeWorkspace(EMPTY_WORKSPACE);
      const payload = await encryptWorkspace(userId, emptyWorkspace, created.key);
      const record = makeRecord(created.keyEnvelope, payload);
      let writeResult;
      if (existingRow) {
        if (!existingRow.updated_at) throw new Error('Existing workspace has no concurrency timestamp; safe replacement was stopped.');
        writeResult = await supabase.from('business_workspace_data')
          .update({ workspace: record })
          .eq('user_id', userId)
          .eq('updated_at', existingRow.updated_at)
          .select('updated_at')
          .maybeSingle();
        if (!writeResult.error && !writeResult.data?.updated_at) {
          throw new Error('Workspace changed in another session. No data was overwritten.');
        }
      } else {
        writeResult = await supabase.from('business_workspace_data')
          .insert({ user_id: userId, workspace: record })
          .select('updated_at')
          .maybeSingle();
      }
      if (writeResult.error?.code === '23505' && !existingRow) {
        // React StrictMode or another tab may have initialized this account first.
        // Re-read the winner instead of generating a second competing vault.
        const { data: concurrent, error: concurrentError } = await supabase
          .from('business_workspace_data')
          .select('workspace, updated_at')
          .eq('user_id', userId)
          .maybeSingle();
        if (concurrentError || !concurrent?.updated_at ||
            concurrent.workspace?.keyEnvelope?.type !== 'bms-managed-key-envelope') {
          throw new Error(`Concurrent vault initialization failed: ${concurrentError?.message || writeResult.error.message}`);
        }
        const winnerKey = await unlockManagedVault(concurrent.workspace.keyEnvelope);
        const winnerWorkspace = await decryptWorkspace(userId, concurrent.workspace.payload, winnerKey.key);
        activate(winnerKey.key, winnerWorkspace, concurrent.workspace, concurrent.updated_at);
        return;
      }
      if (writeResult.error) throw new Error(`Could not save encrypted workspace: ${writeResult.error.message}`);
      const { data: verified, error: verifyError } = await supabase
        .from('business_workspace_data')
        .select('workspace, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (verifyError || !verified?.updated_at || !isEncryptedRecord(verified.workspace) ||
          verified.workspace.keyEnvelope?.type !== 'bms-managed-key-envelope') {
        throw new Error(`Encrypted workspace verification failed: ${verifyError?.message || 'Invalid stored record'}`);
      }
      const verifiedKey = await unlockManagedVault(verified.workspace.keyEnvelope);
      const loaded = await decryptWorkspace(userId, verified.workspace.payload, verifiedKey.key);
      activate(verifiedKey.key, loaded, verified.workspace, verified.updated_at);
    };

    (async () => {
      const { data, error } = await supabase
        .from('business_workspace_data')
        .select('workspace, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (!active) return;
      if (error) throw new Error(`Could not load cloud data: ${error.message}`);

      rowExistsRef.current = Boolean(data);
      expectedUpdatedAtRef.current = data?.updated_at || null;
      syncState.current = { userId, updatedAt: data?.updated_at || null };
      setVaultUserId(userId);

      if (!data) {
        await createAndSaveManagedVault(null);
        return;
      }

      if (isEncryptedRecord(data.workspace)) {
        setVaultRecord(data.workspace);
        if (data.workspace.keyEnvelope.type === 'bms-managed-key-envelope') {
          setVaultMode('unlocking');
          setVaultNotice('Unlocking your encrypted workspace automatically…');
          const opened = await unlockManagedVault(data.workspace.keyEnvelope);
          const loaded = await decryptWorkspace(userId, data.workspace.payload, opened.key);
          const { data: latest, error: latestError } = await supabase
            .from('business_workspace_data')
            .select('workspace, updated_at')
            .eq('user_id', userId)
            .maybeSingle();
          if (latestError || !latest?.updated_at ||
              JSON.stringify(latest.workspace) !== JSON.stringify(data.workspace)) {
            throw new Error('Cloud workspace changed during automatic unlock. Reload and retry.');
          }
          activate(opened.key, loaded, latest.workspace, latest.updated_at);
          return;
        }
        // Preserve recovery-key vaults until an explicit, verified migration flow exists.
        // Replacing this row with an empty managed vault would destroy the user's data.
        setVaultMode('blocked');
        setVaultError('This workspace uses the previous Recovery Key system. Your cloud data has been preserved. Do not create a new vault; contact support for a safe migration.');
        setMessage('Legacy encrypted workspace detected. No data was changed.');
        return;
      }

      if (data.workspace?.type === RECORD_TYPE) {
        setVaultMode('blocked');
        setVaultError('The encrypted cloud record is malformed or uses an unsupported version. It was not overwritten.');
        setMessage('Encrypted workspace requires administrator review.');
        return;
      }

      // A plaintext/legacy workspace may contain the customer's only copy of their
      // business records. Never replace it automatically with an empty workspace.
      setVaultMode('blocked');
      setVaultError('Existing unencrypted or legacy workspace data was detected. It has NOT been overwritten. A verified backup and explicit migration are required before enabling AUTO VAULT.');
      setMessage('Legacy workspace detected. No data was changed.');
    })().catch(error => {
      if (active) {
        setVaultMode('error');
        setVaultError(error?.message || 'Workspace loading failed.');
        setMessage('Could not prepare your private workspace.');
      }
    });

    return () => { active = false; };
  }, [session?.user?.id, accessUserId, access?.allowed, access?.is_admin, clearVault]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setAccess(null);
      setAccessUserId(null);
      setAccessError('');
      return undefined;
    }

    let active = true;
    let checking = false;
    const verifyAccess = async () => {
      if (!active || checking) return;
      checking = true;
      try {
        const { data, error } = await supabase.rpc('bms_get_my_access');
        if (!active) return;
        if (error) {
          setAccessError(error.message);
          setAccess(null);
          setAccessUserId(null);
        } else {
          setAccess(data);
          setAccessUserId(userId);
          setAccessError('');
        }
      } catch (error) {
        if (active) {
          setAccessError(error?.message || 'Could not verify subscription');
          setAccess(null);
          setAccessUserId(null);
        }
      } finally {
        checking = false;
      }
    };

    verifyAccess();
    const timer = window.setInterval(verifyAccess, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') verifyAccess();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', verifyAccess);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', verifyAccess);
    };
  }, [session?.user?.id]);

  const finishUnlock = useCallback((userId, dataKey, loadedWorkspace, record, updatedAt) => {
    if (sessionUserId.current !== userId) throw new Error('Account changed during unlock. Please sign in again.');
    const normalized = normalizeWorkspace(loadedWorkspace);
    dataKeyRef.current = dataKey;
    workspaceRef.current = normalized;
    setWorkspace(normalized);
    setVaultRecord(record);
    setVaultUserId(userId);
    syncState.current = { userId, updatedAt: updatedAt || null };
    workspaceRevisionRef.current = 0;
    syncedRevisionRef.current = 0;
    setLoadedUserId(userId);
    setVaultMode('unlocked');
    setRecoveryKeyInput('');
    setPendingRecoveryKey('');
    setRecoveryConfirmed(false);
    setVaultError('');
    setVaultNotice('Your workspace is unlocked. Changes are encrypted on this device before cloud sync.');
    setMessage('Encrypted workspace unlocked.');
  }, []);

  const createNewVault = async () => {
    const userId = session?.user?.id;
    if (!userId || vaultUserId !== userId) return;
    setVaultActionBusy(true);
    setVaultError('');
    try {
      const created = await createVault(userId);
      if (sessionUserId.current !== userId) {
        throw new Error('Account changed while creating the vault. Please start again.');
      }
      const emptyWorkspace = normalizeWorkspace(EMPTY_WORKSPACE);
      const payload = await encryptWorkspace(userId, emptyWorkspace, created.dataKey);
      if (sessionUserId.current !== userId) {
        throw new Error('Account changed while preparing the encrypted workspace. Please start again.');
      }
      const record = makeRecord(created.keyEnvelope, payload);
      pendingDataKeyRef.current = created.dataKey;
      setVaultRecord(record);
      setPendingRecoveryKey(created.recoveryKey);
      setRecoveryConfirmed(false);
      setVaultMode('confirm');
      setVaultNotice('Save this recovery key somewhere private. It is shown only once. Losing it means losing access to your encrypted data if no device remains unlocked.');
    } catch (error) {
      pendingDataKeyRef.current = null;
      setVaultError(error?.message || 'Could not create the encrypted vault.');
    } finally {
      setVaultActionBusy(false);
    }
  };

  const persistNewVault = async () => {
    const userId = session?.user?.id;
    if (
      !userId ||
      vaultUserId !== userId ||
      !recoveryConfirmed ||
      !pendingRecoveryKey ||
      !vaultRecord ||
      !pendingDataKeyRef.current
    ) return;

    setVaultActionBusy(true);
    setVaultError('');
    try {
      if (sessionUserId.current !== userId) {
        throw new Error('Account changed before the encrypted vault could be saved. Please sign in again.');
      }
      const record = vaultRecord;
      let writeError = null;

      if (rowExistsRef.current) {
        const expected = expectedUpdatedAtRef.current;
        if (!expected) throw new Error('The existing row cannot be safely replaced because its update timestamp is missing.');
        const result = await supabase
          .from('business_workspace_data')
          .update({ workspace: record })
          .eq('user_id', userId)
          .eq('updated_at', expected)
          .select('updated_at')
          .maybeSingle();
        writeError = result.error;
        if (!writeError && !result.data?.updated_at) {
          throw new Error('The workspace changed in another session. Nothing was overwritten; reload and review the current cloud record.');
        }
      } else {
        const result = await supabase
          .from('business_workspace_data')
          .insert({ user_id: userId, workspace: record })
          .select('updated_at')
          .maybeSingle();
        writeError = result.error;
        if (writeError?.code === '23505') {
          throw new Error('A workspace was created in another session. Reload the page and unlock that workspace instead.');
        }
      }
      if (writeError) throw new Error(`Could not save encrypted workspace: ${writeError.message}`);

      const { data: verified, error: readError } = await supabase
        .from('business_workspace_data')
        .select('workspace, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (readError || !verified?.updated_at || !isEncryptedRecord(verified.workspace)) {
        throw new Error(`Encrypted workspace read-back verification failed: ${readError?.message || 'Invalid stored record'}`);
      }

      const verifyKey = await unlockVault(userId, pendingRecoveryKey, verified.workspace.keyEnvelope);
      const verifiedWorkspace = await decryptWorkspace(userId, verified.workspace.payload, verifyKey);
      if (sessionUserId.current !== userId) throw new Error('Account changed during setup. Please sign in again.');

      finishUnlock(userId, verifyKey, verifiedWorkspace, verified.workspace, verified.updated_at);
      pendingDataKeyRef.current = null;
    } catch (error) {
      setVaultError(error?.message || 'Could not initialize encrypted workspace.');
    } finally {
      setVaultActionBusy(false);
    }
  };

  const unlockExistingVault = async event => {
    event?.preventDefault?.();
    const userId = session?.user?.id;
    if (!userId || vaultUserId !== userId || !isEncryptedRecord(vaultRecord)) return;
    setVaultActionBusy(true);
    setVaultError('');
    try {
      const key = await unlockVault(userId, recoveryKeyInput, vaultRecord.keyEnvelope);
      const loaded = await decryptWorkspace(userId, vaultRecord.payload, key);
      const { data, error } = await supabase
        .from('business_workspace_data')
        .select('workspace, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (error || !data?.updated_at || !isEncryptedRecord(data.workspace)) {
        throw new Error(`Could not verify the current encrypted workspace: ${error?.message || 'Record missing or changed'}`);
      }
      if (
        JSON.stringify(data.workspace.keyEnvelope) !== JSON.stringify(vaultRecord.keyEnvelope) ||
        JSON.stringify(data.workspace.payload) !== JSON.stringify(vaultRecord.payload)
      ) {
        throw new Error('The cloud workspace changed while unlocking. Reload the page and try again.');
      }
      finishUnlock(userId, key, loaded, data.workspace, data.updated_at);
    } catch (error) {
      setVaultError('Could not unlock the workspace. Check the recovery key and try again.');
    } finally {
      setVaultActionBusy(false);
    }
  };

  const onWorkspaceChange = useCallback(nextWorkspace => {
    if (!nextWorkspace || !dataKeyRef.current) return;
    const normalized = normalizeWorkspace(nextWorkspace);
    workspaceRef.current = normalized;
    workspaceRevisionRef.current += 1;
    setWorkspace(normalized);
    window.dispatchEvent(new CustomEvent('bms-workspace-updated', {
      detail: { userId: sessionUserId.current }
    }));
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    if (
      !userId ||
      loadedUserId !== userId ||
      vaultUserId !== userId ||
      vaultMode !== 'unlocked' ||
      !dataKeyRef.current ||
      !vaultRecord?.keyEnvelope
    ) return undefined;

    let timer;
    let active = true;
    let syncing = false;
    let queued = false;
    let conflicted = false;
    let retryAttempt = 0;
    const scheduleRetry = () => {
      if (!active || conflicted || !navigator.onLine) return;
      const delay = Math.min(30_000, 1_000 * (2 ** Math.min(retryAttempt, 5)));
      retryAttempt += 1;
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, delay);
    };

    const sync = async () => {
      if (!active || conflicted || !dataKeyRef.current || !workspaceRef.current) return;
      if (syncing) { queued = true; return; }
      syncing = true;
      const revisionAtStart = workspaceRevisionRef.current;
      try {
        const { data: authData, error: authError } = await supabase.auth.getSession();
        if (!active || authError || authData?.session?.user?.id !== userId) return;
        const expectedUpdatedAt = syncState.current.userId === userId ? syncState.current.updatedAt : null;
        if (!expectedUpdatedAt) {
          conflicted = true;
          setMessage('Sync paused: the cloud version could not be verified. Your changes remain only in this unlocked session.');
          return;
        }

        const encryptedPayload = await encryptWorkspace(userId, workspaceRef.current, dataKeyRef.current);
        if (!active || sessionUserId.current !== userId) return;
        const encryptedRecord = makeRecord(vaultRecord.keyEnvelope, encryptedPayload);
        const { data, error } = await supabase
          .from('business_workspace_data')
          .update({ workspace: encryptedRecord })
          .eq('user_id', userId)
          .eq('updated_at', expectedUpdatedAt)
          .select('updated_at')
          .maybeSingle();

        if (!active) return;
        if (error) {
          setMessage(`Encrypted cloud sync error: ${error.message}`);
          scheduleRetry();
        } else if (!data?.updated_at) {
          conflicted = true;
          setMessage('Sync conflict: the cloud workspace changed elsewhere. Automatic sync is paused to prevent overwriting data.');
        } else {
          retryAttempt = 0;
          syncState.current = { userId, updatedAt: data.updated_at };
          syncedRevisionRef.current = revisionAtStart;
          setMessage('Encrypted changes synced.');
        }
      } catch (error) {
        if (active) {
          setMessage(`Encrypted cloud sync error: ${error?.message || 'Unknown error'}`);
          scheduleRetry();
        }
      } finally {
        syncing = false;
        if (queued && active && !conflicted) {
          queued = false;
          timer = window.setTimeout(sync, 400);
        }
      }
    };

    if (workspaceRevisionRef.current > syncedRevisionRef.current) {
      timer = window.setTimeout(sync, 900);
    }
    const onChanged = event => {
      if (event?.detail?.userId && event.detail.userId !== userId) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 850);
    };
    const onOnline = () => {
      if (workspaceRevisionRef.current > syncedRevisionRef.current) {
        window.clearTimeout(timer);
        timer = window.setTimeout(sync, 250);
      }
    };
    window.addEventListener('bms-workspace-updated', onChanged);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('bms-workspace-updated', onChanged);
      window.removeEventListener('online', onOnline);
    };
  }, [session?.user?.id, loadedUserId, accessUserId, access?.allowed, access?.is_admin, vaultUserId, vaultMode, vaultRecord]);

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'update-password') {
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setPassword('');
        setRecoveryMode(false);
        setMode('signin');
        setMessage('Password updated successfully. Your encrypted workspace remains unchanged.');
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        setMessage(data?.session
          ? 'Account created successfully. Your private workspace is being prepared.'
          : 'Account created. Check your email to confirm the address, then sign in.');
        setMode('signin');
        setPassword('');
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
        setMessage('If an account exists for that address, a password reset email has been sent.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error?.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const copyRecoveryKey = async () => {
    try {
      await navigator.clipboard.writeText(pendingRecoveryKey);
      setVaultNotice('Recovery key copied. Store it somewhere private before continuing.');
    } catch {
      setVaultError('Automatic copy is unavailable. Select the full key and copy it manually.');
    }
  };

  if (!ready) return <div className="cloud-screen"><p>Starting secure sign-in…</p></div>;

  if (!supabaseConfigured) return <div className="cloud-screen"><div className="cloud-card">
    <div className="cloud-brand">BUSINESS<span>.</span></div><h1>Cloud setup required</h1>
    <p>Add your Supabase project URL and public anon key to <code>.env.local</code>, then restart the app.</p>
  </div></div>;

  if (recoveryMode) return <div className="cloud-screen"><form className="cloud-card" onSubmit={submit}>
    <div className="cloud-brand">BUSINESS<span>.</span></div>
    <p className="cloud-kicker">ACCOUNT SECURITY</p><h1>Choose a new password</h1>
    <p className="cloud-sub">Use at least 8 characters. Your encrypted workspace will remain unchanged.</p>
    <label>New password<input type="password" required minLength="8" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
    <button className="cloud-submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
    {message && <p className="cloud-message" role="status">{message}</p>}
  </form></div>;

  if (!session) return <div className="cloud-screen"><form className="cloud-card" onSubmit={submit}>
    <div className="cloud-brand">BUSINESS<span>.</span></div>
    <p className="cloud-kicker">MANAGEMENT SUITE · CLOUD</p>
    <h1>{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h1>
    <p className="cloud-sub">Your business records stay in your own encrypted workspace.</p>
    <label>Email address<input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
    {mode !== 'reset' && <label>Password<input type="password" required minLength="8" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} /></label>}
    <button className="cloud-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
    <div className="cloud-links">{mode !== 'signin' && <button type="button" onClick={() => { setMode('signin'); setMessage(''); }}>{'Back to sign in'}</button>}{mode === 'signin' && <><button type="button" onClick={() => { setMode('signup'); setMessage(''); }}>Create account</button><button type="button" onClick={() => { setMode('reset'); setMessage(''); }}>Forgot password?</button></>}</div>
    {message && <p className="cloud-message" role="status">{message}</p>}
  </form></div>;


  const controlRoute = window.location.pathname.replace(/\/$/, '') === '/control';
  const workspaceReady = loadedUserId === session.user.id;
  const accessGranted = access?.allowed || access?.is_admin;
  const vaultScreen = (content) => <div className="cloud-screen"><div className="cloud-card vault-card">
    <div className="cloud-brand">BUSINESS<span>.</span></div>
    <p className="cloud-kicker">PRIVATE WORKSPACE · ENCRYPTION</p>
    {content}
    <p className="cloud-message" role="status">{vaultError || vaultNotice || message}</p>
    <button type="button" className="cloud-links vault-signout" onClick={() => supabase.auth.signOut()}>Sign out</button>
  </div></div>;

  return <div className="cloud-app">
    <div className="cloud-status"><span>{message || 'Cloud account connected'}</span><span>{session.user.email} · <button onClick={async () => { await supabase.auth.signOut(); }}>Sign out</button></span></div>
    {controlRoute ? (access?.is_admin
      ? <React.Suspense fallback={<div className="cloud-screen"><p>Loading owner console…</p></div>}>
        <AdminPanel userEmail={session.user.email} onExit={() => { window.location.href = '/'; }} />
      </React.Suspense>
      : accessError ? <div className="cloud-screen"><div className="cloud-card"><h1>Control plane not configured</h1><p>Run the BMS v5 security SQL script in Supabase before using the owner console.</p><p className="cloud-message">{accessError}</p></div></div>
      : access ? <div className="cloud-screen"><div className="cloud-card"><h1>Access denied</h1><p>This account is not authorized to access the owner console.</p><a href="/">Return to BMS</a></div></div>
      : <div className="cloud-screen"><p>Verifying owner permissions…</p></div>)
      : accessError ? <div className="cloud-screen"><div className="cloud-card"><h1>Subscription verification required</h1><p>Run the BMS v5 security SQL script in Supabase to activate secure subscription checks.</p><p className="cloud-message">{accessError}</p></div></div>
      : !access ? <div className="cloud-screen"><p>Verifying your subscription…</p></div>
      : !accessGranted ? <div className="cloud-screen"><div className="cloud-card"><div className="cloud-brand">BUSINESS<span>.</span></div><p className="cloud-kicker">SUBSCRIPTION</p><h1>Workspace access paused</h1><p className="cloud-sub">Your {access.status === 'trial' ? 'free trial has ended' : 'subscription is not active'}. Contact the BMS team to activate or renew your plan.</p><p className="cloud-message">Account status: {access.status} · Plan: {access.plan || '—'}</p><p>Contact your BMS administrator to renew access.</p></div></div>
      : vaultUserId !== session.user.id || ['checking', 'creating', 'unlocking'].includes(vaultMode) ? <div className="cloud-screen"><p>{vaultMode === 'creating' ? 'Creating your encrypted workspace automatically…' : vaultMode === 'unlocking' ? 'Unlocking your encrypted workspace…' : 'Preparing your private workspace…'}</p></div>
      : vaultMode === 'error' || vaultMode === 'blocked' ? vaultScreen(<><h1>Workspace setup needs attention</h1><p className="cloud-sub">Your existing cloud data has not been changed.</p></>)
      : vaultMode === 'create' ? vaultScreen(<>
        <h1>Create your encrypted vault</h1>
        <p className="cloud-sub">A unique encryption key will protect your business data before it is sent to cloud storage.</p>
        <button type="button" className="cloud-submit" disabled={vaultActionBusy} onClick={createNewVault}>{vaultActionBusy ? 'Creating…' : 'Create encrypted vault'}</button>
      </>)
      : vaultMode === 'confirm' ? vaultScreen(<>
        <h1>Save your recovery key</h1>
        <p className="cloud-sub">This key cannot be recovered by BMS support. Keep a secure offline copy.</p>
        <textarea className="vault-key" readOnly value={pendingRecoveryKey} onFocus={event => event.target.select()} />
        <button type="button" className="cloud-submit" onClick={copyRecoveryKey}>Copy recovery key</button>
        <label className="vault-confirm"><input type="checkbox" checked={recoveryConfirmed} onChange={event => setRecoveryConfirmed(event.target.checked)} /> I have saved this recovery key in a safe place.</label>
        <button type="button" className="cloud-submit" disabled={!recoveryConfirmed || vaultActionBusy} onClick={persistNewVault}>{vaultActionBusy ? 'Verifying and saving…' : 'Confirm and save encrypted vault'}</button>
      </>)
      : vaultMode === 'unlock' ? vaultScreen(<>
        <h1>Unlock your workspace</h1>
        <p className="cloud-sub">Enter the recovery key created for this account. Your data remains encrypted in cloud storage.</p>
        <form onSubmit={unlockExistingVault}>
          <label>Recovery key<input type="password" autoComplete="off" value={recoveryKeyInput} onChange={event => setRecoveryKeyInput(event.target.value)} required /></label>
          <button className="cloud-submit" disabled={vaultActionBusy || !recoveryKeyInput}>{vaultActionBusy ? 'Unlocking…' : 'Unlock workspace'}</button>
        </form>
      </>)
      : !workspaceReady ? <div className="cloud-screen"><p>Loading your encrypted workspace…</p></div>
      : <div key={session.user.id}>{cloneElement(children, {
          userId: session.user.id,
          initialWorkspace: workspace,
          onWorkspaceChange
        })}</div>}
  </div>;
}
