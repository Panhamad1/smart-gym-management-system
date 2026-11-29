import React, { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  defaultGymSettings, parseUsdFee, requestStaffPasswordReset,
  saveGymSettings, saveStaffDisplayName, settingsError
} from './settings-data';

export function useGymSettings(db, enabled) {
  const [result, setResult] = useState({ settings: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setResult({ settings: null, error: '' });
    if (!enabled) return;
    const timeout = setTimeout(() => setResult({
      settings: null, error: 'Unable to load gym settings. Check your connection and retry.'
    }), 10000);
    const unsubscribe = onSnapshot(doc(db, 'gymSettings', 'general'), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      clearTimeout(timeout);
      setResult({ settings: snapshot.exists() ? snapshot.data() : defaultGymSettings, error: '' });
    }, error => {
      clearTimeout(timeout);
      setResult({ settings: null, error: settingsError(error) });
    });
    return () => { clearTimeout(timeout); unsubscribe(); };
  }, [db, enabled, attempt]);
  return { ...result, retry: () => setAttempt(value => value + 1) };
}

function StaffAccountSettings({ auth, staffUser, onProfileSaved }) {
  const [name, setName] = useState(staffUser.fullName);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetMessage, setResetMessage] = useState('');

  async function saveProfile(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await saveStaffDisplayName(auth, name);
      onProfileSaved(result);
      setName(result.fullName);
      setMessage('Display name saved.');
    } catch (failure) { setError(settingsError(failure)); }
    finally { setSaving(false); }
  }

  async function resetPassword() {
    if (resetting) return;
    setResetting(true); setResetError(''); setResetMessage('');
    try {
      await requestStaffPasswordReset(auth);
      setResetMessage('Password reset email sent. Check your inbox.');
    } catch (failure) { setResetError(settingsError(failure)); }
    finally { setResetting(false); }
  }

  return (
    <section className="settings-section" aria-labelledby="staff-account-title">
      <h2 id="staff-account-title">Your staff account</h2>
      <p className="settings-account-email">{staffUser.email}</p>
      <form className="walk-in-form" onSubmit={saveProfile}>
        <fieldset disabled={saving}>
          <label htmlFor="staff-display-name">Display name</label>
          <input id="staff-display-name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
          <button type="submit" className="walk-in-primary">{saving ? 'Saving…' : 'Save display name'}</button>
        </fieldset>
        {error && <p className="walk-in-error" role="alert">{error}</p>}
        {message && <p className="walk-in-success" role="status">{message}</p>}
      </form>
      <div className="settings-password">
        <h3>Password</h3>
        <p>Send a reset link to your staff email.</p>
        <button type="button" disabled={resetting} onClick={resetPassword}>
          {resetting ? 'Sending…' : 'Send password reset email'}
        </button>
        {resetError && <p className="walk-in-error" role="alert">{resetError}</p>}
        {resetMessage && <p className="walk-in-success" role="status">{resetMessage}</p>}
      </div>
    </section>
  );
}

function GymSettingsForm({ db, staffId, settings }) {
  const [name, setName] = useState(settings.gymName);
  const [price, setPrice] = useState((settings.walkInAmountMinor / 100).toFixed(2));
  const [baseline, setBaseline] = useState(settings.updatedAt ?? null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!dirty && !saving) {
      setName(settings.gymName);
      setPrice((settings.walkInAmountMinor / 100).toFixed(2));
      setBaseline(settings.updatedAt ?? null);
    }
  }, [settings, dirty, saving]);

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError(''); setMessage('');
    try {
      await saveGymSettings(db, staffId, { gymName: name, walkInAmountMinor: parseUsdFee(price) }, baseline);
      setDirty(false);
      setMessage('Gym settings saved.');
    } catch (failure) { setError(settingsError(failure)); }
    finally { setSaving(false); }
  }

  return (
    <form className="walk-in-form" onSubmit={save}>
      <fieldset disabled={saving}>
        <label htmlFor="gym-name">Gym name</label>
        <input id="gym-name" required maxLength={80} value={name} onChange={event => {
          setName(event.target.value); setDirty(true); setMessage('');
        }} />
        <label htmlFor="gym-walk-in-fee">Walk-in fee (USD)</label>
        <input id="gym-walk-in-fee" type="number" required min="0" max="1000000" step="0.01" value={price}
          onChange={event => { setPrice(event.target.value); setDirty(true); setMessage(''); }} />
        <div className="walk-in-mode">
          <button type="submit" className="walk-in-primary">{saving ? 'Saving…' : 'Save gym settings'}</button>
          {dirty && <button type="button" onClick={() => {
            setDirty(false); setError(''); setMessage('');
          }}>Discard changes</button>}
        </div>
      </fieldset>
      {error && <p className="walk-in-error" role="alert">{error}</p>}
      {message && <p className="walk-in-success" role="status">{message}</p>}
    </form>
  );
}

export function SettingsPanel({ db, auth, staffUser, gymSettings, onProfileSaved }) {
  return (
    <section className="walk-in-panel settings-panel" aria-labelledby="settings-title">
      <h1 id="settings-title">Settings</h1>
      <div className="settings-grid">
        <StaffAccountSettings auth={auth} staffUser={staffUser} onProfileSaved={onProfileSaved} />
        <section className="settings-section" aria-labelledby="gym-settings-title">
          <h2 id="gym-settings-title">Gym settings</h2>
          <p>Shared across staff sessions. Currency is USD and times use Cambodia time.</p>
          {gymSettings.error ? (
            <>
              <p className="walk-in-error" role="alert">{gymSettings.error}</p>
              <button type="button" onClick={gymSettings.retry}>Retry gym settings</button>
            </>
          ) : gymSettings.settings ? (
            <GymSettingsForm db={db} staffId={staffUser.uid} settings={gymSettings.settings} />
          ) : <p role="status">Loading gym settings…</p>}
        </section>
      </div>
    </section>
  );
}
