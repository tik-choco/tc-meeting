import { Square, ArrowUpRight, AudioLines } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { RecordingPhase, RecordingState } from '../lib/session';
import { stopRecording } from '../lib/session';
import { formatClock } from '../lib/format';
import { routeHash } from '../lib/hashRoute';
import { useLocale } from '../hooks/useLocale';
import type { MessageKey } from '../i18n';
import { LevelMeter } from './LevelMeter';
import { ErrorNotice } from './ErrorNotice';

/** What to announce when the recorder moves from `previous` to `next`; null keeps the last announcement. */
function announcementFor(previous: RecordingPhase, next: RecordingPhase): MessageKey | null {
  if (next === 'recording') return previous === 'paused' ? 'recordingResumed' : 'recording';
  if (next === 'paused') return 'paused';
  if (next === 'idle' && previous !== 'idle') return 'stopped';
  return null;
}

export function RecordingBar({ state, onError }: { state: RecordingState; onError(error: unknown): void }) {
  const { t } = useLocale();
  // Announce state changes only (never the elapsed timer) through a polite live region
  // that stays mounted, so "stopped" is still read once the bar itself disappears.
  const previousPhase = useRef<RecordingPhase>(state.phase);
  const [announcement, setAnnouncement] = useState<MessageKey | null>(() => announcementFor('idle', state.phase));
  useEffect(() => {
    const key = announcementFor(previousPhase.current, state.phase);
    previousPhase.current = state.phase;
    if (key) setAnnouncement(key);
  }, [state.phase]);
  const liveRegion = <div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announcement ? t(announcement) : ''}</div>;
  if (state.phase === 'idle') return <>{liveRegion}<ErrorNotice error={state.error} /></>;
  async function stop() { try { await stopRecording(); } catch (cause) { onError(cause); } }
  return <>{liveRegion}<ErrorNotice error={state.error} /><aside class="recording-bar" aria-label={t('recording')}><AudioLines size={18} aria-hidden="true" /><span class={`live-dot ${state.phase === 'paused' ? 'paused' : ''}`} aria-hidden="true" /><span>{t(state.phase === 'paused' ? 'paused' : 'recording')}</span><strong class="clock">{formatClock(state.elapsedMs)}</strong><LevelMeter level={state.level} />{state.meetingId && <a class="button" href={routeHash({ page: 'meeting', id: state.meetingId })} aria-label={t('liveMeeting')}><ArrowUpRight size={17} aria-hidden="true" /><span>{t('open')}</span></a>}<button class="danger-button" disabled={state.phase === 'starting' || state.phase === 'stopping'} onClick={() => void stop()} aria-label={t('stop')}><Square size={14} aria-hidden="true" /><span>{t('stop')}</span></button></aside></>;
}
