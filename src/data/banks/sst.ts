/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankMcqQuestion, BankPyqQuestion } from '../../types/study';

export const SST_MCQS: BankMcqQuestion[] = [
  {
    id: 'sst-mcq-1',
    subjectId: 'sst',
    chapterId: 'sst-nationalism-india',
    yearTag: '2026',
    difficultyRank: 'board',
    sourceRef: 'NCERT',
    questionText: 'When did Mahatma Gandhi return to India from South Africa?',
    options: ['January 1915', 'February 1917', 'March 1919', 'December 1920'],
    correctIndex: 0,
    explanation: 'Mahatma Gandhi returned to India in January 1915.',
  },
];

export const SST_PYQS: BankPyqQuestion[] = [
  {
    id: 'sst-pyq-1',
    subjectId: 'sst',
    chapterId: 'sst-nationalism-india',
    marks: 5,
    yearTag: '2025',
    difficultyRank: 'board',
    sourceRef: 'CBSE PYQ',
    questionText: 'Explain the circumstances that led to the launching of the Non-Cooperation Movement in 1920.',
    hint: 'Rowlatt Act, Jallianwala Bagh, Khilafat issue.',
    keyPoints: ['Rowlatt Act opposition', 'Jallianwala Bagh massacre', 'Khilafat movement alliance', 'Economic hardship after WWI'],
    modelAnswer: 'The Non-Cooperation Movement was launched due to widespread anger over the Rowlatt Act, the brutal Jallianwala Bagh massacre, the Khilafat wrongs, and post-war economic distress.',
  },
];
