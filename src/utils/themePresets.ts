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

export const CORE_THEMES: ThemeMeta[] = [
  {
    id: 'dark',
    name: 'Obsidian Dark',
    subtitle: 'Midnight slate & champagne glass',
    isLight: false,
    swatches: {
      canvas: '#080A10',
      card: '#161B26',
      orb1: '#6366F1',
      orb2: '#C7B8A1',
      accent: '#E2DACB',
    },
  },
  {
    id: 'light',
    name: 'Stone Light',
    subtitle: 'Sunlit gallery glass & warm ink',
    isLight: true,
    swatches: {
      canvas: '#F3EFE6',
      card: '#FFFFFF',
      orb1: '#F59E0B',
      orb2: '#38BDF8',
      accent: '#1E293B',
    },
  },
  {
    id: 'obsidian',
    name: 'Deep Obsidian',
    subtitle: 'OLED pitch black & prism rim',
    isLight: false,
    swatches: {
      canvas: '#020306',
      card: '#0D111A',
      orb1: '#3B82F6',
      orb2: '#A855F7',
      accent: '#E2E8F0',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald Aurora',
    subtitle: 'Deep forest teal & mint glow',
    isLight: false,
    swatches: {
      canvas: '#041713',
      card: '#0B2B23',
      orb1: '#10B981',
      orb2: '#22D3EE',
      accent: '#A7F3D0',
    },
  },
  {
    id: 'amber',
    name: 'Solar Amber',
    subtitle: 'Burnished bronze & sunset glow',
    isLight: false,
    swatches: {
      canvas: '#150D06',
      card: '#27170B',
      orb1: '#F59E0B',
      orb2: '#FB7185',
      accent: '#FDE68A',
    },
  },
];

export const AURA_PRESETS: AuraPresetMeta[] = [
  {
    id: 'none',
    name: 'Base Theme',
    subtitle: 'Pure selected theme palette',
    swatches: ['#64748B', '#94A3B8', '#CBD5E1'],
  },
  {
    id: 'sapphire',
    name: 'Sapphire Study',
    subtitle: 'Maths deck cobalt & sky orbs',
    swatches: ['#1D4ED8', '#2563EB', '#38BDF8'],
  },
  {
    id: 'teal',
    name: 'Teal Horizon',
    subtitle: 'Science deck teal & cyan glow',
    swatches: ['#0D9488', '#0891B2', '#2DD4BF'],
  },
  {
    id: 'amber',
    name: 'Amber Scholar',
    subtitle: 'SST deck warm gold & bronze',
    swatches: ['#D97706', '#B45309', '#FBBF24'],
  },
  {
    id: 'violet',
    name: 'Violet Muse',
    subtitle: 'English deck royal violet & plum',
    swatches: ['#7C3AED', '#6D28D9', '#E879F9'],
  },
  {
    id: 'subject',
    name: 'Subject Aura',
    subtitle: 'Shifts dynamically per active subject',
    swatches: ['#2563EB', '#0D9488', '#7C3AED'],
  },
];

export const EFFECT_LEVELS: EffectLevelMeta[] = [
  {
    id: 'luminous',
    name: 'Luminous 3D',
    subtitle: '3D tilt, ambient orbs & sheen',
  },
  {
    id: 'balanced',
    name: 'Soft Glass',
    subtitle: 'Gentle depth & subtle orbs',
  },
  {
    id: 'minimal',
    name: 'Calm',
    subtitle: 'Static surfaces, zero tilt',
  },
];

export const SOUND_PACKS: SoundPackMeta[] = [
  {
    id: 'auto',
    name: 'Match Theme',
    subtitle: 'Adapts automatically to theme & aura',
  },
  {
    id: 'crystal',
    name: 'Crystal Glass',
    subtitle: 'Pure harmonic bells & silky flips',
  },
  {
    id: 'warm',
    name: 'Warm Rhodes',
    subtitle: 'Mellow fifths & analog resonance',
  },
  {
    id: 'organic',
    name: 'Bamboo & Wood',
    subtitle: 'Soft pentatonic marimba plucks',
  },
  {
    id: 'crisp',
    name: 'Tactile Minimal',
    subtitle: 'Clean studio clicks & brisk chimes',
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
  return AURA_PRESETS.find((a) => a.id === preset)?.name ?? 'Base Theme';
}
