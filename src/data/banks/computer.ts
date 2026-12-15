/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BankMcqQuestion, BankPyqQuestion } from '../../types/study';

export const COMPUTER_MCQS: BankMcqQuestion[] = [
  {
    id: 'comp-mcq-1',
    subjectId: 'computer',
    chapterId: 'comp-internet',
    yearTag: '2026',
    difficultyRank: 'board',
    sourceRef: 'NCERT',
    questionText: 'Which protocol is specifically used to SEND outgoing emails from a client to a mail server?',
    options: ['SMTP', 'POP3', 'IMAP', 'HTTP'],
    correctIndex: 0,
    explanation: 'SMTP (Simple Mail Transfer Protocol) sends outgoing emails.',
  },
];

export const COMPUTER_PYQS: BankPyqQuestion[] = [
  {
    id: 'comp-pyq-1',
    subjectId: 'computer',
    chapterId: 'comp-internet',
    marks: 3,
    yearTag: '2025',
    difficultyRank: 'board',
    sourceRef: 'CBSE PYQ',
    questionText: 'Differentiate between HTTP and HTTPS. Which one is recommended for e-banking and why?',
    hint: 'Mention SSL/TLS encryption.',
    keyPoints: ['HTTP is unencrypted plain text', 'HTTPS uses SSL/TLS encryption', 'Mandatory for e-banking security'],
    modelAnswer: 'HTTP transfers data in plain text while HTTPS uses SSL/TLS encryption. HTTPS is recommended for e-banking to protect credentials.',
  },
];
