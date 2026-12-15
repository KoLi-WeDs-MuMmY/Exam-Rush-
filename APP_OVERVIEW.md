# Class 10 Board 90+ Command Center — App Overview & Handoff

> **Context Handoff Note (Read First in a New Chat)**  
> The previous prompt was **cancelled mid-way due to memory and context overload** while working on the Class 10 Maths question-bank deduplication and zero-repeat test-maker upgrade. This document summarizes the app's purpose, everything already completed on disk, and the exact remaining tasks so a new chat can continue cleanly in small, modular steps without overloading context.

---

## 1. Purpose of the Application

**Class 10 Board 90+ Command Center** is a full-stack CBSE Class 10 board exam preparation Progressive Web App (PWA) built with **React 19, TypeScript, Tailwind CSS v4, Vite, Express (`server.ts`), Firebase Auth/Firestore, and `@google/genai`**.

It guides a student through a structured 6-subject CBSE Class 10 preparation pipeline (**Mathematics, Science, Social Science, English, Kannada, and Computer Applications** across 64 chapters) using:
- **Two-Phase Daily Study Mission**: Scheduled study blocks (`01 Dec 2026 -> 15 Feb 2027` roadmap), daily check-ins, and a floating **Dynamic Island Focus Timer** with tactile Web Audio feedback.
- **4-Stage Textbook Workaround Mastery**: Tracks `Concept`, `PYQs`, `NCERT Scan`, and `Written Recall` across all 64 chapters, paired with a **Wrong-Question Vault** and **Mastery Visual Lab** (formula flashcards, interactive science SVG diagrams, SST map pins).
- **Full-Screen Distraction-Free Exam Arena**: Hides navigation bars during active tests, renders questions in an **18px editorial serif exam-paper font (`Source Serif 4`)**, displays inline dichrome **SVG geometry/coordinate/statistics diagrams**, includes a rough scratchpad, supports **1–4 page handwritten answer photo grading** via Gemini Vision, and automatically saves mistakes into the Wrong-Question Vault.
- **English Studio**: Splits into **Language Study** (15-Q 5-pillar diagnostic, 5 core grammar lessons, AI custom lessons + 3-Q drills, 4-step unseen passage lab, board writing templates with live word counter, mistake notebook) and **Curriculum Study** (all 28 First Flight Prose, Poetry, and Footprints Without Feet chapters with 3-part board answer blueprints).
- **Aesthetic & Persistence**: Dichrome **Obsidian (`#060607`) & Warm Stone (`#F4F0E8` / `#DCD3C4`)** liquid-glass UI with dark/light modes, local `localStorage` fallback, optional Google/Firebase Firestore cloud sync, and offline PWA caching.

---

## 2. What We Have Done So Far (Completed on Disk)

### Core App, UI & Exam Experience
- **Exam Typography & Diagrams**: Added `Source Serif 4` (`18px` `.font-exam` / `.font-exam-option`) for MCQ and PYQ questions and built `src/components/QuestionDiagram.tsx` supporting 9 SVG diagram types (`triangle_bpt`, `right_triangle_trig`, `circle_tangents`, `sector_shaded`, `composite_solid`, `coordinate_grid`, `parabola_zeros`, `linear_lines`, `stats_table`).
- **Mastery Hub Redesign**: Rebuilt `src/components/ChapterMatrixView.tsx` into a Home-style hub with 2 top summary cards (**Wrong-Question Vault**, **Mastery Visual Lab**) above 6 expandable **Subject Progress Cards**, opening per-chapter 4-stage checklists and direct practice/guide/PDF/AI launchers.
- **English Studio Redesign**: Rebuilt `src/components/EnglishRepairLabView.tsx` into 6 functional **Language Study** sub-section cards and 3 **Curriculum Study** book filter cards covering all 28 literature chapters.
- **Simplified Test Picker & Full-Screen Arena**: Updated `src/components/LiquidGlassPicker.tsx` to compact subject tiles + minimal single-line chapter chips, simplified `src/components/MockLogView.tsx` and `src/components/CustomTestRunner.tsx`, and upgraded `src/components/FullScreenExamArena.tsx` and `src/components/RecentTestsView.tsx` for serif exam text and diagrams.
- **Dev WebSocket Fix**: Updated `server.ts` to bind Vite's `ws.server` onto the main Express `httpServer` on port `3000`, resolving the Vite `WebSocket closed without opened` error.

### Modular Bank Architecture & Auto-Updating AI Stores (Done in Previous Session Before Cancel)
- **Split Curated Bank by Subject**: Split the monolithic `src/data/questionBank.ts` into 6 focused subject files (`src/data/banks/maths.ts`, `science.ts`, `sst.ts`, `english.ts`, `kannada.ts`, `computer.ts`), keeping `src/data/questionBank.ts` as a thin router.
- **Per-Subject Auto-Updating AI Question Banks**:
  - Created `server/aiBankStore.ts` and initialized `public/banks/ai/{maths,science,sst,english,kannada,computer}.json` + `public/banks/ai/manifest.json`.
  - Added `GET /api/ai-bank/manifest` and `GET /api/ai-bank/:subjectId` in `server.ts`.
  - Wired `saveAiGeneratedQuestions()` into all AI question-generating routes (`/api/ai/practice-generate`, `/api/ai/mcq-generate`, `/api/ai/custom-test`, `/api/ai/english-custom-lesson`, `/api/ai/maths-hots`) so every new unique AI question is automatically deduplicated and appended to that subject's JSON file.
  - Updated Workbox runtime caching in `vite.config.ts` to support `/api/ai-bank/` alongside `/banks/`.
- **Maths Validation Helper Ready**: Created `scripts/math_helpers.mjs` containing `finalizeChapter()` (enforces `>= 104` unique MCQs, `>= 52` unique PYQs, zero duplicate normalized stems, and 4 unique options per MCQ).

---

## 3. What We Are Building Next (Pending Work for New Chat)

> **Why Context Overloaded Previously**: Generating 2,184+ completely unique Maths problems (104 unique MCQs + 52 unique PYQs across all 14 chapters) inside a single massive prompt/file exceeded safe context/memory limits. **In the new chat, build Maths shards modularly (e.g., 2–4 chapters per script or turn) using `scripts/math_helpers.mjs`.**

1. **Rebuild All 14 Maths Chapter JSON Shards (`public/banks/maths/math-*.json` + `manifest.json`)**:
   - Currently, the 14 existing Maths JSON shards still hold heavy template repeats (for example, `math-probability.json` has only 13 unique MCQs / 3 unique PYQs out of 104 / 52; `math-circles.json` has 38 / 3; `math-coordinate.json` has 41 / 5; `math-areas-circles.json` has 35 / 7), which caused **70%+ question repetition inside tests**.
   - Rebuild every chapter incrementally using 12–20 distinct MCQ archetypes and 8–12 distinct PYQ archetypes grounded in real CBSE Standard, NCERT Exemplar, and YouTube marathon PYQs + harder HOTS problems, validated with `finalizeChapter()` from `scripts/math_helpers.mjs`.
   - Include versioned `version`, `byDifficulty`, and `byMarks` breakdown counts inside `public/banks/maths/manifest.json`.
2. **Enforce Zero-Repeat Test Generation & Accurate Filtered Counts (`src/utils/questionBankLoader.ts` & `src/components/ReadyPracticeView.tsx`)**:
   - Deduplicate candidate question pools by normalized `questionText` inside `sampleBankMcqs` and `sampleBankPyqs` so the same question can **never** repeat within a single test.
   - Track seen question IDs locally (`localStorage`) to prioritize unseen questions across consecutive tests, and cap test length cleanly when a strict filter has fewer matching items instead of looping/duplicating.
   - Compute `availableCount` in `ReadyPracticeView.tsx` using the active `chapterId`, `marksFilter`, and `difficultyFilter` from versioned `manifest.json` + `/api/ai-bank/manifest`.
   - Add a clean `Curated | Saved AI | Combined` bank source toggle in `ReadyPracticeView.tsx` so students can practice auto-saved per-subject AI questions directly.
   - Append `?v=<manifest.version>` when fetching `/banks/maths/*.json` so Service Worker / Workbox caches never serve older duplicated shards.
3. **Final Verification**:
   - Run `npm run lint` (`tsc --noEmit`), `npm run build`, verify all 14 Maths shards pass `exactUnique === total`, and restart the dev server.
