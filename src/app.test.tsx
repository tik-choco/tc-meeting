import { render } from 'preact';
import { act } from 'preact/test-utils';
import { expect, it, vi } from 'vitest';
import { App } from './app';
import { initSession, startNewMeeting } from './lib/session';
import { savePrefs } from './lib/prefs';

vi.mock('./lib/session', () => ({
  initSession: vi.fn(),
  getRecordingState: () => ({ phase: 'idle', meetingId: null, elapsedMs: 0, level: 0 }),
  subscribeRecording: () => () => {},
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
