// Main user operations that must keep working before a build is published.
// Everything runs offline in happy-dom: no network, no real browser.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import audioUrl from './assets/sample-meeting.mp3';
import { translator } from './i18n';
import { exportMeeting } from './lib/export';
import { SampleMeetingView } from './views/SampleMeetingView';
import type { Meeting, Segment } from './types';

afterEach(() => vi.restoreAllMocks());

describe('bundled sample meeting', () => {
  it('ships a non-empty MP3 that the sample page points at', () => {
    // Vite serves the asset as a root-relative URL in tests; map it to the file.
    const file = path.join(process.cwd(), audioUrl.replace(/^\//, '').split('?')[0]);
    const bytes = readFileSync(file);
    expect(bytes.length).toBeGreaterThan(1024);
    const hasId3 = bytes.subarray(0, 3).toString('latin1') === 'ID3';
    const hasFrameSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    expect(hasId3 || hasFrameSync).toBe(true);
  });

  it('can start playback from the sample page', async () => {
    const play = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const t = translator('en');
    const root = document.createElement('div');
    document.body.append(root);
    try {
      await act(async () => render(<SampleMeetingView />, root));
      const audio = root.querySelector('audio');
      expect(audio).not.toBeNull();
      expect(audio!.hasAttribute('controls')).toBe(true);
      expect(audio!.getAttribute('src')).toBe(audioUrl);
      expect(root.querySelector('h1')?.textContent).toBe(t('sampleMeeting'));
      await expect(audio!.play()).resolves.toBeUndefined();
      expect(play).toHaveBeenCalledTimes(1);
    } finally {
      act(() => render(null, root));
      root.remove();
    }
  });

  it('exports the sample transcript as Markdown from the page', async () => {
    const t = translator('en');
    const root = document.createElement('div');
    document.body.append(root);
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:sample');
    try {
      await act(async () => render(<SampleMeetingView />, root));
      await act(() => root.querySelectorAll<HTMLButtonElement>('.export-options button')[0].click());
      const blob = createUrl.mock.calls[0][0] as Blob;
      expect(blob.type).toBe('text/markdown;charset=utf-8');
      expect(await blob.text()).toBe([
        `# ${t('sampleMeeting')}`,
        '2026-01-01 · 0:05',
        `[0:00] ${t('sampleKickoff')}`,
        `[0:03] ${t('sampleAgenda')}`,
      ].join('\n\n') + '\n');
    } finally {
      act(() => render(null, root));
      root.remove();
    }
  });
});

describe('meeting notes export', () => {
  const meeting: Meeting = {
    id: 'm', title: 'Weekly sync', createdAt: '2026-03-04T09:00:00Z', updatedAt: '2026-03-04T10:00:00Z',
    status: 'stopped', source: 'mic', language: 'en', nextSeq: 3, durationMs: 125000, keepAudio: false,
    summary: { text: '## Decisions\n- Ship on Friday', createdAt: '2026-03-04T10:00:00Z', segmentCount: 2 },
  };
  const segment = (seq: number, text: string, status: Segment['status'] = 'done'): Segment => ({
    id: `m:${seq}`, meetingId: 'm', seq, startMs: seq * 61000, endMs: seq * 61000 + 5000,
    text, status, edited: false, attempts: 0, mimeType: 'audio/wav', hasAudio: false,
  });

  it('writes the summary and the ordered transcript as Markdown', () => {
    const result = exportMeeting(meeting, [segment(1, 'Second point.'), segment(0, 'First point.'), segment(2, 'Unfinished', 'pending')], 'md');
    expect(result.filename).toBe('Weekly sync-2026-03-04.md');
    expect(result.mime).toBe('text/markdown;charset=utf-8');
    expect(result.content).toBe([
      '# Weekly sync',
      '2026-03-04 · 2:05',
      '## Decisions\n- Ship on Friday',
      '[0:00] First point.',
      '[1:01] Second point.',
    ].join('\n\n') + '\n');
  });
});
