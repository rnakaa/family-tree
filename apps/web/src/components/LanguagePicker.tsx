import { SegmentedControl } from '@/components/ui/misc';
import { saveDrafts } from '@/lib/drafts';
import * as m from '@/paraglide/messages.js';
import { getLocale, locales, setLocale } from '@/paraglide/runtime.js';

const labels: Record<string, string> = { ja: '日本語', en: 'English', ru: 'Русский' };

/** ログイン画面と設定から言語を切り替えられる（要件 6章）。 */
export function LanguagePicker() {
  const current = getLocale();
  return (
    <SegmentedControl
      label={m.settings_language()}
      value={current}
      onChange={(next) => {
        saveDrafts();
        setLocale(next);
      }}
      options={locales.map((locale) => ({ value: locale, label: labels[locale] ?? locale }))}
    />
  );
}
