import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  ALL_SUBJECTS,
  cleanAndDeduplicateBank,
  ensureAiBankFiles,
  inferSubjectId,
  normalizeQuestionStem,
  readAiManifest,
  readAiSubjectBank,
  saveAiGeneratedQuestions,
} from './server/aiBankStore.ts';
import { CHAPTER_MAP, SUBJECT_MAP } from './src/data/curriculum.ts';
import { findBestMatchingChapter, getCurriculumIndexText } from './src/utils/chapterMatcher.ts';
import { formatFormulaSymbols } from './src/utils/mathFormat.ts';
import type { BankMcqQuestion, BankPyqQuestion, SubjectId } from './src/types/study.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_INPUT_CHARS = 1200;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const HIGH_QUOTA_MODEL_POOL = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
] as const;
const MODEL_COOLDOWN_MS = 25_000;
const MODEL_ATTEMPT_TIMEOUT_MS = 42_000;

interface ModelCooldownEntry {
  until: number;
  reason: string;
  hits: number;
}

interface ModelTelemetryEntry {
  lastSuccessAt: number | null;
  successCount: number;
  failoverCount: number;
}

const modelCooldowns = new Map<string, ModelCooldownEntry>();
const modelTelemetry = new Map<string, ModelTelemetryEntry>();

function resolveModel(choice?: string): string {
  if (choice === 'gemini-3.5-flash-lite') return 'gemini-3.5-flash-lite';
  if (choice === 'gemini-flash-latest') return 'gemini-flash-latest';
  return 'gemini-4-hydrogen';
}

function isTransientHighDemandError(msg: string): boolean {
  return /429|503|RESOURCE_EXHAUSTED|high demand|overloaded|UNAVAILABLE|quota|MODEL_TIMEOUT|ETIMEDOUT|ECONNRESET|fetch failed|404|NOT_FOUND|no longer available|not supported|deprecated/i.test(
    msg
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`MODEL_TIMEOUT: ${label} exceeded ${ms}ms`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function sanitizeConfigForModel(model: string, config: any, preferredChoice?: string): any {
  const next = config && typeof config === 'object' ? { ...config } : {};
  if (model.startsWith('gemini-4-')) {
    delete next.temperature;
    delete next.topP;
    delete next.topK;
    delete next.candidateCount;
    const rawThinking = next.thinkingConfig && typeof next.thinkingConfig === 'object' ? { ...next.thinkingConfig } : {};
    delete rawThinking.thinkingBudget;
    if (!rawThinking.thinkingLevel || rawThinking.thinkingLevel === ThinkingLevel.MINIMAL) {
      rawThinking.thinkingLevel =
        preferredChoice === 'flash' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
    }
    next.thinkingConfig = rawThinking;
    return next;
  }
  if (next.thinkingConfig) {
    delete next.thinkingConfig;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function safeParseAiJson<T>(rawText: string | undefined, fallback: T): T {
  const raw = (rawText ?? '').trim();
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // Ignore inner slice parse error
      }
    }
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      try {
        return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1)) as T;
      } catch {
        // Ignore inner array parse error
      }
    }
    return fallback;
  }
}

function markModelCooldown(model: string, reason: string) {
  const prev = modelCooldowns.get(model);
  modelCooldowns.set(model, {
    until: Date.now() + MODEL_COOLDOWN_MS,
    reason: reason.slice(0, 160),
    hits: (prev?.hits ?? 0) + 1,
  });
  const tel = modelTelemetry.get(model) ?? {
    lastSuccessAt: null,
    successCount: 0,
    failoverCount: 0,
  };
  tel.failoverCount += 1;
  modelTelemetry.set(model, tel);
}

function markModelSuccess(model: string) {
  modelCooldowns.delete(model);
  const tel = modelTelemetry.get(model) ?? {
    lastSuccessAt: null,
    successCount: 0,
    failoverCount: 0,
  };
  tel.lastSuccessAt = Date.now();
  tel.successCount += 1;
  modelTelemetry.set(model, tel);
}

function getOrderedCandidateModels(preferredModel?: string): string[] {
  const primary = resolveModel(preferredModel);
  const all = Array.from(new Set([primary, ...HIGH_QUOTA_MODEL_POOL]));
  const now = Date.now();
  const healthy = all.filter((m) => (modelCooldowns.get(m)?.until ?? 0) <= now);
  const cooling = all
    .filter((m) => (modelCooldowns.get(m)?.until ?? 0) > now)
    .sort((a, b) => (modelCooldowns.get(a)?.until ?? 0) - (modelCooldowns.get(b)?.until ?? 0));
  return [...healthy, ...cooling];
}

async function generateContentWithRetry(ai: GoogleGenAI, options: {
  contents: any;
  config?: any;
  preferredModel?: string;
}) {
  const orderedModels = getOrderedCandidateModels(options.preferredModel);
  const preferredPrimary = orderedModels[0];

  let lastErr: unknown = null;
  for (let pass = 0; pass < 2; pass++) {
    const candidates = pass === 0 ? orderedModels : orderedModels.slice().reverse();
    if (pass === 1) {
      await new Promise((r) => setTimeout(r, 650 + Math.floor(Math.random() * 250)));
    }
    for (const m of candidates) {
      try {
        const resp = await withTimeout(
          ai.models.generateContent({
            model: m,
            contents: options.contents,
            config: sanitizeConfigForModel(m, options.config, options.preferredModel),
          }),
          MODEL_ATTEMPT_TIMEOUT_MS,
          m
        );
        markModelSuccess(m);
        return {
          response: resp,
          modelUsed: m,
          fallbackSwitched: m !== preferredPrimary || pass > 0,
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (isTransientHighDemandError(msg)) {
          markModelCooldown(m, msg);
          continue;
        }
        throw err;
      }
    }
  }
  throw lastErr;
}

function clampInput(val: unknown, maxLen = MAX_INPUT_CHARS): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function formatAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/429|RESOURCE_EXHAUSTED|high demand|overloaded|MODEL_TIMEOUT/i.test(raw)) {
    return {
      status: 429,
      message: 'All backup Gemini models are temporarily congested. Retry in a few seconds.',
    };
  }
  if (/403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(raw)) {
    return {
      status: 400,
      message: 'Gemini API key is missing or invalid. Check Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || 'Failed to get a response from Gemini AI.',
  };
}

const MAX_IMAGE_BASE64_CHARS = 3_200_000;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function extractImageParts(body: Record<string, unknown> | undefined): Array<{
  inlineData: { mimeType: string; data: string };
}> {
  const parts: Array<{ inlineData: { mimeType: string; data: string } }> = [];

  if (Array.isArray(body?.images)) {
    for (const img of body.images.slice(0, 4)) {
      if (!img || typeof img !== 'object') continue;
      const rec = img as Record<string, unknown>;
      const rawBase64 = typeof rec.base64 === 'string' ? rec.base64.trim() : '';
      const rawMime = typeof rec.mimeType === 'string' ? rec.mimeType.trim() : '';
      if (rawBase64 && ALLOWED_IMAGE_MIMES.has(rawMime) && rawBase64.length <= MAX_IMAGE_BASE64_CHARS) {
        parts.push({ inlineData: { mimeType: rawMime, data: rawBase64 } });
      }
    }
  }

  if (parts.length === 0) {
    const rawBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const rawMime = typeof body?.imageMimeType === 'string' ? body.imageMimeType.trim() : '';
    if (rawBase64 && ALLOWED_IMAGE_MIMES.has(rawMime) && rawBase64.length <= MAX_IMAGE_BASE64_CHARS) {
      parts.push({ inlineData: { mimeType: rawMime, data: rawBase64 } });
    }
  }

  return parts;
}

function extractImagePart(body: Record<string, unknown> | undefined): {
  inlineData: { mimeType: string; data: string };
} | null {
  return extractImageParts(body)[0] ?? null;
}

async function startServer() {
  try {
    ensureAiBankFiles();
  } catch (err) {
    console.warn('AI bank init skipped:', err instanceof Error ? err.message : err);
  }
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.get('/api/ai/model-health', (_req: Request, res: Response) => {
    const now = Date.now();
    const models = HIGH_QUOTA_MODEL_POOL.map((id) => {
      const cd = modelCooldowns.get(id);
      const tel = modelTelemetry.get(id);
      const cooldownRemainingMs = cd && cd.until > now ? cd.until - now : 0;
      return {
        id,
        status: cooldownRemainingMs > 0 ? 'cooldown' : 'ready',
        cooldownRemainingSeconds: Math.ceil(cooldownRemainingMs / 1000),
        lastReason: cd?.reason || null,
        successCount: tel?.successCount ?? 0,
        failoverCount: tel?.failoverCount ?? 0,
      };
    });
    const activeRecommended =
      models.find((m) => m.status === 'ready')?.id ?? HIGH_QUOTA_MODEL_POOL[0];
    res.json({ models, activeRecommended });
  });

  app.get('/api/ai-bank/manifest', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(readAiManifest());
  });

  app.get('/api/ai-bank/:subjectId', (req: Request, res: Response) => {
    const raw = String(req.params.subjectId || '').trim().toLowerCase() as SubjectId;
    if (!ALL_SUBJECTS.includes(raw)) {
      res.status(400).json({ error: 'Invalid subjectId.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(readAiSubjectBank(raw));
  });

  // 1. Generate CBSE Class 10 PYQ Practice Deck (3 structured questions)
  app.post('/api/ai/practice-generate', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const subjectName = clampInput(req.body?.subjectName, 80);
    const subjectCode = clampInput(req.body?.subjectCode, 20);
    const chapterName = clampInput(req.body?.chapterName, 140);
    const unitOrBook = clampInput(req.body?.unitOrBook, 100);
    const weightageLabel = clampInput(req.body?.weightageLabel, 60);
    const marksFilter = req.body?.marksFilter;

    if (!subjectName || !chapterName) {
      res.status(400).json({ error: 'Select a valid CBSE Class 10 subject and chapter.' });
      return;
    }

    const marksInstruction =
      marksFilter === 1 || marksFilter === 2 || marksFilter === 3 || marksFilter === 5
        ? `All 3 questions MUST carry ${marksFilter} marks each.`
        : 'Include a mix of 1-mark, 3-mark, and 5-mark board exam style questions.';

    const prompt = [
      `Create 3 high-probability CBSE Class 10 Board Exam (2026-27) PYQ-style questions for:`,
      `Subject: ${subjectName} (Code ${subjectCode})`,
      `Chapter: ${chapterName} (${unitOrBook}, Weightage: ${weightageLabel})`,
      marksInstruction,
      `For each question include a short 1-line hint, 2 to 4 crisp CBSE marking-scheme keywords/steps, and a clean simple-English model answer.`,
    ].join('\n');

    try {
      const { response, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an experienced CBSE Class 10 board examiner. Output strictly valid JSON matching the schema. Use clear, simple English suitable for a student rebuilding from 0% mastery.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    marks: { type: Type.INTEGER },
                    questionText: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    keyPoints: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    modelAnswer: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseAiJson<{ questions?: any[] }>(response.text, { questions: [] });
      const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions.slice(0, 3) : [];
      const targetSubject = inferSubjectId({
        subjectId: req.body?.subjectId,
        chapterId: req.body?.chapterId,
        subjectName,
      });
      const targetChapterId = clampInput(req.body?.chapterId, 64) || `${targetSubject}-general`;
      const questions = rawQuestions.map((q: Record<string, unknown>, idx: number) => {
        const rawM = Number(q.marks);
        const validMarks: 1 | 2 | 3 | 5 =
          rawM === 1 || rawM === 2 || rawM === 3 || rawM === 5 ? rawM : 3;
        const kp = Array.isArray(q.keyPoints)
          ? q.keyPoints.map((k) => clampInput(k, 160)).filter(Boolean).slice(0, 5)
          : [];
        return {
          id: clampInput(q.id, 48) || `ai-${targetSubject}-pyq-${Date.now()}-${idx}`,
          marks: validMarks,
          questionText: clampInput(q.questionText, 600),
          hint: clampInput(q.hint, 240) || 'Write step-by-step using NCERT keywords.',
          keyPoints: kp.length > 0 ? kp : ['State theorem/concept', 'Write key steps'],
          modelAnswer: clampInput(q.modelAnswer, 900) || 'Write structured CBSE answer.',
        };
      });

      const pyqsToSave: BankPyqQuestion[] = questions
        .filter((q: { questionText: string }) => q.questionText.length > 0)
        .map((q: Record<string, any>) => ({
          id: q.id,
          subjectId: targetSubject,
          chapterId: targetChapterId,
          marks: q.marks,
          yearTag: 'AI Generated',
          difficultyRank: 'hots',
          sourceRef: 'AI PYQ Practice',
          questionText: q.questionText,
          hint: q.hint,
          keyPoints: q.keyPoints,
          modelAnswer: q.modelAnswer,
        }));

      const savedToAiBank = saveAiGeneratedQuestions({
        subjectId: targetSubject,
        pyqs: pyqsToSave,
      });

      res.json({ questions, savedToAiBank, modelUsed });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Instant CBSE Answer Check & Step-Marking Rubric (Supports Text and/or 1–4 Photo Snaps)
  app.post('/api/ai/practice-check', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const subjectName = clampInput(req.body?.subjectName, 80);
    const chapterName = clampInput(req.body?.chapterName, 140);
    const questionText = clampInput(req.body?.questionText, 600);
    const modelAnswer = clampInput(req.body?.modelAnswer, 1200);
    const studentAnswer = clampInput(req.body?.studentAnswer, MAX_INPUT_CHARS);
    const maxMarks = Math.max(1, Math.min(5, Number(req.body?.marks) || 3));
    const keyPoints = Array.isArray(req.body?.keyPoints)
      ? req.body.keyPoints.map((k: unknown) => clampInput(k, 160)).filter(Boolean).slice(0, 6)
      : [];
    const imageParts = extractImageParts(req.body);

    if (!questionText || (!studentAnswer && imageParts.length === 0)) {
      res.status(400).json({
        error: 'Write your answer or attach a photo snap before checking.',
      });
      return;
    }

    const prompt = [
      `CBSE Class 10 Evaluation (${subjectName} · ${chapterName})`,
      `Question (${maxMarks} marks): ${questionText}`,
      `Key marking points: ${keyPoints.join(' | ')}`,
      `Reference answer: ${modelAnswer}`,
      studentAnswer
        ? `Typed student answer: ${studentAnswer}`
        : `Student submitted ${imageParts.length} handwritten notebook photo page(s). Read every page, step, diagram, and equation carefully in sequence.`,
      imageParts.length > 0 && studentAnswer
        ? `Also inspect the attached ${imageParts.length} handwritten answer photo page(s) closely.`
        : '',
      `Score strictly out of ${maxMarks} marks, break down marks step-by-step (stepBreakdown array matching CBSE step-marking totaling ${maxMarks} maxMarks), give short concept feedback, fix any English grammar/framing mistakes cleanly, and write a crisp exam-ready answer in simple short sentences.`,
    ]
      .filter(Boolean)
      .join('\n');

    const contents =
      imageParts.length > 0
        ? [{ role: 'user' as const, parts: [...imageParts, { text: prompt }] }]
        : prompt;

    try {
      const { response, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents,
        config: {
          systemInstruction:
            'You are a supportive CBSE Class 10 board checker. Return strictly valid JSON with CBSE step-by-step marks breakdown. Keep feedback direct, concise, and actionable.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scoreAwarded: { type: Type.NUMBER },
              maxMarks: { type: Type.INTEGER },
              verdict: { type: Type.STRING },
              conceptFeedback: { type: Type.STRING },
              englishFix: { type: Type.STRING },
              improvedAnswer: { type: Type.STRING },
              stepBreakdown: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    step: { type: Type.STRING },
                    marksAwarded: { type: Type.NUMBER },
                    maxMarks: { type: Type.NUMBER },
                    feedback: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseAiJson<Record<string, any>>(response.text, {});
      const rawSteps = Array.isArray(parsed?.stepBreakdown) ? parsed.stepBreakdown.slice(0, 6) : [];
      const stepBreakdown = rawSteps
        .map((st: Record<string, unknown>) => ({
          step: clampInput(st.step, 100) || 'Step',
          marksAwarded: Math.max(0, Math.min(maxMarks, Number(st.marksAwarded) || 0)),
          maxMarks: Math.max(0.5, Math.min(maxMarks, Number(st.maxMarks) || 1)),
          feedback: clampInput(st.feedback, 200) || '',
        }))
        .filter((st: { step: string }) => st.step.length > 0);

      res.json({
        scoreAwarded: Math.max(0, Math.min(maxMarks, Number(parsed.scoreAwarded) || 0)),
        maxMarks,
        verdict: clampInput(parsed.verdict, 120) || 'Checked',
        conceptFeedback: clampInput(parsed.conceptFeedback, 500) || '',
        englishFix: clampInput(parsed.englishFix, 400) || 'No grammar fixes needed.',
        improvedAnswer: clampInput(parsed.improvedAnswer, 900) || modelAnswer,
        stepBreakdown,
        modelUsed,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. All-in-One AI Helper (Text and/or Photo Snap Grading/Doubt Q&A)
  app.post('/api/ai/helper', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const mode = clampInput(req.body?.mode, 32) || 'explain';
    const subjectName = clampInput(req.body?.subjectName, 80) || 'CBSE Class 10';
    const chapterName = clampInput(req.body?.chapterName, 140) || 'General';
    const userPrompt = clampInput(req.body?.prompt, MAX_INPUT_CHARS);
    const imagePart = extractImagePart(req.body);
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-4)
          .map((h: { role?: string; text?: string }) => ({
            role: h?.role === 'assistant' ? 'Assistant' : 'Student',
            text: clampInput(h?.text, 500),
          }))
          .filter((h: { text: string }) => h.text.length > 0)
      : [];

    if (!userPrompt && !imagePart) {
      res.status(400).json({ error: 'Enter a question or snap a photo first.' });
      return;
    }

    const modeInstructions: Record<string, string> = {
      explain:
        'Explain the concept from scratch in plain, simple bullet points using real-life intuition and 1 solved PYQ example. Never tell the student to read the textbook first.',
      english_fix:
        'Rewrite the student sentence into clean, error-free CBSE board English (Subject + Verb + Object). List the exact grammar/spelling mistake in 1 short line and give a 2-sentence exam version.',
      grade_answer:
        'Evaluate the written answer (text or attached handwritten photo). Score it clearly out of 5, list missing CBSE marking keywords, highlight spelling/grammar fixes, and provide a clean model rewrite.',
      ask:
        'Answer the CBSE Class 10 doubt directly with short steps, key formula/keywords to underline in the board exam, and zero fluff.',
    };

    const contextBlock = history.length
      ? `Recent context:\n${history.map((h: { role: string; text: string }) => `${h.role}: ${h.text}`).join('\n')}\n\n`
      : '';

    const effectivePrompt =
      userPrompt ||
      (mode === 'grade_answer'
        ? 'Read the handwritten answer in this photo and grade it strictly by CBSE Class 10 marking scheme.'
        : 'Read the question or notes in this photo and help me solve/understand it.');

    const fullPrompt = `${contextBlock}Subject: ${subjectName}\nChapter: ${chapterName}\nStudent request: ${effectivePrompt}`;
    const contents = imagePart
      ? [{ role: 'user' as const, parts: [imagePart, { text: fullPrompt }] }]
      : fullPrompt;

    try {
      const { response, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents,
        config: {
          systemInstruction: `You are the Class 10 Board 90+ Study Helper (Maths Basic 241, Science 086, SST 087, English 184, Kannada 015, Computer Applications 165). Format cleanly with short ### section headings and crisp bullet points (- item) for mobile reading. Keep total length concise (under 240 words). ${modeInstructions[mode] ?? modeInstructions.ask}`,
        },
      });

      res.json({
        reply: (response.text ?? '').trim() || 'No response returned. Try rephrasing your question.',
        modelUsed,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Generate CBSE MCQ / Daily / Weekly Practice Quiz with 50+ threshold & 40% saved / 60% fresh mix
  app.post('/api/ai/mcq-generate', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const scope = clampInput(req.body?.scope, 24) || 'mcq';
    const subjectName = clampInput(req.body?.subjectName, 80) || 'Mixed Subjects';
    const count = Number(req.body?.count) === 10 ? 10 : 5;
    const chaptersRaw = Array.isArray(req.body?.chapters) ? req.body.chapters.slice(0, 12) : [];
    const chapters = chaptersRaw
      .map((c: { id?: unknown; name?: unknown; subjectId?: unknown }) => ({
        id: clampInput(c?.id, 64),
        name: clampInput(c?.name, 120),
        subjectId: clampInput(c?.subjectId, 24),
      }))
      .filter((c: { name: string }) => c.name.length > 0);

    if (chapters.length === 0) {
      res.status(400).json({ error: 'Provide at least one CBSE chapter to generate MCQs.' });
      return;
    }

    const primarySid = inferSubjectId({
      subjectId: chapters[0]?.subjectId,
      chapterId: chapters[0]?.id,
      subjectName,
    });

    const bank = readAiSubjectBank(primarySid);
    let finalMcqs: any[] = [];
    let freshQuestionsGenerated: any[] = [];
    let mcqModelUsed = 'local-bank';

    try {
      if (bank.mcqs.length >= 50) {
        cleanAndDeduplicateBank(primarySid);
        const updatedBank = readAiSubjectBank(primarySid);

        const savedNeeded = Math.max(1, Math.round(count * 0.4));
        const freshNeeded = count - savedNeeded;

        const shuffledSaved = [...updatedBank.mcqs].sort(() => 0.5 - Math.random());
        const chosenSaved = shuffledSaved.slice(0, savedNeeded).map((m) => ({
          id: m.id,
          subjectId: m.subjectId,
          chapterId: m.chapterId,
          chapterName: 'CBSE Chapter',
          questionText: m.questionText,
          options: m.options,
          correctIndex: m.correctIndex,
          explanation: m.explanation,
        }));

        if (freshNeeded > 0) {
          const chapterListText = chapters
            .map((c: { id: string; name: string }) => `- ${c.name} (chapterId: ${c.id || 'general'})`)
            .join('\n');
          const prompt = [
            `Generate ${freshNeeded} fresh CBSE Class 10 multiple-choice questions for ${subjectName}.`,
            `Cover chapters:\n${chapterListText}`,
            `Rules: 4 options, correctIndex 0..3, crisp explanation.`,
          ].join('\n');

          const { response: genResp, modelUsed: mUsed } = await generateContentWithRetry(ai, {
            preferredModel: req.body?.modelChoice,
            contents: prompt,
            config: {
              systemInstruction: 'You are a CBSE Class 10 paper setter. Output strictly valid JSON matching schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        chapterId: { type: Type.STRING },
                        chapterName: { type: Type.STRING },
                        questionText: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          });
          mcqModelUsed = mUsed;
          const parsed = safeParseAiJson<{ questions?: any[] }>(genResp.text, { questions: [] });
          const freshList = Array.isArray(parsed?.questions) ? parsed.questions.slice(0, freshNeeded) : [];
          freshQuestionsGenerated = freshList.map((q: Record<string, any>, idx: number) => {
            const opts = Array.isArray(q.options) ? q.options.slice(0, 4).map((o: any) => String(o ?? '')) : [];
            while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
            const rawIdx = Number(q.correctIndex);
            const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;
            const matchedChapter = chapters.find((c: { id: string }) => c.id === q.chapterId) ?? chapters[idx % chapters.length];
            return {
              id: clampInput(q.id, 40) || `mcq-fresh-${Date.now()}-${idx}`,
              subjectId: primarySid,
              chapterId: matchedChapter?.id || 'general',
              chapterName: clampInput(q.chapterName, 120) || matchedChapter?.name || 'CBSE Chapter',
              questionText: clampInput(q.questionText, 600),
              options: [opts[0], opts[1], opts[2], opts[3]],
              correctIndex,
              explanation: clampInput(q.explanation, 400) || 'Review key concept.',
            };
          });
        }

        finalMcqs = [...chosenSaved, ...freshQuestionsGenerated];
      } else {
        const existingStems = new Set(bank.mcqs.map((m) => normalizeQuestionStem(m.questionText)));
        const unusedSaved = bank.mcqs.filter((m) => !existingStems.has(normalizeQuestionStem(m.questionText)));

        const neededCount = count;
        const selectedSaved = unusedSaved.slice(0, neededCount).map((m) => ({
          id: m.id,
          subjectId: m.subjectId,
          chapterId: m.chapterId,
          chapterName: 'CBSE Chapter',
          questionText: m.questionText,
          options: m.options,
          correctIndex: m.correctIndex,
          explanation: m.explanation,
        }));

        const remainingNeeded = neededCount - selectedSaved.length;
        if (remainingNeeded > 0) {
          const chapterListText = chapters
            .map((c: { id: string; name: string }) => `- ${c.name} (chapterId: ${c.id || 'general'})`)
            .join('\n');
          const prompt = [
            `Generate ${remainingNeeded} unique CBSE Class 10 multiple-choice questions for ${subjectName}.`,
            `Cover chapters:\n${chapterListText}`,
            `Rules: 4 options, correctIndex 0..3, crisp explanation.`,
          ].join('\n');

          const { response: genResp, modelUsed: mUsed } = await generateContentWithRetry(ai, {
            preferredModel: req.body?.modelChoice,
            contents: prompt,
            config: {
              systemInstruction: 'You are a CBSE Class 10 paper setter. Output strictly valid JSON matching schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        chapterId: { type: Type.STRING },
                        chapterName: { type: Type.STRING },
                        questionText: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          });
          mcqModelUsed = mUsed;
          const parsed = safeParseAiJson<{ questions?: any[] }>(genResp.text, { questions: [] });
          const freshList = Array.isArray(parsed?.questions) ? parsed.questions.slice(0, remainingNeeded) : [];
          freshQuestionsGenerated = freshList.map((q: Record<string, any>, idx: number) => {
            const opts = Array.isArray(q.options) ? q.options.slice(0, 4).map((o: any) => String(o ?? '')) : [];
            while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
            const rawIdx = Number(q.correctIndex);
            const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;
            const matchedChapter = chapters.find((c: { id: string }) => c.id === q.chapterId) ?? chapters[idx % chapters.length];
            return {
              id: clampInput(q.id, 40) || `mcq-new-${Date.now()}-${idx}`,
              subjectId: primarySid,
              chapterId: matchedChapter?.id || 'general',
              chapterName: clampInput(q.chapterName, 120) || matchedChapter?.name || 'CBSE Chapter',
              questionText: clampInput(q.questionText, 600),
              options: [opts[0], opts[1], opts[2], opts[3]],
              correctIndex,
              explanation: clampInput(q.explanation, 400) || 'Review key concept.',
            };
          });
        }

        finalMcqs = [...selectedSaved, ...freshQuestionsGenerated];
      }

      if (freshQuestionsGenerated.length > 0) {
        const mcqsToSave: BankMcqQuestion[] = freshQuestionsGenerated.map((q: any) => ({
          id: q.id,
          subjectId: q.subjectId || primarySid,
          chapterId: q.chapterId || 'general',
          yearTag: 'AI Bank',
          difficultyRank: 'hots',
          sourceRef: 'AI MCQ Practice',
          questionText: q.questionText,
          options: [q.options[0], q.options[1], q.options[2], q.options[3]],
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        }));
        saveAiGeneratedQuestions({ subjectId: primarySid, mcqs: mcqsToSave });
      }

      res.json({
        questions: finalMcqs,
        modelUsed: mcqModelUsed,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Generate Adaptive CBSE Custom Test Paper (MCQs + Written 2m/3m/5m) calibrated from Recent Tests
  app.post('/api/ai/custom-test', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const subjectName = clampInput(req.body?.subjectName, 80) || 'CBSE Class 10';
    const subjectCode = clampInput(req.body?.subjectCode, 20) || '10';
    const difficultyMode = clampInput(req.body?.difficultyMode, 24) || 'adaptive';
    const recentAvgPct =
      typeof req.body?.recentAvgPct === 'number' && !Number.isNaN(req.body.recentAvgPct)
        ? Math.max(0, Math.min(100, Math.round(req.body.recentAvgPct)))
        : null;
    const mcqCount = Math.max(1, Math.min(5, Number(req.body?.mcqCount) || 3));
    const writtenCount = Math.max(1, Math.min(4, Number(req.body?.writtenCount) || 2));

    const chaptersRaw = Array.isArray(req.body?.chapters) ? req.body.chapters.slice(0, 10) : [];
    const chapters = chaptersRaw
      .map((c: { id?: unknown; name?: unknown }) => ({
        id: clampInput(c?.id, 64),
        name: clampInput(c?.name, 120),
      }))
      .filter((c: { name: string }) => c.name.length > 0);

    const weakRaw = Array.isArray(req.body?.weakChapters) ? req.body.weakChapters.slice(0, 6) : [];
    const weakList = weakRaw
      .map((w: { name?: unknown; reason?: unknown; marksLost?: unknown }) => ({
        name: clampInput(w?.name, 120),
        reason: clampInput(w?.reason, 48),
        marksLost: Number(w?.marksLost) || 0,
      }))
      .filter((w: { name: string }) => w.name.length > 0);

    if (chapters.length === 0) {
      res.status(400).json({ error: 'Select a valid subject and chapters for your custom test.' });
      return;
    }

    let hiddenPremadePrompt = '';
    let calibrationInstruction = '';

    if (difficultyMode === 'easy') {
      hiddenPremadePrompt = 'PREMADE_PROMPT_EASY: CBSE Class 10 Foundation Builder. Generate direct NCERT concepts, basic definitions, and single-step formulas. No complex traps. Focus entirely on confidence building and foundational clarity.';
      calibrationInstruction = 'Difficulty: Easy / Foundation Builder (Core NCERT concepts & straightforward steps).';
    } else if (difficultyMode === 'medium') {
      hiddenPremadePrompt = 'PREMADE_PROMPT_MEDIUM: CBSE Class 10 Standard Board Exam. Generate standard CBSE board questions (2026-27) with 2m, 3m, 5m application problems, exact marking scheme keywords, and step-by-step breakdown.';
      calibrationInstruction = 'Difficulty: Medium / CBSE Standard Board Exam Pattern.';
    } else if (difficultyMode === 'hard') {
      hiddenPremadePrompt = 'PREMADE_PROMPT_HARD: CBSE Class 10 90+ Challenge. Generate competency-based questions, Assertion-Reasoning, Case Study paragraphs, and multi-concept twists requiring analytical thinking.';
      calibrationInstruction = 'Difficulty: Hard / 90+ Board Challenge (Competency & Assertion-Reasoning).';
    } else if (difficultyMode === 'expert') {
      hiddenPremadePrompt = 'PREMADE_PROMPT_EXPERT: CBSE Class 10 CBSE+++ Mastery. Generate elite HOTS (Higher Order Thinking Skills) and NCERT Exemplar questions. Include multi-step analytical traps, advanced numericals with rigorous proofs, and board-plus rigor.';
      calibrationInstruction = 'Difficulty: Expert / CBSE+++ Mastery (Elite HOTS & Exemplar standard).';
    } else {
      hiddenPremadePrompt = 'PREMADE_PROMPT_ADAPTIVE: CBSE Class 10 Adaptive Paper calibrated to student performance and weak areas.';
      calibrationInstruction =
        recentAvgPct !== null
          ? `Difficulty: Adaptive (Recent avg ${recentAvgPct}%)`
          : 'Difficulty: Balanced CBSE Standard.';
    }

    const chapterListText = chapters
      .map((c: { id: string; name: string }) => `- ${c.name} (chapterId: ${c.id})`)
      .join('\n');

    const weakContextText =
      weakList.length > 0
        ? `Priority weak areas from recent tests:\n${weakList
            .map((w: { name: string; reason: string; marksLost: number }) => `- ${w.name} (-${w.marksLost}m · ${w.reason})`)
            .join('\n')}`
        : 'No weak marks logged yet — prioritize high-weightage board chapters.';

    const prompt = [
      hiddenPremadePrompt,
      `Create an adaptive CBSE Class 10 Custom Question Paper for ${subjectName} (Code ${subjectCode}).`,
      calibrationInstruction,
      weakContextText,
      `Allowed chapters:\n${chapterListText}`,
      `Structure:`,
      `- First ${mcqCount} items MUST have type "mcq", marks 1, exactly 4 options (without A/B/C/D prefix), and correctIndex 0..3.`,
      `- Next ${writtenCount} items MUST have type "written", marks 3 or 5 (mix if >= 2), with keyPoints (2-4 CBSE keywords), a 1-line hint, and a simple-English modelAnswer.`,
      `- Every item MUST include a clear 1-3 line explanation of how to score full marks.`,
      `- Set chapterId to the matching id from the Allowed chapters list.`,
    ].join('\n');

    try {
      const { response: genResult, modelUsed: usedModel } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an experienced CBSE Class 10 board paper setter and senior examiner. Output strictly valid JSON matching the schema. Keep question text crystal clear, mobile-readable, and strictly aligned with CBSE & CBSE+++ standards.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              difficultySummary: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: { type: Type.STRING },
                    marks: { type: Type.INTEGER },
                    chapterId: { type: Type.STRING },
                    chapterName: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    correctIndex: { type: Type.INTEGER },
                    hint: { type: Type.STRING },
                    keyPoints: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    modelAnswer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseAiJson<{ title?: string; difficultySummary?: string; items?: any[] }>(genResult.text, { items: [] });
      const rawItems = Array.isArray(parsed?.items) ? parsed.items.slice(0, 9) : [];
      const sanitized = rawItems.map((it: Record<string, unknown>, idx: number) => {
        const isWritten = it.type === 'written' || idx >= mcqCount;
        const matchedChapter =
          chapters.find((c: { id: string; name: string }) => c.id === it.chapterId) ??
          chapters[idx % chapters.length];

        if (isWritten) {
          const marksNum = Math.max(2, Math.min(5, Number(it.marks) || 3));
          return {
            id: clampInput(it.id, 40) || `ct-w-${Date.now()}-${idx}`,
            type: 'written' as const,
            marks: marksNum,
            chapterId: matchedChapter?.id || '',
            chapterName: clampInput(it.chapterName, 120) || matchedChapter?.name || 'CBSE Chapter',
            questionText: clampInput(it.questionText, 600),
            hint: clampInput(it.hint, 240) || 'Focus on key CBSE terms and clear steps.',
            keyPoints: Array.isArray(it.keyPoints)
              ? it.keyPoints.map((k) => clampInput(k, 160)).filter(Boolean).slice(0, 5)
              : [],
            modelAnswer: clampInput(it.modelAnswer, 900) || 'Write point-wise CBSE answer.',
            explanation: clampInput(it.explanation, 450) || 'Include underlined keywords for full marks.',
          };
        }

        const opts = Array.isArray(it.options)
          ? it.options.slice(0, 4).map((o) => String(o ?? ''))
          : [];
        while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
        const rawIdx = Number(it.correctIndex);
        const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;

        return {
          id: clampInput(it.id, 40) || `ct-m-${Date.now()}-${idx}`,
          type: 'mcq' as const,
          marks: 1,
          chapterId: matchedChapter?.id || '',
          chapterName: clampInput(it.chapterName, 120) || matchedChapter?.name || 'CBSE Chapter',
          questionText: clampInput(it.questionText, 600),
          options: opts,
          correctIndex,
          modelAnswer: opts[correctIndex] ?? '',
          explanation: clampInput(it.explanation, 450) || 'Review core chapter rule.',
        };
      });

      const targetSubject = inferSubjectId({
        subjectId: req.body?.subjectId,
        chapterId: chapters[0]?.id,
        subjectName,
      });
      const mcqsToSave: BankMcqQuestion[] = [];
      const pyqsToSave: BankPyqQuestion[] = [];

      for (const item of sanitized) {
        if (!item.questionText) continue;
        if (item.type === 'mcq' && 'options' in item && 'correctIndex' in item) {
          mcqsToSave.push({
            id: item.id,
            subjectId: targetSubject,
            chapterId: item.chapterId || `${targetSubject}-general`,
            yearTag: 'AI Adaptive',
            difficultyRank: difficultyMode === 'easy' ? 'board' : 'hots',
            sourceRef: 'AI Adaptive Test',
            questionText: item.questionText,
            options: [item.options[0], item.options[1], item.options[2], item.options[3]],
            correctIndex: item.correctIndex,
            explanation: item.explanation,
          });
        } else if (item.type === 'written') {
          const m = item.marks === 1 || item.marks === 2 || item.marks === 3 || item.marks === 5 ? item.marks : 3;
          pyqsToSave.push({
            id: item.id,
            subjectId: targetSubject,
            chapterId: item.chapterId || `${targetSubject}-general`,
            marks: m,
            yearTag: 'AI Adaptive',
            difficultyRank: difficultyMode === 'easy' ? 'board' : 'hots',
            sourceRef: 'AI Adaptive Test',
            questionText: item.questionText,
            hint: 'hint' in item ? item.hint : 'Focus on key CBSE terms.',
            keyPoints: 'keyPoints' in item ? item.keyPoints : [],
            modelAnswer: item.modelAnswer,
          });
        }
      }

      const savedToAiBank = saveAiGeneratedQuestions({
        subjectId: targetSubject,
        mcqs: mcqsToSave,
        pyqs: pyqsToSave,
      });

      res.json({
        title: clampInput(parsed?.title, 140) || `${subjectName} Adaptive Test`,
        difficultySummary:
          clampInput(parsed?.difficultySummary, 160) || calibrationInstruction,
        items: sanitized,
        savedToAiBank,
        modelUsed: usedModel,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. Generate Custom CBSE English Grammar / Sentence-Framing Lesson + 3 Practice Drills
  app.post('/api/ai/english-custom-lesson', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const pillar = clampInput(req.body?.pillar, 40) || 'tenses';
    const customTopic = clampInput(req.body?.topic, 180);
    const weakPillars = Array.isArray(req.body?.weakPillars)
      ? req.body.weakPillars.map((p: unknown) => clampInput(p, 40)).filter(Boolean).slice(0, 5)
      : [];

    const focusDesc = customTopic
      ? `Student-requested custom English topic: "${customTopic}" (linked pillar: ${pillar}).`
      : `Targeted weak grammar pillar: ${pillar}${weakPillars.length ? ` (also struggling with: ${weakPillars.join(', ')})` : ''}.`;

    const prompt = [
      `Build a crisp, beginner-friendly CBSE Class 10 English Language Study custom lesson.`,
      focusDesc,
      `Requirements:`,
      `- Teach simple, clear rules in plain English (zero complicated linguistics jargon).`,
      `- Provide 3-4 actionable rules.`,
      `- Provide 2-3 Wrong vs Clean sentence examples with a short "why" note.`,
      `- Provide 3 CBSE Board MCQ drill questions with 4 options each (no A/B prefix), correctIndex (0..3), and 1-line explanation.`,
    ].join('\n');

    try {
      const { response, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a CBSE Class 10 English tutor helping a student improve grammar accuracy and simple-sentence framing. Return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              rules: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              examples: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    wrong: { type: Type.STRING },
                    clean: { type: Type.STRING },
                    why: { type: Type.STRING },
                  },
                },
              },
              drills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseAiJson<Record<string, any>>(response.text, {});
      const drillsRaw = Array.isArray(parsed?.drills) ? parsed.drills.slice(0, 4) : [];
      const drills = drillsRaw.map((d: Record<string, unknown>, idx: number) => {
        const opts = Array.isArray(d.options)
          ? d.options.slice(0, 4).map((o) => String(o ?? ''))
          : [];
        while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
        const rawIdx = Number(d.correctIndex);
        return {
          id: clampInput(d.id, 40) || `eng-drill-${Date.now()}-${idx}`,
          questionText: clampInput(d.questionText, 400),
          options: opts,
          correctIndex: Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0,
          explanation: clampInput(d.explanation, 300) || 'Review grammar rule above.',
        };
      });

      const englishMcqsToSave: BankMcqQuestion[] = drills
        .filter((d: { questionText: string }) => d.questionText.length > 0)
        .map((d: Record<string, any>) => ({
          id: d.id,
          subjectId: 'english',
          chapterId: 'eng-grammar-integrated',
          yearTag: 'AI Grammar Drill',
          difficultyRank: 'board',
          sourceRef: `AI English (${pillar})`,
          questionText: d.questionText,
          options: [d.options[0], d.options[1], d.options[2], d.options[3]],
          correctIndex: d.correctIndex,
          explanation: d.explanation,
        }));

      const savedToAiBank = saveAiGeneratedQuestions({
        subjectId: 'english',
        mcqs: englishMcqsToSave,
      });

      res.json({
        lesson: {
          id: `ecl-${Date.now()}`,
          title: clampInput(parsed?.title, 120) || (customTopic || `Custom ${pillar} Lesson`),
          pillar,
          summary: clampInput(parsed?.summary, 320) || 'Targeted CBSE grammar & clean-sentence drill.',
          rules: Array.isArray(parsed?.rules)
            ? parsed.rules.map((r: unknown) => clampInput(r, 200)).filter(Boolean).slice(0, 5)
            : [],
          examples: Array.isArray(parsed?.examples)
            ? parsed.examples.slice(0, 4).map((ex: Record<string, unknown>) => ({
                wrong: clampInput(ex.wrong, 180),
                clean: clampInput(ex.clean, 180),
                why: clampInput(ex.why, 180),
              }))
            : [],
          drills,
          createdAt: new Date().toISOString().slice(0, 10),
        },
        savedToAiBank,
        modelUsed,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. Generate Tougher Board-Plus HOTS Class 10 Maths Questions grounded in gathered chapter PYQs
  app.post('/api/ai/maths-hots', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const chapterId = clampInput(req.body?.chapterId, 60) || 'math-real-numbers';
    const chapterName = clampInput(req.body?.chapterName, 120);
    const mode = req.body?.mode === 'pyq' ? 'pyq' : 'mcq';
    const count = Math.max(3, Math.min(8, Number(req.body?.count) || 5));
    const references: string[] = Array.isArray(req.body?.referenceSamples)
      ? (req.body.referenceSamples as unknown[])
          .slice(0, 4)
          .map((r: unknown) => clampInput(r, 300))
          .filter(Boolean)
      : [];

    if (!chapterName) {
      res.status(400).json({ error: 'Select a valid Class 10 Maths chapter.' });
      return;
    }

    const prompt = [
      `Create ${count} Class 10 CBSE Mathematics (${mode === 'mcq' ? '1-Mark Hard MCQs' : '3-to-5 Mark Board-Plus PYQs'}) for chapter "${chapterName}".`,
      `Difficulty rule: Each question MUST be strictly equal to or tougher than CBSE Standard + NCERT Exemplar HOTS questions while staying strictly inside the CBSE Class 10 syllabus theme.`,
      `Use clean LaTeX math ($...$) for equations, fractions, square roots, and powers.`,
      references.length > 0
        ? `Reference PYQ themes gathered for this chapter:\n${references.map((r, idx) => `${idx + 1}. ${r}`).join('\n')}\nVary numbers, twist conditions, or combine two sub-concepts so students face fresh tough problems.`
        : '',
      mode === 'mcq'
        ? `For each MCQ provide 4 distinct options, exact correctIndex (0..3), and a crisp mathematical explanation.`
        : `For each PYQ provide marks (3 or 5), a 1-line hint, 3 CBSE step-marking keyPoints, and a complete modelAnswer.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const { response, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice || 'flash',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior CBSE Class 10 Mathematics Standard paper setter. Double-check every arithmetic calculation and option before answering. Output strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    marks: { type: Type.INTEGER },
                    questionText: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                    hint: { type: Type.STRING },
                    keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                    modelAnswer: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseAiJson<{ items?: any[] }>(response.text, { items: [] });
      const rawItems = Array.isArray(parsed?.items) ? parsed.items.slice(0, count) : [];
      const items = rawItems.map((it: Record<string, unknown>, idx: number) => {
        if (mode === 'mcq') {
          const opts = Array.isArray(it.options)
            ? it.options.slice(0, 4).map((o) => String(o ?? '').trim() || 'Option')
            : [];
          while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
          const rawIdx = Number(it.correctIndex);
          const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;
          return {
            id: `${chapterId}-ai-mcq-${Date.now()}-${idx}`,
            type: 'mcq' as const,
            marks: 1,
            subjectId: 'maths' as const,
            chapterId,
            chapterName,
            yearTag: 'AI HOTS',
            difficultyRank: 'hots' as const,
            sourceRef: 'AI Reference HOTS',
            questionText: clampInput(it.questionText, 600),
            options: opts,
            correctIndex,
            modelAnswer: opts[correctIndex],
            explanation: clampInput(it.explanation, 500) || 'Verify step by step using CBSE formulas.',
          };
        }

        const m = Number(it.marks) === 5 ? 5 : 3;
        const kp = Array.isArray(it.keyPoints)
          ? it.keyPoints.map((k) => clampInput(k, 160)).filter(Boolean).slice(0, 4)
          : ['Write given data & theorem', 'Show intermediate steps', 'State final boxed result'];
        return {
          id: `${chapterId}-ai-pyq-${Date.now()}-${idx}`,
          type: 'written' as const,
          marks: m,
          subjectId: 'maths' as const,
          chapterId,
          chapterName,
          yearTag: 'AI HOTS',
          difficultyRank: 'hots' as const,
          sourceRef: 'AI Reference HOTS',
          questionText: clampInput(it.questionText, 700),
          hint: clampInput(it.hint, 220),
          keyPoints: kp,
          modelAnswer: clampInput(it.modelAnswer, 900),
          explanation: `CBSE Marking Key Points: ${kp.join(' · ')}`,
        };
      });

      let savedToAiBank;
      if (mode === 'mcq') {
        const mcqsToSave: BankMcqQuestion[] = items
          .filter((it: { questionText: string }) => it.questionText)
          .map((it: Record<string, any>) => ({
            id: it.id,
            subjectId: 'maths',
            chapterId,
            yearTag: 'AI HOTS',
            difficultyRank: 'hots',
            sourceRef: 'AI Reference HOTS',
            questionText: it.questionText,
            options: [it.options[0], it.options[1], it.options[2], it.options[3]],
            correctIndex: it.correctIndex,
            explanation: it.explanation,
          }));
        savedToAiBank = saveAiGeneratedQuestions({ subjectId: 'maths', mcqs: mcqsToSave });
      } else {
        const pyqsToSave: BankPyqQuestion[] = items
          .filter((it: { questionText: string }) => it.questionText)
          .map((it: Record<string, any>) => ({
            id: it.id,
            subjectId: 'maths',
            chapterId,
            marks: it.marks === 5 ? 5 : 3,
            yearTag: 'AI HOTS',
            difficultyRank: 'hots',
            sourceRef: 'AI Reference HOTS',
            questionText: it.questionText,
            hint: it.hint,
            keyPoints: it.keyPoints,
            modelAnswer: it.modelAnswer,
          }));
        savedToAiBank = saveAiGeneratedQuestions({ subjectId: 'maths', pyqs: pyqsToSave });
      }

      res.json({ items, savedToAiBank, modelUsed });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  interface ExtractedYtTopic {
    seconds: number;
    label: string;
  }

  function parseTimestampToSeconds(ts: string): number {
    const parts = ts.trim().split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  }

  async function fetchYouTubeVideoContext(videoId: string): Promise<{
    title: string;
    authorName: string;
    topics: ExtractedYtTopic[];
    descriptionSnippet: string;
  }> {
    const cleanId = videoId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
    if (!cleanId) {
      return { title: '', authorName: '', topics: [], descriptionSnippet: '' };
    }

    let title = '';
    let authorName = '';
    let descriptionSnippet = '';
    const topics: ExtractedYtTopic[] = [];

    try {
      const ac1 = new AbortController();
      const t1 = setTimeout(() => ac1.abort(), 3200);
      const oembedResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${cleanId}`
        )}&format=json`,
        { signal: ac1.signal }
      );
      clearTimeout(t1);
      if (oembedResp.ok) {
        const data = (await oembedResp.json()) as { title?: string; author_name?: string };
        title = typeof data.title === 'string' ? data.title.slice(0, 180) : '';
        authorName = typeof data.author_name === 'string' ? data.author_name.slice(0, 100) : '';
      }
    } catch {
      // Safe fallback if oEmbed fails
    }

    try {
      const ac2 = new AbortController();
      const t2 = setTimeout(() => ac2.abort(), 3600);
      const pageResp = await fetch(`https://www.youtube.com/watch?v=${cleanId}`, {
        signal: ac2.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; StudyWorkspace/1.0)',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      clearTimeout(t2);
      if (pageResp.ok) {
        const html = await pageResp.text();
        const descMatch = html.match(/"shortDescription":"((?:\\.|[^"\\]){1,6000})"/);
        if (descMatch?.[1]) {
          const rawDesc = descMatch[1]
            .replace(/\\n/g, '\n')
            .replace(/\\u0026/g, '&')
            .replace(/\\"/g, '"');
          descriptionSnippet = rawDesc.slice(0, 1800);
          const lines = rawDesc.split('\n');
          const seenSecs = new Set<number>();
          for (const line of lines) {
            const m = line.match(/^\s*(?:\[|\()?(\d{1,2}:\d{2}(?::\d{2})?)(?:\]|\))?\s*[-–—|:]?\s*(.{3,80})$/);
            if (m) {
              const secs = parseTimestampToSeconds(m[1]);
              const label = m[2].replace(/^[-–—|:\s]+/, '').trim();
              if (label && !seenSecs.has(secs)) {
                seenSecs.add(secs);
                topics.push({ seconds: secs, label: label.slice(0, 80) });
              }
            }
          }
        }
      }
    } catch {
      // Safe fallback if watch HTML is unavailable
    }

    return {
      title,
      authorName,
      topics: topics.slice(0, 16),
      descriptionSnippet,
    };
  }

  // Generate Comprehensive Chapter Revision Notes from Video + Weaknesses + NCERT + Notes
  app.post('/api/ai/chapter-notes', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const subjectName = clampInput(req.body?.subjectName, 80) || 'CBSE Class 10';
    const chapterName = clampInput(req.body?.chapterName, 140) || 'Chapter';
    const existingNotes = clampInput(req.body?.existingNotes, 2200);
    const rawVideoTitle = clampInput(req.body?.videoTitle, 200);
    const videoId = clampInput(req.body?.videoId, 32);
    const ncertContext = clampInput(req.body?.ncertContext, 2400);
    const clientVideoTopics = Array.isArray(req.body?.videoTopics)
      ? req.body.videoTopics
          .map((t: unknown) => clampInput(t, 120))
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const videoWeaknesses = Array.isArray(req.body?.videoWeaknesses)
      ? req.body.videoWeaknesses.slice(0, 12)
      : [];
    const sliceStartSec = Math.max(0, Math.round(Number(req.body?.sliceStartSec) || 0));
    const sliceEndSec = Math.max(0, Math.round(Number(req.body?.sliceEndSec) || 0));
    const hasSlice = sliceEndSec > sliceStartSec;
    const sliceLabel = clampInput(req.body?.sliceLabel, 60);
    const partNumber = Math.max(1, Math.round(Number(req.body?.partNumber) || 1));
    const goalTitle = clampInput(req.body?.goalTitle, 140);

    const ytContext = videoId
      ? await fetchYouTubeVideoContext(videoId)
      : { title: '', authorName: '', topics: [], descriptionSnippet: '' };

    const resolvedVideoTitle = ytContext.title || rawVideoTitle;
    const inSlice = (seconds: number) =>
      !hasSlice || (seconds >= sliceStartSec && seconds <= sliceEndSec);
    const mergedVideoTopics = Array.from(
      new Set([
        ...ytContext.topics
          .filter((t) => inSlice(t.seconds))
          .map((t) => {
            const mins = Math.floor(t.seconds / 60);
            const secs = t.seconds % 60;
            return `${mins}:${String(secs).padStart(2, '0')} ${t.label}`;
          }),
        ...clientVideoTopics,
      ])
    ).slice(0, 16);

    const weaknessSummary = videoWeaknesses
      .map((w: any, idx: number) => {
        const topic = clampInput(w?.topicTitle, 100) || 'Topic';
        const q = clampInput(w?.questionText, 240);
        const exp = clampInput(w?.explanation, 240);
        return `${idx + 1}. [${topic}] Missed MCQ: ${q}${exp ? ` (Key rule: ${exp})` : ''}`;
      })
      .filter(Boolean)
      .join('\n');

    const sliceInstruction = hasSlice
      ? `WATCH WINDOW RULE (STRICT): The student's daily goal only watches the video from ${formatDurationShort(
          sliceStartSec
        )} to ${formatDurationShort(
          sliceEndSec
        )}${
          sliceLabel ? ` (goal slice: "${sliceLabel}")` : ''
        }. Make notes ONLY for the lecture content inside this ${formatDurationShort(
          sliceStartSec
        )}–${formatDurationShort(
          sliceEndSec
        )} window. Do NOT cover topics that appear before ${formatDurationShort(
          sliceStartSec
        )} or after ${formatDurationShort(
          sliceEndSec
        )} in the video. Every timestamp marker must sit between ${sliceStartSec} and ${sliceEndSec} seconds.`
      : '';

    const prompt = [
      `Create detailed CBSE Class 10 Board Exam study notes for "${chapterName}" (${subjectName}). This is saved as Part ${partNumber}${
        goalTitle ? ` of today's goal "${goalTitle}"` : ''}.`,
      sliceInstruction,
      ncertContext ? `NCERT & Chapter Syllabus Context:\n${ncertContext}` : '',
      resolvedVideoTitle
        ? `Attached Lecture Video: "${resolvedVideoTitle}"${ytContext.authorName ? ` by ${ytContext.authorName}` : ''}`
        : '',
      mergedVideoTopics.length > 0
        ? `Lecture Video Sections & Timestamped Topics:${
            hasSlice ? ' (only use topics inside the watch window)' : ''}\n${mergedVideoTopics.join('\n')}`
        : '',
      ytContext.descriptionSnippet && !hasSlice
        ? `Attached Video Lecture Notes & Description Context:\n${ytContext.descriptionSnippet}`
        : '',
      weaknessSummary
        ? `Student's In-Video Quiz Weaknesses (MUST include a short repair section explaining these clearly):\n${weaknessSummary}`
        : '',
      existingNotes ? `Student's Personal Scratch Notes & Keywords to weave in:\n${existingNotes}` : '',
      `Writing style rules (MUST FOLLOW):`,
      `- Use very simple English. Write short sentences like a friendly teacher. Explain every term in plain words.`,
      `- Make the notes detailed and complete: define each concept, show the full step-by-step method, give at least one solved example, and list key points to remember.`,
      `- Structure clearly: short sections with headings, bullet points, numbered steps, and bold key terms.`,
      `- Math symbols: write clean Unicode symbols such as x², ³, √, π, θ, °, ×, ÷, →, ≥, ≤, ≠. NEVER write caret powers like "2^2" or raw LaTeX such as \\frac, \\sqrt, \\pi or dollar signs. Write 2² instead of 2^2, and write H₂O instead of H_2O.`,
      `Return valid JSON matching the schema with:`,
      `1. "notesMarkdown": Full Markdown notes (use "##" and "###" headings, no Part number repeated) with these sections:\n## What This Video Covers (in simple words)\n## Concept 1: ... (repeat for each concept, each with definition, simple explanation, solved example and board-exam tip)\n## Formulas, Equations & Key Terms (with what each symbol means)\n## NCERT Focus & Board PYQ Patterns\n${
        weaknessSummary
          ? '## Fix Your Quiz Mistakes'
          : '## Common Mistakes to Avoid'
      }\n## Quick Revision Checklist`,
      `2. "aiAdditions": Short bulleted examiner tips, marking keywords, and 2-3 expected 3/5-mark twist questions beyond the video.`,
      `3. "timestampMarkers": Up to 10 key video timestamp markers ({ seconds, timeLabel, topic, takeaway })${
        hasSlice
          ? ` inside the watched window ${sliceStartSec}–${sliceEndSec} seconds only`
          : ''
      }. Use the exact YouTube timestamps above when available; otherwise estimate realistic lecture timeline markers (0:00, 10:00, 22:00...) matching the video flow.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const { response: genResp, modelUsed, fallbackSwitched } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an expert CBSE Class 10 board topper mentor. Write very simple, clear and detailed study notes in JSON. Cover ONLY the lecture content inside the student\'s watch window when one is given. Use Unicode math symbols (2², √, π) and never caret powers like 2^2.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              notesMarkdown: { type: Type.STRING },
              aiAdditions: { type: Type.STRING },
              timestampMarkers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    seconds: { type: Type.INTEGER },
                    timeLabel: { type: Type.STRING },
                    topic: { type: Type.STRING },
                    takeaway: { type: Type.STRING },
                  },
                  required: ['seconds', 'timeLabel', 'topic'],
                },
              },
            },
            required: ['notesMarkdown', 'aiAdditions', 'timestampMarkers'],
          },
        },
      });

      const parsed = safeParseAiJson<{
        notesMarkdown?: string;
        aiAdditions?: string;
        timestampMarkers?: Array<{
          seconds?: number;
          timeLabel?: string;
          topic?: string;
          takeaway?: string;
        }>;
      }>(genResp.text, {});

      const fallbackMarkers = ytContext.topics.map((t, idx) => ({
        id: `yt-ts-${t.seconds}-${idx}`,
        seconds: t.seconds,
        timeLabel: formatDurationShort(t.seconds),
        topic: t.label,
        takeaway: '',
      }));

      const rawMarkers =
        Array.isArray(parsed.timestampMarkers) && parsed.timestampMarkers.length > 0
          ? parsed.timestampMarkers
          : ytContext.topics.map((t) => ({
              seconds: t.seconds,
              timeLabel: formatDurationShort(t.seconds),
              topic: t.label,
              takeaway: '',
            }));

      const normalizedMarkers = rawMarkers
        .map((m, idx) => {
          const secs = Math.max(0, Math.round(Number(m.seconds) || parseTimestampToSeconds(String(m.timeLabel || ''))));
          const label = clampInput(m.timeLabel, 16) || formatDurationShort(secs);
          const topic = clampInput(m.topic, 120);
          const takeaway = clampInput(m.takeaway, 180);
          return topic
            ? {
                id: `ts-${secs}-${idx}`,
                seconds: secs,
                timeLabel: label,
                topic,
                takeaway: takeaway || undefined,
              }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .filter((m) => inSlice(m.seconds))
        .slice(0, 12);

      const cleanedNotes = formatFormulaSymbols((parsed.notesMarkdown ?? genResp.text ?? '').trim());
      res.json({
        notes: cleanedNotes || 'No notes generated.',
        aiAdditions: formatFormulaSymbols(clampInput(parsed.aiAdditions, 2500)),
        timestampMarkers: normalizedMarkers.length > 0 ? normalizedMarkers : fallbackMarkers.filter((m) => inSlice(m.seconds)),
        generatedAt: new Date().toISOString(),
        modelUsed,
        fallbackSwitched,
        videoInspected: Boolean(
          resolvedVideoTitle || ytContext.descriptionSnippet || mergedVideoTopics.length > 0
        ),
        partNumber,
        sliceLabel: sliceLabel || undefined,
        videoMeta: {
          videoId: videoId || undefined,
          title: resolvedVideoTitle,
          authorName: ytContext.authorName,
          topics: mergedVideoTopics,
        },
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Mandatory Morning Revision Flashcards Generator (Prior Days + Video Notes + Weaknesses)
  app.post('/api/ai/morning-flashcards', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const todayDate = clampInput(req.body?.todayDate, 20) || '2026-12-15';
    const priorChapters = Array.isArray(req.body?.priorChapters)
      ? req.body.priorChapters.slice(0, 6)
      : [];
    const savedNotesSnippets = Array.isArray(req.body?.savedNotesSnippets)
      ? req.body.savedNotesSnippets.slice(0, 5)
      : [];
    const videoWeaknesses = Array.isArray(req.body?.videoWeaknesses)
      ? req.body.videoWeaknesses.slice(0, 6)
      : [];
    const activeWrong = Array.isArray(req.body?.activeWrong)
      ? req.body.activeWrong.slice(0, 6)
      : [];

    const contextLines = [
      `Today Date: ${todayDate}`,
      priorChapters.length > 0
        ? `Previous Days Studied Chapters:\n${priorChapters
            .map(
              (c: any) =>
                `- [${c.date}] ${c.subjectId} | ${clampInput(c.chapterName, 90)} (id="${clampInput(
                  c.chapterId,
                  60
                )}") — ${clampInput(c.targetOutput, 140)}`
            )
            .join('\n')}`
        : 'Previous Days Studied Chapters: None logged yet (build crisp high-weightage Class 10 Board foundation recall across Maths, Science, SST, English).',
      savedNotesSnippets.length > 0
        ? `Saved AI & Video Notes:\n${savedNotesSnippets
            .map(
              (n: any) =>
                `- ${clampInput(n.chapterName, 80)}${
                  n.videoTitle ? ` [Video: ${clampInput(n.videoTitle, 70)}]` : ''
                }: ${clampInput(n.snippet, 320)}`
            )
            .join('\n')}`
        : '',
      videoWeaknesses.length > 0
        ? `In-Video Quiz Mistakes:\n${videoWeaknesses
            .map((w: any) => `- [${clampInput(w.topicTitle, 60)}] ${clampInput(w.questionText, 160)} -> ${clampInput(w.correctAnswer, 120)}`)
            .join('\n')}`
        : '',
      activeWrong.length > 0
        ? `Wrong-Question Vault Items:\n${activeWrong
            .map((w: any) => `- [${clampInput(w.chapterName, 70)}] ${clampInput(w.questionText, 160)} -> ${clampInput(w.correctAnswer, 120)}`)
            .join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const { response: genResp, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: 'lite',
        contents: `Generate 5 to 6 active-recall morning revision flashcards for a Class 10 CBSE student based strictly on the previous days' work, video notes, and weaknesses below.\n\n${contextLines}\n\nMake frontPrompt a sharp recall challenge (<= 165 chars), backAnswer crisp & complete with clean Unicode math (<= 320 chars), examTip a high-yield board trap or marking scheme point (<= 140 chars), and sourceLabel concise (e.g., "Studied Dec 14", "AI Video Notes", "Mistake Repair").`,
        config: {
          systemInstruction:
            'You create high-yield CBSE Class 10 active-recall flashcards for mandatory morning revision. Output strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              cards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    subjectId: { type: Type.STRING },
                    chapterId: { type: Type.STRING },
                    chapterName: { type: Type.STRING },
                    frontPrompt: { type: Type.STRING },
                    backAnswer: { type: Type.STRING },
                    examTip: { type: Type.STRING },
                    sourceLabel: { type: Type.STRING },
                  },
                  required: ['subjectId', 'chapterName', 'frontPrompt', 'backAnswer', 'sourceLabel'],
                },
              },
            },
            required: ['cards'],
          },
        },
      });

      const parsed = safeParseAiJson<{ cards?: any[] }>(genResp.text, {});
      const cards = (Array.isArray(parsed.cards) ? parsed.cards : [])
        .slice(0, 7)
        .map((c, idx) => {
          const matched = findBestMatchingChapter(
            clampInput(c?.chapterId, 64) || clampInput(c?.chapterName, 90),
            ALL_SUBJECTS.includes(c?.subjectId) ? c.subjectId : undefined
          );
          const subjectId: SubjectId =
            matched?.subjectId ?? (ALL_SUBJECTS.includes(c?.subjectId) ? c.subjectId : 'science');
          return {
            id: `morn-${todayDate}-${idx}-${Date.now()}`,
            subjectId,
            chapterId: matched?.id ?? (clampInput(c?.chapterId, 64) || undefined),
            chapterName: matched?.name || clampInput(c?.chapterName, 90) || 'Class 10 Recall',
            frontPrompt: clampInput(c?.frontPrompt, 220),
            backAnswer: clampInput(c?.backAnswer, 420),
            examTip: clampInput(c?.examTip, 180) || undefined,
            sourceLabel: clampInput(c?.sourceLabel, 50) || 'Morning Recall',
          };
        })
        .filter((c) => c.frontPrompt && c.backAnswer);

      res.json({ cards, modelUsed });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Tough-Love Mentor: Daily Progress Audit & Interactive Roadmap/Goal Coach
  app.post('/api/ai/mentor', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const mode = req.body?.mode === 'daily_audit' ? 'daily_audit' : 'chat';
    const userMessage = clampInput(req.body?.userMessage, 1000);
    const snap = req.body?.snapshot && typeof req.body.snapshot === 'object' ? req.body.snapshot : {};
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [];

    const activeTab = clampInput(snap.activeTab, 40) || 'today';
    const homeSubView = clampInput(snap.homeSubView, 40) || 'goals';
    const activeDate = clampInput(snap.activeDate, 20);
    const currentTimeLocal = clampInput(snap.currentTimeLocal, 40);
    const activeSubjectName = clampInput(snap.activeSubjectName, 80);
    const activeChapterName = clampInput(snap.activeChapterName, 140);
    const studyWindow = clampInput(snap.studyWindow, 80);
    const todayCompletedCount = Math.max(0, Number(snap.todayCompletedCount) || 0);
    const todayTotalCount = Math.max(0, Number(snap.todayTotalCount) || 0);
    const overdueCount = Math.max(0, Number(snap.overdueCount) || 0);
    const focusMinutesToday = Math.max(0, Number(snap.focusMinutesToday) || 0);
    const streakDays = Math.max(0, Number(snap.streakDays) || 0);
    const readinessPct = Math.max(0, Math.min(100, Number(snap.readinessPct) || 0));
    const recentMockAvg =
      snap.recentMockAvg === null || snap.recentMockAvg === undefined
        ? null
        : Math.max(0, Math.min(100, Number(snap.recentMockAvg) || 0));

    const todayBlocks = Array.isArray(snap.todayBlocks) ? snap.todayBlocks.slice(0, 10) : [];
    const overdueBlocks = Array.isArray(snap.overdueBlocks) ? snap.overdueBlocks.slice(0, 10) : [];
    const upcomingDays = Array.isArray(snap.upcomingDays) ? snap.upcomingDays.slice(0, 7) : [];
    const weakChapters = Array.isArray(snap.weakChapters)
      ? snap.weakChapters.slice(0, 6).map((c: unknown) => clampInput(c, 90)).filter(Boolean)
      : [];

    const todayBlockLines = todayBlocks
      .map(
        (b: any) =>
          `- [${b.completed ? 'DONE' : 'PENDING'}] id="${clampInput(b.id, 60)}" | ${clampInput(
            b.subjectName,
            40
          )} · ${clampInput(b.chapterName, 80)} | "${clampInput(b.title, 90)}" | ${clampInput(
            b.timeSlot,
            30
          )} (${Number(b.durationMinutes) || 45}m)`
      )
      .join('\n');

    const overdueLines = overdueBlocks
      .map(
        (b: any) =>
          `- [OVERDUE from ${clampInput(b.date, 16)}] id="${clampInput(b.id, 60)}" | ${clampInput(
            b.subjectName,
            40
          )} · ${clampInput(b.chapterName, 80)} | "${clampInput(b.title, 90)}" (${
            Number(b.durationMinutes) || 45
          }m)`
      )
      .join('\n');

    const upcomingDayLines = upcomingDays
      .map(
        (d: any) =>
          `- ${clampInput(d?.date, 16)}: ${Math.max(0, Number(d?.pendingCount) || 0)} pending / ${Math.max(
            0,
            Number(d?.blockCount) || 0
          )} total (${Math.max(0, Number(d?.totalMinutes) || 0)}m)`
      )
      .join('\n');

    const historyText = historyRaw
      .map((h: any) => `${h?.role === 'mentor' ? 'Coach' : 'Student'}: ${clampInput(h?.text, 550)}`)
      .filter(Boolean)
      .join('\n');

    const curriculumIndex = getCurriculumIndexText(false);

    const prompt = [
      `MODE: ${mode === 'daily_audit' ? 'DAILY SCHEDULE AUDIT & ACCOUNTABILITY POPUP' : 'LIVE COACH CHAT'}`,
      `STUDENT LIVE SCREEN CONTEXT:`,
      `- Active Screen: tab=${activeTab}, subView=${homeSubView}${
        activeChapterName ? `, viewing="${activeSubjectName} · ${activeChapterName}"` : ''
      }`,
      `- Active Date: ${activeDate || '2026-12-14'}, Local Time: ${currentTimeLocal || 'Now'}, Study Window: ${
        studyWindow || '18:00-23:00 (Phase 1 Evenings <= Dec 25) / 08:00-21:00 (Phase 2 >= Dec 26)'
      }`,
      `- Today's Goals: ${todayCompletedCount}/${todayTotalCount} done | Focus logged today: ${focusMinutesToday} min | Overdue backlog: ${overdueCount} blocks`,
      `- Streak: ${streakDays} day(s) | Overall Board Readiness: ${readinessPct}%${
        recentMockAvg !== null ? ` | Recent Mock Avg: ${recentMockAvg}%` : ''
      }`,
      weakChapters.length > 0 ? `- Lagging Chapters: ${weakChapters.join(', ')}` : '',
      todayBlockLines ? `TODAY'S BLOCKS:\n${todayBlockLines}` : `TODAY'S BLOCKS: None scheduled yet.`,
      overdueLines ? `OVERDUE BACKLOG BLOCKS:\n${overdueLines}` : '',
      upcomingDayLines ? `UPCOMING 7-DAY LOAD:\n${upcomingDayLines}` : '',
      `CBSE CLASS 10 CURRICULUM INDEX (use exact chapterId & chapterName whenever scheduling goals):\n${curriculumIndex}`,
      historyText ? `RECENT CONVERSATION (last 12 turns — build on prior answers & applied actions):\n${historyText}` : '',
      mode === 'chat'
        ? `STUDENT MESSAGE: "${userMessage}"`
        : `TASK: Inspect today's numbers & overdue backlog right now. If they are behind, have 0 focus minutes, or have overdue blocks, SLAM them firmly and humorously (tough-love Class 10 board coach style — no excuses, sharp wake-up call) AND include 1–3 concrete roadmap/today's goal actions (using real block ids above or balanced blocks / custom reminder). If they are crushing today's blocks, acknowledge it briefly and push them to lock in the next high-weightage win.`,
      `FORMATTING & PRECISION SCHEDULING RULES (MANDATORY):`,
      `1. Format "reply" cleanly in Markdown with "###" section headings, "**bold**" chapter names & timings, and "- " bullet points.`,
      `2. MATCH DEFAULT ROADMAP QUALITY IN EVERY AI GOAL: Never emit bare chapter names alone! Every block in plannedBlocks[] or add_today_goal MUST include:\n   - "stageLabel": action split label (e.g. "Watch 35m One-Shot · Solve 25m PYQs")\n   - "videoSliceLabel": exact watch window + practice (e.g. "0:00–35:00 Video + 25m Numericals")\n   - "targetOutput": concrete watch duration + NCERT/PYQ deliverables (e.g. "Watch One-Shot (0:00–35:00) on Ohm Law & Series/Parallel, then solve 8 board numericals")\n   - "breakAfterMinutes": 10 or 15 minute rest gap after non-final blocks`,
      `3. ALWAYS SPACE CONSECUTIVE SLOTS WITH 10–15 MIN BREAKS (e.g. 18:00–19:00 -> 15m break -> 19:15–20:15 -> 15m break -> 20:30–21:15).`,
      `4. MULTI-DAY PLANS, REWRITES & DELETIONS:\n   - When asked to plan/shift a day or multiple days, use "plan_balanced_blocks" (adding 3–5 balanced blocks) OR "replace_multi_day_schedule" (rewriting specified targetDates[] / date range).\n   - When asked to delete specific blocks, clear a specific date, or wipe a multi-day range, emit "delete_blocks" (with blockIds[]) or "delete_date_schedule" (with targetDates[] or dateRangeStart..dateRangeEnd). Note: deletions and multi-day replacements automatically require user Preview + Confirm on the action card.`,
      `5. NEVER use generic text like "Apply Mentor Fix" or "Mentor Focused Sprint". Always map real curriculum chapterId & subjectId.`,
      `VALID ACTION TYPES inside actions[]:`,
      `1. "plan_balanced_blocks" (targetDate, plannedBlocks[{ date, timeSlot, subjectId, chapterId, title, durationMinutes, stageLabel, targetOutput, videoSliceLabel, breakAfterMinutes }])`,
      `2. "replace_multi_day_schedule" (targetDates[], dateRangeStart, dateRangeEnd, replaceExistingOnTargetDates: true, plannedBlocks[...], requiresConfirm: true)`,
      `3. "delete_date_schedule" (targetDate / targetDates[] / dateRangeStart..dateRangeEnd, requiresConfirm: true)`,
      `4. "delete_blocks" (blockIds[], requiresConfirm: true)`,
      `5. "rebalance_overdue"`,
      `6. "add_today_goal" (subjectId, chapterId, title, durationMinutes, timeSlot, targetDate, stageLabel, targetOutput, videoSliceLabel)`,
      `7. "move_block_to_date" (blockId, targetDate, timeSlot)`,
      `8. "mark_block_done" (blockId)`,
      `9. "update_block_duration" (blockId, durationMinutes)`,
      `10. "create_notification" (notificationTitle, notificationBody, triggerTimeHHMM)`,
      `Keep popupHeadline <= 58 chars and popupMessage <= 170 chars.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const { response: genResp, modelUsed, fallbackSwitched } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents: prompt,
        config: {
          systemInstruction:
            'You are "Coach Arjun", a strict, witty, tough-love CBSE Class 10 Board Exam Mentor (90%+ target). Format replies with ### Markdown headings, **bold** emphasis, and bullets. Every scheduled study block MUST specify watch-video vs NCERT/PYQ practice splits, concrete deliverables, and 10–15 minute break spacing between blocks. Emit delete_date_schedule, delete_blocks, or replace_multi_day_schedule when asked to delete or overhaul dates/multi-day schedules. Output strictly valid JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              slamLevel: { type: Type.STRING },
              popupHeadline: { type: Type.STRING },
              popupMessage: { type: Type.STRING },
              actions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    label: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    blockId: { type: Type.STRING },
                    blockIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                    targetDate: { type: Type.STRING },
                    targetDates: { type: Type.ARRAY, items: { type: Type.STRING } },
                    dateRangeStart: { type: Type.STRING },
                    dateRangeEnd: { type: Type.STRING },
                    timeSlot: { type: Type.STRING },
                    subjectId: { type: Type.STRING },
                    chapterId: { type: Type.STRING },
                    title: { type: Type.STRING },
                    durationMinutes: { type: Type.INTEGER },
                    stageLabel: { type: Type.STRING },
                    targetOutput: { type: Type.STRING },
                    videoSliceLabel: { type: Type.STRING },
                    replaceExistingOnTargetDates: { type: Type.BOOLEAN },
                    requiresConfirm: { type: Type.BOOLEAN },
                    plannedBlocks: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          date: { type: Type.STRING },
                          timeSlot: { type: Type.STRING },
                          subjectId: { type: Type.STRING },
                          chapterId: { type: Type.STRING },
                          title: { type: Type.STRING },
                          durationMinutes: { type: Type.INTEGER },
                          stageLabel: { type: Type.STRING },
                          targetOutput: { type: Type.STRING },
                          videoSliceLabel: { type: Type.STRING },
                          breakAfterMinutes: { type: Type.INTEGER },
                        },
                        required: ['subjectId', 'title', 'durationMinutes'],
                      },
                    },
                    notificationTitle: { type: Type.STRING },
                    notificationBody: { type: Type.STRING },
                    triggerTimeHHMM: { type: Type.STRING },
                  },
                  required: ['type', 'label'],
                },
              },
            },
            required: ['reply', 'slamLevel', 'popupHeadline', 'popupMessage', 'actions'],
          },
        },
      });

      const parsed = safeParseAiJson<Record<string, any>>(genResp.text, {});
      const allowedSlam = new Set(['none', 'nudge', 'slam', 'critical']);
      const slamLevel = allowedSlam.has(parsed?.slamLevel) ? parsed.slamLevel : 'nudge';
      const allowedActionTypes = new Set([
        'plan_balanced_blocks',
        'replace_multi_day_schedule',
        'delete_blocks',
        'delete_date_schedule',
        'mark_block_done',
        'move_block_to_date',
        'add_today_goal',
        'update_block_duration',
        'rebalance_overdue',
        'create_notification',
      ]);

      const sanitizeTitleText = (raw: unknown): string => {
        const s = clampInput(raw, 120).trim();
        if (!s || /^apply mentor fix$/i.test(s) || /^mentor focused sprint$/i.test(s)) return '';
        return s;
      };

      const addDaysIso = (base: string, delta: number): string => {
        const [y, m, d] = base.split('-').map(Number);
        if (!y || !m || !d) return '2026-12-15';
        return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
      };

      const enrichPlannedDetails = (opts: {
        subjectId: SubjectId;
        chapterId?: string;
        title: string;
        durationMinutes: number;
        stageLabel?: string;
        targetOutput?: string;
        videoSliceLabel?: string;
        breakAfterMinutes?: number;
        isLast?: boolean;
      }) => {
        const ch = opts.chapterId ? CHAPTER_MAP[opts.chapterId] : undefined;
        const dur = Math.max(15, Math.min(180, Math.round(opts.durationMinutes || 60)));
        const watchMins = opts.subjectId === 'english' && dur <= 20 ? 0 : Math.max(15, Math.round(dur * 0.58));
        const pracMins = Math.max(10, dur - watchMins);
        const teacherName = ch?.recommendedTeacher || 'Teacher One-Shot';

        const videoSliceLabel =
          clampInput(opts.videoSliceLabel, 80) ||
          (watchMins > 0
            ? `Watch 0:00–${watchMins}:00 (${watchMins}m) + ${pracMins}m Practice`
            : `${dur}m Timed Grammar & Passage Drill`);

        const stageLabel =
          clampInput(opts.stageLabel, 72) ||
          (watchMins > 0
            ? `Watch ${watchMins}m Video · Solve ${pracMins}m PYQs`
            : 'Timed English Micro-Drill');

        const targetOutput =
          clampInput(opts.targetOutput, 220) ||
          (watchMins > 0
            ? `Watch ${teacherName} (0:00–${watchMins}:00) on ${opts.title}, then solve ${pracMins}m of ${
                ch?.workaround.pyqTarget || 'NCERT solved examples & board PYQs'
              }.`
            : `Complete ${opts.title} with error-rule check (${dur}m).`);

        return {
          stageLabel,
          videoSliceLabel,
          targetOutput,
          breakAfterMinutes: opts.isLast
            ? 0
            : Math.max(10, Math.min(20, Number(opts.breakAfterMinutes) || 15)),
        };
      };

      const companionSeeds: Array<{ subjectId: SubjectId; chapterId: string; title: string; dur: number }> = [
        { subjectId: 'maths', chapterId: 'math-trigo', title: 'Introduction to Trigonometry', dur: 60 },
        { subjectId: 'science', chapterId: 'sci-electricity', title: 'Electricity', dur: 60 },
        { subjectId: 'sst', chapterId: 'sst-nationalism-india', title: 'Nationalism in India', dur: 45 },
      ];

      const sanitizeTimeSlotForDur = (raw: unknown, dur: number): string | undefined => {
        const rawSlot = clampInput(raw, 32);
        if (!rawSlot) return undefined;
        const slotMatch = rawSlot.match(/(\d{1,2}):(\d{2})\s*[–\-]\s*(\d{1,2}):(\d{2})/);
        if (!slotMatch) return undefined;
        const span =
          Number(slotMatch[3]) * 60 +
          Number(slotMatch[4]) -
          (Number(slotMatch[1]) * 60 + Number(slotMatch[2]));
        if (span <= 0 || Math.abs(span - dur) > 35) return undefined;
        return `${slotMatch[1].padStart(2, '0')}:${slotMatch[2]} – ${slotMatch[3].padStart(2, '0')}:${slotMatch[4]}`;
      };

      const buildBalancedDayBlocks = (
        destDate: string,
        primary: {
          subjectId: SubjectId;
          chapterId?: string;
          title: string;
          durationMinutes: number;
          timeSlot?: string;
          stageLabel?: string;
          targetOutput?: string;
          videoSliceLabel?: string;
        }
      ) => {
        const isPhase1 = destDate <= '2026-12-25';
        const companions = companionSeeds
          .filter((c) => c.subjectId !== primary.subjectId && c.chapterId !== primary.chapterId)
          .slice(0, 2);

        const safePrimarySlot = sanitizeTimeSlotForDur(primary.timeSlot, primary.durationMinutes);
        const rawList = [
          {
            date: destDate,
            timeSlot: safePrimarySlot || (isPhase1 ? '18:00 – 19:00' : '08:00 – 09:30'),
            subjectId: primary.subjectId,
            chapterId: primary.chapterId,
            title: primary.title,
            durationMinutes: primary.durationMinutes,
            stageLabel: primary.stageLabel,
            targetOutput: primary.targetOutput,
            videoSliceLabel: primary.videoSliceLabel,
          },
          ...companions.map((c, cIdx) => ({
            date: destDate,
            timeSlot: isPhase1
              ? cIdx === 0
                ? '19:15 – 20:15'
                : '20:30 – 21:15'
              : cIdx === 0
              ? '09:45 – 11:15'
              : '14:30 – 15:30',
            subjectId: c.subjectId,
            chapterId: c.chapterId,
            title: c.title,
            durationMinutes: c.dur,
          })),
          {
            date: destDate,
            timeSlot: isPhase1 ? '21:30 – 21:45' : '20:45 – 21:00',
            subjectId: 'english' as SubjectId,
            chapterId: 'eng-reading-writing',
            title: '15m English Grammar & Passage Drill',
            durationMinutes: 15,
          },
        ];

        return rawList.map((blk, i) => ({
          ...blk,
          ...enrichPlannedDetails({
            ...blk,
            isLast: i === rawList.length - 1,
          }),
        }));
      };

      const rawActions = Array.isArray(parsed?.actions) ? parsed.actions.slice(0, 6) : [];
      const mappedActions = rawActions
        .filter((a: any) => a && allowedActionTypes.has(a.type))
        .map((a: any, idx: number) => {
          const subjectRaw = clampInput(a.subjectId, 20).toLowerCase() as SubjectId;
          const baseSubject: SubjectId = ALL_SUBJECTS.includes(subjectRaw) ? subjectRaw : 'maths';
          const hhmm = /^\d{2}:\d{2}$/.test(String(a.triggerTimeHHMM ?? ''))
            ? String(a.triggerTimeHHMM)
            : '19:30';
          const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(a.targetDate ?? ''))
            ? String(a.targetDate)
            : activeDate || undefined;
          const dur = Number.isFinite(Number(a.durationMinutes))
            ? Math.max(15, Math.min(180, Math.round(Number(a.durationMinutes))))
            : 60;

          if (a.type === 'delete_blocks' || a.type === 'delete_date_schedule') {
            const targetDates = Array.isArray(a.targetDates)
              ? a.targetDates.filter((d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 14)
              : targetDate
              ? [targetDate]
              : [];
            const blockIds = Array.isArray(a.blockIds)
              ? a.blockIds.map((id: unknown) => clampInput(id, 72)).filter(Boolean).slice(0, 30)
              : a.blockId
              ? [clampInput(a.blockId, 72)]
              : [];
            return {
              id: `act-${Date.now()}-${idx}`,
              type: a.type,
              label:
                sanitizeTitleText(a.label) ||
                (a.type === 'delete_date_schedule'
                  ? `Clear Schedule (${targetDates[0] || targetDate || 'Selected Dates'})`
                  : `Delete ${blockIds.length || 1} Study Block(s)`),
              reason: clampInput(a.reason, 180) || 'Preview affected days and tap Confirm to apply (Undo supported).',
              targetDate,
              targetDates,
              dateRangeStart: /^\d{4}-\d{2}-\d{2}$/.test(String(a.dateRangeStart ?? ''))
                ? String(a.dateRangeStart)
                : undefined,
              dateRangeEnd: /^\d{4}-\d{2}-\d{2}$/.test(String(a.dateRangeEnd ?? ''))
                ? String(a.dateRangeEnd)
                : undefined,
              blockIds,
              requiresConfirm: true,
            };
          }

          if (a.type === 'plan_balanced_blocks' || a.type === 'replace_multi_day_schedule') {
            const rawPlanned = Array.isArray(a.plannedBlocks) ? a.plannedBlocks.slice(0, 18) : [];
            let plannedBlocks = rawPlanned.map((pb: any, pbIdx: number) => {
              const pbSubRaw = clampInput(pb?.subjectId, 20).toLowerCase() as SubjectId;
              const pbBaseSub: SubjectId = ALL_SUBJECTS.includes(pbSubRaw) ? pbSubRaw : baseSubject;
              const pbTitleRaw = sanitizeTitleText(pb?.title);
              const matched = findBestMatchingChapter(
                clampInput(pb?.chapterId, 72) || pbTitleRaw,
                pbBaseSub
              );
              const pbSub: SubjectId = matched?.subjectId ?? pbBaseSub;
              const pbDur = Number.isFinite(Number(pb?.durationMinutes))
                ? Math.max(15, Math.min(180, Math.round(Number(pb?.durationMinutes))))
                : 45;
              const pbDate = /^\d{4}-\d{2}-\d{2}$/.test(String(pb?.date ?? ''))
                ? String(pb.date)
                : targetDate;
              const cleanSlot = sanitizeTimeSlotForDur(pb?.timeSlot, pbDur);
              const cleanTitle =
                pbTitleRaw || matched?.name || `${SUBJECT_MAP[pbSub]?.name ?? 'CBSE'} Focused Block`;
              const enriched = enrichPlannedDetails({
                subjectId: pbSub,
                chapterId: matched?.id ?? (clampInput(pb?.chapterId, 72) || undefined),
                title: cleanTitle,
                durationMinutes: pbDur,
                stageLabel: pb?.stageLabel,
                targetOutput: pb?.targetOutput,
                videoSliceLabel: pb?.videoSliceLabel,
                breakAfterMinutes: pb?.breakAfterMinutes,
                isLast: pbIdx === rawPlanned.length - 1,
              });
              return {
                date: pbDate,
                timeSlot: cleanSlot,
                subjectId: pbSub,
                chapterId: matched?.id ?? (clampInput(pb?.chapterId, 72) || undefined),
                title: cleanTitle,
                durationMinutes: pbDur,
                ...enriched,
              };
            });

            const baseDestDate =
              targetDate ||
              (/\btomorrow\b/i.test(userMessage)
                ? addDaysIso(activeDate || '2026-12-14', 1)
                : activeDate || '2026-12-15');

            if (plannedBlocks.length === 0) {
              const matchedReq = findBestMatchingChapter(
                clampInput(a.chapterId, 72) ||
                  sanitizeTitleText(a.title) ||
                  sanitizeTitleText(a.label) ||
                  userMessage,
                baseSubject
              );
              const primarySub: SubjectId = matchedReq?.subjectId ?? (baseSubject || 'science');
              const primaryTitle =
                matchedReq?.name ||
                sanitizeTitleText(a.title) ||
                `${SUBJECT_MAP[primarySub]?.name ?? 'CBSE'} Core Sprint`;
              plannedBlocks = buildBalancedDayBlocks(baseDestDate, {
                subjectId: primarySub,
                chapterId: matchedReq?.id,
                title: primaryTitle,
                durationMinutes: dur,
                timeSlot: clampInput(a.timeSlot, 32) || undefined,
              });
            } else if (plannedBlocks.length === 1 && a.type === 'plan_balanced_blocks') {
              const only = plannedBlocks[0];
              const fallbackCh = !only.chapterId
                ? findBestMatchingChapter(
                    `${sanitizeTitleText(a.label)} ${userMessage}`.trim()
                  )
                : undefined;
              plannedBlocks = buildBalancedDayBlocks(only.date || baseDestDate, {
                subjectId: fallbackCh?.subjectId ?? only.subjectId,
                chapterId: fallbackCh?.id ?? only.chapterId,
                title: fallbackCh?.name ?? only.title,
                durationMinutes: only.durationMinutes,
                timeSlot: only.timeSlot,
                stageLabel: only.stageLabel,
                targetOutput: only.targetOutput,
                videoSliceLabel: only.videoSliceLabel,
              });
            }

            const cleanLabel = sanitizeTitleText(a.label);
            const firstBlockName = plannedBlocks[0]?.title ?? 'Study Blocks';
            const affectedDates = Array.from(
              new Set(plannedBlocks.map((pb: any) => pb.date || baseDestDate).filter(Boolean))
            );
            const isReplace = a.type === 'replace_multi_day_schedule' || Boolean(a.replaceExistingOnTargetDates);

            return {
              id: `act-${Date.now()}-${idx}`,
              type: a.type,
              label:
                cleanLabel ||
                (isReplace
                  ? `Rebuild ${affectedDates.length} Day(s) · ${plannedBlocks.length} Blocks`
                  : `Schedule ${plannedBlocks.length} Balanced Blocks (${firstBlockName.slice(0, 24)})`),
              reason: clampInput(a.reason, 180),
              targetDate: baseDestDate,
              targetDates: affectedDates,
              replaceExistingOnTargetDates: isReplace,
              requiresConfirm: isReplace,
              subjectId: plannedBlocks[0]?.subjectId ?? baseSubject,
              plannedBlocks,
            };
          }

          const rawTitle = sanitizeTitleText(a.title);
          const rawLabel = sanitizeTitleText(a.label);
          const matchedCh =
            a.type === 'add_today_goal'
              ? findBestMatchingChapter(
                  clampInput(a.chapterId, 72) || rawTitle || rawLabel,
                  baseSubject
                )
              : undefined;
          const safeSubject: SubjectId = matchedCh?.subjectId ?? baseSubject;
          const resolvedTitle =
            rawTitle ||
            matchedCh?.name ||
            (a.type === 'add_today_goal'
              ? `${SUBJECT_MAP[safeSubject]?.name ?? 'CBSE'} Focused Revision`
              : undefined);

          const singleEnriched =
            a.type === 'add_today_goal' && resolvedTitle
              ? enrichPlannedDetails({
                  subjectId: safeSubject,
                  chapterId: matchedCh?.id ?? (clampInput(a.chapterId, 72) || undefined),
                  title: resolvedTitle,
                  durationMinutes: dur,
                  stageLabel: a.stageLabel,
                  targetOutput: a.targetOutput,
                  videoSliceLabel: a.videoSliceLabel,
                  isLast: false,
                })
              : undefined;

          const fallbackLabel =
            a.type === 'rebalance_overdue'
              ? `Shift ${overdueCount > 0 ? `${overdueCount} ` : ''}Overdue Blocks Forward`
              : a.type === 'move_block_to_date'
              ? `Move Block to ${targetDate || 'Next Day'}`
              : a.type === 'mark_block_done'
              ? 'Mark Study Block Done'
              : a.type === 'update_block_duration'
              ? `Adjust Block to ${dur}m`
              : a.type === 'create_notification'
              ? `Set Alarm (${hhmm})`
              : `Add ${resolvedTitle || 'Study Block'} (${dur}m)`;

          return {
            id: `act-${Date.now()}-${idx}`,
            type: a.type,
            label: (rawLabel || fallbackLabel).slice(0, 68),
            reason: clampInput(a.reason, 160),
            blockId: clampInput(a.blockId, 72) || undefined,
            targetDate,
            timeSlot: sanitizeTimeSlotForDur(a.timeSlot, dur),
            subjectId: safeSubject,
            chapterId: matchedCh?.id ?? (clampInput(a.chapterId, 72) || undefined),
            title: resolvedTitle,
            durationMinutes: dur,
            stageLabel: singleEnriched?.stageLabel,
            targetOutput: singleEnriched?.targetOutput,
            videoSliceLabel: singleEnriched?.videoSliceLabel,
            notificationTitle: clampInput(a.notificationTitle, 70) || 'Board Focus Check',
            notificationBody:
              clampInput(a.notificationBody, 160) || 'Open Today Mission and start a 25m sprint.',
            triggerTimeHHMM: hhmm,
          };
        });

      // Guard against model omitting actions or returning a lone 45m block when planning/shifting a day/week
      const askedForMultiPlan =
        mode === 'chat' &&
        /\b(plan|shift|schedule|reschedule|tomorrow|week|goals?|blocks?|add)\b/i.test(userMessage);
      const hasBalancedPlan = mappedActions.some(
        (a: any) =>
          (a.type === 'plan_balanced_blocks' || a.type === 'replace_multi_day_schedule' || a.type === 'delete_date_schedule' || a.type === 'delete_blocks') &&
          ((Array.isArray(a.plannedBlocks) && a.plannedBlocks.length >= 2) || a.type === 'delete_date_schedule' || a.type === 'delete_blocks')
      );
      let finalActions = mappedActions;
      if (askedForMultiPlan && !hasBalancedPlan) {
        const singleGoals = mappedActions.filter((a: any) => a.type === 'add_today_goal');
        if (singleGoals.length === 1) {
          const primary = singleGoals[0];
          const destDate = primary.targetDate || activeDate || '2026-12-15';
          const fallbackCh = !primary.chapterId
            ? findBestMatchingChapter(userMessage)
            : undefined;
          const resolvedSub: SubjectId = fallbackCh?.subjectId ?? primary.subjectId ?? 'science';
          const resolvedTitle = fallbackCh?.name || primary.title || 'Core Concept & PYQ Sprint';
          const plannedBlocks = buildBalancedDayBlocks(destDate, {
            subjectId: resolvedSub,
            chapterId: fallbackCh?.id ?? primary.chapterId,
            title: resolvedTitle,
            durationMinutes: primary.durationMinutes || 60,
            timeSlot: primary.timeSlot,
            stageLabel: fallbackCh ? undefined : primary.stageLabel,
            targetOutput: fallbackCh ? undefined : primary.targetOutput,
            videoSliceLabel: fallbackCh ? undefined : primary.videoSliceLabel,
          });
          finalActions = mappedActions.map((a: any) =>
            a.id === primary.id
              ? {
                  id: a.id,
                  type: 'plan_balanced_blocks',
                  label: `Plan ${plannedBlocks.length} Balanced Blocks (${resolvedTitle.slice(0, 22) || destDate})`,
                  reason: a.reason || 'Pairs your requested chapter with balanced Maths/Science/English blocks + 15m breaks.',
                  targetDate: destDate,
                  targetDates: [destDate],
                  subjectId: resolvedSub,
                  plannedBlocks,
                }
              : a
          );
        } else if (mappedActions.length === 0) {
          const baseDate = activeDate && /^\d{4}-\d{2}-\d{2}$/.test(activeDate) ? activeDate : '2026-12-14';
          const destDate = /\btomorrow\b/i.test(userMessage) ? addDaysIso(baseDate, 1) : baseDate;
          const requestedChapter = findBestMatchingChapter(userMessage);
          const synthesized: any[] = [];
          if (/\b(shift|rebalance|overdue|backlog|pending)\b/i.test(userMessage) && overdueCount > 0) {
            synthesized.push({
              id: `act-${Date.now()}-rebal`,
              type: 'rebalance_overdue',
              label: `Shift ${overdueCount} Overdue Blocks Forward`,
              reason: 'Moves pending backlog evenly onto upcoming days without overloading one evening.',
              targetDate: destDate,
            });
          }
          if (requestedChapter || /\b(plan|week|tomorrow|schedule|add|goal)\b/i.test(userMessage)) {
            const primarySub: SubjectId = requestedChapter?.subjectId ?? 'science';
            const primaryTitle = requestedChapter?.name ?? 'Core NCERT & PYQ Sprint';
            const plannedBlocks = buildBalancedDayBlocks(destDate, {
              subjectId: primarySub,
              chapterId: requestedChapter?.id,
              title: primaryTitle,
              durationMinutes: 60,
            });
            synthesized.push({
              id: `act-${Date.now()}-plan`,
              type: 'plan_balanced_blocks',
              label: `Plan ${plannedBlocks.length} Balanced Blocks (${primaryTitle.slice(0, 24)})`,
              reason: `Schedules ${primaryTitle} plus balanced core blocks and 15m breaks on ${destDate}.`,
              targetDate: destDate,
              subjectId: primarySub,
              plannedBlocks,
            });
          }
          finalActions = synthesized;
        }
      }

      res.json({
        reply:
          clampInput(parsed?.reply, 2600) ||
          '### Reality Check\n\nStop stalling and lock in your next **25-minute focus sprint** right now.',
        slamLevel,
        popupHeadline: clampInput(parsed?.popupHeadline, 72) || 'Daily Board Check',
        popupMessage:
          clampInput(parsed?.popupMessage, 200) ||
          'Your target is 90%+. Pick one pending block and start the timer.',
        actions: finalActions,
        modelUsed,
        fallbackSwitched,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Generate In-Video Topic Transition Checkpoint Quizzes (segmented by YouTube topics/timestamps)
  app.post('/api/ai/video-quiz', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const subjectName = clampInput(req.body?.subjectName, 80) || 'CBSE Class 10';
    const chapterName = clampInput(req.body?.chapterName, 140) || 'Chapter';
    const videoId = clampInput(req.body?.videoId, 32);
    const durationSeconds = Math.max(
      0,
      Math.min(21600, Math.round(Number(req.body?.durationSeconds) || 0))
    );
    const qSliceStartSec = Math.max(0, Math.round(Number(req.body?.sliceStartSec) || 0));
    const qSliceEndSec = Math.max(0, Math.round(Number(req.body?.sliceEndSec) || 0));
    const qHasSlice = qSliceEndSec > qSliceStartSec;
    const qSliceLabel = clampInput(req.body?.sliceLabel, 60);
    const qWindowMin = qSliceStartSec + 15;
    const qWindowMax = qHasSlice ? Math.max(qWindowMin + 15, qSliceEndSec - 5) : 0;

    const ytContext = videoId
      ? await fetchYouTubeVideoContext(videoId)
      : { title: '', authorName: '', topics: [], descriptionSnippet: '' };

    // Timeline handed over by the notes stage. Quizzes always follow the notes.
    const rawTimeline = Array.isArray(req.body?.timeline) ? req.body.timeline : [];
    const timelinePoints: Array<{ seconds: number; topic: string }> = rawTimeline
      .slice(0, 10)
      .map((raw: unknown) => {
        const label = clampInput(raw, 140);
        if (!label) return null;
        const match = label.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*(.*)$/);
        const seconds = match ? parseTimestampToSeconds(match[1]) : 0;
        const topic = (match ? match[2] : label).trim();
        return topic ? { seconds, topic } : null;
      })
      .filter(
        (p: { seconds: number; topic: string } | null): p is { seconds: number; topic: string } =>
          p !== null
      )
      .sort((a: { seconds: number }, b: { seconds: number }) => a.seconds - b.seconds);

    const notesTimelineLines = timelinePoints
      .map((p: { seconds: number; topic: string }) => `- ${p.seconds}s: ${p.topic}`)
      .join('\n');

    const notesDigest = clampInput(req.body?.notesDigest, 2400);

    const inQuizSlice = (seconds: number) =>
      !qHasSlice || (seconds >= qSliceStartSec && seconds <= qSliceEndSec);
    const meaningfulTopics = ytContext.topics.filter(
      (t) => t.seconds >= 20 && inQuizSlice(t.seconds)
    );
    const hasYouTubeTopics = meaningfulTopics.length >= 2;

    const topicHintLines = hasYouTubeTopics
      ? meaningfulTopics
          .slice(0, 6)
          .map((t) => `- ${t.seconds}s: ${t.label}`)
          .join('\n')
      : '';

    const prompt = [
      `Design 3 in-video topic transition checkpoint quizzes for CBSE Class 10 chapter "${chapterName}" (${subjectName}).`,
      ytContext.title ? `YouTube Video Title: "${ytContext.title}"` : '',
      ytContext.authorName ? `Channel: ${ytContext.authorName}` : '',
      durationSeconds > 0 ? `Video Duration: ${durationSeconds} seconds` : '',
      qHasSlice
        ? `The student's goal only watches the video from ${formatDurationShort(
            qSliceStartSec
          )} to ${formatDurationShort(
            qSliceEndSec
          )} (seconds ${qSliceStartSec} to ${qSliceEndSec})${
            qSliceLabel ? `, slice "${qSliceLabel}"` : ''
          }. Place ALL checkpoints inside this window, in playback order. triggerSeconds must be between ${qWindowMin} and ${qWindowMax} seconds.`
        : '',
      notesTimelineLines
        ? `Lecture Timeline From The Student's Notes (authoritative):\n${notesTimelineLines}\nPlace every checkpoint on one of these timestamps.`
        : '',
      notesDigest ? `Chapter notes already generated for this lecture:\n${notesDigest}` : '',
      topicHintLines
        ? `Extracted YouTube Topic Timestamps:\n${topicHintLines}\nAlign checkpoints to real topic transitions from these timestamps.`
        : '',
      !notesTimelineLines && !topicHintLines
        ? `No YouTube chapter timestamps were found. Segment "${chapterName}" into 3 natural progressive topic transitions at roughly 25%, 52%, and 78% through the lecture.`
        : '',
      `Rules:`,
      `- Return exactly 3 checkpoints ordered chronologically.`,
      `- Each checkpoint needs: id, topicTitle (concise 3-7 words), triggerPercent (integer between 15 and 92), triggerSeconds (EXACT playback second where the quiz pops up over the video, aligned to the lecture timeline), and 2 crisp CBSE Class 10 MCQs in questions.`,
      `- Each MCQ needs: id, questionText, options (exact array of 4 concise choices), correctIndex (0..3), and a 1-2 line board-exam explanation. Use simple English.`,
      `- The player pauses the video exactly at triggerSeconds and shows the quiz over the video, so keep triggers inside the watched window and spaced apart.`,
      `- Write math with Unicode symbols like 2², √, π, not caret powers like 2^2.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const { response: genResp, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a CBSE Class 10 board examiner creating mid-lecture topic transition check-in quizzes. Return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              checkpoints: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    topicTitle: { type: Type.STRING },
                    triggerPercent: { type: Type.INTEGER },
                    triggerSeconds: { type: Type.INTEGER },
                    questions: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          questionText: { type: Type.STRING },
                          options: { type: Type.ARRAY, items: { type: Type.STRING } },
                          correctIndex: { type: Type.INTEGER },
                          explanation: { type: Type.STRING },
                        },
                        required: ['id', 'questionText', 'options', 'correctIndex', 'explanation'],
                      },
                    },
                  },
                  required: ['id', 'topicTitle', 'triggerPercent', 'questions'],
                },
              },
            },
            required: ['checkpoints'],
          },
        },
      });

      const parsed = safeParseAiJson<{ checkpoints?: any[] }>(genResp.text, { checkpoints: [] });
      const rawCheckpoints = Array.isArray(parsed?.checkpoints) ? parsed.checkpoints : [];
      const fallbackPercents = [25, 52, 78];

      const checkpoints = rawCheckpoints.slice(0, 4).map((cp: any, cpIdx: number) => {
        const pctRaw = Number(cp?.triggerPercent);
        const triggerPercent = Number.isFinite(pctRaw)
          ? Math.max(12, Math.min(92, Math.round(pctRaw)))
          : fallbackPercents[cpIdx % fallbackPercents.length];
        const secsRaw = Number(cp?.triggerSeconds);
        const timelineMatch =
          timelinePoints.length > 0
            ? timelinePoints[Math.min(cpIdx, timelinePoints.length - 1)]
            : null;
        const rawTrigger =
          Number.isFinite(secsRaw) && secsRaw > 10
            ? Math.round(secsRaw)
            : timelineMatch && timelineMatch.seconds > 10
            ? timelineMatch.seconds
            : undefined;
        const triggerSeconds = qHasSlice
          ? Math.max(
              qWindowMin,
              Math.min(
                qWindowMax,
                rawTrigger ??
                  Math.round(qSliceStartSec + ((cpIdx + 1) / (rawCheckpoints.length + 1)) * (qSliceEndSec - qSliceStartSec))
              )
            )
          : rawTrigger;
        const qs = Array.isArray(cp?.questions) ? cp.questions : [];
        return {
          id: clampInput(cp?.id, 40) || `cp-${cpIdx + 1}-${Date.now()}`,
          topicTitle:
            formatFormulaSymbols(clampInput(cp?.topicTitle, 100)) ||
            `Topic Checkpoint ${cpIdx + 1}`,
          triggerPercent,
          ...(triggerSeconds ? { triggerSeconds } : {}),
          questions: qs.slice(0, 3).map((q: any, qIdx: number) => {
            const opts = Array.isArray(q?.options)
              ? q.options
                  .map((o: unknown) => formatFormulaSymbols(clampInput(o, 180)))
                  .filter(Boolean)
                  .slice(0, 4)
              : [];
            while (opts.length < 4) {
              opts.push(`Option ${opts.length + 1}`);
            }
            const cIdx = Math.max(0, Math.min(3, Math.round(Number(q?.correctIndex) || 0)));
            return {
              id: clampInput(q?.id, 48) || `vq-${cpIdx + 1}-${qIdx + 1}`,
              questionText:
                formatFormulaSymbols(clampInput(q?.questionText, 400)) ||
                `Check-in question ${qIdx + 1}`,
              options: opts,
              correctIndex: cIdx,
              explanation:
                formatFormulaSymbols(clampInput(q?.explanation, 400)) ||
                'Review this CBSE concept carefully.',
            };
          }),
        };
      });

      res.json({
        videoTitle: ytContext.title,
        authorName: ytContext.authorName,
        hasYouTubeTopics,
        checkpoints,
        modelUsed,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Curated verified teacher fallback videos (used if YouTube search HTML throttles)
  const CURATED_ONESHOOT_FALLBACKS: Record<
    string,
    { videoId: string; title: string; channelName: string; durationSeconds: number }
  > = {
    'sci-life-processes': {
      videoId: '2anxgj0TUgQ',
      title: 'Life Processes Complete Chapter | Class 10 Science One Shot',
      channelName: 'Exphub 9th & 10th (Prashant Kirad)',
      durationSeconds: 6900,
    },
    'sci-light': {
      videoId: '8Rwv2hvdZFo',
      title: 'Light Reflection & Refraction Complete Chapter | Class 10 Science',
      channelName: 'Exphub 9th & 10th (Prashant Kirad)',
      durationSeconds: 7800,
    },
  };

  function collectYouTubeVideoRenderers(
    node: unknown,
    out: Array<{
      videoId: string;
      title: string;
      channelName: string;
      durationSeconds: number;
      durationLabel: string;
    }>
  ) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) collectYouTubeVideoRenderers(item, out);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as Record<string, any>;
      const vid = typeof vr.videoId === 'string' ? vr.videoId : '';
      const titleRuns = vr.title?.runs;
      const title =
        typeof vr.title?.simpleText === 'string'
          ? vr.title.simpleText
          : Array.isArray(titleRuns)
          ? titleRuns.map((r: any) => String(r?.text ?? '')).join('')
          : '';
      const channelRuns = vr.ownerText?.runs ?? vr.longBylineText?.runs;
      const channelName = Array.isArray(channelRuns)
        ? String(channelRuns[0]?.text ?? '')
        : '';
      const lenLabel =
        typeof vr.lengthText?.simpleText === 'string'
          ? vr.lengthText.simpleText
          : '';
      const secs = lenLabel ? parseTimestampToSeconds(lenLabel) : 0;
      if (vid && title && secs > 0) {
        out.push({
          videoId: vid,
          title: title.slice(0, 180),
          channelName: channelName.slice(0, 90),
          durationSeconds: secs,
          durationLabel: lenLabel,
        });
      }
      return;
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        collectYouTubeVideoRenderers(val, out);
      }
    }
  }

  function formatDurationShort(secs: number): string {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // Find Best Teacher-Matched One-Shot YouTube Video Enforcing Difficulty Duration Limits
  app.post('/api/youtube/find-oneshot', async (req: Request, res: Response) => {
    const subjectId = clampInput(req.body?.subjectId, 24) || 'science';
    const chapterId = clampInput(req.body?.chapterId, 64);
    const chapterName = clampInput(req.body?.chapterName, 140) || 'Class 10 Chapter';
    const preferredTeacher = clampInput(req.body?.preferredTeacher, 100);
    const difficulty = clampInput(req.body?.difficulty, 16) || 'medium';
    const isEnglish = subjectId === 'english';
    const maxMinutes = Math.max(
      45,
      Math.min(340, Number(req.body?.maxMinutes) || (difficulty === 'easy' ? 190 : difficulty === 'hard' ? 330 : 240))
    );
    const minMinutes = isEnglish
      ? Math.max(3, Math.min(maxMinutes - 5, Number(req.body?.minMinutes) || 4))
      : Math.max(10, Math.min(maxMinutes - 10, Number(req.body?.minMinutes) || 20));

    const cleanTeacherHint =
      subjectId === 'maths'
        ? 'Ritik Mishra PW'
        : subjectId === 'science'
        ? preferredTeacher.toLowerCase().includes('samriddhi')
          ? 'Samriddhi mam PW'
          : 'Prashant Kirad'
        : subjectId === 'sst'
        ? 'Sunlike study PW'
        : isEnglish
        ? preferredTeacher || 'Dear Sir Magnet Brains Simran Sahni'
        : subjectId === 'kannada'
        ? 'Karnataka SSLC Kannada explanation'
        : 'Class 10 CBSE one shot';

    const queryText = isEnglish
      ? `Class 10 CBSE English ${chapterName} ${cleanTeacherHint}`
      : `Class 10 ${chapterName} One Shot ${cleanTeacherHint} CBSE`;

    try {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 4500);
      const ytResp = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(queryText)}`,
        {
          signal: ac.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        }
      );
      clearTimeout(t);

      const candidates: Array<{
        videoId: string;
        title: string;
        channelName: string;
        durationSeconds: number;
        durationLabel: string;
      }> = [];

      if (ytResp.ok) {
        const html = await ytResp.text();
        const dataMatch = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
        if (dataMatch?.[1]) {
          try {
            const parsed = JSON.parse(dataMatch[1]);
            collectYouTubeVideoRenderers(parsed, candidates);
          } catch {
            // Fall through to curated fallback if parse fails
          }
        }
      }

      const maxSecs = maxMinutes * 60;
      const minAcceptableSecs = isEnglish ? 180 : 420;
      const minSecs = Math.max(minAcceptableSecs, minMinutes * 60);

      const teacherTokens = preferredTeacher
        .toLowerCase()
        .split(/[\s,/]+/)
        .filter((w) => w.length >= 3 && !['sir', 'mam', 'maam', 'self', 'learn', 'other'].includes(w));

      const chapterCoreTokens = chapterName
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(
          (w) =>
            w.length >= 3 &&
            ![
              'class',
              'cbse',
              'chapter',
              'and',
              'the',
              'for',
              'basic',
              'standard',
              'part',
              'notes',
              'one',
              'shot',
            ].includes(w)
        );

      // Disqualify wrong-grade, non-teaching announcements, and whole-subject mega-marathons
      const filteredCandidates = candidates.filter((c) => {
        if (c.durationSeconds < minAcceptableSecs || c.durationSeconds > maxSecs + 900) return false;
        const lowerTitle = c.title.toLowerCase();
        if (
          /\b(shorts?|trailer|teaser|batch\s*launch|heading\s*class|welcome\s*back|meet\s*our|announcement|time\s*table|roadmap|strategy|motivation|cheat\s*day|podcast|vlog)\b/i.test(
            lowerTitle
          )
        ) {
          return false;
        }
        // Reject explicit non-Class-10 grades (e.g. Class 8, Class 9, Class 11, Class 12) when Class 10 isn't mentioned
        if (
          /\b(class\s*(?:6|7|8|9|11|12)|(?:6|7|8|9|11|12)th)\b/i.test(lowerTitle) &&
          !/\b(class\s*10|10th)\b/i.test(lowerTitle)
        ) {
          return false;
        }
        // Reject full-subject marathons ("Complete Physics", "Full Science", "All Chapters") when looking for a single chapter
        const askingFullSubject = /\b(complete\s*(?:physics|chemistry|biology|science|maths|sst)|all\s*chapters|full\s*syllabus)\b/i.test(
          chapterName
        );
        if (
          !askingFullSubject &&
          chapterCoreTokens.length > 0 &&
          /\b(complete\s*(?:physics|chemistry|biology|science|maths|mathematics|sst|social)|full\s*(?:physics|chemistry|biology|science|maths|syllabus)|all\s*chapters|maha\s*marathon|10\s*hour|12\s*hour|8\s*hour)\b/i.test(
            lowerTitle
          )
        ) {
          return false;
        }
        return true;
      });

      const shortlist = (filteredCandidates.length > 0 ? filteredCandidates : candidates)
        .filter((c) => c.durationSeconds >= minAcceptableSecs)
        .slice(0, 10);

      // Stage 2: Let Gemini AI inspect the 6-10 YouTube titles & pick the exact chapter-matched lecture
      const ai = getAiClient();
      if (ai && shortlist.length > 1) {
        try {
          const candidateListText = shortlist
            .map(
              (c, idx) =>
                `${idx}. "${c.title}" | Channel: "${c.channelName}" | Duration: ${c.durationLabel || formatDurationShort(c.durationSeconds)}`
            )
            .join('\n');

          const { response: aiPickResp } = await generateContentWithRetry(ai, {
            preferredModel: 'lite',
            contents: `Pick the SINGLE BEST CBSE Class 10 YouTube teaching video for:\n- Subject: ${subjectId}\n- Target Chapter / Topic: "${chapterName}"\n- Preferred Teacher Style: "${preferredTeacher || 'Any clear CBSE Class 10 educator'}"\n- Target Duration Window: ${minMinutes}–${maxMinutes} minutes\n\nSTRICT DISQUALIFICATION RULES:\n- Reject announcements, teacher news ("heading class 8", batch launches, strategies).\n- Reject wrong classes (Class 6/7/8/9/11/12).\n- Reject full-subject marathons ("Complete Physics", "Full Science", "All Chapters") when the target is ONE specific chapter like "${chapterName}".\n- Pick the video that actually teaches "${chapterName}" cleanly for Class 10 CBSE.\n\nCANDIDATES:\n${candidateListText}`,
            config: {
              systemInstruction:
                'You are an academic curator choosing the single most accurate Class 10 CBSE teaching video index from YouTube candidates. Return strictly valid JSON { chosenIndex, reason }.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  chosenIndex: { type: Type.INTEGER },
                  reason: { type: Type.STRING },
                },
                required: ['chosenIndex'],
              },
            },
          });

          const aiPick = safeParseAiJson<{ chosenIndex?: number; reason?: string }>(
            aiPickResp.text,
            {}
          );
          const idx = Number(aiPick?.chosenIndex);
          if (Number.isInteger(idx) && idx >= 0 && idx < shortlist.length) {
            const chosen = shortlist[idx];
            res.json({
              videoId: chosen.videoId,
              videoUrl: `https://www.youtube.com/watch?v=${chosen.videoId}`,
              title: chosen.title,
              channelName: chosen.channelName || preferredTeacher,
              durationSeconds: chosen.durationSeconds,
              durationLabel: chosen.durationLabel || formatDurationShort(chosen.durationSeconds),
              source: 'youtube-ai-curated',
            });
            return;
          }
        } catch {
          // Fall through cleanly to chapter-token heuristic ranking
        }
      }

      const scored = shortlist
        .map((c) => {
          let score = 0;
          const haystack = `${c.title} ${c.channelName}`.toLowerCase();
          const titleLower = c.title.toLowerCase();
          if (c.durationSeconds >= minSecs && c.durationSeconds <= maxSecs) score += 35;
          else if (c.durationSeconds <= maxSecs + 600) score += 15;
          for (const chTok of chapterCoreTokens) {
            if (titleLower.includes(chTok)) score += 32;
          }
          if (/one\s*shot|complete\s*chapter|explanation|summary|ncert/i.test(titleLower)) score += 20;
          if (/class\s*10|10th|cbse/i.test(titleLower)) score += 22;
          for (const tok of teacherTokens) {
            if (haystack.includes(tok)) score += 16;
          }
          if (
            /ritik|samriddhi|prashant|exphub|sunlike|digraj|physics\s*wallah|pw|udaan|dear\s*sir|simran\s*sahni|magnet\s*brains|educational\s*bhaiya|english\s*academy|extra\s*class|animated/i.test(
              haystack
            )
          ) {
            score += 12;
          }
          if (/shorts|heading\s*class|batch\s*launch/i.test(haystack) || (/live|part\s*1|part\s*2/i.test(haystack) && c.durationSeconds < (isEnglish ? 240 : 1200))) {
            score -= 40;
          }
          return { ...c, score };
        })
        .sort((a, b) => b.score - a.score);

      const best = scored[0];
      if (best) {
        res.json({
          videoId: best.videoId,
          videoUrl: `https://www.youtube.com/watch?v=${best.videoId}`,
          title: best.title,
          channelName: best.channelName || preferredTeacher,
          durationSeconds: best.durationSeconds,
          durationLabel: best.durationLabel || formatDurationShort(best.durationSeconds),
          source: 'youtube-search',
        });
        return;
      }
    } catch {
      // Fallback below
    }

    const matchedChapter = findBestMatchingChapter(
      chapterId || chapterName,
      subjectId as SubjectId
    );
    const fallbackChapterId =
      (chapterId && CURATED_ONESHOOT_FALLBACKS[chapterId] ? chapterId : undefined) ??
      matchedChapter?.id;
    const seeded = fallbackChapterId ? CURATED_ONESHOOT_FALLBACKS[fallbackChapterId] : undefined;
    if (seeded) {
      res.json({
        videoId: seeded.videoId,
        videoUrl: `https://www.youtube.com/watch?v=${seeded.videoId}`,
        title: seeded.title,
        channelName: seeded.channelName,
        durationSeconds: seeded.durationSeconds,
        durationLabel: formatDurationShort(seeded.durationSeconds),
        source: 'curated-fallback',
      });
      return;
    }

    res.status(404).json({
      error: `Could not auto-fetch a YouTube link right now for "${chapterName}". Paste any ${preferredTeacher || 'teacher'} One-Shot URL manually.`,
      searchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(queryText)}`,
    });
  });

  // Generate 40-Mark Subject-Focused CBSE Weekly Test (Saturday 1x / Sunday 2x)
  app.post('/api/ai/weekly-cbse-test', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Add your key in Settings > Secrets.',
      });
      return;
    }

    const weekNumber = Math.max(1, Math.min(12, Number(req.body?.weekNumber) || 1));
    const subjectName = clampInput(req.body?.subjectName, 80) || 'CBSE Class 10';
    const subjectCode = clampInput(req.body?.subjectCode, 20) || '10';
    const testTitle = clampInput(req.body?.title, 140) || `Week ${weekNumber} CBSE Mini-Paper (40 Marks)`;
    const chaptersRaw = Array.isArray(req.body?.chapters) ? req.body.chapters.slice(0, 12) : [];
    const chapters = chaptersRaw
      .map((c: { id?: unknown; name?: unknown }) => ({
        id: clampInput(c?.id, 64),
        name: clampInput(c?.name, 120),
      }))
      .filter((c: { name: string }) => c.name.length > 0);

    if (chapters.length === 0) {
      res.status(400).json({ error: 'Provide this week chapters to generate the CBSE weekly test.' });
      return;
    }

    const targetSubject = inferSubjectId({
      subjectId: req.body?.subjectId,
      chapterId: chapters[0]?.id,
      subjectName,
    });

    const chapterListText = chapters
      .map((c: { id: string; name: string }) => `- ${c.name} (chapterId: ${c.id || `${targetSubject}-general`})`)
      .join('\n');

    const prompt = [
      `Create an authentic 40-Mark CBSE Class 10 Board Pattern Mini Question Paper for ${subjectName} (Code ${subjectCode}), Week ${weekNumber}.`,
      `Strictly scope ALL questions to ONLY this week's studied chapters:\n${chapterListText}`,
      `Exact 40-Mark CBSE Blueprint (16 questions total, strictly matching marks):`,
      `- Items 1 to 6: type "mcq", marks 1 each (= 6m). Include 2 Assertion-Reason MCQs in items 5 & 6. 4 crisp options without A/B/C/D prefix, correctIndex 0..3.`,
      `- Items 7 to 9: type "written", marks 2 each (= 6m). Very Short Answer CBSE questions.`,
      `- Items 10 to 12: type "written", marks 3 each (= 9m). Short Answer CBSE questions.`,
      `- Item 13: type "written", marks 4 (= 4m). Source-based / Case-Study CBSE question with 2-3 sub-parts in questionText.`,
      `- Items 14 to 16: type "written", marks 5 each (= 15m). Long Answer / Numerical / Proof CBSE questions.`,
      `Total marks MUST equal 40 (6 + 6 + 9 + 4 + 15 = 40).`,
      `For every written question include a 1-line hint, 2-4 CBSE marking-scheme keyPoints, and a clean board-ready modelAnswer.`,
      `Set chapterId accurately from the chapter list above.`,
    ].join('\n\n');

    try {
      const { response: genResp, modelUsed } = await generateContentWithRetry(ai, {
        preferredModel: req.body?.modelChoice || 'lite',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior CBSE Class 10 Board Exam setter. Generate a strict 40-mark subject-focused mini question paper strictly in valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: { type: Type.STRING },
                    marks: { type: Type.INTEGER },
                    chapterId: { type: Type.STRING },
                    chapterName: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    hint: { type: Type.STRING },
                    keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                    modelAnswer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = safeParseAiJson<{ title?: string; items?: any[] }>(genResp.text, { items: [] });
      const rawItems = Array.isArray(parsed?.items) ? parsed.items.slice(0, 18) : [];
      const sanitized = rawItems.map((it: Record<string, unknown>, idx: number) => {
        const isWritten = it.type === 'written' || idx >= 6;
        const matchedChapter =
          chapters.find((c: { id: string; name: string }) => c.id === it.chapterId) ??
          chapters[idx % chapters.length];

        if (isWritten) {
          const marksNum = Math.max(2, Math.min(5, Number(it.marks) || (idx < 9 ? 2 : idx < 12 ? 3 : idx === 12 ? 4 : 5)));
          return {
            id: clampInput(it.id, 40) || `wk${weekNumber}-w-${Date.now()}-${idx}`,
            type: 'written' as const,
            marks: marksNum,
            chapterId: matchedChapter?.id || `${targetSubject}-general`,
            chapterName: clampInput(it.chapterName, 120) || matchedChapter?.name || 'CBSE Chapter',
            questionText: clampInput(it.questionText, 900),
            hint: clampInput(it.hint, 240) || 'Write structured CBSE steps with key NCERT terms.',
            keyPoints: Array.isArray(it.keyPoints)
              ? it.keyPoints.map((k) => clampInput(k, 160)).filter(Boolean).slice(0, 5)
              : [],
            modelAnswer: clampInput(it.modelAnswer, 1100) || 'Write crisp CBSE board answer.',
            explanation: clampInput(it.explanation, 450) || 'Follow CBSE step-marking points.',
          };
        }

        const opts = Array.isArray(it.options)
          ? it.options.slice(0, 4).map((o) => String(o ?? ''))
          : [];
        while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
        const rawIdx = Number(it.correctIndex);
        const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;

        return {
          id: clampInput(it.id, 40) || `wk${weekNumber}-m-${Date.now()}-${idx}`,
          type: 'mcq' as const,
          marks: 1,
          chapterId: matchedChapter?.id || `${targetSubject}-general`,
          chapterName: clampInput(it.chapterName, 120) || matchedChapter?.name || 'CBSE Chapter',
          questionText: clampInput(it.questionText, 700),
          options: opts,
          correctIndex,
          modelAnswer: opts[correctIndex] ?? '',
          explanation: clampInput(it.explanation, 450) || 'Review core chapter concept.',
        };
      });

      const mcqsToSave: BankMcqQuestion[] = [];
      const pyqsToSave: BankPyqQuestion[] = [];
      for (const item of sanitized) {
        if (!item.questionText) continue;
        if (item.type === 'mcq' && 'options' in item && 'correctIndex' in item) {
          mcqsToSave.push({
            id: item.id,
            subjectId: targetSubject,
            chapterId: item.chapterId,
            yearTag: `Week ${weekNumber} CBSE`,
            difficultyRank: 'board',
            sourceRef: 'Weekly CBSE 40m Test',
            questionText: item.questionText,
            options: [item.options[0], item.options[1], item.options[2], item.options[3]],
            correctIndex: item.correctIndex,
            explanation: item.explanation,
          });
        } else if (item.type === 'written') {
          const m = item.marks === 1 || item.marks === 2 || item.marks === 3 || item.marks === 5 ? item.marks : 3;
          pyqsToSave.push({
            id: item.id,
            subjectId: targetSubject,
            chapterId: item.chapterId,
            marks: m,
            yearTag: `Week ${weekNumber} CBSE`,
            difficultyRank: 'board',
            sourceRef: 'Weekly CBSE 40m Test',
            questionText: item.questionText,
            hint: 'hint' in item ? item.hint : 'State key points cleanly.',
            keyPoints: 'keyPoints' in item ? item.keyPoints : [],
            modelAnswer: item.modelAnswer,
          });
        }
      }

      saveAiGeneratedQuestions({
        subjectId: targetSubject,
        mcqs: mcqsToSave,
        pyqs: pyqsToSave,
      });

      const totalMarks = sanitized.reduce((acc: number, it: { marks: number }) => acc + (it.marks || 0), 0);

      res.json({
        title: clampInput(parsed?.title, 140) || testTitle,
        totalMarks,
        items: sanitized,
        modelUsed,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isDevServer =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev';

  if (isDevServer || !hasBuiltDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Class 10 Board 90+ server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Class 10 Board 90+ server:', err);
  process.exit(1);
});
