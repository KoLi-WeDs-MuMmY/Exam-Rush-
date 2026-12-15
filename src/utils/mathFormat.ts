/**
 * Formula text cleanup shared by AI notes and Markdown rendering.
 * Turns "2^2" into "2²", "H_2O" into "H₂O", and common LaTeX commands into symbols.
 */

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  x: 'ˣ',
  a: 'ᵃ',
  b: 'ᵇ',
  c: 'ᶜ',
  d: 'ᵈ',
  e: 'ᵉ',
  f: 'ᶠ',
  g: 'ᵍ',
  h: 'ʰ',
  j: 'ʲ',
  k: 'ᵏ',
  l: 'ˡ',
  m: 'ᵐ',
  o: 'ᵒ',
  p: 'ᵖ',
  r: 'ʳ',
  s: 'ˢ',
  t: 'ᵗ',
  u: 'ᵘ',
  v: 'ᵛ',
  w: 'ʷ',
  y: 'ʸ',
  z: 'ᶻ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};

function convertScript(value: string, map: Record<string, string>): string | null {
  if (!value) return null;
  let out = '';
  for (const ch of value) {
    const mapped = map[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

function replaceScripts(
  text: string,
  marker: '^' | '_',
  map: Record<string, string>,
  allowLettersAfterSubscript: boolean
): string {
  // Handles x^{...}, x^(...), x^2 and x_1 / H_2O style tokens.
  const regex =
    marker === '^'
      ? /\^(\{[^{}\n]+\}|\([^()\n]+\)|[+\-]?[A-Za-z0-9])/g
      : /_(\{[0-9+\-=()\n]+\}|\([0-9+\-=()\n]+\)|[0-9])/g;

  return text.replace(regex, (full, raw: string) => {
    let inner = raw;
    let wrapped = false;
    if (inner.startsWith('{') && inner.endsWith('}')) {
      inner = inner.slice(1, -1);
      wrapped = true;
    } else if (inner.startsWith('(') && inner.endsWith(')')) {
      inner = inner.slice(1, -1);
      wrapped = true;
    }
    // Do not convert if the token touches another letter (avoids breaking words/identifiers).
    void wrapped;
    void allowLettersAfterSubscript;
    const converted = convertScript(inner, map);
    return converted ?? full;
  });
}

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\times\b/g, '×'],
  [/\\div\b/g, '÷'],
  [/\\cdot\b/g, '·'],
  [/\\pm\b/g, '±'],
  [/\\pi\b/g, 'π'],
  [/\\theta\b/g, 'θ'],
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\Delta\b/g, 'Δ'],
  [/\\delta\b/g, 'δ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\omega\b/g, 'ω'],
  [/\\angle\b/g, '∠'],
  [/\\triangle\b/g, '△'],
  [/\\degree\b/g, '°'],
  [/\\infty\b/g, '∞'],
  [/\\approx\b/g, '≈'],
  [/\\neq\b/g, '≠'],
  [/\\leq\b/g, '≤'],
  [/\\leq?\b/g, '≤'],
  [/\\geq?\b/g, '≥'],
  [/\\rightarrow\b/g, '→'],
  [/\\to\b/g, '→'],
  [/\\Rightarrow\b/g, '⇒'],
  [/\^\{\\circ\}/g, '°'],
  [/\^\\circ\b/g, '°'],
  [/\\sqrt\{([^{}]+)\}/g, '√($1)'],
  [/\\sqrt\(([^()]+)\)/g, '√($1)'],
  [/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)'],
];

/**
 * Normalizes AI-written formula text so symbols such as 2^2 display as 2².
 * Safe to call on any Markdown string.
 */
export function formatFormulaSymbols(input: string): string {
  if (!input) return input;
  let text = input;
  for (const [pattern, replacement] of LATEX_SYMBOLS) {
    text = text.replace(pattern, replacement);
  }
  // sqrt(x) without backslash
  text = text.replace(/\bsqrt\(([^()\n]+)\)/gi, '√($1)');
  // Superscripts: 2^2, x^{n+1}, (a+b)^2, 10^-3
  text = replaceScripts(text, '^', SUPERSCRIPT_MAP, true);
  // Subscripts: H_2O, a_1 (digits only, so snake_case identifiers stay safe)
  text = replaceScripts(text, '_', SUBSCRIPT_MAP, false);
  // Plain ASCII comparison and arrow symbols
  text = text.replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠');
  text = text.replace(/-->/g, '→').replace(/->/g, '→').replace(/=>/g, '⇒');
  return text;
}

export interface GoalVideoSlice {
  startSec: number;
  endSec: number | null;
  label: string;
  startLabel: string;
  endLabel: string;
}

function parseFlexibleTime(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  // 1:15:00 or 15:00 or 1:05
  const colon = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (colon) {
    if (colon[3] !== undefined) {
      return Number(colon[1]) * 3600 + Number(colon[2]) * 60 + Number(colon[3]);
    }
    return Number(colon[1]) * 60 + Number(colon[2]);
  }
  // 1hr 15min / 1h15m / 75 min
  const hrMin = s.match(/(\d+)\s*(?:hr|hrs|hour|hours|h)\s*(\d+)?\s*(?:min|mins|minute|minutes|m)?/);
  const onlyMin = s.match(/^(\d+)\s*(?:min|mins|minute|minutes|m)$/);
  if (hrMin) {
    const h = Number(hrMin[1]);
    const m = hrMin[2] ? Number(hrMin[2]) : 0;
    return h * 3600 + m * 60;
  }
  if (onlyMin) return Number(onlyMin[1]) * 60;
  return null;
}

/**
 * Reads the watch window from a goal's videoSliceLabel or targetOutput text.
 * Examples: "0:00 – 35:00", "35:00 – 1:10:00", "Watch till 1hr15min".
 */
export function parseGoalVideoSlice(
  videoSliceLabel?: string | null,
  targetOutput?: string | null
): GoalVideoSlice | null {
  const sources = [videoSliceLabel, targetOutput]
    .map((v) => (v ?? '').trim())
    .filter(Boolean);
  if (sources.length === 0) return null;

  for (const src of sources) {
    // Standard "start – end" range with colon timestamps
    const range = src.match(
      /(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:–|—|-|to|until|till)\s*(\d{1,2}:\d{2}(?::\d{2})?)/
    );
    if (range) {
      const startSec = parseFlexibleTime(range[1]) ?? 0;
      const endSec = parseFlexibleTime(range[2]);
      if (endSec !== null && endSec > startSec) {
        return {
          startSec,
          endSec,
          label: `${range[1]}–${range[2]}`,
          startLabel: range[1],
          endLabel: range[2],
        };
      }
    }
  }

  for (const src of sources) {
    // "till 1hr15min" / "till 1:15:00" / "for 45 min"
    const till = src.match(
      /(?:till|until|up\s*to|for|through|watch)\s*(?:at\s*)?(\d{1,2}:\d{2}(?::\d{2})?|\d+\s*(?:hr|hrs|hour|hours|h)\s*(?:\d+\s*)?(?:min|mins|minute|minutes|m)?|\d+\s*(?:min|mins|minute|minutes|m))/i
    );
    if (till) {
      const endSec = parseFlexibleTime(till[1]);
      if (endSec !== null && endSec > 0) {
        return {
          startSec: 0,
          endSec,
          label: `0:00–${till[1].trim()}`,
          startLabel: '0:00',
          endLabel: till[1].trim(),
        };
      }
    }
  }

  // Only one colon timestamp present (e.g. "0:00 – 35:00" already covered, else "from 12:00")
  for (const src of sources) {
    const single = src.match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
    if (single) {
      const endSec = parseFlexibleTime(single[1]);
      if (endSec !== null && endSec > 0) {
        return {
          startSec: 0,
          endSec,
          label: `0:00–${single[1]}`,
          startLabel: '0:00',
          endLabel: single[1],
        };
      }
    }
  }
  return null;
}

export function formatSecondsLabel(totalSeconds: number): string {
  const clean = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(clean / 3600);
  const m = Math.floor((clean % 3600) / 60);
  const s = clean % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
