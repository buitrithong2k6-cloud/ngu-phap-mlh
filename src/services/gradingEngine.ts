import type { GrammarQuestion } from '../types/grammar';

export interface GradeResult {
  isCorrect: boolean;
  blankResults?: boolean[];
}

const CONTRACTION_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bwon't\b/g, 'will not'],
  [/\bdon't\b/g, 'do not'],
  [/\bdoesn't\b/g, 'does not'],
  [/\bdidn't\b/g, 'did not'],
  [/\bcan't\b/g, 'cannot'],
  [/\bcan not\b/g, 'cannot'],
  [/\bisn't\b/g, 'is not'],
  [/\baren't\b/g, 'are not'],
  [/\bwasn't\b/g, 'was not'],
  [/\bweren't\b/g, 'were not'],
  [/\bhaven't\b/g, 'have not'],
  [/\bhasn't\b/g, 'has not'],
  [/\bhadn't\b/g, 'had not'],
  [/\bwouldn't\b/g, 'would not'],
  [/\bcouldn't\b/g, 'could not'],
  [/\bshouldn't\b/g, 'should not'],
  [/\bi'm\b/g, 'i am'],
  [/\bit's\b/g, 'it is'],
];

export function normalizeAnswer(raw: string): string {
  let normalized = raw
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.?!]+$/g, '')
    .trim();

  for (const [pattern, replacement] of CONTRACTION_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }

  return normalized.replace(/\s+/g, ' ').trim();
}

export function gradeQuestion(
  question: GrammarQuestion,
  userAnswer: string | string[]
): GradeResult {
  if (question.type === 'mcq') {
    const selectedId = typeof userAnswer === 'string' ? userAnswer.trim() : (userAnswer[0] ?? '').trim();
    const expectedId = (question.correctOptionId ?? '').trim();
    return {
      isCorrect: expectedId.length > 0 && selectedId === expectedId,
    };
  }

  if (question.type === 'fill_blank') {
    const blanks = [...(question.blanks ?? [])].sort((a, b) => a.index - b.index);
    if (blanks.length === 0) {
      return { isCorrect: false, blankResults: [] };
    }

    const answerList = Array.isArray(userAnswer) ? userAnswer : [userAnswer];
    const blankResults = blanks.map((slot, idx) => {
      const candidate = normalizeAnswer(answerList[idx] ?? '');
      if (candidate.length === 0) {
        return false;
      }
      return slot.acceptedAnswers.some((accepted) => normalizeAnswer(accepted) === candidate);
    });

    return {
      isCorrect: blankResults.every(Boolean),
      blankResults,
    };
  }

  // rewrite
  const rawRewrite = typeof userAnswer === 'string' ? userAnswer : (userAnswer[0] ?? '');
  const normalizedUser = normalizeAnswer(rawRewrite);
  if (normalizedUser.length === 0) {
    return { isCorrect: false };
  }

  const acceptedList = question.acceptedAnswers ?? [];
  const isCorrect = acceptedList.some((accepted) => normalizeAnswer(accepted) === normalizedUser);

  return { isCorrect };
}
