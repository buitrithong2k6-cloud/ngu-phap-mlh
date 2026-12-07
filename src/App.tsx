/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef, useMemo, Fragment } from 'react';
import {
  BookOpen, CheckCircle2, XCircle, Settings, Download, Upload,
  ShieldCheck, ArrowRight, RotateCcw, Send, Check,
  Menu, X, MessageSquareText, ArrowLeft, ChevronDown,
  Folder, FolderOpen, FolderPlus, Pencil, Trash2, FolderInput,
  LayoutGrid, Star, ClipboardCheck, Languages
} from 'lucide-react';
import type {
  AttemptStatus,
  TopicPack,
  QuestionAttempt,
  TopicMetric,
  FolderMetric,
  GrammarQuestion,
} from './types/grammar';
import {
  getAllTopicPacks,
  getAllAttempts,
  saveAttempt,
  requestPersistentStorage,
  exportFullBackup,
  importFullBackup,
  computeTopicMetrics,
  computeFolderMetrics,
  importTopicPack,
  updateTopicFolder,
  renameFolder,
  deleteFolder,
  getCustomFolders,
  createFolder,
  renameTopicPack,
  deleteTopicPack,
  getBookmarkedIds,
  toggleBookmark,
  getTopicProgress,
  saveTopicProgress,
  resetTopicProgress,
  resetWrongAttemptsInTopic,
  getCachedTranslation,
  saveCachedTranslation,
} from './services/dbService';
import { gradeQuestion, type GradeResult } from './services/gradingEngine';
import {
  getStoredApiKey,
  setStoredApiKey,
  clearStoredApiKey,
  getStoredModelId,
  setStoredModelId,
  clearStoredModelId,
} from './services/apiKeyStorage';
import {
  diagnoseGrammar,
  summarizeMistakes,
  translateQuestionPrompt,
  type ChatHistoryMessage,
  type WrongMistakeItem,
} from './services/aiClient';
import FormattedAiText from './components/FormattedAiText';
import QuestionNavigatorModal from './components/QuestionNavigatorModal';
import ResetTopicModal from './components/ResetTopicModal';
import PracticeCompletionSummary from './components/PracticeCompletionSummary';

export default function App() {
  const [topics, setTopics] = useState<TopicPack[]>([]);
  const [attempts, setAttempts] = useState<QuestionAttempt[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'practice'>('dashboard');
  const [selectedTopic, setSelectedTopic] = useState<TopicPack | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [practiceFilter, setPracticeFilter] = useState<'all' | 'wrong' | 'bookmarked'>('all');

  // Practice state
  const [userAnswerMCQ, setUserAnswerMCQ] = useState<string>('');
  const [userAnswerFill, setUserAnswerFill] = useState<string[]>([]);
  const [userAnswerRewrite, setUserAnswerRewrite] = useState<string>('');

  const [isSubmitted, setIsSubmitted] = useState(false);
  const [lastResult, setLastResult] = useState<GradeResult | null>(null);

  // Translation state (per question)
  const [showTranslation, setShowTranslation] = useState(false);
  const [translationText, setTranslationText] = useState('');
  const [translationLoading, setTranslationLoading] = useState(false);
  const [translationError, setTranslationError] = useState('');
  const translationRequestIdRef = useRef(0);

  // AI Diagnostic State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<string>('');
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [aiChatHistory, setAiChatHistory] = useState<ChatHistoryMessage[]>([]);
  const [showAiPanel, setShowAiPanel] = useState(false);

  // Practice UX Enhancement State (Progress, Navigator, Reset, Completion Summary)
  const [sessionDrafts, setSessionDrafts] = useState<Record<string, string | string[]>>({});
  const [showNavigatorModal, setShowNavigatorModal] = useState(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [isResettingTopic, setIsResettingTopic] = useState(false);
  const [showResetWrongConfirmModal, setShowResetWrongConfirmModal] = useState(false);
  const [isResettingWrong, setIsResettingWrong] = useState(false);
  const [showCompletionSummary, setShowCompletionSummary] = useState(false);
  const [mistakeSummaryLoading, setMistakeSummaryLoading] = useState(false);
  const [mistakeSummaryText, setMistakeSummaryText] = useState('');
  const [mistakeSummaryError, setMistakeSummaryError] = useState('');

  // Settings & Backup State
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelIdInput, setModelIdInput] = useState('');
  const [persistStatus, setPersistStatus] = useState<boolean | null>(null);
  const [backupJsonInput, setBackupJsonInput] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const [settingsSavedMessage, setSettingsSavedMessage] = useState('');

  // Topic Import State
  const [showTopicModal, setShowTopicModal] = useState(false);
  const [topicJsonInput, setTopicJsonInput] = useState('');
  const [topicFolderInput, setTopicFolderInput] = useState('');
  const [topicImportMessage, setTopicImportMessage] = useState('');
  const [backupTopicJsonInput, setBackupTopicJsonInput] = useState('');
  const [backupTopicMessage, setBackupTopicMessage] = useState('');

  // Folder Navigation & Management State
  const [selectedFolder, setSelectedFolder] = useState<{
    folderTitle: string;
    isUncategorized: boolean;
  } | null>(null);
  const [folderRevision, setFolderRevision] = useState(0);
  const [showCreateFolderModal, setShowCreateFolderModal] = useState(false);
  const [createFolderInput, setCreateFolderInput] = useState('');
  const [createFolderError, setCreateFolderError] = useState('');
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');
  const [renameFolderError, setRenameFolderError] = useState('');
  const [deletingFolder, setDeletingFolder] = useState<string | null>(null);
  const [movingTopic, setMovingTopic] = useState<TopicPack | null>(null);
  const [moveFolderInput, setMoveFolderInput] = useState('');
  const [renamingTopic, setRenamingTopic] = useState<TopicPack | null>(null);
  const [renameTopicInput, setRenameTopicInput] = useState('');
  const [renameTopicError, setRenameTopicError] = useState('');
  const [deletingTopic, setDeletingTopic] = useState<TopicPack | null>(null);

  // Floating tools menu & floating tool modals
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [activeToolModal, setActiveToolModal] = useState<'settings' | 'backup' | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => getBookmarkedIds());

  const loadData = async () => {
    const [loadedTopics, loadedAttempts] = await Promise.all([
      getAllTopicPacks(),
      getAllAttempts(),
    ]);
    setTopics(loadedTopics);
    setAttempts(loadedAttempts);
    setBookmarkedIds(getBookmarkedIds());
    setFolderRevision((prev) => prev + 1);
  };

  useEffect(() => {
    void loadData();
    setApiKeyInput(getStoredApiKey());
    setModelIdInput(getStoredModelId());
    void requestPersistentStorage().then((res) => setPersistStatus(res));
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (showResetWrongConfirmModal) {
          setShowResetWrongConfirmModal(false);
        } else if (showResetConfirmModal) {
          setShowResetConfirmModal(false);
        } else if (showNavigatorModal) {
          setShowNavigatorModal(false);
        } else if (activeToolModal) {
          setActiveToolModal(null);
        } else if (toolsMenuOpen) {
          setToolsMenuOpen(false);
        }
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [toolsMenuOpen, activeToolModal, showNavigatorModal, showResetConfirmModal, showResetWrongConfirmModal]);

  void folderRevision;
  const topicMetrics: TopicMetric[] = computeTopicMetrics(topics, attempts);
  const folderMetrics: FolderMetric[] = computeFolderMetrics(topics, attempts);

  const existingFolderNames = Array.from(
    new Set([
      ...getCustomFolders(),
      ...topics
        .map((t) => t.folderTitle?.trim())
        .filter((name): name is string => Boolean(name && name.length > 0)),
    ])
  ).sort((a, b) => a.localeCompare(b, 'vi'));

  const activeFolderMetric = selectedFolder
    ? folderMetrics.find(
        (f) =>
          f.isUncategorized === selectedFolder.isUncategorized &&
          f.folderTitle === selectedFolder.folderTitle
      ) ?? null
    : null;

  const totalQuestionsAll = topicMetrics.reduce((acc, m) => acc + m.totalQuestions, 0);
  const totalAnsweredAll = topicMetrics.reduce((acc, m) => acc + m.answeredCount, 0);
  const totalCorrectAll = topicMetrics.reduce((acc, m) => acc + m.correctCount, 0);
  const totalWrongAll = topicMetrics.reduce((acc, m) => acc + m.wrongCount, 0);

  const resetQuestionState = useCallback(() => {
    translationRequestIdRef.current += 1;
    setUserAnswerMCQ('');
    setUserAnswerFill([]);
    setUserAnswerRewrite('');
    setIsSubmitted(false);
    setLastResult(null);
    setAiResponse('');
    setAiChatHistory([]);
    setShowAiPanel(false);
    setAiPrompt('');
    setShowTranslation(false);
    setTranslationText('');
    setTranslationLoading(false);
    setTranslationError('');
  }, []);

  const syncQuestionViewState = useCallback(
    (
      question: GrammarQuestion | undefined,
      topicId: string,
      attemptsList: QuestionAttempt[],
      drafts: Record<string, string | string[]>
    ) => {
      resetQuestionState();
      if (!question) return;

      const existingAttempt = attemptsList.find(
        (a) => a.topicId === topicId && a.questionId === question.id
      );

      if (
        existingAttempt &&
        (existingAttempt.status === 'correct' || existingAttempt.status === 'wrong')
      ) {
        if (question.type === 'mcq' && typeof existingAttempt.userAnswer === 'string') {
          setUserAnswerMCQ(existingAttempt.userAnswer);
        } else if (question.type === 'fill_blank' && Array.isArray(existingAttempt.userAnswer)) {
          setUserAnswerFill([...existingAttempt.userAnswer]);
        } else if (question.type === 'rewrite' && typeof existingAttempt.userAnswer === 'string') {
          setUserAnswerRewrite(existingAttempt.userAnswer);
        }

        const computed = gradeQuestion(question, existingAttempt.userAnswer);
        setLastResult({
          ...computed,
          isCorrect: existingAttempt.status === 'correct',
        });
        setIsSubmitted(true);
        return;
      }

      const draft = drafts[question.id];
      if (draft === undefined) return;
      if (question.type === 'mcq' && typeof draft === 'string') {
        setUserAnswerMCQ(draft);
      } else if (question.type === 'fill_blank' && Array.isArray(draft)) {
        setUserAnswerFill([...draft]);
      } else if (question.type === 'rewrite' && typeof draft === 'string') {
        setUserAnswerRewrite(draft);
      }
    },
    [resetQuestionState]
  );

  const persistSessionProgress = useCallback(
    (topicId: string, index: number, drafts: Record<string, string | string[]>) => {
      if (topicId.startsWith('__')) return;
      saveTopicProgress(topicId, index, drafts);
    },
    []
  );

  const startTopicPractice = (topic: TopicPack, explicitIndex?: number) => {
    const savedProgress = !topic.topicId.startsWith('__')
      ? getTopicProgress(topic.topicId)
      : null;
    const initialDrafts = savedProgress?.drafts ?? {};
    const rawIdx =
      explicitIndex !== undefined ? explicitIndex : (savedProgress?.lastIndex ?? 0);
    const clampedIdx =
      topic.questions.length > 0
        ? Math.max(0, Math.min(rawIdx, topic.questions.length - 1))
        : 0;

    setSelectedTopic(topic);
    setPracticeFilter('all');
    setSessionDrafts(initialDrafts);
    setCurrentQuestionIndex(clampedIdx);
    setShowNavigatorModal(false);
    setShowResetConfirmModal(false);
    setShowResetWrongConfirmModal(false);
    setShowCompletionSummary(false);
    setMistakeSummaryText('');
    setMistakeSummaryError('');
    syncQuestionViewState(topic.questions[clampedIdx], topic.topicId, attempts, initialDrafts);
    persistSessionProgress(topic.topicId, clampedIdx, initialDrafts);
    setActiveTab('practice');
  };

  const handleCreateFolderSubmit = () => {
    const trimmed = createFolderInput.trim();
    if (!trimmed) {
      setCreateFolderError('Vui lòng nhập tên thư mục.');
      return;
    }
    if (trimmed.toLowerCase() === 'chưa phân loại') {
      setCreateFolderError('Không thể dùng tên "Chưa phân loại".');
      return;
    }
    if (existingFolderNames.some((name) => name.toLowerCase() === trimmed.toLowerCase())) {
      setCreateFolderError('Thư mục này đã tồn tại.');
      return;
    }
    createFolder(trimmed);
    setShowCreateFolderModal(false);
    setCreateFolderInput('');
    setCreateFolderError('');
    setFolderRevision((prev) => prev + 1);
  };

  const handleRenameFolderSubmit = async () => {
    if (!renamingFolder) return;
    const trimmed = renameFolderInput.trim();
    if (!trimmed) {
      setRenameFolderError('Vui lòng nhập tên thư mục mới.');
      return;
    }
    if (trimmed.toLowerCase() === 'chưa phân loại') {
      setRenameFolderError('Không thể đổi tên thành "Chưa phân loại".');
      return;
    }
    await renameFolder(renamingFolder, trimmed);
    if (
      selectedFolder &&
      !selectedFolder.isUncategorized &&
      selectedFolder.folderTitle === renamingFolder
    ) {
      setSelectedFolder({ folderTitle: trimmed, isUncategorized: false });
    }
    setRenamingFolder(null);
    setRenameFolderInput('');
    setRenameFolderError('');
    await loadData();
  };

  const handleConfirmDeleteFolder = async () => {
    if (!deletingFolder) return;
    await deleteFolder(deletingFolder);
    if (
      selectedFolder &&
      !selectedFolder.isUncategorized &&
      selectedFolder.folderTitle === deletingFolder
    ) {
      setSelectedFolder(null);
    }
    setDeletingFolder(null);
    await loadData();
  };

  const handleMoveTopicSubmit = async () => {
    if (!movingTopic) return;
    const nextFolder = moveFolderInput.trim() || undefined;
    await updateTopicFolder(movingTopic.topicId, nextFolder);
    setMovingTopic(null);
    setMoveFolderInput('');
    await loadData();
  };

  const handleRenameTopicSubmit = async () => {
    if (!renamingTopic) return;
    const trimmed = renameTopicInput.trim();
    if (!trimmed) {
      setRenameTopicError('Vui lòng nhập tên bài tập mới.');
      return;
    }
    await renameTopicPack(renamingTopic.topicId, trimmed);
    if (selectedTopic && selectedTopic.topicId === renamingTopic.topicId) {
      setSelectedTopic({ ...selectedTopic, topicTitle: trimmed });
    }
    setRenamingTopic(null);
    setRenameTopicInput('');
    setRenameTopicError('');
    await loadData();
  };

  const handleConfirmDeleteTopic = async () => {
    if (!deletingTopic) return;
    await deleteTopicPack(deletingTopic.topicId);
    if (selectedTopic && selectedTopic.topicId === deletingTopic.topicId) {
      setSelectedTopic(null);
    }
    setDeletingTopic(null);
    await loadData();
  };

  const currentQuestion: GrammarQuestion | undefined =
    selectedTopic?.questions[currentQuestionIndex];

  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  const practiceAttemptMap = useMemo(() => {
    const map = new Map<string, QuestionAttempt>();
    for (const att of attempts) {
      map.set(`${att.topicId}::${att.questionId}`, att);
    }
    return map;
  }, [attempts]);

  const getPracticeQuestionAttempt = useCallback(
    (question: GrammarQuestion): QuestionAttempt | undefined => {
      if (!selectedTopic) return undefined;
      return practiceAttemptMap.get(`${selectedTopic.topicId}::${question.id}`);
    },
    [selectedTopic, practiceAttemptMap]
  );

  const getPracticeQuestionStatus = useCallback(
    (question: GrammarQuestion): AttemptStatus => {
      return getPracticeQuestionAttempt(question)?.status ?? 'unanswered';
    },
    [getPracticeQuestionAttempt]
  );

  const practiceSummaryStats = useMemo(() => {
    if (!selectedTopic) {
      return {
        totalQuestions: 0,
        answeredCount: 0,
        correctCount: 0,
        wrongCount: 0,
        bookmarkedCount: 0,
        accuracyPercent: 0,
        wrongEntries: [] as Array<{ question: GrammarQuestion; attempt: QuestionAttempt }>,
      };
    }

    let answeredCount = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let bookmarkedCount = 0;
    const wrongEntries: Array<{ question: GrammarQuestion; attempt: QuestionAttempt }> = [];

    for (const q of selectedTopic.questions) {
      if (bookmarkedSet.has(q.id)) {
        bookmarkedCount += 1;
      }
      const att = getPracticeQuestionAttempt(q);
      if (att && att.status !== 'unanswered') {
        answeredCount += 1;
        if (att.status === 'correct') {
          correctCount += 1;
        } else if (att.status === 'wrong') {
          wrongCount += 1;
          wrongEntries.push({ question: q, attempt: att });
        }
      }
    }

    const accuracyPercent =
      answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

    return {
      totalQuestions: selectedTopic.questions.length,
      answeredCount,
      correctCount,
      wrongCount,
      bookmarkedCount,
      accuracyPercent,
      wrongEntries,
    };
  }, [selectedTopic, bookmarkedSet, getPracticeQuestionAttempt]);

  const filteredQuestionIndices = useMemo(() => {
    if (!selectedTopic) return [];
    const indices: number[] = [];
    selectedTopic.questions.forEach((q, idx) => {
      if (practiceFilter === 'all') {
        indices.push(idx);
      } else if (practiceFilter === 'wrong') {
        if (getPracticeQuestionStatus(q) === 'wrong') {
          indices.push(idx);
        }
      } else if (practiceFilter === 'bookmarked') {
        if (bookmarkedSet.has(q.id)) {
          indices.push(idx);
        }
      }
    });
    return indices;
  }, [selectedTopic, practiceFilter, getPracticeQuestionStatus, bookmarkedSet]);

  const filteredPosition = filteredQuestionIndices.indexOf(currentQuestionIndex);

  const isAllQuestionsAnswered =
    Boolean(selectedTopic) &&
    practiceSummaryStats.totalQuestions > 0 &&
    practiceSummaryStats.answeredCount === practiceSummaryStats.totalQuestions;

  const updateDraftForCurrentQuestion = useCallback(
    (value: string | string[]) => {
      if (!selectedTopic || !currentQuestion || isSubmitted) return;
      const hasContent =
        typeof value === 'string'
          ? value.length > 0
          : value.some((item) => item.length > 0);

      setSessionDrafts((prev) => {
        const nextDrafts = { ...prev };
        if (hasContent) {
          nextDrafts[currentQuestion.id] = Array.isArray(value) ? [...value] : value;
        } else {
          delete nextDrafts[currentQuestion.id];
        }
        persistSessionProgress(selectedTopic.topicId, currentQuestionIndex, nextDrafts);
        return nextDrafts;
      });
    },
    [selectedTopic, currentQuestion, currentQuestionIndex, isSubmitted, persistSessionProgress]
  );

  const goToQuestion = useCallback(
    (nextIndex: number) => {
      if (!selectedTopic || selectedTopic.questions.length === 0) return;
      const clamped = Math.max(0, Math.min(nextIndex, selectedTopic.questions.length - 1));
      setCurrentQuestionIndex(clamped);
      setShowCompletionSummary(false);
      setShowNavigatorModal(false);
      syncQuestionViewState(selectedTopic.questions[clamped], selectedTopic.topicId, attempts, sessionDrafts);
      persistSessionProgress(selectedTopic.topicId, clamped, sessionDrafts);
    },
    [selectedTopic, attempts, sessionDrafts, syncQuestionViewState, persistSessionProgress]
  );

  const handleChangePracticeFilter = useCallback(
    (nextFilter: 'all' | 'wrong' | 'bookmarked') => {
      if (!selectedTopic) return;
      setPracticeFilter(nextFilter);
      setShowCompletionSummary(false);

      const nextIndices: number[] = [];
      selectedTopic.questions.forEach((q, idx) => {
        if (nextFilter === 'all') {
          nextIndices.push(idx);
        } else if (nextFilter === 'wrong') {
          if (getPracticeQuestionStatus(q) === 'wrong') {
            nextIndices.push(idx);
          }
        } else if (nextFilter === 'bookmarked') {
          if (bookmarkedSet.has(q.id)) {
            nextIndices.push(idx);
          }
        }
      });

      if (nextIndices.length > 0 && !nextIndices.includes(currentQuestionIndex)) {
        goToQuestion(nextIndices[0]);
      }
    },
    [selectedTopic, getPracticeQuestionStatus, bookmarkedSet, currentQuestionIndex, goToQuestion]
  );

  const handleToggleCurrentBookmark = useCallback(() => {
    if (!currentQuestion || !selectedTopic) return;
    const isNowBookmarked = toggleBookmark(currentQuestion.id);
    const updatedIds = getBookmarkedIds();
    setBookmarkedIds(updatedIds);

    if (practiceFilter === 'bookmarked' && !isNowBookmarked) {
      const updatedSet = new Set(updatedIds);
      const remainingIndices: number[] = [];
      selectedTopic.questions.forEach((q, idx) => {
        if (updatedSet.has(q.id)) remainingIndices.push(idx);
      });
      if (remainingIndices.length > 0) {
        const nextIdx =
          remainingIndices.find((idx) => idx > currentQuestionIndex) ?? remainingIndices[0];
        goToQuestion(nextIdx);
      }
    }
  }, [currentQuestion, selectedTopic, practiceFilter, currentQuestionIndex, goToQuestion]);

  const handleConfirmResetTopic = useCallback(async () => {
    if (!selectedTopic) return;
    setIsResettingTopic(true);
    try {
      await resetTopicProgress(selectedTopic.topicId);
      const refreshedAttempts = await getAllAttempts();
      setAttempts(refreshedAttempts);
      setPracticeFilter('all');
      setSessionDrafts({});
      setCurrentQuestionIndex(0);
      setShowCompletionSummary(false);
      setShowNavigatorModal(false);
      setMistakeSummaryText('');
      setMistakeSummaryError('');
      syncQuestionViewState(selectedTopic.questions[0], selectedTopic.topicId, refreshedAttempts, {});
      setShowResetConfirmModal(false);
    } finally {
      setIsResettingTopic(false);
    }
  }, [selectedTopic, syncQuestionViewState]);

  const handleConfirmResetWrongAttempts = useCallback(async () => {
    if (!selectedTopic) return;
    setIsResettingWrong(true);
    try {
      await resetWrongAttemptsInTopic(selectedTopic.topicId);
      const refreshedAttempts = await getAllAttempts();
      setAttempts(refreshedAttempts);

      const updatedProgress = getTopicProgress(selectedTopic.topicId);
      const nextDrafts = updatedProgress?.drafts ?? {};
      const rawIdx = updatedProgress?.lastIndex ?? 0;
      const clampedIdx =
        selectedTopic.questions.length > 0
          ? Math.max(0, Math.min(rawIdx, selectedTopic.questions.length - 1))
          : 0;

      setPracticeFilter('all');
      setSessionDrafts(nextDrafts);
      setCurrentQuestionIndex(clampedIdx);
      setShowCompletionSummary(false);
      setShowNavigatorModal(false);
      setMistakeSummaryText('');
      setMistakeSummaryError('');
      syncQuestionViewState(
        selectedTopic.questions[clampedIdx],
        selectedTopic.topicId,
        refreshedAttempts,
        nextDrafts
      );
      setShowResetWrongConfirmModal(false);
    } finally {
      setIsResettingWrong(false);
    }
  }, [selectedTopic, syncQuestionViewState]);

  const handleStartTopicWrongReview = useCallback(() => {
    if (!selectedTopic || practiceSummaryStats.wrongEntries.length === 0) return;
    handleChangePracticeFilter('wrong');
  }, [selectedTopic, practiceSummaryStats.wrongEntries.length, handleChangePracticeFilter]);

  const fetchAndCacheTranslation = useCallback(async (question: GrammarQuestion) => {
    const requestId = ++translationRequestIdRef.current;
    setTranslationError('');
    setTranslationText('');
    setTranslationLoading(true);
    try {
      const translated = await translateQuestionPrompt({ prompt: question.prompt });
      if (translationRequestIdRef.current !== requestId) return;
      const cleaned = translated.trim();
      if (!cleaned) {
        setTranslationError('Không nhận được bản dịch hợp lệ. Vui lòng thử lại.');
        return;
      }
      saveCachedTranslation(question.id, cleaned);
      setTranslationText(cleaned);
    } catch (err: unknown) {
      if (translationRequestIdRef.current !== requestId) return;
      const message =
        err instanceof Error ? err.message : 'Không thể dịch câu hỏi lúc này. Vui lòng thử lại.';
      setTranslationError(message);
    } finally {
      if (translationRequestIdRef.current === requestId) {
        setTranslationLoading(false);
      }
    }
  }, []);

  const handleToggleTranslation = useCallback(() => {
    if (!currentQuestion) return;

    if (showTranslation) {
      setShowTranslation(false);
      return;
    }

    setShowTranslation(true);
    setTranslationError('');

    const staticTranslation = currentQuestion.translation?.trim();
    if (staticTranslation) {
      setTranslationText(staticTranslation);
      setTranslationLoading(false);
      return;
    }

    const cached = getCachedTranslation(currentQuestion.id);
    if (cached) {
      setTranslationText(cached);
      setTranslationLoading(false);
      return;
    }

    void fetchAndCacheTranslation(currentQuestion);
  }, [currentQuestion, showTranslation, fetchAndCacheTranslation]);

  const handleSummarizeTopicMistakes = useCallback(async () => {
    if (!selectedTopic || practiceSummaryStats.wrongEntries.length === 0) return;

    setMistakeSummaryLoading(true);
    setMistakeSummaryError('');

    try {
      const wrongItems: WrongMistakeItem[] = practiceSummaryStats.wrongEntries.map(
        ({ question, attempt }) => {
          let userAnswerFormatted: string | string[] = attempt.userAnswer;
          let correctAnswerFormatted: string | string[] = '';

          if (question.type === 'mcq') {
            const correctOpt = question.options?.find((o) => o.id === question.correctOptionId);
            correctAnswerFormatted = correctOpt
              ? `${correctOpt.id}. ${correctOpt.text}`
              : (question.correctOptionId ?? '');
            if (typeof attempt.userAnswer === 'string') {
              const pickedOpt = question.options?.find((o) => o.id === attempt.userAnswer);
              userAnswerFormatted = pickedOpt
                ? `${pickedOpt.id}. ${pickedOpt.text}`
                : attempt.userAnswer;
            }
          } else if (question.type === 'fill_blank') {
            correctAnswerFormatted = [...(question.blanks ?? [])]
              .sort((a, b) => a.index - b.index)
              .map((b) => b.acceptedAnswers.join(' / '));
          } else {
            correctAnswerFormatted = question.acceptedAnswers ?? [];
          }

          return {
            prompt: question.prompt,
            userAnswer: userAnswerFormatted,
            correctAnswer: correctAnswerFormatted,
            explanation: question.explanation,
          };
        }
      );

      const summary = await summarizeMistakes({
        topicTitle: selectedTopic.topicTitle,
        wrongItems,
      });
      setMistakeSummaryText(summary);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể lấy nhận xét tổng kết từ AI.';
      setMistakeSummaryError(message);
    } finally {
      setMistakeSummaryLoading(false);
    }
  }, [selectedTopic, practiceSummaryStats.wrongEntries]);

  const canSubmitCurrent = (() => {
    if (!currentQuestion || isSubmitted) return false;
    if (currentQuestion.type === 'mcq') {
      return userAnswerMCQ.trim().length > 0;
    }
    if (currentQuestion.type === 'fill_blank') {
      const blanksCount = currentQuestion.blanks?.length ?? 0;
      if (blanksCount === 0) return false;
      return Array.from({ length: blanksCount }, (_, i) => (userAnswerFill[i] ?? '').trim()).some(
        (val) => val.length > 0
      );
    }
    return userAnswerRewrite.trim().length > 0;
  })();

  const handleCheckAnswer = useCallback(async () => {
    if (!selectedTopic) return;
    const currentQ = selectedTopic.questions[currentQuestionIndex];
    if (!currentQ) return;

    let answerPayload: string | string[] = '';
    if (currentQ.type === 'mcq') {
      if (!userAnswerMCQ) return;
      answerPayload = userAnswerMCQ;
    } else if (currentQ.type === 'fill_blank') {
      const blanksCount = currentQ.blanks?.length ?? 0;
      const values = Array.from({ length: blanksCount }, (_, i) => userAnswerFill[i] ?? '');
      if (!values.some((v) => v.trim().length > 0)) return;
      answerPayload = values;
    } else {
      if (!userAnswerRewrite.trim()) return;
      answerPayload = userAnswerRewrite;
    }

    const result = gradeQuestion(currentQ, answerPayload);
    setLastResult(result);
    setIsSubmitted(true);

    // Clear submitted question's draft while keeping current lastIndex persisted
    setSessionDrafts((prev) => {
      const nextDrafts = { ...prev };
      delete nextDrafts[currentQ.id];
      persistSessionProgress(selectedTopic.topicId, currentQuestionIndex, nextDrafts);
      return nextDrafts;
    });
    setMistakeSummaryText('');
    setMistakeSummaryError('');

    const existingAtt = attempts.find(
      (a) => a.topicId === selectedTopic.topicId && a.questionId === currentQ.id
    );
    const newAttempt: QuestionAttempt = {
      questionId: currentQ.id,
      topicId: selectedTopic.topicId,
      status: result.isCorrect ? 'correct' : 'wrong',
      userAnswer: answerPayload,
      wrongCount: (existingAtt?.wrongCount ?? 0) + (result.isCorrect ? 0 : 1),
      updatedAt: Date.now(),
    };

    await saveAttempt(newAttempt);
    setAttempts(await getAllAttempts());
  }, [
    selectedTopic,
    currentQuestionIndex,
    userAnswerMCQ,
    userAnswerFill,
    userAnswerRewrite,
    attempts,
    persistSessionProgress,
  ]);

  const handleAskAI = async (customExtraPrompt?: string) => {
    if (!selectedTopic) return;
    const currentQ = selectedTopic.questions[currentQuestionIndex];
    if (!currentQ) return;

    setAiLoading(true);
    setShowAiPanel(true);

    try {
      const uAns =
        currentQ.type === 'mcq'
          ? userAnswerMCQ
          : currentQ.type === 'fill_blank'
          ? userAnswerFill
          : userAnswerRewrite;

      const followUp = customExtraPrompt?.trim() || undefined;
      const resp = await diagnoseGrammar({
        question: currentQ,
        userAnswer: uAns,
        followUpMessage: followUp,
        chatHistory: aiChatHistory,
      });

      const nextHistory: ChatHistoryMessage[] = [
        ...aiChatHistory,
        ...(followUp ? [{ role: 'user' as const, content: followUp }] : []),
        { role: 'assistant' as const, content: resp },
      ];
      setAiChatHistory(nextHistory);
      setAiResponse(resp);
      if (followUp) setAiPrompt('');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể lấy phản hồi từ AI.';
      setAiResponse(`Lỗi: ${message}`);
    } finally {
      setAiLoading(false);
    }
  };

  const handlePrevQuestion = useCallback(() => {
    if (!selectedTopic) return;
    if (showCompletionSummary) {
      setShowCompletionSummary(false);
      return;
    }
    if (practiceFilter !== 'all') {
      if (filteredPosition > 0) {
        goToQuestion(filteredQuestionIndices[filteredPosition - 1]);
      }
      return;
    }
    if (currentQuestionIndex > 0) {
      goToQuestion(currentQuestionIndex - 1);
    }
  }, [
    selectedTopic,
    showCompletionSummary,
    practiceFilter,
    filteredPosition,
    filteredQuestionIndices,
    currentQuestionIndex,
    goToQuestion,
  ]);

  const handleNextQuestion = useCallback(() => {
    if (!selectedTopic) return;
    if (practiceFilter !== 'all') {
      if (filteredPosition >= 0 && filteredPosition < filteredQuestionIndices.length - 1) {
        goToQuestion(filteredQuestionIndices[filteredPosition + 1]);
      } else {
        setShowCompletionSummary(true);
      }
      return;
    }
    if (currentQuestionIndex < selectedTopic.questions.length - 1) {
      goToQuestion(currentQuestionIndex + 1);
    } else {
      setShowCompletionSummary(true);
    }
  }, [
    selectedTopic,
    practiceFilter,
    filteredPosition,
    filteredQuestionIndices,
    currentQuestionIndex,
    goToQuestion,
  ]);

  const canGoPrev =
    showCompletionSummary ||
    (practiceFilter !== 'all' ? filteredPosition > 0 : currentQuestionIndex > 0);

  const hasNextInFilter =
    practiceFilter !== 'all'
      ? filteredPosition >= 0 && filteredPosition < filteredQuestionIndices.length - 1
      : Boolean(selectedTopic && currentQuestionIndex < selectedTopic.questions.length - 1);

  const isAnyModalOpen =
    activeToolModal !== null ||
    showTopicModal ||
    showCreateFolderModal ||
    showNavigatorModal ||
    showResetConfirmModal ||
    showResetWrongConfirmModal ||
    Boolean(renamingFolder) ||
    Boolean(deletingFolder) ||
    Boolean(movingTopic) ||
    Boolean(renamingTopic) ||
    Boolean(deletingTopic);

  // Keyboard shortcut: Enter to check answer or advance to next question
  useEffect(() => {
    if (
      activeTab !== 'practice' ||
      !selectedTopic ||
      isAnyModalOpen ||
      showCompletionSummary ||
      filteredQuestionIndices.length === 0
    ) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.isComposing) return;

      const target = event.target as HTMLElement | null;
      if (target?.dataset.aiInput === 'true') return;

      if (!isSubmitted) {
        if (target?.tagName === 'TEXTAREA' && event.shiftKey) {
          return;
        }
        if (canSubmitCurrent) {
          event.preventDefault();
          void handleCheckAnswer();
        }
      } else {
        if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') {
          return;
        }
        event.preventDefault();
        handleNextQuestion();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    selectedTopic,
    isAnyModalOpen,
    showCompletionSummary,
    filteredQuestionIndices.length,
    isSubmitted,
    canSubmitCurrent,
    handleCheckAnswer,
    handleNextQuestion,
  ]);

  const isRootHome = activeTab === 'dashboard' && !activeFolderMetric;

  const renderTranslationToggle = () => {
    if (!currentQuestion) return null;
    return (
      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          aria-expanded={showTranslation}
          onClick={handleToggleTranslation}
          className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] ${
            showTranslation
              ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]'
              : 'border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 hover:border-slate-300 text-slate-600'
          }`}
        >
          <Languages className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{showTranslation ? 'Dịch nghĩa ▴' : 'Dịch nghĩa ▾'}</span>
        </button>

        {showTranslation && (
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-4 py-3 text-sm text-slate-700 leading-relaxed">
            {translationLoading ? (
              <div className="flex items-center gap-2 text-xs text-slate-500" aria-busy="true">
                <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[#1E40AF] border-t-transparent animate-spin shrink-0" />
                <span>Đang dịch nghĩa câu hỏi...</span>
              </div>
            ) : translationError ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#B91C1C]">{translationError}</span>
                <button
                  type="button"
                  onClick={() => void fetchAndCacheTranslation(currentQuestion)}
                  className="text-xs font-semibold text-[#1E40AF] hover:underline"
                >
                  Thử lại
                </button>
              </div>
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed">{translationText}</p>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderInlineFillBlankPrompt = (question: GrammarQuestion) => {
    const sortedBlanks = [...(question.blanks ?? [])].sort((a, b) => a.index - b.index);
    const blankIndexToPos = new Map<number, number>();
    sortedBlanks.forEach((slot, pos) => {
      blankIndexToPos.set(slot.index, pos);
    });

    const parts = question.prompt.split(/(\{\{\d+\}\})/g);
    const matchedIndices = new Set<number>();

    const inlineNodes = parts.map((part, partIdx) => {
      const match = part.match(/^\{\{(\d+)\}\}$/);
      if (!match) {
        return <Fragment key={partIdx}>{part}</Fragment>;
      }

      const blankNum = Number(match[1]);
      const slotPos = blankIndexToPos.get(blankNum);
      if (slotPos === undefined) {
        return <Fragment key={partIdx}>{part}</Fragment>;
      }

      matchedIndices.add(blankNum);
      const isBlankCorrect = isSubmitted ? Boolean(lastResult?.blankResults?.[slotPos]) : null;
      const val = userAnswerFill[slotPos] ?? '';

      return (
        <span
          key={`blank-${blankNum}-${partIdx}`}
          className="inline-flex items-center align-middle mx-1.5 my-1"
        >
          <span
            className={`inline-flex items-center rounded-lg border overflow-hidden transition-colors duration-150 ${
              isBlankCorrect === true
                ? 'border-[#047857] bg-[#ECFDF5]'
                : isBlankCorrect === false
                ? 'border-[#B91C1C] bg-[#FEF2F2]'
                : 'border-slate-300 bg-white focus-within:border-[#1E40AF] focus-within:ring-2 focus-within:ring-[#1E40AF]/20'
            }`}
          >
            <span
              className={`font-mono text-xs font-semibold px-2.5 min-h-[44px] inline-flex items-center select-none border-r ${
                isBlankCorrect === true
                  ? 'bg-[#047857] text-white border-[#047857]'
                  : isBlankCorrect === false
                  ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {blankNum}
            </span>
            <input
              type="text"
              aria-label={`Ô trống ${blankNum}`}
              placeholder="..."
              disabled={isSubmitted}
              readOnly={isSubmitted}
              value={val}
              onChange={(e) => {
                if (isSubmitted) return;
                const next = [...userAnswerFill];
                next[slotPos] = e.target.value;
                setUserAnswerFill(next);
                updateDraftForCurrentQuestion(next);
              }}
              style={{ width: `${Math.max(11, val.length + 3)}ch` }}
              className={`font-english text-base font-medium min-h-[44px] max-w-[260px] px-3 bg-transparent focus:outline-none ${
                isBlankCorrect === true
                  ? 'text-[#047857]'
                  : isBlankCorrect === false
                  ? 'text-[#B91C1C]'
                  : 'text-slate-900 placeholder:text-slate-400'
              }`}
            />
            {isBlankCorrect === true && (
              <span className="pr-2.5 text-[#047857]" aria-label="Đúng">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            )}
            {isBlankCorrect === false && (
              <span className="pr-2.5 text-[#B91C1C]" aria-label="Sai">
                <XCircle className="w-4 h-4" />
              </span>
            )}
          </span>
        </span>
      );
    });

    const unreferencedBlanks = sortedBlanks.filter((b) => !matchedIndices.has(b.index));

    return (
      <div className="space-y-4">
        <div className="font-english text-lg sm:text-[19px] leading-[2.4] text-slate-900">
          {inlineNodes}
        </div>

        {renderTranslationToggle()}

        {unreferencedBlanks.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {unreferencedBlanks.map((b) => {
              const slotPos = blankIndexToPos.get(b.index) ?? 0;
              const isBlankCorrect = isSubmitted ? Boolean(lastResult?.blankResults?.[slotPos]) : null;
              return (
                <div
                  key={b.index}
                  className={`flex items-center rounded-lg border overflow-hidden ${
                    isBlankCorrect === true
                      ? 'border-[#047857] bg-[#ECFDF5]'
                      : isBlankCorrect === false
                      ? 'border-[#B91C1C] bg-[#FEF2F2]'
                      : 'border-slate-300 bg-white focus-within:border-[#1E40AF] focus-within:ring-2 focus-within:ring-[#1E40AF]/20'
                  }`}
                >
                  <span className="font-mono text-xs font-semibold px-3 min-h-[44px] inline-flex items-center bg-slate-100 text-slate-700 border-r border-slate-200">
                    {b.index}
                  </span>
                  <input
                    type="text"
                    aria-label={`Ô trống ${b.index}`}
                    placeholder={`Nhập đáp án ô ${b.index}...`}
                    disabled={isSubmitted}
                    readOnly={isSubmitted}
                    value={userAnswerFill[slotPos] ?? ''}
                    onChange={(e) => {
                      if (isSubmitted) return;
                      const next = [...userAnswerFill];
                      next[slotPos] = e.target.value;
                      setUserAnswerFill(next);
                      updateDraftForCurrentQuestion(next);
                    }}
                    className="flex-1 min-h-[44px] px-3 font-english text-base bg-transparent focus:outline-none text-slate-900"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col font-sans">
      {/* Top Bar: Clean 2-Zone Header (Brand Left · Floating Tools Menu ≡ Right) */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          {/* Left Zone: Compact App Name */}
          <div className="flex items-center justify-start min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedFolder(null);
                setActiveTab('dashboard');
                setToolsMenuOpen(false);
              }}
              className="text-sm sm:text-base font-bold tracking-tight text-slate-900 hover:text-[#1E40AF] transition-colors duration-150 whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] rounded-md"
            >
              GrammarMaster
            </button>
          </div>

          {/* Right Zone: Floating Tools Menu Trigger (≡) */}
          <div className="relative flex items-center justify-end">
            <button
              type="button"
              aria-label={toolsMenuOpen ? 'Đóng menu công cụ' : 'Mở menu công cụ'}
              aria-haspopup="menu"
              aria-expanded={toolsMenuOpen}
              onClick={() => setToolsMenuOpen((prev) => !prev)}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] ${
                toolsMenuOpen
                  ? 'bg-[#EFF6FF] text-[#1E40AF]'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {toolsMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Floating Tools Menu with Subtle Blurred Backdrop */}
      {toolsMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/25 backdrop-blur-[2px] animate-backdrop-in"
          onClick={() => setToolsMenuOpen(false)}
        >
          <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-16 sm:pt-[70px] flex justify-end">
            <div
              role="menu"
              aria-label="Công cụ ứng dụng"
              onClick={(e) => e.stopPropagation()}
              className="w-72 rounded-2xl bg-white border border-[#E2E8F0] shadow-2xl p-2 space-y-1 animate-modal-in"
            >
              <div className="px-3 py-1.5 text-xs font-semibold text-slate-400">
                Công cụ &amp; Thiết lập
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSettingsSavedMessage('');
                  setToolsMenuOpen(false);
                  setActiveToolModal('settings');
                }}
                className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-slate-800 hover:bg-[#EFF6FF] hover:text-[#1E40AF] flex items-center gap-3 transition-colors duration-150"
              >
                <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0">
                  <Settings className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-sm leading-tight">Cài đặt AI</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">API Key &amp; Model</p>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setBackupMessage('');
                  setBackupTopicMessage('');
                  setToolsMenuOpen(false);
                  setActiveToolModal('backup');
                }}
                className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-slate-800 hover:bg-[#EFF6FF] hover:text-[#1E40AF] flex items-center gap-3 transition-colors duration-150"
              >
                <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0">
                  <Download className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-sm leading-tight">Sao lưu &amp; Phục hồi</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">Xuất / Nhập JSON &amp; Nạp bộ đề</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        className={`flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 ${
          isRootHome ? 'py-6 sm:py-8' : 'py-4 sm:py-6'
        }`}
      >
        {activeTab === 'dashboard' && (
          <div className="space-y-5">
            {/* Compact Top Intro + Overview Strip: ONLY visible on root Home (Folder List) */}
            {!activeFolderMetric && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 text-balance">
                    Luyện Ngữ Pháp Tiếng Anh — Mai Lan Hương
                  </h1>
                  {persistStatus === true && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857] shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Đã bật lưu trữ bền vững offline</span>
                    </div>
                  )}
                </div>

                {/* Compact 2-Column Overview Bar */}
                <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-2">
                  <div className="flex items-baseline justify-between gap-2 border-b lg:border-b-0 border-slate-100 pb-1.5 lg:pb-0 lg:border-r lg:pr-5">
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Tổng câu</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900">
                      {totalQuestionsAll}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 border-b lg:border-b-0 border-slate-100 pb-1.5 lg:pb-0 lg:border-r lg:pr-5">
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Đã đúng</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#047857]">
                      {totalCorrectAll}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 pt-0.5 lg:pt-0 lg:border-r lg:pr-5">
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Cần ôn</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#B91C1C]">
                      {totalWrongAll}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 pt-0.5 lg:pt-0">
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Tiến độ</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#1E40AF]">
                      {totalQuestionsAll > 0 ? Math.round((totalAnsweredAll / totalQuestionsAll) * 100) : 0}%
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Folder & Topic List Section */}
            {!activeFolderMetric ? (
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Danh sách thư mục chuyên đề
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ưu tiên thư mục cần ôn lên trên · Chạm vào thư mục để mở các bài tập con
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTopicJsonInput('');
                        setTopicFolderInput('');
                        setTopicImportMessage('');
                        setShowTopicModal(true);
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.98] shadow-sm min-h-[44px]"
                    >
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>+ Nạp chuyên đề JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreateFolderInput('');
                        setCreateFolderError('');
                        setShowCreateFolderModal(true);
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.98] min-h-[44px]"
                    >
                      <FolderPlus className="w-4 h-4 shrink-0 text-[#1E40AF]" />
                      <span>+ Tạo thư mục</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {folderMetrics.map((folder) => {
                    const isEmptyFolder = folder.topicCount === 0;
                    const correctPct =
                      folder.totalQuestions > 0 ? (folder.correctCount / folder.totalQuestions) * 100 : 0;
                    const wrongPct =
                      folder.totalQuestions > 0 ? (folder.wrongCount / folder.totalQuestions) * 100 : 0;
                    const folderKey = `${folder.isUncategorized ? 'uncat' : 'named'}::${folder.folderTitle}`;

                    const leftBorderClass = isEmptyFolder
                      ? 'border-l-[#94A3B8]'
                      : folder.reviewPriorityPercent > 30
                      ? 'border-l-[#B91C1C]'
                      : folder.reviewPriorityPercent >= 10
                      ? 'border-l-[#D97706]'
                      : 'border-l-[#047857]';

                    const priorityTextClass = isEmptyFolder
                      ? 'text-slate-500'
                      : folder.reviewPriorityPercent > 30
                      ? 'text-[#B91C1C]'
                      : folder.reviewPriorityPercent >= 10
                      ? 'text-[#D97706]'
                      : 'text-[#047857]';

                    const previewTopics = folder.topics.slice(0, 3);
                    const remainingCount = Math.max(0, folder.topics.length - 3);

                    return (
                      <div
                        key={folderKey}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          setSelectedFolder({
                            folderTitle: folder.folderTitle,
                            isUncategorized: folder.isUncategorized,
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedFolder({
                              folderTitle: folder.folderTitle,
                              isUncategorized: folder.isUncategorized,
                            });
                          }
                        }}
                        className={`text-left bg-white border border-[#E2E8F0] border-l-4 ${leftBorderClass} hover:border-slate-300 hover:shadow-sm rounded-xl p-5 transition-all duration-150 flex flex-col justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2`}
                      >
                        <div className="w-full space-y-3 mb-4">
                          {/* Top Row: Folder Icon + Priority Meta + Edit/Delete Actions */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 pt-0.5">
                              <span
                                className={`w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 border ${
                                  folder.isUncategorized || isEmptyFolder
                                    ? 'bg-slate-50 border-[#E2E8F0] text-slate-500'
                                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
                                }`}
                              >
                                <Folder className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <p className={`font-mono tabular-nums text-xs font-semibold ${priorityTextClass}`}>
                                  {isEmptyFolder ? 'Thư mục trống' : `Cần ôn ${folder.reviewPriorityPercent}%`}
                                </p>
                                <p className="text-xs font-mono tabular-nums text-slate-500">
                                  {folder.topicCount} bài · {folder.totalQuestions} câu
                                </p>
                              </div>
                            </div>

                            {!folder.isUncategorized && (
                              <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
                                <button
                                  type="button"
                                  title="Đổi tên thư mục"
                                  aria-label={`Đổi tên thư mục ${folder.folderTitle}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRenamingFolder(folder.folderTitle);
                                    setRenameFolderInput(folder.folderTitle);
                                    setRenameFolderError('');
                                  }}
                                  className="min-w-[40px] min-h-[40px] w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#1E40AF] hover:bg-[#EFF6FF] transition-colors"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  title="Xóa thư mục"
                                  aria-label={`Xóa thư mục ${folder.folderTitle}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeletingFolder(folder.folderTitle);
                                  }}
                                  className="min-w-[40px] min-h-[40px] w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Folder Title */}
                          <h3 className="text-base font-bold text-slate-900 group-hover:text-[#1E40AF] transition-colors leading-snug">
                            {folder.folderTitle}
                          </h3>

                          {/* Sub-topic Preview List (max 3) */}
                          <div className="space-y-1 pt-0.5">
                            {isEmptyFolder ? (
                              <p className="text-xs italic text-slate-400 leading-relaxed">
                                Thư mục trống — bấm Nạp JSON hoặc chuyển bài vào đây
                              </p>
                            ) : (
                              <>
                                {previewTopics.map((t) => (
                                  <div
                                    key={t.topicId}
                                    className="flex items-center gap-1.5 text-xs text-slate-600"
                                  >
                                    <span className="text-slate-300 shrink-0" aria-hidden="true">•</span>
                                    <span className="truncate">{t.topicTitle}</span>
                                  </div>
                                ))}
                                {remainingCount > 0 && (
                                  <p className="text-xs font-medium text-slate-500 pl-3">
                                    +{remainingCount} bài khác
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="w-full space-y-2.5 pt-3 border-t border-[#E2E8F0]">
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600">
                            <span>
                              Đã làm {folder.answeredCount}/{folder.totalQuestions}
                            </span>
                            <span>
                              <span className="text-[#047857] font-semibold">{folder.correctCount} đúng</span>
                              <span className="mx-1.5 text-slate-300">/</span>
                              <span className="text-[#B91C1C] font-semibold">{folder.wrongCount} sai</span>
                            </span>
                          </div>

                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden flex">
                            <div
                              className="bg-[#047857] h-full transition-all duration-300"
                              style={{ width: `${correctPct}%` }}
                            />
                            <div
                              className="bg-[#B91C1C] h-full transition-all duration-300"
                              style={{ width: `${wrongPct}%` }}
                            />
                          </div>

                          <div className="pt-0.5 flex items-center justify-between text-sm font-semibold text-[#1E40AF]">
                            <span>Mở thư mục</span>
                            <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-1" />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : (
              <section className="space-y-5">
                {/* Inside Folder Header */}
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(null)}
                      className="self-start min-h-[44px] -ml-2 px-2.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-[#1E40AF] transition-colors duration-150 active:scale-[0.98] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Quay lại danh sách thư mục</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {!activeFolderMetric.isUncategorized && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolder(activeFolderMetric.folderTitle);
                              setRenameFolderInput(activeFolderMetric.folderTitle);
                              setRenameFolderError('');
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Đổi tên</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingFolder(activeFolderMetric.folderTitle)}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa thư mục</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTopicJsonInput('');
                          setTopicFolderInput(
                            activeFolderMetric.isUncategorized ? '' : activeFolderMetric.folderTitle
                          );
                          setTopicImportMessage('');
                          setShowTopicModal(true);
                        }}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold transition-all duration-150 active:scale-[0.98] min-h-[40px]"
                      >
                        <Upload className="w-4 h-4" />
                        <span>+ Nạp chuyên đề JSON</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 border-t border-[#E2E8F0]">
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 border ${
                          activeFolderMetric.isUncategorized
                            ? 'bg-slate-50 border-[#E2E8F0] text-slate-600'
                            : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
                        }`}
                      >
                        <FolderOpen className="w-5 h-5" />
                      </span>
                      <div>
                        <h2 className="text-xl font-bold text-slate-900 leading-snug">
                          {activeFolderMetric.folderTitle}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-500 mt-1">
                          <span>{activeFolderMetric.topicCount} bộ đề</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeFolderMetric.totalQuestions} câu hỏi</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              activeFolderMetric.reviewPriorityPercent > 30
                                ? 'text-[#B91C1C]'
                                : activeFolderMetric.reviewPriorityPercent >= 10
                                ? 'text-[#D97706]'
                                : 'text-[#047857]'
                            }`}
                          >
                            Cần ôn {activeFolderMetric.reviewPriorityPercent}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Child TopicPack Grid or Empty State */}
                {activeFolderMetric.topics.length === 0 ? (
                  <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-slate-600">
                      Thư mục này chưa có bài tập nào.
                    </p>
                    <p className="text-xs text-slate-500">
                      Bấm nút nạp chuyên đề JSON hoặc chuyển bài tập từ thư mục khác vào đây.
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTopicJsonInput('');
                          setTopicFolderInput(
                            activeFolderMetric.isUncategorized ? '' : activeFolderMetric.folderTitle
                          );
                          setTopicImportMessage('');
                          setShowTopicModal(true);
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold min-h-[44px]"
                      >
                        <Upload className="w-4 h-4" />
                        <span>+ Nạp chuyên đề JSON vào đây</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {activeFolderMetric.topics.map((metric) => {
                      const topic = topics.find((t) => t.topicId === metric.topicId);
                      if (!topic) return null;
                      const correctPct =
                        metric.totalQuestions > 0 ? (metric.correctCount / metric.totalQuestions) * 100 : 0;
                      const wrongPct =
                        metric.totalQuestions > 0 ? (metric.wrongCount / metric.totalQuestions) * 100 : 0;

                      return (
                        <div
                          key={topic.topicId}
                          role="button"
                          tabIndex={0}
                          onClick={() => startTopicPractice(topic)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              startTopicPractice(topic);
                            }
                          }}
                          className="text-left bg-white border border-[#E2E8F0] hover:border-[#1E40AF] rounded-xl p-5 transition-all duration-150 flex flex-col justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2"
                        >
                          <div className="w-full">
                            {/* Top Row: Meta + 3 Action Buttons (Chuyển thư mục, Đổi tên, Xóa) */}
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                                <span
                                  className={`font-mono tabular-nums font-semibold whitespace-nowrap ${
                                    metric.reviewPriorityPercent > 30
                                      ? 'text-[#B91C1C]'
                                      : metric.reviewPriorityPercent >= 10
                                      ? 'text-[#D97706]'
                                      : 'text-[#047857]'
                                  }`}
                                >
                                  Cần ôn {metric.reviewPriorityPercent}%
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums whitespace-nowrap">
                                  {metric.totalQuestions} câu
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  title="Chuyển thư mục"
                                  aria-label={`Chuyển thư mục bài ${topic.topicTitle}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMovingTopic(topic);
                                    setMoveFolderInput(topic.folderTitle ?? '');
                                  }}
                                  className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#BFDBFE] hover:text-[#1E40AF] text-slate-600 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                                >
                                  <FolderInput className="w-3.5 h-3.5 shrink-0" />
                                  <span>Chuyển thư mục</span>
                                </button>
                                <button
                                  type="button"
                                  title="Đổi tên bài tập"
                                  aria-label={`Đổi tên bài ${topic.topicTitle}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRenamingTopic(topic);
                                    setRenameTopicInput(topic.topicTitle);
                                    setRenameTopicError('');
                                  }}
                                  className="min-w-[40px] min-h-[40px] w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-slate-500 hover:text-[#1E40AF] hover:bg-[#EFF6FF] hover:border-[#BFDBFE] transition-colors"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  title="Xóa bài tập"
                                  aria-label={`Xóa bài ${topic.topicTitle}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeletingTopic(topic);
                                  }}
                                  className="min-w-[40px] min-h-[40px] w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <h3 className="text-base font-bold text-slate-900 group-hover:text-[#1E40AF] transition-colors leading-snug mb-2">
                              {topic.topicTitle}
                            </h3>
                          </div>

                          <div className="w-full space-y-3 pt-4 border-t border-[#E2E8F0]">
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600">
                              <span>
                                Đã làm {metric.answeredCount}/{metric.totalQuestions}
                              </span>
                              <span>
                                <span className="text-[#047857] font-semibold">{metric.correctCount} đúng</span>
                                <span className="mx-1.5 text-slate-300">/</span>
                                <span className="text-[#B91C1C] font-semibold">{metric.wrongCount} sai</span>
                              </span>
                            </div>

                            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden flex">
                              <div
                                className="bg-[#047857] h-full transition-all duration-300"
                                style={{ width: `${correctPct}%` }}
                              />
                              <div
                                className="bg-[#B91C1C] h-full transition-all duration-300"
                                style={{ width: `${wrongPct}%` }}
                              />
                            </div>

                            <div className="pt-1 flex items-center justify-between text-sm font-semibold text-[#1E40AF]">
                              <span>Mở bài luyện tập</span>
                              <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-1" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {activeTab === 'practice' && selectedTopic && currentQuestion && (
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Practice Header Strip */}
            <div className="flex flex-col gap-3.5 pb-4 border-b border-[#E2E8F0]">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCompletionSummary(false);
                      setActiveTab('dashboard');
                    }}
                    className="min-h-[44px] -ml-2 px-2 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#1E40AF] transition-colors duration-150 active:scale-[0.98] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Danh sách chuyên đề</span>
                  </button>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                    {selectedTopic.topicTitle}
                  </h2>
                </div>

                {isAllQuestionsAnswered && !showCompletionSummary && (
                  <div className="shrink-0 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCompletionSummary(true)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1E40AF] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                    >
                      <ClipboardCheck className="w-4 h-4 shrink-0" />
                      <span>Xem tổng kết</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Topic-Isolated Filter Tabs & Reset Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div
                  role="tablist"
                  aria-label="Lọc câu hỏi trong bài này"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-[#E2E8F0] self-start max-w-full overflow-x-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={practiceFilter === 'all'}
                    onClick={() => handleChangePracticeFilter('all')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 font-mono tabular-nums ${
                      practiceFilter === 'all'
                        ? 'bg-white text-[#1E40AF] shadow-xs border border-[#E2E8F0]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tất cả ({practiceSummaryStats.totalQuestions})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={practiceFilter === 'wrong'}
                    onClick={() => handleChangePracticeFilter('wrong')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 font-mono tabular-nums ${
                      practiceFilter === 'wrong'
                        ? 'bg-white text-[#B91C1C] shadow-xs border border-[#FECACA]'
                        : practiceSummaryStats.wrongCount > 0
                        ? 'text-[#B91C1C] hover:bg-white/60'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Câu sai ({practiceSummaryStats.wrongCount})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={practiceFilter === 'bookmarked'}
                    onClick={() => handleChangePracticeFilter('bookmarked')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 font-mono tabular-nums ${
                      practiceFilter === 'bookmarked'
                        ? 'bg-white text-[#B45309] shadow-xs border border-[#FDE68A]'
                        : practiceSummaryStats.bookmarkedCount > 0
                        ? 'text-[#B45309] hover:bg-white/60'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Đã lưu ({practiceSummaryStats.bookmarkedCount})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {practiceSummaryStats.wrongCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowResetWrongConfirmModal(true)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Làm lại câu sai</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Làm lại tất cả các câu trong bài từ câu 1"
                    onClick={() => setShowResetConfirmModal(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#B91C1C] text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Làm lại tất cả</span>
                  </button>
                </div>
              </div>

              {/* Question Navigation Bar with Clickable Question Navigator Grid Trigger */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  Đã làm {practiceSummaryStats.answeredCount}/{selectedTopic.questions.length} câu
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="text-[#047857] font-semibold">{practiceSummaryStats.correctCount} đúng</span>
                  <span className="mx-1 text-slate-300">/</span>
                  <span className="text-[#B91C1C] font-semibold">{practiceSummaryStats.wrongCount} sai</span>
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Câu trước"
                    disabled={!canGoPrev || filteredQuestionIndices.length === 0}
                    onClick={handlePrevQuestion}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={showNavigatorModal}
                    aria-label="Mở danh sách chọn nhanh câu hỏi"
                    onClick={() => setShowNavigatorModal(true)}
                    className="min-h-[44px] px-3 sm:px-3.5 py-2 rounded-lg border border-[#E2E8F0] bg-white hover:border-[#1E40AF] hover:bg-[#EFF6FF] text-[#1E40AF] font-mono tabular-nums text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                  >
                    <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {practiceFilter !== 'all' && filteredQuestionIndices.length > 0 && filteredPosition >= 0
                        ? `Câu ${currentQuestionIndex + 1} (${filteredPosition + 1}/${filteredQuestionIndices.length})`
                        : `Câu ${currentQuestionIndex + 1} / ${selectedTopic.questions.length}`}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Câu tiếp theo"
                    disabled={!hasNextInFilter || showCompletionSummary || filteredQuestionIndices.length === 0}
                    onClick={handleNextQuestion}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {showCompletionSummary ? (
              <PracticeCompletionSummary
                topicTitle={selectedTopic.topicTitle}
                totalQuestions={practiceSummaryStats.totalQuestions}
                answeredCount={practiceSummaryStats.answeredCount}
                correctCount={practiceSummaryStats.correctCount}
                wrongCount={practiceSummaryStats.wrongCount}
                accuracyPercent={practiceSummaryStats.accuracyPercent}
                aiSummaryLoading={mistakeSummaryLoading}
                aiSummaryText={mistakeSummaryText}
                aiSummaryError={mistakeSummaryError}
                onRequestAiSummary={() => void handleSummarizeTopicMistakes()}
                onReviewWrongQuestions={handleStartTopicWrongReview}
                onRequestReset={() => setShowResetConfirmModal(true)}
                onBackToQuestions={() => setShowCompletionSummary(false)}
                onBackToDashboard={() => {
                  setShowCompletionSummary(false);
                  setActiveTab('dashboard');
                }}
              />
            ) : filteredQuestionIndices.length === 0 ? (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-slate-500 inline-flex items-center justify-center mx-auto">
                  {practiceFilter === 'wrong' ? (
                    <CheckCircle2 className="w-6 h-6 text-[#047857]" />
                  ) : (
                    <Star className="w-6 h-6 text-[#D97706]" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900">
                    {practiceFilter === 'wrong'
                      ? 'Chưa có câu sai nào trong bài này'
                      : 'Chưa có câu nào được lưu trong bài này'}
                  </h3>
                  <p className="text-sm text-slate-600">
                    {practiceFilter === 'wrong'
                      ? 'Tất cả các câu bạn đã làm trong bài hiện đều chính xác hoặc chưa có câu làm sai.'
                      : 'Bấm biểu tượng ngôi sao ở góc trên câu hỏi để lưu nhanh những câu cần chú ý.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleChangePracticeFilter('all')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98]"
                >
                  Xem tất cả câu hỏi
                </button>
              </div>
            ) : (
              <>
                {/* Thin Question Progress Bar */}
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1E40AF] transition-all duration-200"
                    style={{
                      width: `${
                        practiceFilter !== 'all' && filteredQuestionIndices.length > 0 && filteredPosition >= 0
                          ? ((filteredPosition + 1) / filteredQuestionIndices.length) * 100
                          : ((currentQuestionIndex + 1) / selectedTopic.questions.length) * 100
                      }%`,
                    }}
                  />
                </div>

                {/* Main Exercise Paper Card */}
                <article className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
                  {/* Top Card Row: Quiet Unboxed Metadata + Bookmark Star Toggle */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-2">
                      <span className="font-medium text-slate-700">{currentQuestion.section}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {currentQuestion.type === 'mcq'
                          ? 'Trắc nghiệm'
                          : currentQuestion.type === 'fill_blank'
                          ? 'Điền khuyết nhiều ô trống'
                          : 'Viết lại câu'}
                      </span>
                    </div>

                    <button
                      type="button"
                      aria-label={
                        bookmarkedSet.has(currentQuestion.id)
                          ? 'Bỏ lưu câu hỏi này'
                          : 'Lưu câu hỏi này để xem lại'
                      }
                      aria-pressed={bookmarkedSet.has(currentQuestion.id)}
                      title={
                        bookmarkedSet.has(currentQuestion.id)
                          ? 'Bỏ lưu câu hỏi này'
                          : 'Lưu câu hỏi này'
                      }
                      onClick={handleToggleCurrentBookmark}
                      className={`min-w-[44px] min-h-[44px] w-11 h-11 -mt-1 -mr-1 inline-flex items-center justify-center rounded-xl border transition-all duration-150 active:scale-95 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] ${
                        bookmarkedSet.has(currentQuestion.id)
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
                          : 'bg-white border-[#E2E8F0] text-slate-400 hover:text-[#D97706] hover:border-[#FDE68A] hover:bg-[#FFFBEB]/60'
                      }`}
                    >
                      <Star
                        className={`w-5 h-5 transition-transform duration-150 ${
                          bookmarkedSet.has(currentQuestion.id)
                            ? 'fill-[#F59E0B] text-[#D97706]'
                            : ''
                        }`}
                      />
                    </button>
                  </div>

              {/* Exercise Body by Type */}
              <div>
                {currentQuestion.type === 'fill_blank' ? (
                  renderInlineFillBlankPrompt(currentQuestion)
                ) : currentQuestion.type === 'mcq' ? (
                  <div className="space-y-5">
                    <div className="space-y-2.5">
                      <p className="font-english text-lg sm:text-[19px] font-medium text-slate-900 whitespace-pre-wrap leading-relaxed">
                        {currentQuestion.prompt}
                      </p>
                      {renderTranslationToggle()}
                    </div>

                    <div className="space-y-3" role="radiogroup" aria-label="Các phương án trả lời">
                      {(currentQuestion.options ?? []).map((opt) => {
                        const isSelected = userAnswerMCQ === opt.id;
                        const isCorrectOpt = opt.id === currentQuestion.correctOptionId;

                        let stateClasses =
                          'border-[#E2E8F0] bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50/70';

                        if (!isSubmitted && isSelected) {
                          stateClasses =
                            'border-[#1E40AF] bg-[#EFF6FF] text-[#1E3A8A] ring-1 ring-[#1E40AF]';
                        } else if (isSubmitted && isCorrectOpt) {
                          stateClasses = 'border-[#047857] bg-[#ECFDF5] text-[#065F46]';
                        } else if (isSubmitted && isSelected && !isCorrectOpt) {
                          stateClasses = 'border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]';
                        } else if (isSubmitted) {
                          stateClasses = 'border-[#E2E8F0] bg-slate-50/60 text-slate-500';
                        }

                        return (
                          <button
                            type="button"
                            key={opt.id}
                            role="radio"
                            aria-checked={isSelected}
                            disabled={isSubmitted}
                            onClick={() => {
                              if (isSubmitted) return;
                              setUserAnswerMCQ(opt.id);
                              updateDraftForCurrentQuestion(opt.id);
                            }}
                            className={`w-full min-h-[52px] text-left px-4 py-3.5 rounded-xl border transition-all duration-150 ${
                              !isSubmitted ? 'active:scale-[0.98] cursor-pointer' : 'cursor-default'
                            } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2 flex items-center justify-between gap-4 ${stateClasses}`}
                          >
                            <div className="flex items-center gap-3.5">
                              <span
                                className={`font-mono text-xs font-bold w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 border ${
                                  !isSubmitted && isSelected
                                    ? 'bg-[#1E40AF] text-white border-[#1E40AF]'
                                    : isSubmitted && isCorrectOpt
                                    ? 'bg-[#047857] text-white border-[#047857]'
                                    : isSubmitted && isSelected && !isCorrectOpt
                                    ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                                    : 'bg-slate-50 text-slate-700 border-[#E2E8F0]'
                                }`}
                              >
                                {opt.id}
                              </span>
                              <span className="font-english text-base font-medium leading-snug">
                                {opt.text}
                              </span>
                            </div>

                            {isSubmitted && isCorrectOpt && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] shrink-0">
                                <CheckCircle2 className="w-4 h-4" />
                                <span>Đúng</span>
                              </span>
                            )}
                            {isSubmitted && isSelected && !isCorrectOpt && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] shrink-0">
                                <XCircle className="w-4 h-4" />
                                <span>Bạn chọn</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <p className="font-english text-lg sm:text-[19px] font-medium text-slate-900 whitespace-pre-wrap leading-relaxed">
                        {currentQuestion.prompt}
                      </p>
                      {renderTranslationToggle()}
                    </div>
                    <div>
                      <label htmlFor="rewrite-answer" className="sr-only">
                        Câu viết lại của bạn
                      </label>
                      <textarea
                        id="rewrite-answer"
                        rows={3}
                        disabled={isSubmitted}
                        readOnly={isSubmitted}
                        placeholder="Nhập câu viết lại hoàn chỉnh (nhấn Enter để chấm bài, Shift+Enter để xuống dòng)..."
                        value={userAnswerRewrite}
                        onChange={(e) => {
                          if (isSubmitted) return;
                          const nextVal = e.target.value;
                          setUserAnswerRewrite(nextVal);
                          updateDraftForCurrentQuestion(nextVal);
                        }}
                        className={`w-full min-h-[112px] rounded-xl border p-4 font-english text-base leading-relaxed transition-colors duration-150 focus:outline-none focus:ring-2 ${
                          isSubmitted
                            ? lastResult?.isCorrect
                              ? 'border-[#047857] bg-[#ECFDF5] text-[#065F46]'
                              : 'border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]'
                            : 'border-slate-300 bg-[#F8FAFC] text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#1E40AF] focus:ring-[#1E40AF]/20'
                        }`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Action Bar Hint (Action moved to sticky bottom bar) */}
              {!isSubmitted ? (
                <div className="pt-4 border-t border-[#E2E8F0]">
                  <p className="text-xs text-slate-500 text-center sm:text-left">
                    Mẹo: Nhấn <kbd className="font-mono font-semibold text-slate-700 px-1.5 py-0.5 bg-slate-100 border border-[#E2E8F0] rounded">Enter</kbd> để kiểm tra nhanh
                  </p>
                </div>
              ) : (
                /* Post-Submission Feedback + 2 Separated Explanation Layers */
                <div className="space-y-6 pt-5 border-t border-[#E2E8F0]">
                  {/* Grading Verdict Banner */}
                  <div
                    role="status"
                    className={`p-4 rounded-xl border flex items-start gap-3 ${
                      lastResult?.isCorrect
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {lastResult?.isCorrect ? (
                      <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold">
                        {lastResult?.isCorrect
                          ? 'Chính xác'
                          : 'Chưa chính xác'}
                      </p>
                      <p className="text-xs opacity-90">
                        {lastResult?.isCorrect
                          ? 'Kết quả đã được ghi nhận vào lịch sử luyện tập của bạn.'
                          : 'Câu này đã được đưa vào danh sách Ôn tập câu sai. Xem chi tiết giải thích bên dưới.'}
                      </p>
                    </div>
                  </div>

                  {/* KHỐI 1: Giải thích theo giáo trình Mai Lan Hương (Tĩnh từ JSON) */}
                  <section className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                      <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[#1E40AF] shrink-0" />
                        <span>Giải thích theo giáo trình Mai Lan Hương</span>
                      </h3>
                      <span className="text-xs text-slate-500 font-mono">
                        Dữ liệu tĩnh · Offline
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 leading-relaxed">
                      {currentQuestion.explanation}
                    </p>

                    {currentQuestion.type === 'mcq' && currentQuestion.optionExplanations && (
                      <div className="space-y-2.5 pt-3 border-t border-[#E2E8F0]">
                        <p className="text-xs font-semibold text-slate-600">
                          Phân tích từng phương án
                        </p>
                        <div className="space-y-2">
                          {(currentQuestion.options ?? []).map((opt) => {
                            const isCorrectOpt = opt.id === currentQuestion.correctOptionId;
                            const isUserPick = opt.id === userAnswerMCQ;
                            return (
                              <div
                                key={opt.id}
                                className={`p-3.5 rounded-lg border text-sm leading-relaxed ${
                                  isCorrectOpt
                                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                    : isUserPick
                                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                                    : 'bg-white border-[#E2E8F0] text-slate-700'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-2 mb-1">
                                  {isCorrectOpt ? (
                                    <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" />
                                  ) : (
                                    <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                                  )}
                                  <span className="font-mono text-xs font-bold">
                                    {opt.id}.
                                  </span>
                                  <span className="font-english font-semibold">
                                    {opt.text}
                                  </span>
                                  <span className="text-xs font-semibold">
                                    — {isCorrectOpt ? 'Đáp án đúng' : isUserPick ? 'Sai (Bạn đã chọn)' : 'Phương án nhiễu'}
                                  </span>
                                </div>
                                <p className="text-xs sm:text-sm pl-6 opacity-95">
                                  {currentQuestion.optionExplanations?.[opt.id] ?? ''}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {currentQuestion.type === 'fill_blank' && (
                      <div className="space-y-2 pt-3 border-t border-[#E2E8F0]">
                        <p className="text-xs font-semibold text-slate-600">
                          Đáp án chấp nhận cho từng ô trống
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {[...(currentQuestion.blanks ?? [])]
                            .sort((a, b) => a.index - b.index)
                            .map((b, idx) => {
                              const ok = Boolean(lastResult?.blankResults?.[idx]);
                              return (
                                <div
                                  key={b.index}
                                  className={`p-3 rounded-lg border text-sm ${
                                    ok
                                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                      : 'bg-white border-[#E2E8F0] text-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-xs font-semibold mb-1">
                                    <span className="font-mono">Ô trống {b.index}</span>
                                    <span className={ok ? 'text-[#047857]' : 'text-[#B91C1C]'}>
                                      {ok ? 'Khớp' : 'Cần sửa'}
                                    </span>
                                  </div>
                                  <p className="font-english font-semibold text-slate-900">
                                    {b.acceptedAnswers.join('  /  ')}
                                  </p>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {currentQuestion.type === 'rewrite' && (
                      <div className="space-y-2 pt-3 border-t border-[#E2E8F0]">
                        <p className="text-xs font-semibold text-slate-600">
                          Các câu đáp án chuẩn
                        </p>
                        <ul className="space-y-1.5 bg-white border border-[#E2E8F0] rounded-lg p-3.5">
                          {(currentQuestion.acceptedAnswers ?? []).map((ans, i) => (
                            <li
                              key={i}
                              className="font-english text-sm font-medium text-[#047857] flex items-start gap-2"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{ans}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>

                  {/* KHỐI 2: Đánh giá lỗi sai bằng AI (3.1/3.5) — Tách biệt hoàn toàn khỏi Khối 1 */}
                  <section className="pt-2 space-y-4">
                    {!showAiPanel ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-white border border-dashed border-slate-300">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-slate-900">
                            Cần phân tích sâu hơn lỗi sai cá nhân?
                          </p>
                          <p className="text-xs text-slate-500">
                            Chỉ gọi Gemini API khi bạn bấm nút, giữ tiết kiệm hạn mức.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAskAI()}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border-2 border-[#1E40AF] text-[#1E40AF] hover:bg-[#EFF6FF] text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2 inline-flex items-center justify-center gap-2"
                        >
                          <MessageSquareText className="w-4 h-4" />
                          <span>Đánh giá lỗi sai bằng AI (3.1/3.5)</span>
                        </button>
                      </div>
                    ) : (
                      <div className="bg-white border border-[#CBD5E1] rounded-xl p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                          <h3 className="text-sm font-bold text-[#1E40AF] flex items-center gap-2">
                            <MessageSquareText className="w-4 h-4 shrink-0" />
                            <span>Đánh giá lỗi sai bằng AI (3.1/3.5)</span>
                          </h3>
                          <span className="text-xs font-mono text-slate-500">
                            {aiLoading ? 'Đang phản hồi...' : 'Hỏi đáp trực tiếp'}
                          </span>
                        </div>

                        {/* Chat Messages + Smooth Loading Skeleton */}
                        <div className="space-y-3">
                          {aiChatHistory.map((msg, idx) => (
                            <div
                              key={idx}
                              className={`rounded-xl p-4 text-sm leading-relaxed ${
                                msg.role === 'user'
                                  ? 'bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E3A8A] ml-6 whitespace-pre-wrap'
                                  : 'bg-[#F8FAFC] border border-[#E2E8F0] text-slate-800'
                              }`}
                            >
                              <p className="text-xs font-semibold mb-1.5 text-slate-500">
                                {msg.role === 'user' ? 'Câu hỏi của bạn' : 'Phân tích từ gia sư AI'}
                              </p>
                              {msg.role === 'user' ? (
                                <div>{msg.content}</div>
                              ) : (
                                <FormattedAiText content={msg.content} />
                              )}
                            </div>
                          ))}

                          {!aiLoading && aiChatHistory.length === 0 && aiResponse && (
                            <div
                              className={`rounded-xl p-4 text-sm leading-relaxed border ${
                                aiResponse.startsWith('Lỗi:')
                                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B] whitespace-pre-wrap'
                                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-slate-800'
                              }`}
                            >
                              {aiResponse.startsWith('Lỗi:') ? (
                                aiResponse
                              ) : (
                                <FormattedAiText content={aiResponse} />
                              )}
                            </div>
                          )}

                          {aiLoading && (
                            <div
                              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 space-y-3"
                              aria-busy="true"
                              aria-label="Đang tải phân tích từ AI"
                            >
                              <div className="h-3.5 w-36 bg-slate-200 rounded animate-pulse" />
                              <div className="space-y-2">
                                <div className="h-3 w-full bg-slate-200 rounded animate-pulse" />
                                <div className="h-3 w-11/12 bg-slate-200 rounded animate-pulse" />
                                <div className="h-3 w-4/5 bg-slate-200 rounded animate-pulse" />
                              </div>
                              <div className="pt-1 space-y-2">
                                <div className="h-3 w-5/6 bg-slate-200 rounded animate-pulse" />
                                <div className="h-3 w-2/3 bg-slate-200 rounded animate-pulse" />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Follow-up Question Input */}
                        <div className="flex items-center gap-2 pt-2">
                          <input
                            type="text"
                            data-ai-input="true"
                            placeholder="Đặt câu hỏi thêm về điểm ngữ pháp này..."
                            value={aiPrompt}
                            onChange={(e) => setAiPrompt(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.nativeEvent.isComposing && aiPrompt.trim() && !aiLoading) {
                                e.preventDefault();
                                void handleAskAI(aiPrompt);
                              }
                            }}
                            className="flex-1 min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                          />
                          <button
                            type="button"
                            aria-label="Gửi câu hỏi cho AI"
                            disabled={aiLoading || !aiPrompt.trim()}
                            onClick={() => void handleAskAI(aiPrompt)}
                            className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2 inline-flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <Send className="w-4 h-4" />
                            <span className="hidden sm:inline">Gửi</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Next Question Hint */}
                  <div className="pt-4 border-t border-[#E2E8F0]">
                    <p className="text-xs text-slate-500 text-center sm:text-left">
                      Nhấn <kbd className="font-mono font-semibold text-slate-700 px-1.5 py-0.5 bg-slate-100 border border-[#E2E8F0] rounded">Enter</kbd> để sang câu tiếp theo
                    </p>
                  </div>
                </div>
              )}
            </article>

            {/* Sticky Bottom Action Bar */}
            <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 shadow-lg py-3 px-4 sm:px-6 pb-[env(safe-area-inset-bottom)] rounded-xl">
              <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={!canGoPrev}
                  onClick={handlePrevQuestion}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold transition-all inline-flex items-center gap-1.5 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Câu trước</span>
                </button>

                <div className="text-xs text-slate-500 font-mono tabular-nums hidden md:block truncate">
                  {selectedTopic.topicTitle} ·{' '}
                  {practiceFilter !== 'all' && filteredQuestionIndices.length > 0 && filteredPosition >= 0
                    ? `Câu ${currentQuestionIndex + 1} (${filteredPosition + 1}/${filteredQuestionIndices.length})`
                    : `Câu ${currentQuestionIndex + 1}/${selectedTopic.questions.length}`}
                </div>

                {!isSubmitted ? (
                  <button
                    type="button"
                    disabled={!canSubmitCurrent}
                    onClick={() => void handleCheckAnswer()}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2 inline-flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Check className="w-4 h-4" />
                    <span>Kiểm tra đáp án</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleNextQuestion}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] focus-visible:ring-offset-2 inline-flex items-center justify-center gap-2 shadow-sm"
                  >
                    <span>
                      {hasNextInFilter ? 'Câu tiếp theo' : 'Xem tổng kết'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Floating Modal: Cài đặt AI (API Key & Model) */}
      {activeToolModal === 'settings' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-settings-title"
          onClick={() => setActiveToolModal(null)}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E2E8F0] rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-modal-in"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] shrink-0">
              <div>
                <h2 id="modal-settings-title" className="text-lg font-bold text-slate-900">
                  Cài đặt AI (API Key &amp; Model)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dùng cho tính năng Đánh giá lỗi sai bằng AI (3.1/3.5), kể cả khi chạy tĩnh.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng cài đặt AI"
                onClick={() => setActiveToolModal(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="gemini-api-key" className="block text-sm font-semibold text-slate-800">
                  Gemini API Key cá nhân
                </label>
                <input
                  id="gemini-api-key"
                  type="password"
                  placeholder="Nhập API Key (AIzaSy...)"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                />
                <p className="text-xs text-slate-500">
                  Key chỉ lưu cục bộ trong localStorage trên trình duyệt của bạn, không gửi đi bất kỳ đâu ngoài yêu cầu Gemini.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gemini-model-id" className="block text-sm font-semibold text-slate-800">
                  Tùy chỉnh Model ID (tùy chọn)
                </label>
                <input
                  id="gemini-model-id"
                  type="text"
                  placeholder="Mặc định: gemini-3.1-flash-lite-preview → gemini-3.5-flash-lite"
                  value={modelIdInput}
                  onChange={(e) => setModelIdInput(e.target.value)}
                  className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStoredApiKey(apiKeyInput);
                    setStoredModelId(modelIdInput);
                    setSettingsSavedMessage('Đã lưu cài đặt thành công.');
                  }}
                  className="flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98]"
                >
                  Lưu cài đặt
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearStoredApiKey();
                    clearStoredModelId();
                    setApiKeyInput('');
                    setModelIdInput('');
                    setSettingsSavedMessage('Đã xóa API Key và Model tùy chỉnh.');
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] text-sm font-semibold transition-all duration-150 active:scale-[0.98]"
                >
                  Xóa Key
                </button>
              </div>

              {settingsSavedMessage && (
                <p className="text-sm font-medium text-[#047857]">{settingsSavedMessage}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Modal: Sao lưu & Phục hồi */}
      {activeToolModal === 'backup' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-backup-title"
          onClick={() => setActiveToolModal(null)}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-modal-in"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] shrink-0">
              <div>
                <h2 id="modal-backup-title" className="text-lg font-bold text-slate-900">
                  Sao lưu &amp; Phục hồi dữ liệu
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Xuất/khôi phục toàn bộ chuyên đề, lịch sử điểm, câu đã lưu và tiến trình làm bài.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng sao lưu và phục hồi"
                onClick={() => setActiveToolModal(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-6">
              {/* Khối 1: Xuất tệp sao lưu */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">1. Xuất tệp sao lưu (.json)</h3>
                <p className="text-sm text-slate-600">
                  Bao gồm toàn bộ bộ đề đã nạp, lịch sử đúng/sai từng câu, câu đã lưu và tiến trình đang làm dở.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const payload = await exportFullBackup();
                    const json = JSON.stringify(payload, null, 2);
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `grammarmaster-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Tải xuống tệp Backup (.json)</span>
                </button>
              </div>

              <hr className="border-[#E2E8F0]" />

              {/* Khối 2: Khôi phục từ bản sao lưu */}
              <div className="space-y-3.5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">2. Khôi phục từ bản sao lưu</h3>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Chọn tệp JSON đã tải trước đó hoặc dán trực tiếp nội dung JSON vào ô bên dưới.
                  </p>
                </div>

                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      await importFullBackup(text);
                      setBackupMessage('Khôi phục dữ liệu thành công!');
                      await loadData();
                    } catch (err: unknown) {
                      const message = err instanceof Error ? err.message : 'Định dạng tệp không hợp lệ.';
                      setBackupMessage(`Khôi phục thất bại: ${message}`);
                    }
                  }}
                  className="block w-full text-sm text-slate-600 file:mr-4 file:min-h-[44px] file:py-2 file:px-4 file:rounded-xl file:border file:border-[#E2E8F0] file:text-sm file:font-semibold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100"
                />

                <textarea
                  rows={3}
                  placeholder="Hoặc dán nội dung JSON sao lưu vào đây..."
                  value={backupJsonInput}
                  onChange={(e) => setBackupJsonInput(e.target.value)}
                  className="w-full bg-[#F8FAFC] border border-slate-300 rounded-xl p-3.5 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                />

                <button
                  type="button"
                  onClick={async () => {
                    if (!backupJsonInput.trim()) return;
                    try {
                      await importFullBackup(backupJsonInput);
                      setBackupMessage('Khôi phục dữ liệu thành công!');
                      setBackupJsonInput('');
                      await loadData();
                    } catch (err: unknown) {
                      const message = err instanceof Error ? err.message : 'Định dạng JSON không hợp lệ.';
                      setBackupMessage(`Khôi phục thất bại: ${message}`);
                    }
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] inline-flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>Khôi phục từ JSON</span>
                </button>

                {backupMessage && (
                  <p
                    className={`text-sm font-medium ${
                      backupMessage.includes('thành công') ? 'text-[#047857]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {backupMessage}
                  </p>
                )}
              </div>

              <hr className="border-[#E2E8F0]" />

              {/* Khối 3: Nạp thêm chuyên đề mới (TopicPack) */}
              <div className="space-y-3.5">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900">3. Nạp thêm chuyên đề mới (TopicPack)</h3>
                  <p className="text-sm text-slate-600">
                    Thêm một chuyên đề mới (<code className="font-mono bg-slate-100 px-1 py-0.5 rounded">{'{ topicId, topicTitle, questions: [...] }'}</code>) vào IndexedDB mà không ghi đè dữ liệu cũ.
                  </p>
                </div>

                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      await importTopicPack(text);
                      setBackupTopicMessage('Nạp chuyên đề thành công!');
                      await loadData();
                    } catch (err: unknown) {
                      const message = err instanceof Error ? err.message : 'Tệp không hợp lệ.';
                      setBackupTopicMessage(`Nạp thất bại: ${message}`);
                    }
                  }}
                  className="block w-full text-sm text-slate-600 file:mr-4 file:min-h-[44px] file:py-2 file:px-4 file:rounded-xl file:border file:border-[#E2E8F0] file:text-sm file:font-semibold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100"
                />

                <textarea
                  rows={3}
                  placeholder="Hoặc dán nội dung JSON của TopicPack vào đây..."
                  value={backupTopicJsonInput}
                  onChange={(e) => setBackupTopicJsonInput(e.target.value)}
                  className="w-full bg-[#F8FAFC] border border-slate-300 rounded-xl p-3.5 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                />

                <button
                  type="button"
                  onClick={async () => {
                    if (!backupTopicJsonInput.trim()) return;
                    try {
                      await importTopicPack(backupTopicJsonInput);
                      setBackupTopicMessage('Nạp chuyên đề thành công!');
                      setBackupTopicJsonInput('');
                      await loadData();
                    } catch (err: unknown) {
                      const message = err instanceof Error ? err.message : 'Định dạng JSON không hợp lệ.';
                      setBackupTopicMessage(`Nạp thất bại: ${message}`);
                    }
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] inline-flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>Nạp chuyên đề</span>
                </button>

                {backupTopicMessage && (
                  <p
                    className={`text-sm font-medium ${
                      backupTopicMessage.includes('thành công') ? 'text-[#047857]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {backupTopicMessage}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nạp chuyên đề mới */}
      {showTopicModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Nạp chuyên đề mới (TopicPack)</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại nạp chuyên đề"
                onClick={() => setShowTopicModal(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Chọn tệp <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">.json</code> hoặc dán trực tiếp chuỗi JSON của một chuyên đề <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">{'{ topicId, topicTitle, questions: [...] }'}</code>. Chuyên đề mới sẽ được lưu nối tiếp mà không ghi đè các bộ đề cũ.
              </p>

              {/* Folder selector/input */}
              <div className="space-y-1.5">
                <label htmlFor="import-folder-input" className="block text-sm font-semibold text-slate-800">
                  Thư mục (Tùy chọn)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="import-folder-input"
                    type="text"
                    list="import-folder-datalist"
                    placeholder="Chọn hoặc gõ tên thư mục mới..."
                    value={topicFolderInput}
                    onChange={(e) => setTopicFolderInput(e.target.value)}
                    className="flex-1 min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                  />
                  <datalist id="import-folder-datalist">
                    {existingFolderNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  {existingFolderNames.length > 0 && (
                    <select
                      aria-label="Chọn nhanh thư mục có sẵn"
                      value={existingFolderNames.includes(topicFolderInput) ? topicFolderInput : ''}
                      onChange={(e) => setTopicFolderInput(e.target.value)}
                      className="min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-700 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20 sm:max-w-[200px]"
                    >
                      <option value="">-- Chọn sẵn --</option>
                      {existingFolderNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Nếu để trống, ứng dụng sẽ tự đọc <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">folderTitle</code> có sẵn trong file JSON hoặc đưa vào nhóm &quot;Chưa phân loại&quot;.
                </p>
              </div>

              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const text = await file.text();
                    await importTopicPack(text, topicFolderInput.trim() || undefined);
                    setTopicImportMessage('Nạp chuyên đề thành công!');
                    await loadData();
                    setTimeout(() => {
                      setShowTopicModal(false);
                    }, 1200);
                  } catch (err: unknown) {
                    const message = err instanceof Error ? err.message : 'Tệp JSON không hợp lệ.';
                    setTopicImportMessage(`Nạp thất bại: ${message}`);
                  }
                }}
                className="block w-full text-sm text-slate-600 file:mr-4 file:min-h-[44px] file:py-2 file:px-4 file:rounded-xl file:border file:border-[#E2E8F0] file:text-sm file:font-semibold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100"
              />

              <textarea
                rows={6}
                placeholder="Hoặc dán nội dung JSON chuyên đề vào đây..."
                value={topicJsonInput}
                onChange={(e) => setTopicJsonInput(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-300 rounded-xl p-3.5 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
              />

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTopicModal(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!topicJsonInput.trim()) return;
                    try {
                      await importTopicPack(topicJsonInput, topicFolderInput.trim() || undefined);
                      setTopicImportMessage('Nạp chuyên đề thành công!');
                      setTopicJsonInput('');
                      setTopicFolderInput('');
                      await loadData();
                      setTimeout(() => {
                        setShowTopicModal(false);
                      }, 1200);
                    } catch (err: unknown) {
                      const message = err instanceof Error ? err.message : 'Định dạng JSON không hợp lệ.';
                      setTopicImportMessage(`Nạp thất bại: ${message}`);
                    }
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all"
                >
                  Nạp chuyên đề
                </button>
              </div>

              {topicImportMessage && (
                <p
                  className={`text-sm font-medium ${
                    topicImportMessage.includes('thành công') ? 'text-[#047857]' : 'text-[#B91C1C]'
                  }`}
                >
                  {topicImportMessage}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Đổi tên thư mục */}
      {renamingFolder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Đổi tên thư mục</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại đổi tên"
                onClick={() => {
                  setRenamingFolder(null);
                  setRenameFolderError('');
                }}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label htmlFor="rename-folder-input" className="block text-sm font-semibold text-slate-800">
                Tên thư mục mới
              </label>
              <input
                id="rename-folder-input"
                type="text"
                autoFocus
                value={renameFolderInput}
                onChange={(e) => {
                  setRenameFolderInput(e.target.value);
                  setRenameFolderError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleRenameFolderSubmit();
                  }
                }}
                className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
              />
              {renameFolderError && (
                <p className="text-xs font-medium text-[#B91C1C]">{renameFolderError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRenamingFolder(null);
                  setRenameFolderError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleRenameFolderSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all"
              >
                Lưu tên mới
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận xóa thư mục */}
      {deletingFolder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Xác nhận xóa thư mục</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận xóa"
                onClick={() => setDeletingFolder(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-slate-800">
                Bạn có chắc muốn xóa thư mục{' '}
                <span className="font-bold text-slate-900">&quot;{deletingFolder}&quot;</span>?
              </p>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-700 leading-relaxed">
                Chỉ xóa vỏ thư mục, các bài tập và lịch sử điểm bên trong sẽ được chuyển về mục Chưa phân loại
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteFolder()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-all"
              >
                Xóa thư mục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Chuyển thư mục cho TopicPack */}
      {movingTopic && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Chuyển thư mục</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại chuyển thư mục"
                onClick={() => setMovingTopic(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="text-sm text-slate-600">
                Bộ đề: <span className="font-semibold text-slate-900">{movingTopic.topicTitle}</span>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="move-folder-input" className="block text-sm font-semibold text-slate-800">
                  Tên thư mục đích
                </label>
                <input
                  id="move-folder-input"
                  type="text"
                  autoFocus
                  list="move-folder-datalist"
                  placeholder="Chọn thư mục có sẵn hoặc gõ tên thư mục mới..."
                  value={moveFolderInput}
                  onChange={(e) => setMoveFolderInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void handleMoveTopicSubmit();
                    }
                  }}
                  className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
                />
                <datalist id="move-folder-datalist">
                  {existingFolderNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <p className="text-xs text-slate-500">
                  Để trống để chuyển bộ đề về nhóm &quot;Chưa phân loại&quot;.
                </p>
              </div>

              {/* Quick select list of existing folders */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600">Chọn nhanh:</p>
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => setMoveFolderInput('')}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      moveFolderInput.trim() === ''
                        ? 'bg-[#EFF6FF] border-[#1E40AF] text-[#1E40AF] font-semibold'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Chưa phân loại
                  </button>
                  {existingFolderNames.map((name) => (
                    <button
                      type="button"
                      key={name}
                      onClick={() => setMoveFolderInput(name)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        moveFolderInput.trim() === name
                          ? 'bg-[#EFF6FF] border-[#1E40AF] text-[#1E40AF] font-semibold'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setMovingTopic(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleMoveTopicSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all"
              >
                Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tạo thư mục mới */}
      {showCreateFolderModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Tạo thư mục mới</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại tạo thư mục"
                onClick={() => {
                  setShowCreateFolderModal(false);
                  setCreateFolderError('');
                }}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label htmlFor="create-folder-input" className="block text-sm font-semibold text-slate-800">
                Tên thư mục
              </label>
              <input
                id="create-folder-input"
                type="text"
                autoFocus
                placeholder="VD: Chuyên đề 1 — Thì của động từ"
                value={createFolderInput}
                onChange={(e) => {
                  setCreateFolderInput(e.target.value);
                  setCreateFolderError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleCreateFolderSubmit();
                  }
                }}
                className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
              />
              {createFolderError && (
                <p className="text-xs font-medium text-[#B91C1C]">{createFolderError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowCreateFolderModal(false);
                  setCreateFolderError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleCreateFolderSubmit}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all"
              >
                Tạo thư mục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Đổi tên bài tập con */}
      {renamingTopic && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Đổi tên bài tập</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại đổi tên bài tập"
                onClick={() => {
                  setRenamingTopic(null);
                  setRenameTopicError('');
                }}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label htmlFor="rename-topic-input" className="block text-sm font-semibold text-slate-800">
                Tên bài tập mới
              </label>
              <input
                id="rename-topic-input"
                type="text"
                autoFocus
                value={renameTopicInput}
                onChange={(e) => {
                  setRenameTopicInput(e.target.value);
                  setRenameTopicError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleRenameTopicSubmit();
                  }
                }}
                className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-300 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-[#1E40AF] focus:ring-2 focus:ring-[#1E40AF]/20"
              />
              {renameTopicError && (
                <p className="text-xs font-medium text-[#B91C1C]">{renameTopicError}</p>
              )}
              <p className="text-xs text-slate-500">
                Toàn bộ câu hỏi và lịch sử điểm của bài tập này sẽ được giữ nguyên.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRenamingTopic(null);
                  setRenameTopicError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleRenameTopicSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold transition-all"
              >
                Lưu tên mới
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận xóa bài tập con */}
      {deletingTopic && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-slate-900">Xác nhận xóa bài tập</h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận xóa bài tập"
                onClick={() => setDeletingTopic(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-slate-800">
                Bạn có chắc muốn xóa vĩnh viễn bài tập{' '}
                <span className="font-bold text-slate-900">&quot;{deletingTopic.topicTitle}&quot;</span>?
              </p>
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B] leading-relaxed">
                Hành động này sẽ xóa vĩnh viễn bộ đề gồm {deletingTopic.questions.length} câu hỏi cùng toàn bộ lịch sử điểm làm bài liên quan và không thể hoàn tác.
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingTopic(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteTopic()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-all"
              >
                Xóa vĩnh viễn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Danh sách câu hỏi (Question Navigator) */}
      {showNavigatorModal && selectedTopic && (
        <QuestionNavigatorModal
          topicTitle={selectedTopic.topicTitle}
          questions={selectedTopic.questions}
          currentIndex={currentQuestionIndex}
          getQuestionStatus={getPracticeQuestionStatus}
          bookmarkedSet={bookmarkedSet}
          onSelectQuestion={(idx) => {
            if (practiceFilter !== 'all' && !filteredQuestionIndices.includes(idx)) {
              setPracticeFilter('all');
            }
            goToQuestion(idx);
          }}
          onClose={() => setShowNavigatorModal(false)}
        />
      )}

      {/* Modal Xác nhận Làm lại tất cả bài tập */}
      {showResetConfirmModal && selectedTopic && (
        <ResetTopicModal
          topicTitle={selectedTopic.topicTitle}
          isResetting={isResettingTopic}
          onCancel={() => setShowResetConfirmModal(false)}
          onConfirm={() => void handleConfirmResetTopic()}
        />
      )}

      {/* Modal Xác nhận Làm lại câu sai trong bài */}
      {showResetWrongConfirmModal && selectedTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-wrong-modal-title"
          onClick={() => !isResettingWrong && setShowResetWrongConfirmModal(false)}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-modal-in"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <h2 id="reset-wrong-modal-title" className="text-lg font-bold text-slate-900">
                Làm lại câu sai
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận làm lại câu sai"
                disabled={isResettingWrong}
                onClick={() => setShowResetWrongConfirmModal(false)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-sm text-slate-800 leading-relaxed">
                Đặt lại <span className="font-bold text-[#B91C1C]">{practiceSummaryStats.wrongCount} câu làm sai</span> trong bài này để làm lại? Các câu bạn đã làm đúng sẽ được giữ nguyên.
              </p>
              <p className="text-xs text-slate-500">
                Bộ đề: <span className="font-semibold text-slate-700">{selectedTopic.topicTitle}</span>
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={isResettingWrong}
                onClick={() => setShowResetWrongConfirmModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-all active:scale-95 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isResettingWrong}
                onClick={() => void handleConfirmResetWrongAttempts()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isResettingWrong ? 'Đang đặt lại...' : 'Làm lại câu sai'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-[#E2E8F0] bg-white py-5 text-center text-xs text-slate-500 mt-12">
        <p>GrammarMaster MLH · Luyện Ngữ Pháp Tiếng Anh (Mai Lan Hương – Nguyễn Thanh Loan)</p>
      </footer>
    </div>
  );
}
