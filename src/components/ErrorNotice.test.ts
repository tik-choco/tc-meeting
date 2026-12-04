import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorNotice } from './ErrorNotice';
import { translator } from '../i18n';
import { AppError } from '../types';
import type { AppErrorCode, Locale } from '../types';

const current = vi.hoisted(() => ({ locale: 'en' as string }));
vi.mock('../hooks/useLocale', () => ({ useLocale: () => ({ locale: current.locale, setLocale: () => {}, t: translator(current.locale as Locale) }) }));

let root: HTMLDivElement;
beforeEach(() => { current.locale = 'en'; root = document.createElement('div'); document.body.append(root); });
afterEach(() => { act(() => render(null, root)); root.remove(); });

/** For each error kind a user can hit, a fragment of the reason and of the next step, per locale. */
const expected: Record<Locale, Partial<Record<AppErrorCode, [reason: string, nextStep: string]>>> = {
  en: {
    'mic-denied': ['Microphone permission was denied', 'browser’s site settings'],
    'insecure-context': ['secure connection', 'HTTPS or on localhost'],
    'file-too-large': ['too large', 'up to 512 MB'],
    'stt-failed': ['Transcription failed', 'Check the connection and retry'],
    'llm-failed': ['could not be generated', 'Check the connection and retry'],
  },
  ja: {
    'mic-denied': ['マイクの使用が拒否されました', 'ブラウザーのサイト設定'],
    'insecure-context': ['安全な接続', 'HTTPS または localhost'],
    'file-too-large': ['大きすぎます', '512 MB 以下'],
    'stt-failed': ['文字起こしに失敗', '接続を確認して再試行'],
    'llm-failed': ['生成できませんでした', '接続を確認して再試行'],
  },
  'zh-CN': {
    'mic-denied': ['麦克风权限被拒绝', '浏览器的网站设置'],
    'insecure-context': ['安全连接', 'HTTPS 或 localhost'],
    'file-too-large': ['文件过大', '512 MB'],
    'stt-failed': ['转写失败', '检查连接并重试'],
    'llm-failed': ['无法生成纪要', '检查连接并重试'],
  },
  'zh-TW': {
    'mic-denied': ['麥克風權限遭拒', '瀏覽器的網站設定'],
    'insecure-context': ['安全連線', 'HTTPS 或 localhost'],
    'file-too-large': ['檔案過大', '512 MB'],
    'stt-failed': ['轉錄失敗', '檢查連線並重試'],
    'llm-failed': ['無法產生紀錄', '檢查連線並重試'],
  },
};

describe('error notice', () => {
  it('announces itself to assistive technology and renders nothing without an error', async () => {
    await act(() => render(h(ErrorNotice, { error: null }), root));
    expect(root.querySelector('[role="alert"]')).toBeNull();
    await act(() => render(h(ErrorNotice, { error: new AppError('mic-denied') }), root));
    const alert = root.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['en', 'Dismiss'],
    ['ja', '閉じる'],
    ['zh-CN', '关闭'],
    ['zh-TW', '關閉'],
  ])('gives the dismiss button a localized accessible name in %s', async (locale, name) => {
    current.locale = locale;
    await act(() => render(h(ErrorNotice, { error: new AppError('mic-denied'), onDismiss: vi.fn() }), root));
    expect(root.querySelector('button')?.getAttribute('aria-label')).toBe(name);
  });

  for (const [locale, kinds] of Object.entries(expected) as [Locale, typeof expected[Locale]][]) {
    it(`gives a localized reason and next step for each known error kind in ${locale}`, async () => {
      current.locale = locale;
      for (const [code, [reason, nextStep]] of Object.entries(kinds) as [AppErrorCode, [string, string]][]) {
        await act(() => render(h(ErrorNotice, { error: new AppError(code) }), root));
        const text = root.querySelector('[role="alert"]')?.textContent ?? '';
        expect(text, `${locale} ${code}`).toContain(reason);
        expect(text, `${locale} ${code}`).toContain(nextStep);
        expect(text, `${locale} ${code}`).not.toMatch(/\{\w+\}/);
      }
    });
  }

  it('never shows raw technical details from an unrecognized failure', async () => {
    await act(() => render(h(ErrorNotice, { error: new TypeError('Failed to fetch https://internal.example/v1') }), root));
    const text = root.querySelector('[role="alert"]')?.textContent ?? '';
    expect(text).toContain('Please try again');
    expect(text).not.toContain('internal.example');
  });
});
