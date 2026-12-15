import { EnglishMistakeEntry, MockTestEntry, WritingTemplateKey } from '../types/study';

export const PASSAGE_STEPS_GUIDE = [
  {
    step: 1,
    title: 'Skim the Questions First (90 seconds)',
    detail: 'Read only the questions and underline 1–2 anchor nouns/keywords per question. Do NOT read the passage yet.',
  },
  {
    step: 2,
    title: 'Read 1 Paragraph at a Time',
    detail: 'Read Paragraph 1 slowly. Stop at the full stop. Match any anchor keyword you spotted in Step 1.',
  },
  {
    step: 3,
    title: 'Write a 5-Word Margin Summary',
    detail: 'After each paragraph, jot 4–5 simple words summarizing what that paragraph is about (e.g. "plastic waste harms marine life").',
  },
  {
    step: 4,
    title: 'Answer in Short, Simple Sentences',
    detail: 'Write 12–18 word Subject + Verb + Object sentences. Never copy long confusing clauses or invent fancy vocabulary.',
  },
];

export const WRITING_TEMPLATES: Record<
  WritingTemplateKey,
  {
    title: string;
    marks: string;
    targetWords: string;
    structureChecklist: string[];
    starterTemplate: string;
  }
> = {
  editor: {
    title: 'Letter to the Editor',
    marks: '5 Marks · 100–120 Words',
    targetWords: '100–120 words',
    structureChecklist: [
      'Sender address (2–3 short lines, no punctuation at line end)',
      'Date in full format (e.g. 13 December 2026)',
      'Receiver: The Editor, Newspaper Name, City',
      'Subject: 5–8 words max, clear and direct',
      'Body: 3 short paragraphs (Opening line + Problem & Impact + Suggestion & Close)',
    ],
    starterTemplate: `42, MG Road
Bengaluru 560001

13 December 2026

The Editor
The Hindu
Bengaluru

Subject: Concern regarding irregular garbage collection in our locality

Sir/Madam

Through the columns of your esteemed newspaper, I wish to draw the attention of the concerned authorities toward the problem of irregular garbage collection in our area.

For the past three weeks, waste bins have been overflowing onto the main street. This creates a foul smell and attracts stray animals and mosquitoes. As a result, residents, especially children and elderly people, face serious health risks every day.

I request the municipal authorities to arrange daily waste collection vans and place covered dustbins at street corners. Public awareness boards will also encourage citizens to keep the neighbourhood clean.

Yours sincerely
[Your Name]`,
  },
  enquiry: {
    title: 'Enquiry / Placing an Order Letter',
    marks: '5 Marks · 100–120 Words',
    targetWords: '100–120 words',
    structureChecklist: [
      'Sender address, Date, Receiver designation & organization',
      'Clear Subject line mentioning item/course name',
      'Para 1: State purpose clearly in 2 simple sentences',
      'Para 2: List 3–4 exact details/items in numbered points',
      'Para 3: Request reply date / delivery timeline & payment mode',
    ],
    starterTemplate: `18, Vidya Nagar
Mysuru 570001

13 December 2026

The Manager
National Book Depot
Bengaluru

Subject: Enquiry regarding bulk order of Class 10 reference books

Sir/Madam

I am writing on behalf of our school study group to enquire about purchasing Class 10 Mathematics Basic and Science question banks in bulk.

Kindly share the details for the following points:
1. Latest 2026–27 edition availability and unit price for 25 copies.
2. Institutional discount percentage and delivery charges.
3. Expected delivery time to Mysuru and accepted payment modes.

Please send the quotation by 20 December 2026 so that we can confirm our order at the earliest.

Yours faithfully
[Your Name]`,
  },
  analytical: {
    title: 'Analytical Paragraph (Chart / Data)',
    marks: '5 Marks · 100–120 Words',
    targetWords: '100–120 words',
    structureChecklist: [
      'Sentence 1–2 (Intro): State clearly what the chart/table shows',
      'Body: Compare highest vs lowest values using exact numbers',
      'Use simple connectors: In contrast, Similarly, Overall, However',
      'Final sentence: State one clear overall trend or takeaway',
      'No personal opinions ("I think") — stick strictly to given data',
    ],
    starterTemplate: `The given data compares the daily study hours spent by Class 10 students across four subjects during exam preparation.

Overall, Mathematics receives the highest share of study time at 35 percent, followed closely by Science at 30 percent. In contrast, Social Science accounts for 20 percent, while English receives the lowest share at only 15 percent of total weekly hours. This shows that students spend twice as much time on Mathematics as on English. Moreover, the combined focus on Mathematics and Science makes up nearly two-thirds of the entire weekly timetable.

To conclude, the chart highlights a strong preference for numerical and scientific subjects, while language preparation remains comparatively neglected.`,
  },
};

export const INITIAL_MISTAKES: EnglishMistakeEntry[] = [
  {
    id: 'err-1',
    category: 'Grammar',
    wrongSentence: 'Lencho did not wrote the second letter happily.',
    cleanSentence: 'Lencho did not write the second letter happily.',
    ruleNote: 'Always use base verb (V1) after "did not" — never past tense (V2).',
    createdAt: '2026-12-13',
  },
  {
    id: 'err-2',
    category: 'Grammar',
    wrongSentence: 'Although the road was wet, but Valli enjoyed the bus ride.',
    cleanSentence: 'Although the road was wet, Valli enjoyed the bus ride.',
    ruleNote: 'Never pair "Although / Though" with "but" in the same sentence. Use a comma.',
    createdAt: '2026-12-13',
  },
  {
    id: 'err-3',
    category: 'Sentence Framing',
    wrongSentence: 'Due to which there is very much traffic problem happening daily.',
    cleanSentence: 'This causes heavy traffic congestion every morning.',
    ruleNote: 'Keep sentences short: Subject + Verb + Object. Avoid "due to which" + "happening".',
    createdAt: '2026-12-13',
  },
  {
    id: 'err-4',
    category: 'Spelling',
    wrongSentence: 'The goverment must protect our enviroment and childrens.',
    cleanSentence: 'The government must protect our environment and children.',
    ruleNote: 'Watch silent letters: govern-ment, envi-ron-ment. "Children" is already plural.',
    createdAt: '2026-12-13',
  },
  {
    id: 'err-5',
    category: 'Format',
    wrongSentence: 'Yours obediently / Thanking you in advance, Sir',
    cleanSentence: 'Yours sincerely',
    ruleNote: 'Use "Yours sincerely" or "Yours truly" in Letters to the Editor; avoid outdated closings.',
    createdAt: '2026-12-13',
  },
];

export const INITIAL_MOCK_TESTS: MockTestEntry[] = [
  {
    id: 'mock-baseline-math',
    subjectId: 'maths',
    paperTitle: 'Pre-Board Baseline · Mathematics Basic (241)',
    date: '2026-12-10',
    score: 42,
    maxMarks: 80,
    lostMarks: [
      {
        id: 'lm-1',
        chapterId: 'math-triangles',
        marksLost: 9,
        reason: 'Concept Gap',
        note: 'Forgot BPT theorem steps and similarity ratio matching.',
      },
      {
        id: 'lm-2',
        chapterId: 'math-trigo-intro',
        marksLost: 8,
        reason: 'Concept Gap',
        note: 'Mixed up tan 30° / tan 60° values and identity proofs.',
      },
      {
        id: 'lm-3',
        chapterId: 'math-quadratic',
        marksLost: 7,
        reason: 'English Framing',
        note: 'Struggled to translate word-problem sentences into quadratic equations.',
      },
      {
        id: 'lm-4',
        chapterId: 'math-surface-areas',
        marksLost: 8,
        reason: 'Silly Mistake',
        note: 'Added inner base area of cone + cylinder instead of only curved surfaces.',
      },
      {
        id: 'lm-5',
        chapterId: 'math-statistics',
        marksLost: 6,
        reason: 'Silly Mistake',
        note: 'Arithmetic slip while computing cumulative frequency.',
      },
    ],
  },
  {
    id: 'mock-baseline-sci',
    subjectId: 'science',
    paperTitle: 'Pre-Board Baseline · Science (086)',
    date: '2026-12-11',
    score: 45,
    maxMarks: 80,
    lostMarks: [
      {
        id: 'lm-6',
        chapterId: 'sci-light',
        marksLost: 10,
        reason: 'Concept Gap',
        note: 'Wrong +/- signs in mirror/lens formula and incomplete ray diagram arrows.',
      },
      {
        id: 'lm-7',
        chapterId: 'sci-life-processes',
        marksLost: 9,
        reason: 'English Framing',
        note: 'Knew the heart flow roughly but could not write crisp 5-mark explanation.',
      },
      {
        id: 'lm-8',
        chapterId: 'sci-metals-nonmetals',
        marksLost: 8,
        reason: 'Concept Gap',
        note: 'Confused Calcination vs Roasting equations.',
      },
      {
        id: 'lm-9',
        chapterId: 'sci-electricity',
        marksLost: 8,
        reason: 'Silly Mistake',
        note: 'Forgot to convert 1/Rp back to Rp in parallel resistor circuit.',
      },
    ],
  },
];
