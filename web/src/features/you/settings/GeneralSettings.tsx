import { useState } from 'react';
import { getLanguageName, LANGUAGES, type Language } from '../../../../../domain/languages.ts';
import { SegmentedControl } from '../../../components/ui/SegmentedControl.tsx';
import { useApp } from '../../../lib/store.tsx';
import { writeStored } from '../../../lib/stored.ts';
import { hasAbility } from '../../../lib/words.ts';
import { getCountries, getCurrencies, getCurrency } from '../../../lib/world.ts';
import { SettingInput, SettingSelect, SettingSwitch } from './SettingControls.tsx';
import { SettingRow, SettingRows } from './SettingRow.tsx';
import { useSaveSettings } from './use-save-settings.ts';

type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'dresser.theme';
const THEMES: [Theme, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function readTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/** Kept on this device. web/public/theme.js applies it before the first paint. */
function applyTheme(theme: Theme) {
  writeStored(STORAGE_KEY, theme === 'system' ? null : theme);
  const { dresserTheme } = window as unknown as { dresserTheme?: (theme: string) => void };
  dresserTheme?.(theme);
}

function ThemeRow() {
  const [theme, setTheme] = useState(readTheme);
  const choose = (chosen: Theme) => {
    setTheme(chosen);
    applyTheme(chosen);
  };
  return (
    <SettingRow title="Theme">
      <SegmentedControl label="Theme" value={theme} onChange={choose} options={THEMES} />
    </SettingRow>
  );
}

const LANGUAGE_NAMES = LANGUAGES.map((code): [string, string] => [
  code,
  getLanguageName(code),
]).sort(([, one], [, other]) => one.localeCompare(other));

export function GeneralSettings() {
  const { state: state } = useApp();
  const save = useSaveSettings();
  const { name, country, currency, language, flatAuto } = state.settings;
  return (
    <SettingRows>
      <SettingRow title="Name">
        <SettingInput
          label="Name"
          value={name ?? ''}
          onSave={typed => save({ name: typed || null })}
          autoComplete="given-name"
          maxLength={60}
        />
      </SettingRow>
      <ThemeRow />
      <SettingRow title="Language" note="For names and colours of clothes">
        <SettingSelect
          label="Language"
          value={language}
          onChange={code => save({ language: code as Language })}
          options={LANGUAGE_NAMES}
        />
      </SettingRow>
      <SettingRow title="Country">
        <SettingSelect
          label="Country"
          value={country}
          onChange={code => save({ country: code, currency: getCurrency(code) ?? currency })}
          options={getCountries(country)}
        />
      </SettingRow>
      <SettingRow title="Currency">
        <SettingSelect
          label="Currency"
          value={currency}
          onChange={code => save({ currency: code })}
          options={getCurrencies(currency)}
        />
      </SettingRow>
      {hasAbility(state, 'pictures') && (
        <SettingRow title="Product pictures" note="Made for new clothes when the shop has none">
          <SettingSwitch
            label="Product pictures"
            isOn={flatAuto}
            onChange={isOn => save({ flatAuto: isOn })}
          />
        </SettingRow>
      )}
    </SettingRows>
  );
}
