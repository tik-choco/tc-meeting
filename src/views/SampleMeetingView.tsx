import { useState } from 'preact/hooks';
import { ArrowLeft, Search } from 'lucide-preact';
import audioUrl from '../assets/sample-meeting.mp3';
import { ErrorNotice } from '../components/ErrorNotice';
import { ExportMenu } from '../components/ExportMenu';
import { useLocale } from '../hooks/useLocale';
import { formatClock } from '../lib/format';
import type { Meeting, Segment } from '../types';

const durationMs = 5685;
const sampleDate = '2026-01-01T00:00:00.000Z';

export function SampleMeetingView() {
  const { t, locale } = useLocale();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<unknown>(null);
  const meeting: Meeting = {
    id: 'sample', title: t('sampleMeeting'), createdAt: sampleDate, updatedAt: sampleDate,
    durationMs, status: 'stopped', source: 'file', language: locale.split('-')[0],
    nextSeq: 2, keepAudio: false,
  };
  const segments: Segment[] = [t('sampleKickoff'), t('sampleAgenda')].map((text, seq) => ({
    id: `sample:${seq}`, meetingId: meeting.id, seq, text,
    startMs: seq === 0 ? 0 : 3000, endMs: seq === 0 ? 3000 : durationMs,
    status: 'done', edited: false, attempts: 0, mimeType: 'audio/mpeg', hasAudio: false,
  }));
  const needle = query.trim().toLocaleLowerCase(locale);
  const matches = segments.filter(segment => segment.text.toLocaleLowerCase(locale).includes(needle));

  return <div class="page meeting-page">
    <a href="#/" class="back-link"><ArrowLeft size={15} />{t('back')}</a>
    <div class="meeting-heading">
      <h1>{meeting.title}</h1>
      <ExportMenu meeting={meeting} segments={segments} onError={setError} />
    </div>
    <ErrorNotice error={error} onDismiss={() => setError(null)} />
    <div class="sample-audio">
      <audio controls preload="none" src={audioUrl} aria-label={t('play')} />
      {locale !== 'en' && <p class="muted small">{t('sampleAudioLanguage')}</p>}
    </div>
    <section class="card transcript-panel">
      <div class="section-heading"><h2>{t('transcript')}</h2></div>
      <label class="search-field">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label={t('search')} placeholder={t('search')} value={query} onInput={event => setQuery(event.currentTarget.value)} />
      </label>
      {matches.length ? matches.map(segment => <div class="sample-segment" key={segment.id}>
        <span class="clock muted small">{formatClock(segment.startMs)}</span>
        <p>{segment.text}</p>
      </div>) : <p class="empty-transcript" role="status">{t('noMatches')}</p>}
    </section>
  </div>;
}
