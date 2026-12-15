import { SavedTestReview } from '../types/study';

const TEST_REVIEWS_KEY = 'cbse10_test_reviews_v1';
const MAX_STORED_REVIEWS = 40;

const BASELINE_SEED_REVIEWS: SavedTestReview[] = [
  {
    id: 'rev-baseline-math',
    mockLogId: 'mock-baseline-math',
    title: 'Pre-Board Baseline · Mathematics Basic (241)',
    date: '2026-12-10',
    subjectId: 'maths',
    score: 42,
    maxMarks: 80,
    difficultyTier: 'Baseline Diagnostic Paper',
    source: 'manual',
    items: [
      {
        id: 'bm-q1',
        type: 'written',
        chapterName: 'Triangles',
        questionText:
          'State and prove the Basic Proportionality Theorem (Thales Theorem). In triangle ABC, DE is parallel to BC, AD = 2 cm, DB = 3 cm, and AE = 4 cm. Find EC.',
        maxMarks: 5,
        awardedMarks: 1,
        studentAnswer:
          'Wrote AD/DB = AE/EC and found EC = 6 cm, but skipped the theorem proof construction and area ratio steps.',
        correctAnswer:
          '**Statement:** A line drawn parallel to one side of a triangle divides the other two sides in the same ratio.\n\n**Proof Summary:** Join BE and CD; draw DM perpendicular to AC and EN perpendicular to AB.\n- ar(ADE) / ar(BDE) = AD / DB\n- ar(ADE) / ar(DEC) = AE / EC\n- Triangles BDE and DEC lie on the same base DE between parallels DE and BC, so their areas are equal.\n- Hence AD / DB = AE / EC.\n\n**Calculation:** 2/3 = 4/EC => EC = 6 cm.',
        explanation:
          'Awarded 1 mark only for the final numerical value EC = 6 cm. Four marks were lost because the BPT theorem statement, diagram construction, and area-ratio proof steps were omitted.',
      },
      {
        id: 'bm-q2',
        type: 'mcq',
        chapterName: 'Introduction to Trigonometry',
        questionText:
          'Evaluate: (2 tan 30°) / (1 + tan² 30°) and choose the matching trigonometric value.',
        maxMarks: 1,
        awardedMarks: 0,
        studentAnswer: 'B. cos 60°',
        correctAnswer: 'A. sin 60°',
        explanation:
          'Using tan 30° = 1/√3: numerator = 2/√3, denominator = 1 + 1/3 = 4/3. Dividing gives (2/√3) × (3/4) = √3/2 = sin 60°.',
      },
      {
        id: 'bm-q3',
        type: 'written',
        chapterName: 'Introduction to Trigonometry',
        questionText:
          'Prove that: (sin A + cosec A)² + (cos A + sec A)² = 7 + tan² A + cot² A.',
        maxMarks: 3,
        awardedMarks: 1,
        studentAnswer:
          'Expanded (sin A + cosec A)² correctly, but wrote 1 + sec² A = tan² A instead of 1 + tan² A = sec² A.',
        correctAnswer:
          'LHS = (sin²A + cosec²A + 2 sinA·cosecA) + (cos²A + sec²A + 2 cosA·secA)\n- Group (sin²A + cos²A) = 1\n- sinA·cosecA = 1 and cosA·secA = 1 => 2 + 2 = 4\n- Replace cosec²A = 1 + cot²A and sec²A = 1 + tan²A\n- Total = 1 + 4 + 1 + 1 + tan²A + cot²A = 7 + tan²A + cot²A = RHS.',
        explanation:
          'Mixed up the standard identity 1 + tan²A = sec²A. Always keep the three Pythagorean identities written on rough margin first.',
      },
      {
        id: 'bm-q4',
        type: 'written',
        chapterName: 'Quadratic Equations',
        questionText:
          'A train travels 360 km at a uniform speed. If the speed had been 5 km/h more, it would have taken 1 hour less for the same journey. Find the original speed of the train.',
        maxMarks: 5,
        awardedMarks: 2,
        studentAnswer:
          'Formed 360/x - 360/(x+5) = 1, then got stuck simplifying into a quadratic equation.',
        correctAnswer:
          'Let original speed = x km/h.\n- 360/x − 360/(x + 5) = 1\n- 360(x + 5 − x) / [x(x + 5)] = 1\n- x² + 5x − 1800 = 0\n- (x + 45)(x − 40) = 0 => x = 40 km/h (speed cannot be negative).',
        explanation:
          'Correctly translated the English word problem into the time-difference equation (2 marks earned), but missed cross-multiplying cleanly to solve x = 40 km/h.',
        englishFix:
          'Start every word problem with a clean 1-line "Let" statement: "Let the original speed of the train be x km/h."',
      },
      {
        id: 'bm-q5',
        type: 'written',
        chapterName: 'Surface Areas and Volumes',
        questionText:
          'A solid toy is in the form of a hemisphere surmounted by a right circular cone of radius 3.5 cm and cone height 12 cm. Find the total surface area of the toy.',
        maxMarks: 3,
        awardedMarks: 1,
        studentAnswer:
          'Added πrl + 2πr² + πr² (included the hidden inner circular base).',
        correctAnswer:
          'Slant height l = √(r² + h²) = √(3.5² + 12²) = 12.5 cm.\n- Exposed TSA = CSA of cone + CSA of hemisphere\n- TSA = πrl + 2πr² = πr(l + 2r)\n- = (22/7) × 3.5 × (12.5 + 7) = 11 × 19.5 = 214.5 cm².',
        explanation:
          'Never include the glued inner circle (πr²) in combined-solid surface area problems. Only count visible outer surfaces.',
      },
      {
        id: 'bm-q6',
        type: 'written',
        chapterName: 'Statistics',
        questionText:
          'Find the median of the grouped frequency distribution (N = 60) where the median class is 20–30, cf = 22, f = 20, h = 10.',
        maxMarks: 3,
        awardedMarks: 2,
        studentAnswer:
          'Used Median = l + [(N/2 - cf)/f] × h, but mis-added cumulative frequency as 24 instead of 22.',
        correctAnswer:
          'l = 20, N/2 = 30, cf = 22, f = 20, h = 10.\n- Median = 20 + [(30 − 22) / 20] × 10 = 20 + 4 = 24.',
        explanation:
          'Formula substitution was correct (2/3 marks), only a cumulative frequency addition slip cost 1 mark.',
      },
    ],
  },
  {
    id: 'rev-baseline-sci',
    mockLogId: 'mock-baseline-sci',
    title: 'Pre-Board Baseline · Science (086)',
    date: '2026-12-11',
    subjectId: 'science',
    score: 45,
    maxMarks: 80,
    difficultyTier: 'Baseline Diagnostic Paper',
    source: 'manual',
    items: [
      {
        id: 'bs-q1',
        type: 'written',
        chapterName: 'Light – Reflection and Refraction',
        questionText:
          'An object is placed 20 cm in front of a concave mirror of focal length 15 cm. Find the position and nature of the image and draw the ray diagram.',
        maxMarks: 5,
        awardedMarks: 2,
        studentAnswer:
          'Used f = +15 cm instead of -15 cm and forgot arrows on incident and reflected rays.',
        correctAnswer:
          'By New Cartesian Sign Convention for concave mirror: u = −20 cm, f = −15 cm.\n- 1/v + 1/u = 1/f => 1/v = −1/15 + 1/20 = −1/60\n- v = −60 cm (real, inverted, enlarged image formed beyond C).',
        explanation:
          'For a concave mirror, both u and f are negative. Missing arrow heads on light rays also lose 1 diagram mark in CBSE evaluation.',
      },
      {
        id: 'bs-q2',
        type: 'written',
        chapterName: 'Life Processes',
        questionText:
          'Explain double circulation in human beings. Why is it necessary to separate oxygenated and deoxygenated blood?',
        maxMarks: 5,
        awardedMarks: 2,
        studentAnswer:
          'Wrote that blood passes twice through heart, but mixed up pulmonary artery and pulmonary vein.',
        correctAnswer:
          '1. **Pulmonary Circulation**: Right ventricle pumps deoxygenated blood to lungs via pulmonary artery; pulmonary vein brings oxygenated blood back to left atrium.\n2. **Systemic Circulation**: Left ventricle pumps oxygenated blood to body via aorta; vena cava returns deoxygenated blood to right atrium.\n3. **Necessity**: Warm-blooded mammals need high energy efficiency to maintain constant body temperature.',
        explanation:
          'Scored 2/5. Clearly separate pulmonary vs systemic loops and explicitly state "high energy demand for constant body temperature".',
        englishFix:
          'Write short numbered steps: "1. Right ventricle pumps blood to lungs. 2. Left atrium receives oxygenated blood."',
      },
      {
        id: 'bs-q3',
        type: 'mcq',
        chapterName: 'Metals and Non-metals',
        questionText:
          'Which process converts a carbonate ore into its metal oxide by heating strongly in limited air?',
        maxMarks: 1,
        awardedMarks: 0,
        studentAnswer: 'A. Roasting',
        correctAnswer: 'B. Calcination',
        explanation:
          'Remember: **C**alcination = **C**arbonate ore in limited air (ZnCO₃ → ZnO + CO₂). Roasting is for sulphide ores in excess air.',
      },
      {
        id: 'bs-q4',
        type: 'written',
        chapterName: 'Electricity',
        questionText:
          'Two resistors of 6 Ω and 12 Ω are connected in parallel across a 12 V battery. Calculate total resistance and total current.',
        maxMarks: 3,
        awardedMarks: 1,
        studentAnswer:
          'Found 1/Rp = 1/6 + 1/12 = 3/12 = 1/4, then used Rp = 0.25 Ω instead of 4 Ω.',
        correctAnswer:
          '1/Rp = 1/6 + 1/12 = 3/12 = 1/4 => **Rp = 4 Ω**.\n- Total current I = V / Rp = 12 / 4 = **3 A**.',
        explanation:
          'Always take the reciprocal at the final step of parallel resistance before plugging into Ohm’s law (I = V/R).',
      },
    ],
  },
];

function mergeBaselineSeeds(existing: SavedTestReview[]): SavedTestReview[] {
  const existingIds = new Set(existing.map((r) => r.id));
  const missingSeeds = BASELINE_SEED_REVIEWS.filter(
    (seed) => !existingIds.has(seed.id)
  );
  if (missingSeeds.length === 0) return existing;
  return [...existing, ...missingSeeds];
}

export function loadSavedTestReviews(): SavedTestReview[] {
  if (typeof window === 'undefined') return BASELINE_SEED_REVIEWS;
  try {
    const raw = window.localStorage.getItem(TEST_REVIEWS_KEY);
    if (!raw) {
      window.localStorage.setItem(
        TEST_REVIEWS_KEY,
        JSON.stringify(BASELINE_SEED_REVIEWS)
      );
      return BASELINE_SEED_REVIEWS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return BASELINE_SEED_REVIEWS;
    const valid = parsed.filter(
      (item): item is SavedTestReview =>
        Boolean(item && typeof item.id === 'string' && Array.isArray(item.items))
    );
    const merged = mergeBaselineSeeds(valid);
    if (merged.length !== valid.length) {
      window.localStorage.setItem(TEST_REVIEWS_KEY, JSON.stringify(merged));
    }
    return merged;
  } catch {
    return BASELINE_SEED_REVIEWS;
  }
}

export function saveTestReview(review: SavedTestReview): SavedTestReview[] {
  const existing = loadSavedTestReviews().filter((r) => r.id !== review.id);
  const next = [review, ...existing].slice(0, MAX_STORED_REVIEWS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TEST_REVIEWS_KEY, JSON.stringify(next));
    } catch {
      const stripped: SavedTestReview = {
        ...review,
        items: review.items.map((it) => ({ ...it, photoThumb: undefined })),
      };
      const fallback = [stripped, ...existing].slice(0, MAX_STORED_REVIEWS);
      try {
        window.localStorage.setItem(TEST_REVIEWS_KEY, JSON.stringify(fallback));
        return fallback;
      } catch {
        return existing;
      }
    }
  }
  return next;
}

export function deleteSavedTestReview(id: string): SavedTestReview[] {
  const next = loadSavedTestReviews().filter((r) => r.id !== id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TEST_REVIEWS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write failure
    }
  }
  return next;
}
