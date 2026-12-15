import { CHAPTERS, CHAPTER_MAP } from '../data/curriculum';
import { ChapterItem, SubjectId } from '../types/study';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'this',
  'that',
  'today',
  'tomorrow',
  'week',
  'goal',
  'goals',
  'block',
  'blocks',
  'study',
  'chapter',
  'chapters',
  'class',
  'cbse',
  'ncert',
  'one',
  'shot',
  'oneshot',
  'revision',
  'revise',
  'practice',
  'sprint',
  'mentor',
  'apply',
  'fix',
  'pyq',
  'pyqs',
  'mins',
  'min',
  'hour',
  'hours',
]);

const ALIAS_EXPANSIONS: Record<string, string[]> = {
  trigo: ['trigonometry'],
  trig: ['trigonometry'],
  ap: ['arithmetic', 'progressions'],
  quad: ['quadratic', 'equations'],
  refraction: ['light', 'reflection', 'refraction'],
  reflection: ['light', 'reflection', 'refraction'],
  optics: ['light', 'reflection', 'refraction'],
  mirror: ['light', 'reflection', 'refraction'],
  lens: ['light', 'reflection', 'refraction'],
  ohm: ['electricity'],
  circuit: ['electricity'],
  resistor: ['electricity'],
  magnet: ['magnetic', 'effects', 'current'],
  solenoid: ['magnetic', 'effects', 'current'],
  punnett: ['heredity'],
  mendel: ['heredity'],
  digestion: ['life', 'processes'],
  heart: ['life', 'processes'],
  nephron: ['life', 'processes'],
  respiration: ['life', 'processes'],
  brain: ['control', 'coordination'],
  neuron: ['control', 'coordination'],
  hormone: ['control', 'coordination'],
  ester: ['carbon', 'compounds'],
  soap: ['carbon', 'compounds'],
  ethanol: ['carbon', 'compounds'],
  salt: ['acids', 'bases', 'salts'],
  salts: ['acids', 'bases', 'salts'],
  ph: ['acids', 'bases', 'salts'],
  redox: ['chemical', 'reactions', 'equations'],
  bpt: ['triangles'],
  thales: ['triangles'],
  tangent: ['circles'],
  sector: ['areas', 'related', 'circles'],
  cylinder: ['surface', 'areas', 'volumes'],
  cone: ['surface', 'areas', 'volumes'],
  median: ['statistics'],
  mean: ['statistics'],
  mode: ['statistics'],
  dice: ['probability'],
  gandhi: ['nationalism', 'india'],
  napoleon: ['nationalism', 'europe'],
  soil: ['resources', 'development'],
  dam: ['water', 'resources'],
  crops: ['agriculture'],
  shg: ['money', 'credit'],
  gdp: ['sectors', 'indian', 'economy'],
  mgnrega: ['sectors', 'indian', 'economy'],
};

function tokenizeText(raw: string): string[] {
  const baseTokens = raw
    .toLowerCase()
    .replace(/[–—\-_/&,:;.!?()]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const expanded = new Set<string>(baseTokens);
  for (const t of baseTokens) {
    const extra = ALIAS_EXPANSIONS[t];
    if (extra) {
      for (const word of extra) expanded.add(word);
    }
  }
  return Array.from(expanded);
}

/**
 * Matches free-form chapter names or IDs (e.g. "Light refraction and reflection",
 * "sci-light", "trigo") against canonical CBSE curriculum chapters.
 */
export function findBestMatchingChapter(
  queryOrId?: string | null,
  subjectHint?: SubjectId
): ChapterItem | undefined {
  const raw = (queryOrId ?? '').trim();
  if (!raw) return undefined;

  if (CHAPTER_MAP[raw]) {
    return CHAPTER_MAP[raw];
  }

  const lowerRaw = raw.toLowerCase();
  const queryTokens = tokenizeText(raw);
  if (queryTokens.length === 0) return undefined;

  let best: ChapterItem | undefined;
  let bestScore = 0;

  for (const ch of CHAPTERS) {
    const nameLower = ch.name.toLowerCase();
    const nameTokens = new Set(tokenizeText(`${ch.name} ${ch.unitOrBook}`));

    let score = 0;
    if (nameLower === lowerRaw) {
      score += 100;
    } else if (nameLower.includes(lowerRaw) && lowerRaw.length >= 5) {
      score += 40;
    }

    let tokenHits = 0;
    let strongSingleHit = false;

    for (const qt of queryTokens) {
      if (nameTokens.has(qt)) {
        tokenHits++;
        score += qt.length >= 5 ? 14 : 8;
        if (qt.length >= 6) strongSingleHit = true;
      } else {
        for (const nt of nameTokens) {
          if (qt.length >= 4 && (nt.startsWith(qt) || qt.startsWith(nt))) {
            tokenHits++;
            score += 9;
            if (qt.length >= 6) strongSingleHit = true;
            break;
          }
        }
      }
    }

    if (tokenHits === 0) continue;

    if (subjectHint && ch.subjectId === subjectHint) {
      score += 10;
    }

    // Require either 2 matching words or 1 clear distinctive topic word
    const passesThreshold = tokenHits >= 2 || strongSingleHit || lowerRaw.includes('light');
    if (passesThreshold && score > bestScore) {
      bestScore = score;
      best = ch;
    }
  }

  return bestScore >= 14 ? best : undefined;
}

export function getCurriculumIndexText(includeComputer = false): string {
  return CHAPTERS.filter((ch) => includeComputer || ch.subjectId !== 'computer')
    .map((ch) => `${ch.id} | ${ch.subjectId} | ${ch.name} (${ch.difficulty})`)
    .join('\n');
}
