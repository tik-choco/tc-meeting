import { render } from 'preact';
import { act } from 'preact/test-utils';
import { expect, it, vi } from 'vitest';
import { App } from './app';
import { initSession, startNewMeeting, subscribeRecording } from './lib/session';
import type { RecordingState } from './lib/session';
import { savePrefs } from './lib/prefs';
import { translator } from './i18n';

vi.mock('./lib/session', () => ({
  initSession: vi.fn(),
  getRecordingState: () => ({ phase: 'idle', meetingId: null, elapsedMs: 0, level: 0 }),
  subscribeRecording: vi.fn(() => () => {}),
  startNewMeeting: vi.fn().mockResolvedValue('meeting'),
}));
vi.mock('./lib/assist', () => ({ getAssist: () => ({ setLocale: vi.fn() }) }));
vi.mock('./lib/db', () => ({ listMeetings: vi.fn().mockResolvedValue([]), subscribeDb: () => () => {} }));
vi.mock('./lib/ai/stt', () => ({
  getSttStatus: () => ({ configured: false, model: '', transport: null }),
  subscribeSttStatus: () => () => {},
}));
vi.mock('./lib/audio/mime', () => ({ isRecordingSupported: () => true }));
vi.mock('./components/AiConnections', () => ({ AiConnections: () => null }));

it('retries startup once while pending and preserves the Home title', async () => {
  let finishStartup!: () => void;
  const pendingStartup = new Promise<void>(resolve => { finishStartup = resolve; });
  vi.mocked(initSession).mockRejectedValueOnce(new Error('Startup failed')).mockReturnValueOnce(pendingStartup);
  savePrefs({ locale: 'ja' });
  const root = document.createElement('div');
  document.body.append(root);

  try {
    await act(async () => render(<App />, root));
    expect(initSession).toHaveBeenCalledTimes(1);
    const retry = await vi.waitFor(() => {
      const button = root.querySelector<HTMLButtonElement>('.global-notices [role="alert"] button');
      expect(button?.textContent).toBe('再試行');
      return button!;
    });

    const form = root.querySelector('form')!;
    const title = form.querySelector('input')!;
    await act(() => {
      title.value = 'Planning meeting';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      retry.click();
      retry.click();
    });
    await vi.waitFor(() => {
      expect(retry.disabled).toBe(true);
      expect(initSession).toHaveBeenCalledTimes(2);
    });
    await act(async () => retry.click());
    expect(initSession).toHaveBeenCalledTimes(2);

    await act(async () => finishStartup());
    await vi.waitFor(() => expect(root.querySelector('.global-notices [role="alert"]')).toBeNull());
    expect(root.querySelector('form input')).toBe(title);
    expect(title.value).toBe('Planning meeting');
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(startNewMeeting).toHaveBeenCalledWith(expect.objectContaining({ title: 'Planning meeting' }));
  } finally {
    act(() => render(null, root));
    root.remove();
    localStorage.clear();
    history.replaceState(null, '', '#/');
  }
});

it('shows recording state and elapsed time in the tab title', async () => {
  const originalTitle = document.title;
  const root = document.createElement('div');
  const listeners = new Set<(state: RecordingState) => void>();
  const idle: RecordingState = { phase: 'idle', meetingId: null, elapsedMs: 0, level: 0 };
  vi.mocked(subscribeRecording).mockImplementation(listener => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  });
  const emit = (state: RecordingState) => act(() => {
    listeners.forEach(listener => listener(state));
  });
  savePrefs({ locale: 'en' });
  document.body.append(root);

  try {
    await act(async () => render(<App />, root));
    expect(document.title).toBe('TC Meeting');

    const recording: RecordingState = { ...idle, phase: 'recording', meetingId: 'meeting', elapsedMs: 65_000 };
    await emit(recording);
    expect(document.title).toBe('Recording 1:05 · TC Meeting');
    await emit({ ...recording, elapsedMs: 66_000 });
    expect(document.title).toBe('Recording 1:06 · TC Meeting');
    await emit({ ...recording, phase: 'paused', elapsedMs: 66_000 });
    expect(document.title).toBe('Paused 1:06 · TC Meeting');
    await emit(idle);
    expect(document.title).toBe('TC Meeting');
  } finally {
    act(() => render(null, root));
    root.remove();
    vi.mocked(subscribeRecording).mockReset();
    document.title = originalTitle;
    localStorage.clear();
  }
});

it.each(['en', 'ja', 'zh-CN', 'zh-TW'] as const)('opens and exports the sample in %s', async locale => {
  const t = translator(locale);
  savePrefs({ locale });
  const root = document.createElement('div');
  document.body.append(root);
  const download = vi.spyOn(URL, 'createObjectURL');
  const calls = vi.mocked(startNewMeeting).mock.calls.length;

  try {
    await act(async () => render(<App />, root));
    const sample = await vi.waitFor(() => {
      const link = root.querySelector<HTMLAnchorElement>('a[href="#/sample"]');
      expect(link?.textContent).toBe(t('openSampleMeeting'));
      return link!;
    });
    expect(root.querySelector<HTMLButtonElement>('.start-button')?.disabled).toBe(false);

    await act(() => {
      sample.click();
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(root.querySelector('h1')?.textContent).toBe(t('sampleMeeting'));
    expect(root.querySelector('audio[controls]')?.getAttribute('src')).toMatch(/\.mp3$/);
    expect(root.textContent).toContain(t('sampleKickoff'));

    await act(() => {
      const search = root.querySelector<HTMLInputElement>('input[type="search"]')!;
      search.value = t('sampleAgenda');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(root.textContent).toContain(t('sampleAgenda'));
    expect(root.textContent).not.toContain(t('sampleKickoff'));

    await act(() => root.querySelectorAll<HTMLButtonElement>('.export-options button')[0].click());
    const blob = download.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('text/markdown;charset=utf-8');
    const markdown = await blob.text();
    expect(markdown).toContain(`# ${t('sampleMeeting')}`);
    expect(markdown).toContain(t('sampleKickoff'));
    expect(markdown).toContain(t('sampleAgenda'));
    expect(startNewMeeting).toHaveBeenCalledTimes(calls);
  } finally {
    download.mockRestore();
    act(() => render(null, root));
    root.remove();
    localStorage.clear();
    history.replaceState(null, '', '#/');
  }
});
