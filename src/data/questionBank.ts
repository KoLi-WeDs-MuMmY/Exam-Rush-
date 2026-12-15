import { BankMcqQuestion, BankPyqQuestion, SubjectId } from '../types/study';
import { COMPUTER_MCQS, COMPUTER_PYQS } from './banks/computer';
import { ENGLISH_MCQS, ENGLISH_PYQS } from './banks/english';
import { KANNADA_MCQS, KANNADA_PYQS } from './banks/kannada';
import { MATHS_MCQS, MATHS_PYQS } from './banks/maths';
import { SCIENCE_MCQS, SCIENCE_PYQS } from './banks/science';
import { SST_MCQS, SST_PYQS } from './banks/sst';

const SUBJECT_BANK_MAP: Record<
  SubjectId,
  { mcqs: BankMcqQuestion[]; pyqs: BankPyqQuestion[] }
> = {
  maths: { mcqs: MATHS_MCQS, pyqs: MATHS_PYQS },
  science: { mcqs: SCIENCE_MCQS, pyqs: SCIENCE_PYQS },
  sst: { mcqs: SST_MCQS, pyqs: SST_PYQS },
  english: { mcqs: ENGLISH_MCQS, pyqs: ENGLISH_PYQS },
  kannada: { mcqs: KANNADA_MCQS, pyqs: KANNADA_PYQS },
  computer: { mcqs: COMPUTER_MCQS, pyqs: COMPUTER_PYQS },
};

export const BANK_MCQS: BankMcqQuestion[] = [
  ...MATHS_MCQS,
  ...SCIENCE_MCQS,
  ...SST_MCQS,
  ...ENGLISH_MCQS,
  ...KANNADA_MCQS,
  ...COMPUTER_MCQS,
];

export const BANK_PYQS: BankPyqQuestion[] = [
  ...MATHS_PYQS,
  ...SCIENCE_PYQS,
  ...SST_PYQS,
  ...ENGLISH_PYQS,
  ...KANNADA_PYQS,
  ...COMPUTER_PYQS,
];

export function getBankMcqs(subjectId: SubjectId, chapterId?: string): BankMcqQuestion[] {
  const list = SUBJECT_BANK_MAP[subjectId]?.mcqs ?? [];
  return list.filter((q) => !chapterId || chapterId === 'all' || q.chapterId === chapterId);
}

export function getBankPyqs(
  subjectId: SubjectId,
  chapterId?: string,
  marksFilter: 'all' | 1 | 2 | 3 | 5 = 'all'
): BankPyqQuestion[] {
  const list = SUBJECT_BANK_MAP[subjectId]?.pyqs ?? [];
  return list.filter(
    (q) =>
      (!chapterId || chapterId === 'all' || q.chapterId === chapterId) &&
      (marksFilter === 'all' || q.marks === marksFilter)
  );
}
