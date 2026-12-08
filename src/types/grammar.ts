export type QuestionType = 'mcq' | 'fill_blank' | 'rewrite';

export interface McqOption {
  id: string;
  text: string;
}

export interface BlankSlot {
  index: number;
  acceptedAnswers: string[];
}

export interface GrammarQuestion {
  id: string;
  section: string;
  type: QuestionType;
  prompt: string;
  options?: McqOption[];
  correctOptionId?: string;
  optionExplanations?: Record<string, string>;
  blanks?: BlankSlot[];
  acceptedAnswers?: string[];
  explanation: string;
  translation?: string;
}

export interface TopicPack {
  topicId: string;
  topicTitle: string;
  description?: string;
  folderTitle?: string;
  questions: GrammarQuestion[];
  importedAt: number;
}

export type AttemptStatus = 'unanswered' | 'correct' | 'wrong';

export interface QuestionAttempt {
  questionId: string;
  topicId: string;
  status: AttemptStatus;
  userAnswer: string | string[];
  wrongCount: number;
  updatedAt: number;
}

export interface TopicMetric {
  topicId: string;
  topicTitle: string;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  reviewPriorityPercent: number;
}

export interface FolderMetric {
  folderTitle: string;
  isUncategorized: boolean;
  topicCount: number;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  reviewPriorityPercent: number;
  topics: TopicMetric[];
}

export interface TopicSessionProgress {
  lastIndex: number;
  drafts: Record<string, string | string[]>;
}

export type SessionProgressMap = Record<string, TopicSessionProgress>;

export interface AppBackupPayload {
  version: 1;
  exportedAt: number;
  topicPacks: TopicPack[];
  attempts: QuestionAttempt[];
  bookmarks?: string[];
  sessionProgress?: SessionProgressMap;
  translations?: Record<string, string>;
}

export type AiMode = 'fast' | 'advanced' | 'deep';

export interface AiModeConfig {
  id: AiMode;
  label: string;
  quotaLabel: string;
  models: readonly string[];
}

export interface AiTextResult {
  text: string;
  modelUsed: string;
  latencyMs: number;
  fallbackUsed?: boolean;
  fromCache?: boolean;
}

export interface AiDiagnosisCacheEntry {
  text: string;
  modelUsed: string;
  latencyMs: number;
  mode: AiMode;
  fallbackUsed?: boolean;
  cachedAt: number;
}

