/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankMcqQuestion, BankPyqQuestion } from '../../types/study';

export const KANNADA_MCQS: BankMcqQuestion[] = [
  {
    id: 'kan-mcq-1',
    subjectId: 'kannada',
    chapterId: 'kan-grammar',
    yearTag: '2026',
    difficultyRank: 'board',
    sourceRef: 'NCERT',
    questionText: 'ದೇವಾಲಯ ಪದವು ಯಾವ ಸಂಧಿಗೆ ಉದಾಹರಣೆಯಾಗಿದೆ?',
    options: ['ಸವರ್ಣದೀರ್ಘ ಸಂಧಿ', 'ಗುಣ ಸಂಧಿ', 'ಯಣ್ ಸಂಧಿ', 'ವೃದ್ಧಿ ಸಂಧಿ'],
    correctIndex: 0,
    explanation: 'ದೇವ + ಆಲಯ = ದೇವಾಲಯ (ಸವರ್ಣದೀರ್ಘ ಸಂಧಿ).',
  },
];

export const KANNADA_PYQS: BankPyqQuestion[] = [
  {
    id: 'kan-pyq-1',
    subjectId: 'kannada',
    chapterId: 'kan-grammar',
    marks: 3,
    yearTag: '2025',
    difficultyRank: 'board',
    sourceRef: 'KSEEB PYQ',
    questionText: 'ಸಂಧಿ ಬಿಡಿಸಿ ಹೆಸರಿಸಿ: ಸೂರ್ಯೋದಯ',
    hint: 'ಸೂರ್ಯ + ಉದಯ',
    keyPoints: ['ಸಂಧಿ ಪದ ವಿಗ್ರಹ', 'ಸೂರ್ಯ + ಉದಯ', 'ಗುಣ ಸಂಧಿ'],
    modelAnswer: 'ಸೂರ್ಯೋದಯ = ಸೂರ್ಯ + ಉದಯ. ಇದು ಗುಣ ಸಂಧಿಗೆ ಉದಾಹರಣೆ.',
  },
];
