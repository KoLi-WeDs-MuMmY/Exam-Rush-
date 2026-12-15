/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankMcqQuestion, BankPyqQuestion } from '../../types/study';

export const SCIENCE_MCQS: BankMcqQuestion[] = [
  {
    id: 'sci-mcq-1',
    subjectId: 'science',
    chapterId: 'sci-chemical-reactions',
    yearTag: '2026',
    difficultyRank: 'board',
    sourceRef: 'NCERT',
    questionText: 'When lead nitrate powder is heated in a boiling tube, brown fumes are evolved. These fumes are of:',
    options: ['Oxygen', 'Nitrogen dioxide', 'Nitrogen gas', 'Lead oxide'],
    correctIndex: 1,
    explanation: 'Thermal decomposition of lead nitrate produces brown fumes of $NO_2$.',
  },
];

export const SCIENCE_PYQS: BankPyqQuestion[] = [
  {
    id: 'sci-pyq-1',
    subjectId: 'science',
    chapterId: 'sci-chemical-reactions',
    marks: 3,
    yearTag: '2025',
    difficultyRank: 'board',
    sourceRef: 'CBSE PYQ',
    questionText: 'Balance the chemical equation: $BaCl_2 + Al_2(SO_4)_3 \\rightarrow AlCl_3 + BaSO_4$.',
    hint: 'Count atoms on both sides.',
    keyPoints: ['Balanced equation: $3BaCl_2 + Al_2(SO_4)_3 \\rightarrow 2AlCl_3 + 3BaSO_4$', 'State symbols'],
    modelAnswer: '$3BaCl_2(aq) + Al_2(SO_4)_3(aq) \\rightarrow 2AlCl_3(aq) + 3BaSO_4(s)$',
  },
];
