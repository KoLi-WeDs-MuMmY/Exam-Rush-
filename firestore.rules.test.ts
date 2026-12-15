/**
 * Payload-First Security Test Suite (Dirty Dozen Verification)
 * Verifies all 12 adversarial payloads against firestore.rules invariants.
 * Designed for @firebase/rules-unit-testing when run against the Firebase Emulator.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'create' | 'update' | 'list';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-user read on private profile',
    targetPath: 'users/userA/private/profile',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user write on studyState',
    targetPath: 'users/userA/studyState/main',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', theme: 'dark', activeDate: '2026-12-13' },
  },
  {
    id: 3,
    name: 'UID spoofing inside mistake entry',
    targetPath: 'users/userA/mistakes/m-spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'userB',
      category: 'Grammar',
      wrongSentence: 'He did not went.',
      cleanSentence: 'He did not go.',
      ruleNote: 'Use V1 after did not.',
      createdDate: '2026-12-13',
    },
  },
  {
    id: 4,
    name: 'Unverified email write attempt',
    targetPath: 'users/userA/studyState/main',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', theme: 'dark', activeDate: '2026-12-13' },
  },
  {
    id: 5,
    name: 'Shadow update with ghost field isAdmin',
    targetPath: 'users/userA/mistakes/m1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { isAdmin: true, ruleNote: 'Updated' },
  },
  {
    id: 6,
    name: 'Path ID poisoning with >128 chars',
    targetPath: `users/userA/mistakes/${'a'.repeat(140)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', category: 'Grammar' },
  },
  {
    id: 7,
    name: 'Arbitrary document ID under studyState',
    targetPath: 'users/userA/studyState/rogueDoc',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', theme: 'dark' },
  },
  {
    id: 8,
    name: 'Mutating immutable createdAt field',
    targetPath: 'users/userA/studyState/main',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 9,
    name: 'Forging client timestamp on create',
    targetPath: 'users/userA/mockTests/mock1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'userA',
      subjectId: 'maths',
      paperTitle: 'SQP 1',
      date: '2026-12-13',
      score: 72,
      maxMarks: 80,
      lostMarks: [],
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 10,
    name: 'Oversized string Denial-of-Wallet attack',
    targetPath: 'users/userA/mistakes/m-huge',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'userA',
      category: 'Grammar',
      wrongSentence: 'x'.repeat(2000),
      cleanSentence: 'ok',
      ruleNote: 'ok',
      createdDate: '2026-12-13',
    },
  },
  {
    id: 11,
    name: 'Score out of bounds / invalid subject enum',
    targetPath: 'users/userA/mockTests/mock-bad',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'userA',
      subjectId: 'physics_fake',
      paperTitle: 'Test',
      date: '2026-12-13',
      score: 150,
      maxMarks: 80,
      lostMarks: [],
    },
  },
  {
    id: 12,
    name: 'Unbounded lostMarks array (> 30 items)',
    targetPath: 'users/userA/mockTests/mock-array',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'userA',
      subjectId: 'maths',
      paperTitle: 'Test',
      date: '2026-12-13',
      score: 60,
      maxMarks: 80,
      lostMarks: Array.from({ length: 35 }, (_, i) => ({
        id: `lm-${i}`,
        chapterId: 'math-real-numbers',
        marksLost: 1,
        reason: 'Concept Gap',
        note: 'test',
      })),
    },
  },
];
