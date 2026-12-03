import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RecordingBar } from './RecordingBar';
import { LocaleProvider } from '../hooks/useLocale';
import { translator } from '../i18n';
import { AppError } from '../types';
import type { Locale } from '../types';
import type { RecordingPhase } from '../lib/session';

vi.mock('../lib/session', () => ({ stopRecording: vi.fn() }));
let root: HTMLDivElement;
beforeEach(() => { localStorage.clear(); root = document.createElement('div'); document.body.append(root); });
afterEach(() => { act(() => render(null, root)); root.remove(); localStorage.clear(); });

it.each<Locale>(['en', 'ja', 'zh-CN', 'zh-TW'])('localizes recorder errors in %s even after recording stops', async locale => {
  localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
  await act(() => render(h(LocaleProvider, { children: h(RecordingBar, { state: { phase: 'idle', meetingId: null, elapsedMs: 1000, level: 0, error: new AppError('unknown', 'private recorder details') }, onError: vi.fn() }) }), root));
  expect(root.querySelector('[role="alert"]')?.textContent).toContain(translator(locale)('error.unknown'));
  expect(root.textContent).not.toContain('private recorder details');
  expect(root.querySelector('aside.recording-bar')).toBeNull();
});

it.each<RecordingPhase>(['recording', 'paused', 'stopping'])('shows any recording error during %s', async phase => {
  await act(() => render(h(RecordingBar, { state: { phase, meetingId: 'm', elapsedMs: 1000, level: 0, error: new AppError('storage-full') }, onError: vi.fn() }), root));
  expect(root.querySelector('[role="alert"]')?.textContent).toContain(translator('en')('error.storage-full'));
  expect(root.querySelector('aside.recording-bar')).not.toBeNull();
});

/** Finds an element by ARIA role (explicit, or implicit for buttons) and accessible name. */
function byRole(role: string, name: string): HTMLElement | undefined {
  const selector = role === 'button' ? 'button, [role="button"]' : `[role="${role}"]`;
  return [...root.querySelectorAll<HTMLElement>(selector)].find(el => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim() === name);
}
const base = { meetingId: 'm', elapsedMs: 0, level: 0 };

it.each<Locale>(['en', 'ja', 'zh-CN', 'zh-TW'])('exposes a localized level meter and stop button in %s', async locale => {
  localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
  const t = translator(locale);
  await act(() => render(h(LocaleProvider, { children: h(RecordingBar, { state: { ...base, phase: 'recording', level: 1.7 }, onError: vi.fn() }) }), root));
  const meter = byRole('meter', t('level'));
  expect(meter).toBeDefined();
  expect(meter?.getAttribute('aria-valuemin')).toBe('0');
  expect(meter?.getAttribute('aria-valuemax')).toBe('100');
  expect(meter?.getAttribute('aria-valuenow')).toBe('100');
  expect(byRole('button', t('stop'))).toBeDefined();
});

it.each<Locale>(['en', 'ja', 'zh-CN', 'zh-TW'])('announces recording state changes politely in %s, but not timer ticks', async locale => {
  localStorage.setItem('tc-meeting:prefs-v1', JSON.stringify({ locale }));
  const t = translator(locale);
  const show = (phase: RecordingPhase, elapsedMs = 0) => act(() => render(h(LocaleProvider, { children: h(RecordingBar, { state: { ...base, phase, elapsedMs }, onError: vi.fn() }) }), root));
  const status = () => root.querySelector<HTMLElement>('[role="status"]');
  await show('idle');
  expect(status()?.getAttribute('aria-live')).toBe('polite');
  expect(status()?.textContent).toBe('');
  await show('starting');
  expect(status()?.textContent).toBe('');
  await show('recording');
  expect(status()?.textContent).toBe(t('recording'));
  await show('recording', 65000);
  expect(status()?.textContent).toBe(t('recording'));
  expect(status()?.contains(root.querySelector('.clock'))).toBe(false);
  await show('paused', 65000);
  expect(status()?.textContent).toBe(t('paused'));
  await show('recording', 66000);
  expect(status()?.textContent).toBe(t('recordingResumed'));
  await show('stopping', 67000);
  expect(status()?.textContent).toBe(t('recordingResumed'));
  await show('idle', 67000);
  expect(status()?.textContent).toBe(t('stopped'));
  expect(root.querySelector('aside.recording-bar')).toBeNull();
});
