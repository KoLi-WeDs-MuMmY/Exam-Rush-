# Project File Directory & Purpose Guide

Complete inventory of files in **Class 10 Board 90+ Command Center** as of the current workspace snapshot.

---

## Root Configuration, Server & Documentation

| File | Purpose |
| :--- | :--- |
| `APP_OVERVIEW.md` | App purpose, completed work log, cancelled-prompt handoff note, and pending tasks for the next chat. |
| `FILES_DIRECTORY.md` | Complete index mapping every file path in the project to its exact role. |
| `index.html` | HTML entry point loading fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`, `Source Serif 4`), SEO meta tags, and PWA icons. |
| `metadata.json` | App title, description, and declared server-side Gemini capability (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`). |
| `package.json` | Project dependencies and scripts (`dev`, `build`, `start`, `preview`, `lint`). |
| `server.ts` | Express backend on port 3000: serves Gemini AI routes (practice gen/check, MCQ gen, custom tests, English lessons, Maths HOTS, AI helper), AI bank endpoints (`/api/ai-bank/*`), and Vite dev middleware with WebSocket bound to `httpServer`. |
| `server/aiBankStore.ts` | Atomic server-side JSON store managing per-subject AI question files (`public/banks/ai/*.json`), stem deduplication, and `manifest.json` stats. |
| `vite.config.ts` | Vite + React + Tailwind v4 + `vite-plugin-pwa` config with offline Workbox caching for app shell, `/banks/*`, and `/api/ai-bank/*`. |
| `tsconfig.json` | TypeScript compiler configuration for strict client and server checking (`tsc --noEmit`). |
| `eslint.config.mjs` | ESLint rules including Firebase security rules plugin validation. |
| `.env.example` | Template listing required environment variables (`GEMINI_API_KEY`, `APP_URL`, etc.) without secrets. |
| `firebase-applet-config.json` | Provisioned Firebase project credentials and Firestore database configuration. |
| `firebase-blueprint.json` | Declarative Firestore document schema and field/size invariants. |
| `firestore.rules` | Firebase Firestore security rules enforcing owner-only verified access and strict payload validation. |
| `firestore.rules.test.ts` | Automated tests verifying `firestore.rules` allow valid owner writes and reject invalid/cross-user payloads. |
| `security_spec.md` | Security invariants and test scenarios for Firestore access control and data bounds. |

---

## Scripts (`scripts/`)

| File | Purpose |
| :--- | :--- |
| `scripts/math_helpers.mjs` | Shared Maths question builder helpers (`gcd`, `lcm`, `fracStr`, `simplifySqrt`, `normalizeStem`, `makeMcq`, `makePyq`, `finalizeChapter`) validating `>= 104` unique MCQs and `>= 52` unique PYQs per chapter. |

---

## Public Assets & Lazy Question Banks (`public/`)

| File | Purpose |
| :--- | :--- |
| `public/icon.svg` | Vector app icon used across browser favicon and PWA manifest. |
| `public/apple-touch-icon.png` | 180x180 iOS home-screen icon. |
| `public/pwa-192x192.png` | 192x192 PWA install icon. |
| `public/pwa-512x512.png` | 512x512 PWA splash/install icon. |
| `public/pwa-maskable-512x512.png` | 512x512 maskable adaptive PWA icon. |
| `public/banks/ai/manifest.json` | Auto-generated summary counts (`version`, `byChapter`, `byDifficulty`, `byMarks`) across all 6 AI subject banks. |
| `public/banks/ai/maths.json` | Persistent auto-updated store of AI-generated Maths MCQs and PYQs. |
| `public/banks/ai/science.json` | Persistent auto-updated store of AI-generated Science MCQs and PYQs. |
| `public/banks/ai/sst.json` | Persistent auto-updated store of AI-generated SST MCQs and PYQs. |
| `public/banks/ai/english.json` | Persistent auto-updated store of AI-generated English MCQs and PYQs. |
| `public/banks/ai/kannada.json` | Persistent auto-updated store of AI-generated Kannada MCQs and PYQs. |
| `public/banks/ai/computer.json` | Persistent auto-updated store of AI-generated Computer Applications MCQs and PYQs. |
| `public/banks/maths/manifest.json` | Index manifest of total MCQs/PYQs across all 14 Maths chapter shards (needs rebuild/versioning with unique shards). |
| `public/banks/maths/math-*.json` (14 files) | Lazy-loaded per-chapter Maths question shards (`math-real-numbers`, `math-polynomials`, `math-linear-eq`, `math-quadratic`, `math-ap`, `math-triangles`, `math-coordinate`, `math-trigo-intro`, `math-trigo-apps`, `math-circles`, `math-areas-circles`, `math-surface-areas`, `math-statistics`, `math-probability`). **Pending unique rebuild.** |

---

## Application Entry & Core State (`src/`)

| File | Purpose |
| :--- | :--- |
| `src/main.tsx` | React 19 entry point mounting `<App />` and wrapping with `<ErrorBoundary>`. |
| `src/App.tsx` | Root shell handling theme mode, navigation tabs, full-screen exam overlay lock, global search, settings, backup, and chapter guide modals. |
| `src/index.css` | Tailwind CSS v4 config (`@custom-variant dark`), Obsidian/Warm Stone liquid-glass utilities, print styles, and `.font-exam` (`Source Serif 4` 18px) exam paper classes. |
| `src/types/study.ts` | Central TypeScript interfaces for subjects, chapters, tasks, exams, 9 inline SVG diagram specs, mastery stages, mocks, and English lab state. |
| `src/store/useStudyStore.tsx` | React Context + `localStorage` + Firestore sync store managing daily logs, study timers, chapter mastery stages, mock tests, wrong-question vault, English profile, and active exam sessions. |
| `src/hooks/usePWAInstall.ts` | Custom React hook listening for browser `beforeinstallprompt` to offer in-app PWA installation. |

---

## UI Components (`src/components/`)

| File | Purpose |
| :--- | :--- |
| `src/components/TopNav.tsx` | Single-row header navigation, theme switcher, global search button, backup/settings triggers, and Google sign-in controls. |
| `src/components/TodayMissionView.tsx` | Daily mission home screen: Today Progress Disc, current roadmap phase, 2x2 quick action grid, daily timed study tasks, and Smart Repair Queue. |
| `src/components/TodayGoalScreen.tsx` | Daily goal check-in modal/screen for setting or reviewing today's study target and priority chapters. |
| `src/components/DynamicIslandTimer.tsx` | Floating capsule study timer showing active block countdown, pause/resume, and quick completion state. |
| `src/components/FocusTimer.tsx` | Configurable Pomodoro / CBSE exam sprint timer widget with sound alerts. |
| `src/components/CircularProgressDisc.tsx` | Reusable dichrome SVG progress ring used across Home, Mastery, and Test summaries. |
| `src/components/ChapterMatrixView.tsx` | **Mastery Section**: Wrong-Question Vault & Mastery Visual Lab summary cards above 6 expandable Subject progress cards with 4-stage chapter checklists and quick actions. |
| `src/components/MasteryVisualLab.tsx` | Interactive visual revision hub: Formula Flashcards, Science SVG Diagrams, and SST India Map practice. |
| `src/components/ChapterGuideModal.tsx` | Slide-over chapter revision modal displaying NCERT tips, recall drills, YouTube video links, formulas, PDF export, and AI helper launch. |
| `src/components/PrintChapterSheet.tsx` | Printable A4 chapter notes renderer triggered by PDF export actions. |
| `src/components/EnglishRepairLabView.tsx` | **English Studio**: 6 interactive Language Study cards (Diagnostic, Lessons, AI Custom Lessons, Unseen Passage, Writing Templates, Mistake Notebook) + 28 Curriculum Literature chapter cards. |
| `src/components/MockLogView.tsx` | **Tests Hub**: Compact average ring + 2x2 launcher (`MCQ Practice`, `PYQ Practice`, `Recent Tests`, `Custom Test`). |
| `src/components/ReadyPracticeView.tsx` | Curated MCQ/PYQ test builder using `LiquidGlassPicker`, question count/difficulty/marks filters, Maths AI HOTS trigger, and collapsible 1–4 page photo grader. *(Pending update for zero-repeat & AI bank toggle.)* |
| `src/components/LiquidGlassPicker.tsx` | Minimal Subject tiles + single-line chapter chips selector shared across test and AI generators. |
| `src/components/FullScreenExamArena.tsx` | Distraction-free full-screen test runner rendering `.font-exam` questions, `<QuestionDiagram />`, scratchpad, photo snap grading, post-exam breakdown, and Wrong-Question Vault sync. |
| `src/components/QuestionDiagram.tsx` | Clean dichrome inline SVG & table renderer for all 9 Maths `QuestionDiagramSpec` types. |
| `src/components/QuestionPracticeView.tsx` | AI written PYQ generator & multi-page handwritten step-marking checker. |
| `src/components/McqPracticeRunner.tsx` | AI live MCQ quiz generator and runner. |
| `src/components/CustomTestRunner.tsx` | AI Adaptive Custom Test builder calibrating difficulty to recent mock averages and weak chapters. |
| `src/components/RecentTestsView.tsx` | History of graded mocks, written checks, and exam sessions with step breakdowns, diagrams, and wrong-question review. |
| `src/components/AiHelperView.tsx` | Chapter-scoped AI Doubt Tutor supporting text questions and photo uploads (`Flash Lite` or `Gemini 4`). |
| `src/components/RoadmapView.tsx` | 3-phase CBSE exam calendar (`Phase 1`, `Phase 2`, `Final Sprint`), Sunday English intensives, and milestone tracker. |
| `src/components/GlobalSearchModal.tsx` | Quick Cmd/Ctrl+K style modal searching across all 64 chapters, formulas, and English literature entries. |
| `src/components/PhotoSnapModal.tsx` | Camera & file upload modal supporting 1–4 compressed notebook answer pages. |
| `src/components/BackupModal.tsx` | JSON export/import modal for local study progress backup and restore. |
| `src/components/WorkspaceSettingsModal.tsx` | App preferences modal (sound toggle, board targets, PWA install prompt, and reset options). |
| `src/components/MarkdownText.tsx` | Safe Markdown + inline/block KaTeX math renderer (`$...$`, `$$...$$`). |
| `src/components/OfflineIndicator.tsx` | Quiet banner notifying when the browser is offline. |
| `src/components/ErrorBoundary.tsx` | React error boundary fallback preventing full-app white screens on unexpected component errors. |

---

## Curriculum, Seed & Modular Question Data (`src/data/`)

| File | Purpose |
| :--- | :--- |
| `src/data/curriculum.ts` | Master metadata for all 6 subjects and 64 CBSE Class 10 chapters (`CHAPTERS`, `SUBJECTS`, `CHAPTER_MAP`, weightage, and stage checklists). |
| `src/data/questionBank.ts` | Lightweight subject router re-exporting `getBankMcqs()` and `getBankPyqs()` from the per-subject bank files. |
| `src/data/banks/maths.ts` | Inline curated Maths starter MCQs and PYQs (supplementary to the 14 lazy Maths JSON shards). |
| `src/data/banks/science.ts` | Curated Science MCQs and written PYQs across Physics, Chemistry, and Biology chapters. |
| `src/data/banks/sst.ts` | Curated Social Science MCQs and PYQs across History, Geography, Civics, and Economics. |
| `src/data/banks/english.ts` | Curated English Literature & Grammar MCQs and PYQs. |
| `src/data/banks/kannada.ts` | Curated Kannada MCQs and written PYQs. |
| `src/data/banks/computer.ts` | Curated Computer Applications (HTML, CSS, Cyber Ethics, Networking) MCQs and PYQs. |
| `src/data/englishCurriculumData.ts` | 15-question English Grammar Diagnostic, 5 core grammar pillar lessons, and all 28 literature chapter answer blueprints. |
| `src/data/visualRevisionData.ts` | Formula flashcards, interactive Science diagram metadata, and SST map pin coordinates. |
| `src/data/seedData.ts` | Default study tasks, 4-step unseen passage checklist, 5 board writing templates, and initial mistake notebook seeds. |

---

## Firebase Sync & Utilities (`src/firebase/`, `src/utils/`)

| File | Purpose |
| :--- | :--- |
| `src/firebase/config.ts` | Initializes Firebase app, Google Auth provider, and Firestore client from `firebase-applet-config.json`. |
| `src/firebase/studySync.ts` | Debounced Firestore read/write synchronization for authenticated users (`profile` and `studyState/main`). |
| `src/firebase/firestoreErrors.ts` | Structured Firestore error formatter and diagnostic reporter matching `firestore.rules`. |
| `src/utils/questionBankLoader.ts` | Lazy chapter shard loader with a 2-chapter LRU RAM cache and randomized exam sampler. *(Pending normalized-stem deduplication, seen-history prioritization, and AI bank integration.)* |
| `src/utils/testReviewStorage.ts` | `localStorage` persistence for completed test reviews (`TestReviewEntry`) and Wrong-Question Vault extraction. |
| `src/utils/scheduleGenerator.ts` | Generates daily two-phase study blocks and Sunday English schedules across the exam roadmap. |
| `src/utils/pdfExport.ts` | Triggers printable chapter revision sheet generation (`PrintChapterSheet`). |
| `src/utils/imageCompress.ts` | Client-side canvas image resizer/compressor keeping uploaded handwritten pages lightweight for Gemini Vision. |
| `src/utils/soundEngine.ts` | Zero-dependency Web Audio API synthesizer for subtle tactile taps, progress chimes, and timer alerts. |
| `src/utils/youtube.ts` | Extracts and validates 11-character YouTube video IDs from various YouTube URL formats. |
