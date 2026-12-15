export function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function lcm(a, b) {
  return Math.abs(a * b) / gcd(a, b);
}

export function fracStr(num, den) {
  if (den === 0) return '0';
  const sign = (num < 0) !== (den < 0) ? '-' : '';
  const n = Math.abs(num);
  const d = Math.abs(den);
  const g = gcd(n, d);
  const rn = n / g;
  const rd = d / g;
  if (rd === 1) return `${sign}${rn}`;
  return `${sign}\\frac{${rn}}{${rd}}`;
}

export function plainFrac(num, den) {
  if (den === 0) return '0';
  const sign = (num < 0) !== (den < 0) ? '-' : '';
  const n = Math.abs(num);
  const d = Math.abs(den);
  const g = gcd(n, d);
  const rn = n / g;
  const rd = d / g;
  if (rd === 1) return `${sign}${rn}`;
  return `${sign}${rn}/${rd}`;
}

export function simplifySqrt(n) {
  let out = 1;
  let inside = Math.abs(n);
  for (let p = 2; p * p <= inside; p++) {
    while (inside % (p * p) === 0) {
      out *= p;
      inside /= p * p;
    }
  }
  if (inside === 1) return `${out}`;
  if (out === 1) return `\\sqrt{${inside}}`;
  return `${out}\\sqrt{${inside}}`;
}

export function normalizeStem(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/[$`]/g, '')
    .replace(/[^a-z0-9\u0c80-\u0cff]+/g, ' ')
    .trim();
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function uniqOpts(seedKey, correct, candidates) {
  const cStr = String(correct).trim();
  const seen = new Set([cStr]);
  const distractors = [];
  for (const cand of candidates) {
    const s = String(cand).trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    distractors.push(s);
    if (distractors.length === 3) break;
  }
  let fallbackN = 1;
  while (distractors.length < 3) {
    const fb = `${cStr} (${fallbackN++})`;
    if (!seen.has(fb)) {
      seen.add(fb);
      distractors.push(fb);
    }
  }
  const slot = hashSeed(seedKey) % 4;
  const opts = [...distractors];
  opts.splice(slot, 0, cStr);
  return {
    options: [opts[0], opts[1], opts[2], opts[3]],
    correctIndex: slot,
  };
}

export function makeMcq({
  id,
  chapterId,
  yearTag,
  difficultyRank,
  sourceRef,
  questionText,
  correct,
  distractors,
  explanation,
  diagram,
}) {
  const { options, correctIndex } = uniqOpts(id + questionText, correct, distractors);
  const item = {
    id,
    subjectId: 'maths',
    chapterId,
    yearTag,
    difficultyRank,
    sourceRef,
    questionText,
    options,
    correctIndex,
    explanation,
  };
  if (diagram) item.diagram = diagram;
  return item;
}

export function makePyq({
  id,
  chapterId,
  marks,
  yearTag,
  difficultyRank,
  sourceRef,
  questionText,
  hint,
  keyPoints,
  modelAnswer,
  diagram,
}) {
  const item = {
    id,
    subjectId: 'maths',
    chapterId,
    marks,
    yearTag,
    difficultyRank,
    sourceRef,
    questionText,
    hint,
    keyPoints,
    modelAnswer,
  };
  if (diagram) item.diagram = diagram;
  return item;
}

export function finalizeChapter(chapterId, mcqs, pyqs) {
  const seenMcqStems = new Set();
  const seenMcqIds = new Set();
  const uniqueMcqs = [];
  for (const m of mcqs) {
    const stem = normalizeStem(m.questionText);
    if (!stem || seenMcqStems.has(stem) || seenMcqIds.has(m.id)) {
      throw new Error(`[${chapterId}] Duplicate MCQ detected: ${m.id} :: ${m.questionText.slice(0, 80)}`);
    }
    if (new Set(m.options).size !== 4) {
      throw new Error(`[${chapterId}] Non-distinct options in MCQ ${m.id}: ${JSON.stringify(m.options)}`);
    }
    seenMcqStems.add(stem);
    seenMcqIds.add(m.id);
    uniqueMcqs.push(m);
  }

  const seenPyqStems = new Set();
  const seenPyqIds = new Set();
  const uniquePyqs = [];
  for (const p of pyqs) {
    const stem = normalizeStem(p.questionText);
    if (!stem || seenPyqStems.has(stem) || seenPyqIds.has(p.id)) {
      throw new Error(`[${chapterId}] Duplicate PYQ detected: ${p.id} :: ${p.questionText.slice(0, 80)}`);
    }
    seenPyqStems.add(stem);
    seenPyqIds.add(p.id);
    uniquePyqs.push(p);
  }

  if (uniqueMcqs.length < 104) {
    throw new Error(`[${chapterId}] Expected >= 104 unique MCQs, got ${uniqueMcqs.length}`);
  }
  if (uniquePyqs.length < 52) {
    throw new Error(`[${chapterId}] Expected >= 52 unique PYQs, got ${uniquePyqs.length}`);
  }

  return {
    chapterId,
    mcqs: uniqueMcqs,
    pyqs: uniquePyqs,
  };
}
