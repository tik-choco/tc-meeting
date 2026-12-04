import { Fragment } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { ArrowUpRight, AudioLines, ChevronDown, FileAudio, Info, Mic, Trash2, X } from 'lucide-preact';
import { errorKey } from '../i18n';
import { useLocale } from '../hooks/useLocale';
import { useMeetings } from '../hooks/useMeetings';
import { useRecordingState } from '../hooks/useRecordingState';
import { loadPrefs, savePrefs } from '../lib/prefs';
import { deleteMeeting } from '../lib/db';
import { startNewMeeting } from '../lib/session';
import { isRecordingSupported } from '../lib/audio/mime';
import { formatClock } from '../lib/format';
import { routeHash, writeHash } from '../lib/hashRoute';
import { RecordingFields } from '../components/HomeFields';
import { SttBanner } from '../components/SttBanner';
import { ErrorNotice } from '../components/ErrorNotice';
import type { Meeting } from '../types';
import type { useImporter } from '../hooks/useImporter';

const NARROW_HOME_QUERY = '(max-width: 600px)';
const STORAGE_NOTICE_KEY = 'tc-meeting:storage-notice-dismissed';

export function HomeView({ importer, onFirstRecording }: { importer: ReturnType<typeof useImporter>; onFirstRecording?: (id: string) => void }) {
  const { t, locale } = useLocale();
  const { items, loading, error: dbError } = useMeetings();
  const recording = useRecordingState();
  const [showStorageNotice, setShowStorageNotice] = useState(() => {
    try { return localStorage.getItem(STORAGE_NOTICE_KEY) !== 'true'; }
    catch { return true; }
  });
  const [narrowHome, setNarrowHome] = useState(() => window.matchMedia(NARROW_HOME_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW_HOME_QUERY);
    const update = () => setNarrowHome(query.matches);
    query.addEventListener('change', update);
    update();
    return () => query.removeEventListener('change', update);
  }, []);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const optionsId = useId();
  const [error, setError] = useState<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  let supported = false;
  try { supported = isRecordingSupported(); } catch { /* The integration may still be initializing. */ }
  const active = recording.phase !== 'idle';
  const importDisabled = !!importer.progress || busy || active;
  const openImporter = () => fileRef.current?.click();
  const firstRecording = !loading && !dbError && items.length === 0;
  const latestMeeting = items.reduce<Meeting | undefined>((latest, { meeting }) => {
    if (meeting.status !== 'stopped' && meeting.status !== 'interrupted') return latest;
    return !latest || Date.parse(meeting.updatedAt) > Date.parse(latest.updatedAt) ? meeting : latest;
  }, undefined);
  function dismissStorageNotice() {
    setShowStorageNotice(false);
    try { localStorage.setItem(STORAGE_NOTICE_KEY, 'true'); }
    catch { /* Storage may be disabled. */ }
  }
  function persistDefaults() {
    savePrefs({ defaultLanguage: prefs.defaultLanguage, defaultSource: prefs.defaultSource, micDeviceId: prefs.micDeviceId, keepAudio: prefs.keepAudio, translateTo: prefs.translateTo, liveNotes: prefs.liveNotes, proofread: prefs.proofread, chunkProfile: prefs.chunkProfile });
  }
  function defaultTitle() { return `${t('meeting')} ${new Date().toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}`; }
  async function start() {
    setBusy(true); setError(null);
    try {
      persistDefaults();
      const id = await startNewMeeting({ title: title.trim() || defaultTitle(), language: prefs.defaultLanguage, source: prefs.defaultSource, micDeviceId: prefs.micDeviceId || undefined, keepAudio: prefs.keepAudio, chunkProfile: prefs.chunkProfile, assist: { translateTo: prefs.translateTo, liveNotes: prefs.liveNotes, proofread: prefs.proofread } });
      if (firstRecording) onFirstRecording?.(id);
      writeHash({ page: 'meeting', id });
    } catch (cause) { setError(cause); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm(t('deleteConfirm'))) return;
    try { await deleteMeeting(id); } catch (cause) { setError(cause); }
  }
  const noticesAndShortcut = <Fragment key="notices-and-shortcut">
    {showStorageNotice && <div class="notice">
      <Info size={19} aria-hidden="true" />
      <span>{t('storageOnboarding')}</span>
      <button type="button" class="icon-button" aria-label={t('dismiss')} onClick={dismissStorageNotice}><X size={16} aria-hidden="true" /></button>
    </div>}
    <SttBanner />
    {latestMeeting && <div class="meeting-card">
      <a class="meeting-link" href={routeHash({ page: 'meeting', id: latestMeeting.id })}>
        <div class="meeting-icon"><AudioLines size={20} aria-hidden="true" /></div>
        <div class="meeting-info"><span class="muted small">{t('reopenLatestMeeting')}</span><h3>{latestMeeting.title}</h3></div>
        <ArrowUpRight size={18} aria-hidden="true" />
      </a>
    </div>}
  </Fragment>;
  const meetingActions = <div class="home-grid" key="meeting-actions">
    <section class="card new-meeting"><div class="section-heading"><h2>{t('newMeeting')}</h2><Mic size={21} /></div>
      <form onSubmit={event => { event.preventDefault(); void start(); }}>
        {firstRecording && <p class="muted small">{t('firstUsePurpose')}</p>}
        <label class="field"><span>{t('title')}</span><input value={title} placeholder={defaultTitle()} maxLength={300} onInput={event => setTitle(event.currentTarget.value)} /></label>
        <div class="options-disclosure">
          <span class="muted small">{t('selectedSource', { source: t(prefs.defaultSource) })}</span>
          <button type="button" class="disclosure-button" aria-expanded={showOptions} aria-controls={optionsId} onClick={() => setShowOptions(open => !open)}>{t('moreOptions')}<ChevronDown size={16} aria-hidden="true" /></button>
        </div>
        <div id={optionsId} class="options-panel" hidden={!showOptions}><RecordingFields prefs={prefs} onChange={setPrefs} /></div>
        {!supported && <p class="muted">{t('recordingUnsupported')}</p>}
        <ErrorNotice error={error} onDismiss={() => setError(null)} action={errorKey(error) === 'error.mic-denied' && (
          <button type="button" disabled={importDisabled} onClick={openImporter}><FileAudio size={18} />{t('homeImportFiles')}</button>
        )} />
        {firstRecording && supported && <p class="muted small">{t('firstRecordingHint')}</p>}
        <button class="primary start-button" type="submit" disabled={busy || active || !!importer.progress || !supported}><Mic size={20} />{busy ? t('loading') : t('start')}</button>
        {firstRecording && <a class="button" href={routeHash({ page: 'sample' })}><AudioLines size={18} aria-hidden="true" />{t('openSampleMeeting')}</a>}
      </form>
    </section>
    <section class="card import-card"><div class="import-symbol"><FileAudio size={32} /></div><h2>{t('homeImportFiles')}</h2><p class="muted">{t('importingHint')}</p>
      <input ref={fileRef} type="file" accept="audio/*,video/*" hidden aria-label={t('homeImportFiles')} onChange={event => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
        if (file) { persistDefaults(); void importer.start(file, { title: title.trim() || file.name.replace(/\.[^.]+$/, '') || defaultTitle(), language: prefs.defaultLanguage, keepAudio: prefs.keepAudio, assist: { translateTo: prefs.translateTo, liveNotes: prefs.liveNotes, proofread: prefs.proofread } }); }
      }} />
      <button disabled={importDisabled} onClick={openImporter}><FileAudio size={18} />{t('homeImportFiles')}</button>
    </section>
  </div>;
  return <div class="page home-page">
    {narrowHome ? [meetingActions, noticesAndShortcut] : [noticesAndShortcut, meetingActions]}
    <section class="meeting-list"><div class="section-heading"><h2>{t('yourMeetings')}</h2>{!loading && <span class="count">{items.length}</span>}</div><ErrorNotice error={dbError} />
      {loading ? <p class="muted" role="status">{t('loading')}</p> : !items.length ? <div class="empty-state"><AudioLines size={30} /><h3>{t('emptyMeetings')}</h3><p>{t('emptyMeetingsHint')}</p><div class="button-row"><button type="button" class="primary" disabled={busy || active || !!importer.progress || !supported} onClick={() => void start()}><Mic size={18} />{t('start')}</button><button type="button" disabled={importDisabled} onClick={openImporter}><FileAudio size={18} />{t('homeImportFiles')}</button></div></div> : items.map(({ meeting, done, total }) => <article class="meeting-card" key={meeting.id}>
        <a class="meeting-link" href={routeHash({ page: 'meeting', id: meeting.id })}><div class="meeting-icon"><AudioLines size={20} /></div><div class="meeting-info"><h3>{meeting.title}</h3><div class="meeting-meta"><time dateTime={meeting.createdAt}>{new Date(meeting.createdAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}</time><span>{formatClock(meeting.durationMs)}</span><span>{t('progress', { done, total })}</span></div></div><span class={`badge status-${meeting.status}`}>{t(meeting.status)}</span><ArrowUpRight size={18} aria-label={t('open')} /></a>
        <button class="icon-button danger-text" aria-label={`${t('delete')}: ${meeting.title}`} disabled={recording.meetingId === meeting.id || meeting.status === 'recording' || meeting.status === 'paused' || meeting.status === 'importing'} onClick={() => void remove(meeting.id)}><Trash2 size={17} /></button>
      </article>)}
    </section>
  </div>;
}
