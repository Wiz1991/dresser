import type { Integration, Settings } from '../../../../../domain/types.ts';

export interface Connections {
  mail: { set: boolean; user?: string };
  google: {
    ready: boolean;
    mail: boolean;
    calendar: boolean;
    user?: string;
  };
  calendar: { set: boolean; hosts: string[] };
  ntfy: { set: boolean; host?: string };
}

interface ShareKey {
  created: number;
  used: number | null;
}

export interface Sharing {
  hasShortcut: boolean;
  key: ShareKey | null;
}

export interface Uses {
  name: 'messages' | 'readings' | 'searches' | 'recordings' | 'pictures' | 'tryons';
  used: number;
  most: number;
}

export interface ServerInfo {
  version: string;
  weather: 'open-meteo' | 'met-norway';
  url: string | null;
  pictures: { n: number; bytes: number };
  limits?: { isTrial: boolean; uses: Uses[] };
  storageMb?: number | null;
}

export const SETTINGS_SECTIONS = [
  'general',
  'connections',
  'alerts',
  'tablet',
  'data',
  'account',
] as const;

export type SettingsSectionName = (typeof SETTINGS_SECTIONS)[number];

export type SettingsSheetName = 'mail' | 'weather' | 'here' | 'tablet' | 'restore' | 'share';

export type SettingsPatch = { [Name in keyof Settings]?: Settings[Name] | null };

export const findIntegration = (integrations: Integration[], id: Integration['id']) =>
  integrations.find(integration => integration.id === id);
