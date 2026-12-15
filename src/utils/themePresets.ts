import {
  AuraPresetId,
  EffectLevel,
  SoundPackId,
  SubjectId,
  ThemeId,
} from '../types/study';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  swatches: {
    canvas: string;
    card: string;
    orb1: string;
    orb2: string;
    accent: string;
  };
}

export interface AuraPresetMeta {
  id: AuraPresetId;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}

export interface EffectLevelMeta {
  id: EffectLevel;
  name: string;
  subtitle: string;
}

export interface SoundPackMeta {
  id: SoundPackId;
  name: string;
  subtitle: string;
}

/**
 * Four workspace themes modelled on the assistant looks the student asked for.
 * Each palette keeps canvas, card and ink in one family for readable glass.
 */
export const CORE_THEMES: ThemeMeta[] = [
  {
    id: 'grok',
    name: 'Grok Bot',
    subtitle: 'Near-black canvas, crisp white ink',
    isLight: false,
    swatches: {
      canvas: '#0A0A0B',
      card: '#15161A',
      orb1: '#E9E9EC',
      orb2: '#8C96A5',
      accent: '#F4F4F5',
    },
  },
  {
    id: 'claude',
    name: 'Claude',
    subtitle: 'Warm paper and terracotta',
    isLight: true,
    swatches: {
      canvas: '#F4EFE6',
      card: '#FDFAF4',
      orb1: '#C15F3C',
      orb2: '#7F8AC8',
      accent: '#221F1B',
    },
  },
  {
    id: 'gemini',
    name: 'Gemini',
    subtitle: 'Cool white with blue and violet',
    isLight: true,
    swatches: {
      canvas: '#F4F6FC',
      card: '#FFFFFF',
      orb1: '#4285F4',
      orb2: '#9B72CB',
      accent: '#191B22',
    },
  },
  {
    id: 'liquid',
    name: 'Liquid Glass',
    subtitle: 'Deep blue glass with ice light',
    isLight: false,
    swatches: {
      canvas: '#070C16',
      card: '#16233A',
      orb1: '#A5C8FF',
      orb2: '#7FE3FF',
      accent: '#EAF2FF',
    },
  },
];

/**
 * Flashcard aura presets. They tint only the flashcard card faces, so the
 * workspace window keeps its own theme colours.
 */
export const AURA_PRESETS: AuraPresetMeta[] = [
  {
    id: 'none',
    name: 'Card Clean',
    subtitle: 'No added tint',
    swatches: ['#8A8F98', '#A8AEB8', '#C9CED6'],
  },
  {
    id: 'sapphire',
    name: 'Cobalt Recall',
    subtitle: 'Maths blue and sky',
    swatches: ['#1D4ED8', '#3B82F6', '#56CCF2'],
  },
  {
    id: 'teal',
    name: 'Jade Recall',
    subtitle: 'Science jade and cyan',
    swatches: ['#0F766E', '#14B8A6', '#5EEAD4'],
  },
  {
    id: 'amber',
    name: 'Amber Recall',
    subtitle: 'SST brass and honey',
    swatches: ['#B45309', '#E09A2B', '#FBD38D'],
  },
  {
    id: 'violet',
    name: 'Orchid Recall',
    subtitle: 'English plum and orchid',
    swatches: ['#6D28D9', '#8B5CF6', '#E19BF6'],
  },
  {
    id: 'subject',
    name: 'Subject Tint',
    subtitle: 'Follows the active subject',
    swatches: ['#3B82F6', '#14B8A6', '#8B5CF6'],
  },
];

export const EFFECT_LEVELS: EffectLevelMeta[] = [
  {
    id: 'luminous',
    name: 'Luminous 3D',
    subtitle: 'Tilt, flowing orbs and sheen',
  },
  {
    id: 'balanced',
    name: 'Soft Glass',
    subtitle: 'Gentle depth and still orbs',
  },
  {
    id: 'minimal',
    name: 'Calm',
    subtitle: 'Flat surfaces, no motion',
  },
];

export const SOUND_PACKS: SoundPackMeta[] = [
  {
    id: 'auto',
    name: 'Match Theme',
    subtitle: 'Adapts to the active theme',
  },
  {
    id: 'crystal',
    name: 'Crystal Glass',
    subtitle: 'Pure harmonic bells',
  },
  {
    id: 'warm',
    name: 'Warm Rhodes',
    subtitle: 'Mellow analog fifths',
  },
  {
    id: 'organic',
    name: 'Bamboo & Wood',
    subtitle: 'Soft pentatonic plucks',
  },
  {
    id: 'crisp',
    name: 'Tactile Minimal',
    subtitle: 'Clean clicks and chimes',
  },
];

/** Themes saved by older builds, mapped to the closest new palette. */
const LEGACY_THEME_MAP: Record<string, ThemeId> = {
  dark: 'grok',
  obsidian: 'liquid',
  light: 'claude',
  emerald: 'gemini',
  amber: 'claude',
};

export function normalizeThemeId(raw: unknown): ThemeId | null {
  if (typeof raw !== 'string') return null;
  if (CORE_THEMES.some((t) => t.id === raw)) return raw as ThemeId;
  return LEGACY_THEME_MAP[raw] ?? null;
}

export function isLightTheme(theme: ThemeId): boolean {
  return CORE_THEMES.find((t) => t.id === theme)?.isLight ?? false;
}

export function resolveEffectiveAura(
  preset: AuraPresetId,
  activeSubjectId?: SubjectId | null
): Exclude<AuraPresetId, 'subject'> {
  if (preset !== 'subject') return preset;
  switch (activeSubjectId) {
    case 'maths':
    case 'computer':
      return 'sapphire';
    case 'science':
    case 'kannada':
      return 'teal';
    case 'sst':
      return 'amber';
    case 'english':
      return 'violet';
    default:
      return 'sapphire';
  }
}

export function getFlashAuraClass(
  preset: AuraPresetId,
  activeSubjectId?: SubjectId | null
): string {
  return `flash-aura-${resolveEffectiveAura(preset, activeSubjectId)}`;
}

/** Reads the saved flashcard aura. Used by cards outside the study store. */
export function readAuraPresetFromStorage(): AuraPresetId {
  try {
    const raw = localStorage.getItem('cbse10_aura_preset_v1');
    if (raw && AURA_PRESETS.some((a) => a.id === raw)) return raw as AuraPresetId;
  } catch {
    // Ignore storage errors
  }
  return 'none';
}

export function getThemeLabel(theme: ThemeId): string {
  return CORE_THEMES.find((t) => t.id === theme)?.name ?? 'Grok Bot';
}

export function getAuraLabel(preset: AuraPresetId): string {
  return AURA_PRESETS.find((a) => a.id === preset)?.name ?? 'Card Clean';
}
