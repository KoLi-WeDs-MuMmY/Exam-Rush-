# Exam Rush — Checklist for AI Studio

Copy this list into AI Studio. Check each item on the running app (dev server, port 3001). Report PASS or FAIL with a short note for each item.

## A. Live AI checks (needs `GEMINI_API_KEY`)

1. **Goal notes only cover the goal time**
   - Open Today → Goals. Pick a goal with a watch window in its label (for example `0:00 – 35:00` or "till 1hr15min").
   - Open the video / wait for auto notes.
   - PASS if the saved notes only talk about topics inside that window.
   - PASS if every timestamp marker is inside that window.

2. **Notes use simple English and good structure**
   - Read the generated notes.
   - PASS if sentences are short and simple, headings are clear, each concept has a definition, an example and a tip, and the notes are detailed.

3. **Formula symbols are fixed**
   - Search the generated notes for `^` and raw LaTeX commands (`\frac`, `\sqrt`, `\pi`, `$`).
   - PASS if there are none. Example: `2²`, `10⁻³`, `√(x)`, `H₂O`, `π r²` show as real symbols.

4. **Notes saved as Part 1, Part 2…**
   - Complete or regenerate notes for two different goals of the same chapter.
   - Open Mastery → Notes Directory → that chapter folder.
   - PASS if you see `Part 1` and `Part 2`, each with its own watch window label and text.

5. **Quizzes follow video playback**
   - Open a goal video with checkpoints.
   - PASS if the quiz appears over the video at the exact second shown in the quiz card.
   - PASS if the video pauses at that second and you cannot play it until all quiz answers are given.
   - PASS if wrong answers go to the Weaknesses / Wrong-Question Vault.

## B. Video playback checks (needs one real YouTube link)

6. **Video starts at the goal start time**
   - Use a goal whose label starts after `0:00` (for example `35:00 – 1:10:00`).
   - PASS if the video seeks to `35:00` when it opens.

7. **Video stops at the goal end time**
   - Let the video play to the end of the watch window (test with a short window like `0:00 – 2:00`).
   - PASS if the video pauses by itself at the end time.
   - PASS if the goal is marked done automatically.
   - PASS if the "Goal watch window finished" overlay shows "Watch Again" and "Open AI Notes".

8. **Quizzes stay inside the watch window**
   - PASS if every quiz trigger second is between the start and end of the goal window.

## C. Account save checks (needs Firebase rules published)

9. **Rules published**
   - Firestore → Rules contains the new `users/{userId}/aiNotes/{docId}` block.
   - PASS if publishing succeeds with no errors.

10. **Everything is saved to the account**
    - Sign in with Google. Generate notes parts and answer a quiz wrong.
    - Wait 2 seconds. Reload the page (or sign in on another browser).
    - PASS if all note parts (Part 1, 2…), weaknesses and quiz checkpoints are still there.

11. **No data loss on merge**
    - Generate a part while signed out, then sign in.
    - PASS if local parts and cloud parts are both kept.

## D. UI checks (no key needed)

12. **3D and liquid glass**
    - PASS if the background shows slow floating rings, cubes and orbs.
    - PASS if cards float gently and lift on hover.
    - PASS if glass panels look translucent with blur and shadow.
    - PASS if motion stops when the system "reduce motion" is on or Effects = Calm.

13. **Theme colours (2–3 per page)**
    - Check Grok theme: mostly black, white, grey. No pink, rose, or rainbow subject cards.
    - Check Claude theme: paper, terracotta, ink only.
    - Check Gemini theme: white, blue, ink only (no violet).
    - Check Liquid Glass theme: deep blue and ice only.
    - PASS if each page uses only 2–3 theme colours.

14. **Today goal card still works**
    - PASS if Mark Done, Reschedule, Timer, PDF notes, AI Revision Notes, Chapter Guide buttons all work.
    - PASS if part tabs in AI Revision Notes switch the shown notes.

15. **Mastery Notes Directory**
    - PASS if Mastery hub shows "Notes Directory" with the part count.
    - PASS if each chapter folder opens and closes.
    - PASS if "Read Part N notes" shows the full notes with correct symbols.
    - PASS if "Download .pdf (all parts)" downloads one PDF with all parts.

## E. Regression checks

16. PASS if the app builds (`npm run build`) and typechecks (`npm run lint`) with no errors.
17. PASS if details in `firestore.rules` still block writes from another user's account.
