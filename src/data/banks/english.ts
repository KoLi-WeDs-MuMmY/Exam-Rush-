/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankMcqQuestion, BankPyqQuestion } from '../../types/study';

export const ENGLISH_MCQS: BankMcqQuestion[] = [
  {
    id: 'eng-mcq-1',
    subjectId: 'english',
    chapterId: 'eng-letter',
    yearTag: '2026',
    difficultyRank: 'board',
    sourceRef: 'NCERT',
    questionText: 'Where does the sender address appear in a formal letter?',
    options: ['Top left', 'Bottom right', 'Center', 'Top right'],
    correctIndex: 0,
    explanation: 'Sender address is placed at the top left corner.',
  },
];

export const ENGLISH_PYQS: BankPyqQuestion[] = [
  {
    id: 'eng-pyq-1',
    subjectId: 'english',
    chapterId: 'eng-letter',
    marks: 5,
    yearTag: '2025',
    difficultyRank: 'board',
    sourceRef: 'CBSE PYQ',
    questionText: 'Write a letter to the editor regarding frequent water scarcity in your locality.',
    hint: 'Use formal tone and standard letter layout.',
    keyPoints: ['Sender address', 'Date', 'Receiver address', 'Subject', 'Body paragraphs', 'Subscription'],
    modelAnswer: 'Format: Sender address, Date, Editor address, Subject, Salutation, Body, Subscription.',
  },
];
