/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankMcqQuestion, BankPyqQuestion } from '../../types/study';

export const MATHS_MCQS: BankMcqQuestion[] = [
  {
    id: 'math-mcq-1',
    subjectId: 'maths',
    chapterId: 'math-real-numbers',
    yearTag: '2026',
    difficultyRank: 'board',
    sourceRef: 'NCERT',
    questionText: 'The HCF of two numbers is 18 and their product is 1296. Their LCM is:',
    options: ['42', '72', '108', '144'],
    correctIndex: 1,
    explanation: 'LCM × HCF = Product. LCM = 1296 / 18 = 72.',
  },
];

export const MATHS_PYQS: BankPyqQuestion[] = [
  {
    id: 'math-pyq-1',
    subjectId: 'maths',
    chapterId: 'math-real-numbers',
    marks: 3,
    yearTag: '2025',
    difficultyRank: 'board',
    sourceRef: 'CBSE PYQ',
    questionText: 'Prove that $\\sqrt{2}$ is an irrational number.',
    hint: 'Use method of contradiction.',
    keyPoints: ['Assume rational $a/b$', 'Square both sides', 'Show 2 divides a and b', 'Contradiction'],
    modelAnswer: 'Assume $\\sqrt{2} = a/b$ with coprime integers. Squaring gives $2b^2 = a^2$, implying 2 divides a and b, which contradicts coprime assumption.',
  },
];
