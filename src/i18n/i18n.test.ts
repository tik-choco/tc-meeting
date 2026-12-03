import { describe, expect, it } from 'vitest';
import { messages, errorKey, translator } from './index';
import type { AppErrorCode } from '../types';
import { en } from './en';
import { ja } from './ja';
import { zhCN } from './zh-CN';
import { zhTW } from './zh-TW';
describe('translations', () => {
  it('gives ja, zh-CN and zh-TW a nonempty string for every English key and no extra keys', () => {
    const translations = { ja, 'zh-CN': zhCN, 'zh-TW': zhTW } as const;
    const englishKeys = Object.keys(en);
    for (const [locale, dictionary] of Object.entries(translations)) {
      const keys = Object.keys(dictionary);
      const strings = dictionary as Record<string, unknown>;
      expect(englishKeys.filter((key) => !keys.includes(key)), `${locale} missing keys`).toEqual([]);
      expect(keys.filter((key) => !englishKeys.includes(key)), `${locale} extra keys`).toEqual([]);
      expect(englishKeys.filter((key) => typeof strings[key] !== 'string' || !(strings[key] as string).trim()), `${locale} empty messages`).toEqual([]);
      expect(messages[locale as keyof typeof messages], `${locale} is the dictionary the app uses`).toBe(dictionary);
      expect(dictionary, `${locale} is not English`).not.toBe(en);
    }
  });
  it('has exactly the same nonempty keys and interpolation parameters in every locale', () => {
    const keys = (Object.keys(messages.en) as (keyof typeof messages.en)[]).sort();
    for (const [locale, dictionary] of Object.entries(messages)) {
      expect(Object.keys(dictionary).sort(), `${locale} translation keys`).toEqual(keys);
      for (const key of keys) {
        const message = dictionary[key];
        expect(message.trim().length, `${locale} message for ${key}`).toBeGreaterThan(0);
        expect((message.match(/\{\w+\}/g) ?? []).sort(), `${locale} placeholders for ${key}`)
          .toEqual((messages.en[key].match(/\{\w+\}/g) ?? []).sort());
      }
    }
  });
  it('localizes every domain error and hides unrecognized technical details', () => {
    const codes: Record<AppErrorCode, true> = {
      'stt-not-configured': true, 'stt-unresolved': true, 'stt-failed': true,
      'tts-failed': true, 'tts-unsupported': true,
      'llm-not-configured': true, 'llm-failed': true, 'mic-denied': true, 'mic-unavailable': true, 'insecure-context': true,
      'tab-audio-missing': true, 'recorder-unsupported': true, 'already-recording': true,
      'decode-failed': true, 'file-too-large': true, 'storage-full': true, 'not-found': true, aborted: true, unknown: true,
    };
    for (const code of Object.keys(codes)) expect(errorKey({ code })).toBe(`error.${code}`);
    expect(errorKey(new Error('private connection details'))).toBe('error.unknown');
  });
  it('states the import size limit in every locale', () => {
    for (const locale of Object.keys(messages) as (keyof typeof messages)[]) {
      const text = translator(locale)(errorKey({ code: 'file-too-large' }));
      expect(text).toContain('512 MB');
      expect(text).not.toMatch(/\{\w+\}/);
    }
  });
  it('interpolates counts without losing zero', () => {
    expect(translator('en')('progress', { done: 0, total: 20 })).toBe('0 / 20 segments');
  });
});
