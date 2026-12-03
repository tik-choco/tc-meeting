import { render } from 'preact';
import { act } from 'preact/test-utils';
import { expect, it } from 'vitest';
import { LocaleProvider, useLocale } from '../hooks/useLocale';
import { PREFS_KEY, savePrefs } from '../lib/prefs';

it('sets the page language on initial render and follows interface language changes', () => {
  const root = document.createElement('div');
  const previousLang = document.documentElement.getAttribute('lang');
  const previousPrefs = localStorage.getItem(PREFS_KEY);
  let setLocale: ReturnType<typeof useLocale>['setLocale'] = () => {};

  function LocaleConsumer() {
    const settings = useLocale();
    setLocale = settings.setLocale;
    return <span>{settings.locale}</span>;
  }

  try {
    document.documentElement.lang = 'en';
    savePrefs({ locale: 'ja' });
    act(() => {
      render(<LocaleProvider><LocaleConsumer /></LocaleProvider>, root);
      expect(document.documentElement.lang).toBe('ja');
    });

    for (const locale of ['zh-CN', 'zh-TW', 'en', 'ja'] as const) {
      act(() => setLocale(locale));
      expect(root.textContent).toBe(locale);
      expect(document.documentElement.lang).toBe(locale);
    }
  } finally {
    act(() => render(null, root));
    if (previousLang === null) document.documentElement.removeAttribute('lang');
    else document.documentElement.lang = previousLang;
    if (previousPrefs === null) localStorage.removeItem(PREFS_KEY);
    else localStorage.setItem(PREFS_KEY, previousPrefs);
  }
});
