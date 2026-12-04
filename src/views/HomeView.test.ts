import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeView } from './HomeView';
import { LocaleProvider } from '../hooks/useLocale';
import * as meetingsHook from '../hooks/useMeetings';
import { deleteMeeting, listMeetings, subscribeDb } from '../lib/db';
import { startNewMeeting } from '../lib/session';
import { messages, translator } from '../i18n';
import { AppError, type Locale, type Meeting } from '../types';
vi.mock('../lib/session', () => ({
  getRecordingState: () => ({ phase: 'idle', meetingId: null, elapsedMs: 0, level: 0 }),
  subscribeRecording: () => () => {}, startNewMeeting: vi.fn().mockResolvedValue('new-meeting'),
}));
vi.mock('../lib/db', () => ({ listMeetings: vi.fn().mockResolvedValue([]), listSegments: vi.fn().mockResolvedValue([]), subscribeDb: vi.fn(() => () => {}), deleteMeeting: vi.fn() }));
vi.mock('../lib/ai/stt', () => ({ getSttStatus: () => ({ configured: false, model: '', transport: null }), subscribeSttStatus: () => () => {} }));
vi.mock('../lib/audio/capture', () => ({ listMicDevices: async () => [{ deviceId: 'mic-1', label: '' }] }));
vi.mock('../lib/audio/mime', () => ({ isRecordingSupported: () => true }));
const importer = { progress: null, error: null, start: vi.fn(), cancel: vi.fn(), clearError: vi.fn() };
let root: HTMLDivElement;
beforeEach(() => {
  localStorage.clear(); localStorage.setItem('tc-meeting:prefs-v1', '{"locale":"en"}');
  root = document.createElement('div'); document.body.append(root); vi.clearAllMocks();
});
afterEach(() => { act(() => render(null, root)); root.remove(); history.replaceState(null, '', '#/'); });
async function mount(onFirstRecording = vi.fn()) {
  await act(() => { render(h(LocaleProvider, { children: h(HomeView, { importer, onFirstRecording }) }), root); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}
describe('Home view', () => {
  it('shows the meeting count only after the list loads', async () => {
    const useMeetings = vi.spyOn(meetingsHook, 'useMeetings');
    try {
      useMeetings.mockReturnValue({ loading: true, items: [], error: null });
      await mount();
      const list = root.querySelector('.meeting-list')!;
      expect(list.querySelector('.section-heading .count')).toBeNull();
      expect(list.querySelector('[role="status"]')?.textContent).toBe(translator('en')('loading'));
      expect(root.textContent).not.toContain(translator('en')('firstUsePurpose'));

      const items = ['first', 'second'].map(id => ({
        meeting: { id, title: id, createdAt: '2026-11-16T00:00:00Z', status: 'stopped', durationMs: 1000 } as Meeting,
        done: 0,
        total: 0,
      }));
      useMeetings.mockReturnValue({ loading: false, items, error: null });
      await mount();
      expect(list.querySelector('.section-heading .count')?.textContent).toBe('2');
    } finally {
      useMeetings.mockRestore();
    }
  });
  it('reopens the most recently updated saved meeting and refreshes the shortcut on deletion', async () => {
    const saved = [
      { id: 'older', title: 'Older meeting', createdAt: '2026-11-02', updatedAt: '2026-11-02', status: 'stopped', durationMs: 1000 },
      { id: 'latest', title: 'Recently edited meeting', createdAt: '2026-11-01', updatedAt: '2026-11-03', status: 'interrupted', durationMs: 1000 },
      { id: 'import', title: 'Import in progress', createdAt: '2026-11-04', updatedAt: '2026-11-04', status: 'importing', durationMs: 0 },
    ] as Meeting[];
    let notify: Parameters<typeof subscribeDb>[0] = () => {};
    vi.mocked(subscribeDb).mockImplementationOnce(listener => { notify = listener; return () => {}; });
    vi.mocked(listMeetings).mockImplementationOnce(async () => [...saved]);
    vi.mocked(deleteMeeting).mockImplementation(async id => {
      saved.splice(saved.findIndex(meeting => meeting.id === id), 1);
      vi.mocked(listMeetings).mockImplementationOnce(async () => [...saved]);
      notify({ kind: 'meeting-deleted', meetingId: id });
    });
    vi.stubGlobal('confirm', () => true);
    const shortcut = () => Array.from(root.querySelectorAll<HTMLAnchorElement>('a'))
      .find(link => link.textContent?.includes('Reopen latest meeting'));
    try {
      await mount();
      expect(shortcut()?.textContent).toContain('Recently edited meeting');
      await act(() => shortcut()!.click());
      expect(location.hash).toBe('#/m/latest');

      await act(() => root.querySelector<HTMLButtonElement>('button[aria-label="Delete: Recently edited meeting"]')!.click());
      await vi.waitFor(() => expect(shortcut()?.getAttribute('href')).toBe('#/m/older'));

      await act(() => root.querySelector<HTMLButtonElement>('button[aria-label="Delete: Older meeting"]')!.click());
      await vi.waitFor(() => expect(shortcut()).toBeUndefined());
    } finally {
      vi.unstubAllGlobals();
      vi.mocked(deleteMeeting).mockReset();
    }
  });

  it('shows the storage notice on first render and remembers dismissal on remount', async () => {
    const message = 'Meetings and audio are stored only in this browser. Clearing site data deletes them. To back up a transcript, open the meeting and choose Export.';
    await mount();
    expect(root.textContent).toContain(message);
    await act(() => root.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click());
    expect(root.textContent).not.toContain(message);
    await act(() => render(null, root));
    await mount();
    expect(root.textContent).not.toContain(message);
  });
  it.each(Object.keys(messages) as Locale[])('puts Start recording before both Home notices at narrow widths in %s', async locale => {
    localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(query => Object.assign(new EventTarget(), {
      matches: query === '(max-width: 600px)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    try {
      await mount();
      const start = root.querySelector('.start-button')!;
      const notices = Array.from(root.querySelectorAll('.home-page > .notice'));
      const t = translator(locale);
      expect(start.textContent).toBe(t('start'));
      expect(notices).toHaveLength(2);
      expect(notices[0].textContent).toContain(t('storageOnboarding'));
      expect(notices[1].textContent).toContain(t('sttMissing'));
      for (const notice of notices) {
        expect(start.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    } finally {
      matchMedia.mockRestore();
    }
  });
  it('renders creation, import, empty meetings and setup link with mocked integrations', async () => {
    await mount();
    expect(root.textContent).toContain('New meeting'); expect(root.textContent).toContain('Import audio or video files');
    expect(root.textContent).toContain('Your conversations start here.'); expect(root.querySelector('a[href="#/settings"]')).not.toBeNull();
    const start = root.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(start.disabled).toBe(false);
    await act(async () => { root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(startNewMeeting).toHaveBeenCalledWith(expect.objectContaining({ language: '', source: 'mic', keepAudio: true, chunkProfile: 'standard', title: expect.stringContaining('Meeting'), assist: { translateTo: '', liveNotes: true, proofread: false } }));
    expect(location.hash).toBe('#/m/new-meeting');
  });
  it.each(Object.keys(messages) as Locale[])('shows the first-recording cue beside the start button in %s', async locale => {
    localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
    const onFirstRecording = vi.fn();
    await mount(onFirstRecording);
    const start = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const purpose = translator(locale)('firstUsePurpose');
    expect(Array.from(start.form!.querySelectorAll('p')).filter(p => p.textContent === purpose)).toHaveLength(1);
    expect(start.previousElementSibling?.textContent).toBe(translator(locale)('firstRecordingHint'));
    await act(async () => { root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(onFirstRecording).toHaveBeenCalledWith('new-meeting');
  });
  it('skips first-recording guidance when a prior meeting exists', async () => {
    vi.mocked(listMeetings).mockResolvedValueOnce([{
      id: 'prior', title: 'Prior meeting', createdAt: '2026-11-16T00:00:00Z',
      durationMs: 1000, status: 'stopped',
    } as Meeting]);
    const onFirstRecording = vi.fn();
    await mount(onFirstRecording);
    expect(root.textContent).not.toContain(translator('en')('firstRecordingHint'));
    expect(root.textContent).not.toContain(translator('en')('firstUsePurpose'));
    await act(async () => { root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(onFirstRecording).not.toHaveBeenCalled();
  });
  it('offers record and import actions in the empty meeting list', async () => {
    await mount();
    const empty = root.querySelector('.meeting-list .empty-state')!;
    expect(empty.querySelector('h3')?.textContent).toBe('Your conversations start here.');
    const buttons = Array.from(empty.querySelectorAll('button'));
    expect(buttons.map(button => button.textContent)).toEqual(['Start recording', 'Import audio or video files']);
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    await act(() => buttons[1].click());
    expect(click).toHaveBeenCalled();
    await act(async () => buttons[0].click());
    expect(startNewMeeting).toHaveBeenCalledWith(expect.objectContaining({ source: 'mic' }));
    expect(location.hash).toBe('#/m/new-meeting');
  });
  it.each([
    ['en', 'Import audio or video files', 'Audio and video files up to 512 MB.'],
    ['ja', '音声・動画ファイルを取り込む', '音声・動画ファイルは 512 MB まで取り込めます。'],
    ['zh-CN', '导入音频或视频文件', '音频和视频文件大小上限为 512 MB。'],
    ['zh-TW', '匯入音訊或影片檔案', '音訊和影片檔案大小上限為 512 MB。'],
  ])('shows the accepted file types and limit before import in %s', async (locale, label, hint) => {
    localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
    await mount();
    const card = root.querySelector('.import-card')!;
    expect(card.querySelector('button')?.textContent).toBe(label);
    expect(card.querySelector('p')?.textContent).toBe(hint);
    expect(card.querySelector('input')?.getAttribute('aria-label')).toBe(label);
    expect(card.querySelector('input')?.accept).toBe('audio/*,video/*');
    expect(importer.start).not.toHaveBeenCalled();
  });
  it('opens the existing picker after microphone denial and keeps the title for retry', async () => {
    localStorage.setItem('tc-meeting:prefs-v1', '{"locale":"ja"}');
    const t = translator('ja');
    vi.mocked(startNewMeeting).mockRejectedValueOnce(new AppError('mic-denied'));
    await mount();
    const form = root.querySelector('form')!;
    const title = form.querySelector('input')!;
    title.value = 'Team notes';
    await act(() => { title.dispatchEvent(new Event('input', { bubbles: true })); });
    const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await act(async () => { submit(); });

    const notice = form.querySelector('[role="alert"]')!;
    expect(notice.textContent).toContain(t('error.mic-denied'));
    const action = Array.from(notice.querySelectorAll('button')).find(button => button.textContent === t('homeImportFiles'))!;
    expect(action.type).toBe('button');
    const picker = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const openPicker = vi.spyOn(picker, 'click').mockImplementation(() => {
      picker.dispatchEvent(new Event('cancel', { bubbles: true }));
    });
    await act(() => action.click());
    expect(openPicker).toHaveBeenCalledOnce();
    expect(importer.start).not.toHaveBeenCalled();
    expect(startNewMeeting).toHaveBeenCalledTimes(1);
    expect(title.value).toBe('Team notes');

    await act(async () => { submit(); });
    expect(startNewMeeting).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Team notes' }));
    expect(form.querySelector('[role="alert"]')).toBeNull();
    expect(location.hash).toBe('#/m/new-meeting');
  });
  it('keeps the existing notice for other recording errors', async () => {
    vi.mocked(startNewMeeting).mockRejectedValueOnce(new AppError('mic-unavailable'));
    await mount();
    const form = root.querySelector('form')!;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    const notice = form.querySelector('[role="alert"]')!;
    expect(notice.textContent).toBe(translator('en')('error.mic-unavailable'));
    expect(Array.from(notice.querySelectorAll('button'), button => button.getAttribute('aria-label'))).toEqual(['Dismiss']);
  });
  it.each([['conversation.wav', 'audio/wav'], ['conversation.webm', 'video/webm']])(
    'passes the selected assist options to recording and import for %s', async (name, type) => {
    await mount();
    const select = Array.from(root.querySelectorAll('label')).find(label => label.textContent?.includes('Translation language'))!.querySelector('select')!;
    const checkbox = Array.from(root.querySelectorAll('label')).find(label => label.textContent?.includes('Keep live notes updated'))!.querySelector('input')!;
    const proofread = Array.from(root.querySelectorAll('label')).find(label => label.textContent?.includes('Proofread transcript'))!.querySelector('input')!;
    const chunks = Array.from(root.querySelectorAll('label')).find(label => label.textContent?.includes('Recording segment length'))!.querySelector('select')!;
    await act(() => { select.value = 'ja'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(() => checkbox.click());
    await act(() => proofread.click());
    await act(() => { chunks.value = 'fast'; chunks.dispatchEvent(new Event('change', { bubbles: true })); });
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['fixture'], name, { type });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(importer.start).toHaveBeenCalledWith(file, expect.objectContaining({ assist: { translateTo: 'ja', liveNotes: false, proofread: true } }));
    await act(async () => { root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(startNewMeeting).toHaveBeenCalledWith(expect.objectContaining({ chunkProfile: 'fast', assist: { translateTo: 'ja', liveNotes: false, proofread: true } }));
    expect(JSON.parse(localStorage.getItem('tc-meeting:prefs-v1')!)).toMatchObject({ chunkProfile: 'fast', proofread: true });
  });
  it.each(Object.keys(messages) as Locale[])('keeps advanced options collapsed behind a disclosure in %s', async locale => {
    localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
    const t = translator(locale);
    await mount();
    const form = root.querySelector('form')!;
    const toggle = Array.from(form.querySelectorAll('button')).find(button => button.textContent === t('moreOptions'))!;
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    expect(panel.textContent).toContain(t('language'));
    expect(form.textContent).toContain(t('selectedSource', { source: t('mic') }));
    // The title, source summary and disclosure come before the start button; the settings stay out of view.
    const visible = Array.from(form.children).filter(child => !(child as HTMLElement).hidden).map(child => child.textContent).join('|');
    expect(visible).not.toContain(t('language'));
    expect(visible).not.toContain(t('microphone'));
    await act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    await act(() => toggle.click());
    expect(panel.hidden).toBe(true);
  });
  it('uses saved settings, keeps edits across collapsing, and passes them to recording', async () => {
    localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale: 'en', defaultLanguage: 'ja', keepAudio: false, chunkProfile: 'fast' }));
    await mount();
    const form = root.querySelector('form')!;
    const toggle = Array.from(form.querySelectorAll('button')).find(button => button.textContent === 'More options')!;
    const language = Array.from(form.querySelectorAll('label')).find(label => label.textContent?.includes('Recognition language'))!.querySelector('select')!;
    expect(language.value).toBe('ja');
    await act(() => toggle.click());
    await act(() => { language.value = 'fr'; language.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(() => toggle.click());
    await act(() => toggle.click());
    expect(language.value).toBe('fr');
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(startNewMeeting).toHaveBeenCalledWith(expect.objectContaining({ language: 'fr', source: 'mic', keepAudio: false, chunkProfile: 'fast' }));
    expect(JSON.parse(localStorage.getItem('tc-meeting:prefs-v1')!)).toMatchObject({ defaultLanguage: 'fr', keepAudio: false, chunkProfile: 'fast' });
  });
  it('keeps the form available when database loading or subscription throws', async () => {
    vi.mocked(listMeetings).mockRejectedValueOnce(new Error('stub'));
    vi.mocked(subscribeDb).mockImplementationOnce(() => { throw new Error('stub'); });
    await mount();
    expect(root.querySelector('form')).not.toBeNull();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('could not be completed');
  });
});
