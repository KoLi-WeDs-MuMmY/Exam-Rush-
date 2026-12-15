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
 * Balanced core palettes. Each set keeps canvas / card / ink close in hue so
 * text stays readable and the glass layers do not fight each other.
 */
export const CORE_THEMES: ThemeMeta[] = [
  {
    id: 'dark',
    name: 'Obsidian Dark',
    subtitle: 'Ink slate, indigo glow, warm ivory ink',
    isLight: false,
    swatches: {
      canvas: '#0A0B10',
      card: '#151721',
      orb1: '#6366F1',
      orb2: '#E3C79A',
      accent: '#F1EADF',
    },
  },
  {
    id: 'light',
    name: 'Stone Light',
    subtitle: 'Warm paper, honey and sky accents',
    isLight: true,
    swatches: {
      canvas: '#F2EDE3',
      card: '#FFFFFF',
      orb1: '#F0A63C',
      orb2: '#6BA8D6',
      accent: '#23211D',
    },
  },
  {
    id: 'obsidian',
    name: 'Deep Obsidian',
    subtitle: 'OLED black with cobalt and ice rim',
    isLight: false,
    swatches: {
      canvas: '#04050A',
      card: '#0E1119',
      orb1: '#4C8DF9',
      orb2: '#A67CF0',
      accent: '#E6EDF8',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald Aurora',
    subtitle: 'Deep forest, jade light, soft mint ink',
    isLight: false,
    swatches: {
      canvas: '#051713',
      card: '#0D2B24',
      orb1: '#2FBF9A',
      orb2: '#38CFE0',
      accent: '#DFF7EE',
    },
  },
  {
    id: 'amber',
    name: 'Solar Amber',
    subtitle: 'Burnt umber, brass glow, warm cream',
    isLight: false,
    swatches: {
      canvas: '#140E07',
      card: '#25180D',
      orb1: '#F0A93C',
      orb2: '#E8776B',
      accent: '#FFF1D6',
    },
  },
];

/**
 * Flashcard aura presets. They tint the current core theme instead of
 * replacing it, so any theme + aura combination stays readable.
 */
export const AURA_PRESETS: AuraPresetMeta[] = [
  {
    id: 'none',
    name: 'No Aura',
    subtitle: 'Core theme only',
    swatches: ['#8A8F98', '#A8AEB8', '#C9CED6'],
  },
  {
    id: 'sapphire',
    name: 'Sapphire Study',
    subtitle: 'Maths cobalt and sky',
    swatches: ['#1D4ED8', '#3B82F6', '#56CCF2'],
  },
  {
    id: 'teal',
    name: 'Teal Horizon',
    subtitle: 'Science jade and cyan',
    swatches: ['#0F766E', '#14B8A6', '#5EEAD4'],
  },
  {
    id: 'amber',
    name: 'Amber Scholar',
    subtitle: 'SST brass and honey',
    swatches: ['#B45309', '#E09A2B', '#FBD38D'],
  },
  {
    id: 'violet',
    name: 'Violet Muse',
    subtitle: 'English plum and orchid',
    swatches: ['#6D28D9', '#8B5CF6', '#E19BF6'],
  },
  {
    id: 'subject',
    name: 'Subject Aura',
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
    subtitle: 'Adapts to theme and aura',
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

export function getThemeLabel(theme: ThemeId): string {
  return CORE_THEMES.find((t) => t.id === theme)?.name ?? 'Obsidian Dark';
}

export function getAuraLabel(preset: AuraPresetId): string {
  return AURA_PRESETS.find((a) => a.id === preset)?.name ?? 'No Aura';
}
