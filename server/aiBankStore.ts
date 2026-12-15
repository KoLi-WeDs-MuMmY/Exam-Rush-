import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  BankMcqQuestion,
  BankPyqQuestion,
  DifficultyRank,
  SubjectId,
} from '../src/types/study.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AI_BANKS_DIR = path.resolve(__dirname, '../public/banks/ai');

export const ALL_SUBJECTS: SubjectId[] = [
  'maths',
  'science',
  'sst',
  'english',
  'kannada',
  'computer',
];

export interface AiSubjectBankFile {
  subjectId: SubjectId;
  updatedAt: string;
  mcqs: BankMcqQuestion[];
  pyqs: BankPyqQuestion[];
}

export interface AiBankSubjectStats {
  mcqs: number;
  pyqs: number;
  total: number;
  byChapter: Record<string, { mcqs: number; pyqs: number }>;
  byDifficulty: Record<DifficultyRank, { mcqs: number; pyqs: number }>;
  byMarks: Record<'1' | '2' | '3' | '5', number>;
}

export interface AiManifest {
  version: number;
  updatedAt: string;
  totalMcqs: number;
  totalPyqs: number;
  subjects: Record<SubjectId, AiBankSubjectStats>;
}

export function normalizeQuestionStem(text: string): string {
  return text
    .toLowerCase()
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/[$`]/g, '')
    .replace(/[^a-z0-9\u0c80-\u0cff]+/g, ' ')
    .trim();
}

export function inferSubjectId(input: {
  subjectId?: unknown;
  chapterId?: unknown;
  subjectName?: unknown;
}): SubjectId {
  const sid = typeof input.subjectId === 'string' ? input.subjectId.trim().toLowerCase() : '';
  if (ALL_SUBJECTS.includes(sid as SubjectId)) {
    return sid as SubjectId;
  }

  const cid = typeof input.chapterId === 'string' ? input.chapterId.trim().toLowerCase() : '';
  if (cid.startsWith('math-')) return 'maths';
  if (cid.startsWith('sci-')) return 'science';
  if (cid.startsWith('sst-')) return 'sst';
  if (cid.startsWith('eng-')) return 'english';
  if (cid.startsWith('kan-')) return 'kannada';
  if (cid.startsWith('comp-')) return 'computer';

  const name = typeof input.subjectName === 'string' ? input.subjectName.toLowerCase() : '';
  if (name.includes('math')) return 'maths';
  if (name.includes('sci')) return 'science';
  if (name.includes('social') || name.includes('sst')) return 'sst';
  if (name.includes('eng')) return 'english';
  if (name.includes('kan')) return 'kannada';
  if (name.includes('comp')) return 'computer';
  return 'maths';
}

function getSubjectFilePath(subjectId: SubjectId): string {
  return path.join(AI_BANKS_DIR, `${subjectId}.json`);
}

function getManifestPath(): string {
  return path.join(AI_BANKS_DIR, 'manifest.json');
}

function emptySubjectStats(): AiBankSubjectStats {
  return {
    mcqs: 0,
    pyqs: 0,
    total: 0,
    byChapter: {},
    byDifficulty: {
      board: { mcqs: 0, pyqs: 0 },
      exemplar: { mcqs: 0, pyqs: 0 },
      hots: { mcqs: 0, pyqs: 0 },
    },
    byMarks: { '1': 0, '2': 0, '3': 0, '5': 0 },
  };
}

function computeSubjectStats(data: AiSubjectBankFile): AiBankSubjectStats {
  const stats = emptySubjectStats();
  stats.mcqs = data.mcqs.length;
  stats.pyqs = data.pyqs.length;
  stats.total = stats.mcqs + stats.pyqs;

  for (const m of data.mcqs) {
    const ch = stats.byChapter[m.chapterId] ?? { mcqs: 0, pyqs: 0 };
    ch.mcqs += 1;
    stats.byChapter[m.chapterId] = ch;
    const rank: DifficultyRank = m.difficultyRank ?? 'hots';
    stats.byDifficulty[rank].mcqs += 1;
  }

  for (const p of data.pyqs) {
    const ch = stats.byChapter[p.chapterId] ?? { mcqs: 0, pyqs: 0 };
    ch.pyqs += 1;
    stats.byChapter[p.chapterId] = ch;
    const rank: DifficultyRank = p.difficultyRank ?? 'hots';
    stats.byDifficulty[rank].pyqs += 1;
    const mk = String(p.marks) as '1' | '2' | '3' | '5';
    if (mk in stats.byMarks) {
      stats.byMarks[mk] += 1;
    }
  }

  return stats;
}

function writeJsonAtomic(filePath: string, payload: unknown) {
  const tmpPath = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.warn('AI bank write skipped:', err instanceof Error ? err.message : err);
  }
}

export function ensureAiBankFiles(): void {
  try {
    fs.mkdirSync(AI_BANKS_DIR, { recursive: true });
    const now = new Date().toISOString();

    for (const subj of ALL_SUBJECTS) {
      const fp = getSubjectFilePath(subj);
      if (!fs.existsSync(fp)) {
        const initial: AiSubjectBankFile = {
          subjectId: subj,
          updatedAt: now,
          mcqs: [],
          pyqs: [],
        };
        writeJsonAtomic(fp, initial);
      }
    }

    rebuildAiManifest();
  } catch (err) {
    console.warn('AI bank directory init skipped:', err instanceof Error ? err.message : err);
  }
}

export function readAiSubjectBank(subjectId: SubjectId): AiSubjectBankFile {
  ensureAiBankFilesIfMissingOnly();
  const fp = getSubjectFilePath(subjectId);
  try {
    const raw = fs.readFileSync(fp, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AiSubjectBankFile>;
    return {
      subjectId,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      mcqs: Array.isArray(parsed.mcqs) ? parsed.mcqs : [],
      pyqs: Array.isArray(parsed.pyqs) ? parsed.pyqs : [],
    };
  } catch {
    return {
      subjectId,
      updatedAt: new Date().toISOString(),
      mcqs: [],
      pyqs: [],
    };
  }
}

function ensureAiBankFilesIfMissingOnly(): void {
  try {
    if (!fs.existsSync(AI_BANKS_DIR)) {
      fs.mkdirSync(AI_BANKS_DIR, { recursive: true });
    }
    const now = new Date().toISOString();
    for (const subj of ALL_SUBJECTS) {
      const fp = getSubjectFilePath(subj);
      if (!fs.existsSync(fp)) {
        writeJsonAtomic(fp, {
          subjectId: subj,
          updatedAt: now,
          mcqs: [],
          pyqs: [],
        });
      }
    }
  } catch (err) {
    console.warn('AI bank lazy init skipped:', err instanceof Error ? err.message : err);
  }
}

export function rebuildAiManifest(): AiManifest {
  ensureAiBankFilesIfMissingOnly();
  const subjects = {} as Record<SubjectId, AiBankSubjectStats>;
  let totalMcqs = 0;
  let totalPyqs = 0;

  for (const subj of ALL_SUBJECTS) {
    const bank = readAiSubjectBank(subj);
    const stats = computeSubjectStats(bank);
    subjects[subj] = stats;
    totalMcqs += stats.mcqs;
    totalPyqs += stats.pyqs;
  }

  let prevVersion = 1;
  try {
    const prev = JSON.parse(fs.readFileSync(getManifestPath(), 'utf8')) as Partial<AiManifest>;
    if (typeof prev.version === 'number') prevVersion = prev.version + 1;
  } catch {
    // start at 1
  }

  const manifest: AiManifest = {
    version: prevVersion,
    updatedAt: new Date().toISOString(),
    totalMcqs,
    totalPyqs,
    subjects,
  };
  writeJsonAtomic(getManifestPath(), manifest);
  return manifest;
}

export function readAiManifest(): AiManifest {
  try {
    const raw = fs.readFileSync(getManifestPath(), 'utf8');
    return JSON.parse(raw) as AiManifest;
  } catch {
    return rebuildAiManifest();
  }
}

export function saveAiGeneratedQuestions(options: {
  subjectId: SubjectId;
  mcqs?: BankMcqQuestion[];
  pyqs?: BankPyqQuestion[];
}): { addedMcqs: number; addedPyqs: number; totalSubjectMcqs: number; totalSubjectPyqs: number } {
  const { subjectId, mcqs = [], pyqs = [] } = options;
  const bank = readAiSubjectBank(subjectId);

  const seenMcqStems = new Set(bank.mcqs.map((m) => normalizeQuestionStem(m.questionText)));
  const seenMcqIds = new Set(bank.mcqs.map((m) => m.id));
  let addedMcqs = 0;

  for (const m of mcqs) {
    const stem = normalizeQuestionStem(m.questionText || '');
    if (!stem || seenMcqStems.has(stem)) continue;
    let id = m.id || `ai-${subjectId}-mcq-${Date.now()}-${addedMcqs}`;
    while (seenMcqIds.has(id)) {
      id = `${id}-${Math.floor(Math.random() * 1000)}`;
    }
    seenMcqStems.add(stem);
    seenMcqIds.add(id);
    bank.mcqs.push({
      ...m,
      id,
      subjectId,
      difficultyRank: m.difficultyRank ?? 'hots',
      sourceRef: m.sourceRef || 'AI Bank · Auto-Saved',
    });
    addedMcqs += 1;
  }

  const seenPyqStems = new Set(bank.pyqs.map((p) => normalizeQuestionStem(p.questionText)));
  const seenPyqIds = new Set(bank.pyqs.map((p) => p.id));
  let addedPyqs = 0;

  for (const p of pyqs) {
    const stem = normalizeQuestionStem(p.questionText || '');
    if (!stem || seenPyqStems.has(stem)) continue;
    let id = p.id || `ai-${subjectId}-pyq-${Date.now()}-${addedPyqs}`;
    while (seenPyqIds.has(id)) {
      id = `${id}-${Math.floor(Math.random() * 1000)}`;
    }
    seenPyqStems.add(stem);
    seenPyqIds.add(id);
    bank.pyqs.push({
      ...p,
      id,
      subjectId,
      difficultyRank: p.difficultyRank ?? 'hots',
      sourceRef: p.sourceRef || 'AI Bank · Auto-Saved',
    });
    addedPyqs += 1;
  }

  if (addedMcqs > 0 || addedPyqs > 0) {
    bank.updatedAt = new Date().toISOString();
    writeJsonAtomic(getSubjectFilePath(subjectId), bank);
    rebuildAiManifest();
  }

  return {
    addedMcqs,
    addedPyqs,
    totalSubjectMcqs: bank.mcqs.length,
    totalSubjectPyqs: bank.pyqs.length,
  };
}

export function cleanAndDeduplicateBank(subjectId: SubjectId): { mcqsCount: number; pyqsCount: number } {
  const bank = readAiSubjectBank(subjectId);
  const seenMcqStems = new Set<string>();
  const uniqueMcqs: BankMcqQuestion[] = [];
  for (const m of bank.mcqs) {
    const stem = normalizeQuestionStem(m.questionText || '');
    if (!stem || seenMcqStems.has(stem)) continue;
    seenMcqStems.add(stem);
    uniqueMcqs.push(m);
  }

  const seenPyqStems = new Set<string>();
  const uniquePyqs: BankPyqQuestion[] = [];
  for (const p of bank.pyqs) {
    const stem = normalizeQuestionStem(p.questionText || '');
    if (!stem || seenPyqStems.has(stem)) continue;
    seenPyqStems.add(stem);
    uniquePyqs.push(p);
  }

  if (uniqueMcqs.length !== bank.mcqs.length || uniquePyqs.length !== bank.pyqs.length) {
    bank.mcqs = uniqueMcqs;
    bank.pyqs = uniquePyqs;
    bank.updatedAt = new Date().toISOString();
    writeJsonAtomic(getSubjectFilePath(subjectId), bank);
    rebuildAiManifest();
  }

  return { mcqsCount: bank.mcqs.length, pyqsCount: bank.pyqs.length };
}

