/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef, useMemo, Fragment } from 'react';
import {
  CheckCircle2, XCircle, Settings, Download, Upload,
  ShieldCheck, ArrowRight, RotateCcw, RefreshCw, Send, Check,
  Menu, X, MessageSquareText, ArrowLeft, ChevronDown,
  Folder, FolderOpen, FolderPlus, Pencil, Trash2, FolderInput,
  LayoutGrid, Star, ClipboardCheck, Languages, MoreVertical
} from 'lucide-react';
import type {
  AiMode,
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
  buildAiDiagnosisCacheKey,
  getCachedAiDiagnosis,
  saveCachedAiDiagnosis,
  getStoredAiMode,
  saveStoredAiMode,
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
  fetchSupportedGenerateModels,
  fetchSupportedModelsViaServer,
  resolveModelChain,
  summarizeMistakes,
  translateQuestionPrompt,
  type ChatHistoryMessage,
  type WrongMistakeItem,
} from './services/aiClient';
import FormattedAiText from './components/FormattedAiText';
import QuestionNavigatorModal from './components/QuestionNavigatorModal';
import ResetTopicModal from './components/ResetTopicModal';
import PracticeCompletionSummary from './components/PracticeCompletionSummary';

function formatStaticExplanation(raw: string): string[] {
  if (!raw) return [];
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(
      /([^\n\s])\s*(?=(?:Ô\s*\((?:[2-9]|[1-9]\d+)\)\s*:|Câu\s+(?:[2-9]|[1-9]\d+)(?:\s*:|\b)))/g,
      '$1\n'
    );
  return normalized
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

interface AiMessageMeta {
  modelUsed: string;
  latencyMs: number;
  mode: AiMode;
  fallbackUsed?: boolean;
  fromCache?: boolean;
}

interface AiPanelMessage extends ChatHistoryMessage {
  meta?: AiMessageMeta;
}

interface AiModeOptionMeta {
  id: AiMode;
  icon: string;
  name: string;
  pillLabel: string;
  description: string;
  compactDetail: string;
}

const AI_MODE_OPTIONS: readonly AiModeOptionMeta[] = [
  {
    id: 'fast',
    icon: '⚡',
    name: 'Nhanh',
    pillLabel: '⚡ Nhanh (3.1)',
    description: '3.1 / 3.5 Flash Lite · 1.000 lượt/ngày (Mặc định)',
    compactDetail: '3.1 / 3.5 Flash Lite · 1.000/ngày',
  },
  {
    id: 'advanced',
    icon: '✨',
    name: 'Nâng cao',
    pillLabel: '✨ Nâng cao (3.8)',
    description: '3.8 Flash · 20 lượt/ngày (Câu bẫy khó)',
    compactDetail: '3.8 Flash · 20/ngày',
  },
  {
    id: 'deep',
    icon: '🧠',
    name: 'Chuyên sâu',
    pillLabel: '🧠 Chuyên sâu (4H)',
    description: '4 Hydrogen · 20 lượt/ngày (Phân tích sâu)',
    compactDetail: '4 Hydrogen · 20/ngày',
  },
];

function getAiModeOption(mode: AiMode): AiModeOptionMeta {
  return AI_MODE_OPTIONS.find((opt) => opt.id === mode) ?? AI_MODE_OPTIONS[0];
}

function formatAiModelDisplay(
  modelUsed: string,
  mode: AiMode
): { icon: string; label: string; shortVersion: string } {
  const normalized = modelUsed.trim().toLowerCase();
  if (normalized.includes('3.1') && normalized.includes('lite')) {
    return { icon: '⚡', label: '3.1 Flash Lite', shortVersion: '3.1' };
  }
  if (normalized.includes('3.5') && normalized.includes('lite')) {
    return { icon: '⚡', label: '3.5 Flash Lite', shortVersion: '3.5' };
  }
  if (normalized.includes('2.5') && normalized.includes('lite')) {
    return { icon: '⚡', label: '2.5 Flash Lite', shortVersion: '2.5' };
  }
  if (normalized.includes('3.8')) {
    return { icon: '✨', label: '3.8 Flash', shortVersion: '3.8' };
  }
  if (normalized.includes('3.6')) {
    return { icon: '✨', label: '3.6 Flash', shortVersion: '3.6' };
  }
  if (normalized.includes('3-flash')) {
    return { icon: '✨', label: '3 Flash', shortVersion: '3' };
  }
  if (normalized.includes('hydrogen') || normalized.includes('4-h')) {
    return { icon: '🧠', label: '4 Hydrogen', shortVersion: '4H' };
  }
  const modeOpt = getAiModeOption(mode);
  const cleaned = modelUsed.replace(/^models\//i, '').trim() || modeOpt.name;
  return { icon: modeOpt.icon, label: cleaned, shortVersion: cleaned };
}

function formatAiMetaBadge(meta: AiMessageMeta): string {
  if (meta.fromCache) {
    return '⚡ Đã lưu đệm';
  }
  const { icon, label, shortVersion } = formatAiModelDisplay(meta.modelUsed, meta.mode);
  const seconds = (Math.max(100, meta.latencyMs) / 1000).toFixed(1);
  const fallbackSuffix = meta.fallbackUsed ? ` · Tự chuyển về ${shortVersion}` : '';
  return `${icon} ${label} · ${seconds}s${fallbackSuffix}`;
}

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
  const [aiMode, setAiMode] = useState<AiMode>(() => getStoredAiMode());
  const [aiModePopoverAnchor, setAiModePopoverAnchor] = useState<'header' | 'composer' | null>(null);
  const [lastAiAnalysisMode, setLastAiAnalysisMode] = useState<AiMode | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<string>('');
  const [aiError, setAiError] = useState<string>('');
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [aiChatHistory, setAiChatHistory] = useState<AiPanelMessage[]>([]);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const headerModeMenuRef = useRef<HTMLDivElement | null>(null);
  const composerModeMenuRef = useRef<HTMLDivElement | null>(null);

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
  const [showAdvancedModelConfig, setShowAdvancedModelConfig] = useState(false);
  const [persistStatus, setPersistStatus] = useState<boolean | null>(null);
  const [backupJsonInput, setBackupJsonInput] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const [settingsSavedMessage, setSettingsSavedMessage] = useState('');
  const [checkingModels, setCheckingModels] = useState(false);
  const [modelCheckError, setModelCheckError] = useState('');
  const [checkedModelsByMode, setCheckedModelsByMode] = useState<{
    totalAvailable: number;
    fast: string[];
    advanced: string[];
    deep: string[];
  } | null>(null);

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
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [topicMenuTarget, setTopicMenuTarget] = useState<TopicPack | null>(null);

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
        if (aiModePopoverAnchor) {
          setAiModePopoverAnchor(null);
        } else if (showResetWrongConfirmModal) {
          setShowResetWrongConfirmModal(false);
        } else if (showResetConfirmModal) {
          setShowResetConfirmModal(false);
        } else if (showNavigatorModal) {
          setShowNavigatorModal(false);
        } else if (activeToolModal) {
          setActiveToolModal(null);
        } else if (toolsMenuOpen) {
          setToolsMenuOpen(false);
        } else if (folderMenuOpen) {
          setFolderMenuOpen(false);
        } else if (topicMenuTarget) {
          setTopicMenuTarget(null);
        }
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [
    aiModePopoverAnchor,
    toolsMenuOpen,
    activeToolModal,
    showNavigatorModal,
    showResetConfirmModal,
    showResetWrongConfirmModal,
    folderMenuOpen,
    topicMenuTarget,
  ]);

  useEffect(() => {
    if (!aiModePopoverAnchor) return;
    const handlePointerDownOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const activeContainer =
        aiModePopoverAnchor === 'header'
          ? headerModeMenuRef.current
          : composerModeMenuRef.current;
      if (activeContainer && !activeContainer.contains(target)) {
        setAiModePopoverAnchor(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDownOutside);
    document.addEventListener('touchstart', handlePointerDownOutside);
    return () => {
      document.removeEventListener('mousedown', handlePointerDownOutside);
      document.removeEventListener('touchstart', handlePointerDownOutside);
    };
  }, [aiModePopoverAnchor]);

  useEffect(() => {
    if (activeToolModal === 'settings') {
      setShowAdvancedModelConfig(getStoredModelId().trim().length > 0);
      setModelCheckError('');
    }
  }, [activeToolModal]);

  const handleCheckAvailableModels = useCallback(async () => {
    const keyToCheck = apiKeyInput.trim() || getStoredApiKey().trim();
    setCheckingModels(true);
    setModelCheckError('');
    setCheckedModelsByMode(null);

    try {
      let availableModels: string[] = [];
      if (keyToCheck) {
        availableModels = await fetchSupportedGenerateModels(keyToCheck);
      } else {
        availableModels = await fetchSupportedModelsViaServer();
        if (availableModels.length === 0) {
          setModelCheckError('Vui lòng nhập Gemini API Key cá nhân để kiểm tra model khả dụng.');
          return;
        }
      }

      if (availableModels.length === 0) {
        setModelCheckError('Không tìm thấy model hỗ trợ generateContent cho API Key này.');
        return;
      }

      const availableSet = new Set(availableModels.map((m) => m.toLowerCase()));
      const filterReal = (chain: string[]) =>
        chain.filter((id) => availableSet.has(id.toLowerCase()));

      setCheckedModelsByMode({
        totalAvailable: availableModels.length,
        fast: filterReal(resolveModelChain('fast', availableModels)),
        advanced: filterReal(resolveModelChain('advanced', availableModels)),
        deep: filterReal(resolveModelChain('deep', availableModels)),
      });
    } catch (err: unknown) {
      const rawMessage = err instanceof Error ? err.message : String(err ?? '');
      const lower = rawMessage.toLowerCase();
      if (
        lower.includes('api_key_invalid') ||
        lower.includes('api key not valid') ||
        lower.includes('permission_denied') ||
        lower.includes('401') ||
        lower.includes('403')
      ) {
        setModelCheckError('API Key không hợp lệ hoặc không có quyền truy cập Gemini API.');
      } else if (lower.includes('list_models_timeout') || lower.includes('timeout')) {
        setModelCheckError('Hết thời gian kiểm tra (8s). Vui lòng kiểm tra mạng và thử lại.');
      } else {
        setModelCheckError(rawMessage || 'Không thể kiểm tra danh sách model lúc này.');
      }
    } finally {
      setCheckingModels(false);
    }
  }, [apiKeyInput]);

  const handleSelectAiMode = useCallback((nextMode: AiMode) => {
    setAiMode(nextMode);
    saveStoredAiMode(nextMode);
    setAiModePopoverAnchor(null);
  }, []);

  const currentAiModeOption = getAiModeOption(aiMode);

  const renderAiModePopover = (anchor: 'header' | 'composer') => (
    <div
      role="listbox"
      aria-label="Chọn chế độ gia sư AI"
      className={`absolute ${
        anchor === 'header' ? 'right-0 top-full mt-2' : 'left-0 bottom-full mb-2'
      } w-72 sm:w-80 max-w-[calc(100vw-3rem)] z-[900] bg-es-surface border border-es-border-hairline rounded-2xl shadow-es-float p-1.5 space-y-0.5 animate-modal-in`}
    >
      {AI_MODE_OPTIONS.map((opt) => {
        const isSelected = aiMode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => handleSelectAiMode(opt.id)}
            className={`w-full min-h-[44px] text-left px-3 py-2.5 rounded-xl flex items-start justify-between gap-2.5 es-pressable ${
              isSelected
                ? 'bg-es-pastel-lavender/75 text-es-ink'
                : 'hover:bg-es-surface-inset text-es-ink'
            }`}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-es-ink leading-snug">
                {opt.icon} {opt.name}
              </p>
              <p className="text-xs text-es-ink-muted leading-snug mt-0.5 font-mono tabular-nums">
                {opt.description}
              </p>
            </div>
            {isSelected && (
              <Check className="w-4 h-4 text-es-pastel-lavender-fg shrink-0 mt-0.5" />
            )}
          </button>
        );
      })}
    </div>
  );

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
    setAiError('');
    setAiChatHistory([]);
    setLastAiAnalysisMode(null);
    setAiModePopoverAnchor(null);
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
        mode: aiMode,
      });
      setMistakeSummaryText(summary);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể lấy nhận xét tổng kết từ AI.';
      setMistakeSummaryError(message);
    } finally {
      setMistakeSummaryLoading(false);
    }
  }, [selectedTopic, practiceSummaryStats.wrongEntries, aiMode]);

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

  const handleAskAI = async (
    customExtraPrompt?: string,
    options?: { modeOverride?: AiMode; reanalyze?: boolean }
  ) => {
    if (!selectedTopic) return;
    const currentQ = selectedTopic.questions[currentQuestionIndex];
    if (!currentQ) return;

    const effectiveMode = options?.modeOverride ?? aiMode;
    const followUp = customExtraPrompt?.trim() || undefined;
    const isReanalyze = Boolean(options?.reanalyze);
    const uAns =
      currentQ.type === 'mcq'
        ? userAnswerMCQ
        : currentQ.type === 'fill_blank'
        ? userAnswerFill
        : userAnswerRewrite;

    setAiModePopoverAnchor(null);
    setAiError('');
    setShowAiPanel(true);

    const cacheKey = !followUp
      ? buildAiDiagnosisCacheKey(currentQ.id, uAns, effectiveMode)
      : null;

    if (cacheKey) {
      const cached = getCachedAiDiagnosis(cacheKey);
      if (cached) {
        const cachedMeta: AiMessageMeta = {
          modelUsed: cached.modelUsed,
          latencyMs: 0,
          mode: cached.mode,
          fallbackUsed: cached.fallbackUsed,
          fromCache: true,
        };
        setAiLoading(false);
        setAiChatHistory([{ role: 'assistant', content: cached.text, meta: cachedMeta }]);
        setAiResponse(cached.text);
        setLastAiAnalysisMode(effectiveMode);
        return;
      }
    }

    const baseHistory = isReanalyze ? [] : aiChatHistory;
    if (isReanalyze) {
      setAiChatHistory([]);
      setAiResponse('');
    }
    setAiLoading(true);

    try {
      const result = await diagnoseGrammar({
        question: currentQ,
        userAnswer: uAns,
        followUpMessage: followUp,
        chatHistory: baseHistory.map(({ role, content }) => ({ role, content })),
        mode: effectiveMode,
        includeMeta: true,
      });

      if (cacheKey && result.text.trim().length > 0) {
        saveCachedAiDiagnosis(cacheKey, {
          text: result.text,
          modelUsed: result.modelUsed,
          latencyMs: result.latencyMs,
          mode: effectiveMode,
          fallbackUsed: result.fallbackUsed,
        });
      }

      const meta: AiMessageMeta = {
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
        mode: effectiveMode,
        fallbackUsed: result.fallbackUsed,
        fromCache: result.fromCache,
      };

      const nextHistory: AiPanelMessage[] = [
        ...baseHistory,
        ...(followUp ? [{ role: 'user' as const, content: followUp }] : []),
        { role: 'assistant' as const, content: result.text, meta },
      ];
      setAiChatHistory(nextHistory);
      setAiResponse(result.text);
      setLastAiAnalysisMode(effectiveMode);
      if (followUp) setAiPrompt('');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể lấy phản hồi từ AI.';
      setAiError(message);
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
    aiModePopoverAnchor !== null ||
    showTopicModal ||
    showCreateFolderModal ||
    showNavigatorModal ||
    showResetConfirmModal ||
    showResetWrongConfirmModal ||
    folderMenuOpen ||
    Boolean(topicMenuTarget) ||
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

  const renderTranslationPanel = () => {
    if (!currentQuestion || !showTranslation) return null;
    return (
      <div className="rounded-2xl bg-es-pastel-lavender/75 border border-es-pastel-lavender-fg/15 px-4 py-3 text-sm text-es-ink leading-relaxed animate-modal-in">
        {translationLoading ? (
          <div
            className="flex items-center gap-2 text-xs font-medium text-es-pastel-lavender-fg"
            aria-busy="true"
          >
            <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-es-pastel-lavender-fg border-t-transparent animate-spin shrink-0" />
            <span>Đang dịch nghĩa câu hỏi...</span>
          </div>
        ) : translationError ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-es-pastel-rose-fg">{translationError}</span>
            <button
              type="button"
              onClick={() => void fetchAndCacheTranslation(currentQuestion)}
              className="text-xs font-semibold text-es-pastel-lavender-fg hover:underline es-pressable"
            >
              Thử lại
            </button>
          </div>
        ) : (
          <FormattedAiText content={translationText} className="text-es-ink" />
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
            className={`inline-flex items-center rounded-xl border overflow-hidden transition-colors duration-150 ${
              isBlankCorrect === true
                ? 'border-es-pastel-mint-fg/40 bg-es-pastel-mint'
                : isBlankCorrect === false
                ? 'border-es-pastel-rose-fg/40 bg-es-pastel-rose'
                : 'border-es-border-hairline bg-es-surface-inset/65 focus-within:bg-es-surface focus-within:border-es-cta focus-within:ring-2 focus-within:ring-es-cta/15'
            }`}
          >
            <span
              className={`font-mono tabular-nums text-xs font-semibold px-2.5 min-h-[44px] inline-flex items-center select-none border-r ${
                isBlankCorrect === true
                  ? 'bg-es-pastel-mint-fg text-es-surface border-es-pastel-mint-fg'
                  : isBlankCorrect === false
                  ? 'bg-es-pastel-rose-fg text-es-surface border-es-pastel-rose-fg'
                  : 'bg-es-surface-inset text-es-ink-muted border-es-border-hairline'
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
                  ? 'text-es-pastel-mint-fg'
                  : isBlankCorrect === false
                  ? 'text-es-pastel-rose-fg'
                  : 'text-es-ink placeholder:text-es-ink-subtle'
              }`}
            />
            {isBlankCorrect === true && (
              <span className="pr-2.5 text-es-pastel-mint-fg" aria-label="Đúng">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            )}
            {isBlankCorrect === false && (
              <span className="pr-2.5 text-es-pastel-rose-fg" aria-label="Sai">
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
        <div className="font-english text-lg sm:text-[19px] leading-[2.35] text-es-ink">
          {inlineNodes}
        </div>

        {renderTranslationPanel()}

        {unreferencedBlanks.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {unreferencedBlanks.map((b) => {
              const slotPos = blankIndexToPos.get(b.index) ?? 0;
              const isBlankCorrect = isSubmitted ? Boolean(lastResult?.blankResults?.[slotPos]) : null;
              return (
                <div
                  key={b.index}
                  className={`flex items-center rounded-xl border overflow-hidden transition-colors duration-150 ${
                    isBlankCorrect === true
                      ? 'border-es-pastel-mint-fg/40 bg-es-pastel-mint'
                      : isBlankCorrect === false
                      ? 'border-es-pastel-rose-fg/40 bg-es-pastel-rose'
                      : 'border-es-border-hairline bg-es-surface-inset/65 focus-within:bg-es-surface focus-within:border-es-cta focus-within:ring-2 focus-within:ring-es-cta/15'
                  }`}
                >
                  <span
                    className={`font-mono tabular-nums text-xs font-semibold px-3 min-h-[44px] inline-flex items-center border-r ${
                      isBlankCorrect === true
                        ? 'bg-es-pastel-mint-fg text-es-surface border-es-pastel-mint-fg'
                        : isBlankCorrect === false
                        ? 'bg-es-pastel-rose-fg text-es-surface border-es-pastel-rose-fg'
                        : 'bg-es-surface-inset text-es-ink-muted border-es-border-hairline'
                    }`}
                  >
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
                    className={`flex-1 min-h-[44px] px-3 font-english text-base bg-transparent focus:outline-none ${
                      isBlankCorrect === true
                        ? 'text-es-pastel-mint-fg'
                        : isBlankCorrect === false
                        ? 'text-es-pastel-rose-fg'
                        : 'text-es-ink placeholder:text-es-ink-subtle'
                    }`}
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
    <div className="min-h-[100dvh] flex flex-col font-sans bg-es-canvas text-es-ink">
      {/* Top Bar: Clean 2-Zone Header (Brand Left · Floating Tools Menu ≡ Right) */}
      <header className="bg-es-canvas/90 backdrop-blur-md border-b border-es-border-hairline sticky top-0 z-40 pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          {/* Left Zone: Compact App Name */}
          <div className="flex items-center justify-start min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedFolder(null);
                setActiveTab('dashboard');
                setToolsMenuOpen(false);
                setFolderMenuOpen(false);
                setTopicMenuTarget(null);
              }}
              className="font-sans text-base sm:text-lg font-bold tracking-tight text-es-ink hover:opacity-75 whitespace-nowrap shrink-0 min-h-[44px] px-1 inline-flex items-center rounded-xl es-pressable"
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
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl es-pressable ${
                toolsMenuOpen
                  ? 'bg-es-surface-inset text-es-ink border border-es-border-hairline'
                  : 'text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset/80'
              }`}
            >
              {toolsMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Floating Tools Menu with Blurred Backdrop (z-[1000]) */}
      {toolsMenuOpen && (
        <div
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm animate-backdrop-in"
          onClick={() => setToolsMenuOpen(false)}
        >
          <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-16 sm:pt-[72px] flex justify-end">
            <div
              role="menu"
              aria-label="Công cụ ứng dụng"
              onClick={(e) => e.stopPropagation()}
              className="w-72 rounded-2xl bg-es-surface border border-es-border-hairline shadow-es-float p-2 space-y-1 animate-modal-in"
            >
              <div className="px-3 py-1.5 text-xs font-semibold text-es-ink-subtle">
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
                className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-es-ink hover:bg-es-surface-inset flex items-center gap-3 es-pressable"
              >
                <span className="w-9 h-9 rounded-xl bg-es-pastel-lavender text-es-pastel-lavender-fg inline-flex items-center justify-center shrink-0">
                  <Settings className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-es-ink leading-tight">Cài đặt AI</p>
                  <p className="text-xs text-es-ink-subtle mt-0.5 truncate">API Key &amp; Model</p>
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
                className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-es-ink hover:bg-es-surface-inset flex items-center gap-3 es-pressable"
              >
                <span className="w-9 h-9 rounded-xl bg-es-surface-inset text-es-ink-muted inline-flex items-center justify-center shrink-0">
                  <Download className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-es-ink leading-tight">Sao lưu &amp; Phục hồi</p>
                  <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Xuất / Nhập JSON &amp; Nạp bộ đề</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        className={`flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 ${
          activeTab === 'practice'
            ? 'flex flex-col pt-4 pb-0 sm:pt-6 sm:pb-4'
            : isRootHome
            ? 'py-6 sm:py-8'
            : 'py-4 sm:py-6'
        }`}
      >
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* Compact Top Intro + Overview Strip: ONLY visible on root Home (Folder List) */}
            {!activeFolderMetric && (
              <div className="space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-es-ink text-balance">
                    Luyện Ngữ Pháp Tiếng Anh — Mai Lan Hương
                  </h1>
                  {persistStatus === true && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-es-pastel-mint-fg shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Đã bật lưu trữ bền vững offline</span>
                    </div>
                  )}
                </div>

                {/* Compact Overview Strip (Warm Paper Craft Surface) */}
                <div className="bg-es-surface border border-es-border-hairline rounded-2xl shadow-es-card px-4 sm:px-5 py-3.5 grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-2.5">
                  <div className="flex items-baseline justify-between gap-2 border-b lg:border-b-0 border-es-border-hairline pb-2 lg:pb-0 lg:border-r lg:pr-5">
                    <span className="text-xs font-medium text-es-ink-muted whitespace-nowrap">Tổng câu</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-semibold text-es-ink">
                      {totalQuestionsAll}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 border-b lg:border-b-0 border-es-border-hairline pb-2 lg:pb-0 lg:border-r lg:pr-5">
                    <span className="text-xs font-medium text-es-ink-muted whitespace-nowrap">Đã đúng</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-semibold text-es-pastel-mint-fg">
                      {totalCorrectAll}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 pt-0.5 lg:pt-0 lg:border-r border-es-border-hairline lg:pr-5">
                    <span className="text-xs font-medium text-es-ink-muted whitespace-nowrap">Cần ôn</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-semibold text-es-pastel-rose-fg">
                      {totalWrongAll}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 pt-0.5 lg:pt-0">
                    <span className="text-xs font-medium text-es-ink-muted whitespace-nowrap">Tiến độ</span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-semibold text-es-ink">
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
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-es-ink">
                    Danh sách thư mục chuyên đề
                  </h2>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTopicJsonInput('');
                        setTopicFolderInput('');
                        setTopicImportMessage('');
                        setShowTopicModal(true);
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-xs sm:text-sm font-semibold whitespace-nowrap shadow-es-card min-h-[44px] es-pressable"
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
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-es-surface hover:bg-es-surface-inset border border-es-border-hairline text-es-ink text-xs sm:text-sm font-semibold whitespace-nowrap min-h-[44px] es-pressable"
                    >
                      <FolderPlus className="w-4 h-4 shrink-0 text-es-ink-muted" />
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

                    const priorityBadgeClass = isEmptyFolder
                      ? 'bg-es-surface-inset text-es-ink-muted border-es-border-hairline'
                      : folder.reviewPriorityPercent > 30
                      ? 'bg-es-pastel-rose text-es-pastel-rose-fg border-es-pastel-rose-fg/15'
                      : folder.reviewPriorityPercent >= 10
                      ? 'bg-es-pastel-peach text-es-pastel-peach-fg border-es-pastel-peach-fg/15'
                      : 'bg-es-pastel-mint text-es-pastel-mint-fg border-es-pastel-mint-fg/15';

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
                        className="text-left bg-es-surface border border-es-border-hairline hover:border-es-ink-subtle/40 rounded-2xl shadow-es-card p-5 flex flex-col justify-between group cursor-pointer es-pressable"
                      >
                        <div className="w-full space-y-3 mb-4">
                          {/* Top Row: Folder Icon + Pastel Review Badge + Edit/Delete Actions */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 border ${
                                  folder.isUncategorized || isEmptyFolder
                                    ? 'bg-es-surface-inset border-es-border-hairline text-es-ink-subtle'
                                    : 'bg-es-surface-inset border-es-border-hairline text-es-ink'
                                }`}
                              >
                                <Folder className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 space-y-1">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-lg border font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${priorityBadgeClass}`}
                                >
                                  {isEmptyFolder ? 'Thư mục trống' : `Cần ôn ${folder.reviewPriorityPercent}%`}
                                </span>
                                <p className="text-xs font-mono tabular-nums text-es-ink-subtle">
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
                                  className="min-w-[44px] min-h-[44px] w-11 h-11 inline-flex items-center justify-center rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset es-pressable"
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
                                  className="min-w-[44px] min-h-[44px] w-11 h-11 inline-flex items-center justify-center rounded-xl text-es-ink-muted hover:text-es-pastel-rose-fg hover:bg-es-pastel-rose es-pressable"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Folder Title */}
                          <h3 className="text-base sm:text-lg font-semibold text-es-ink leading-snug">
                            {folder.folderTitle}
                          </h3>

                          {/* Sub-topic Preview List (max 3) */}
                          <div className="space-y-1 pt-0.5">
                            {isEmptyFolder ? (
                              <p className="text-xs italic text-es-ink-subtle leading-relaxed">
                                Thư mục trống — bấm Nạp JSON hoặc chuyển bài vào đây
                              </p>
                            ) : (
                              <>
                                {previewTopics.map((t) => (
                                  <div
                                    key={t.topicId}
                                    className="flex items-center gap-1.5 text-xs text-es-ink-muted"
                                  >
                                    <span className="text-es-ink-subtle shrink-0" aria-hidden="true">·</span>
                                    <span className="truncate">{t.topicTitle}</span>
                                  </div>
                                ))}
                                {remainingCount > 0 && (
                                  <p className="text-xs font-medium text-es-ink-subtle pl-2.5">
                                    +{remainingCount} bài khác
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="w-full space-y-2.5 pt-3 border-t border-es-border-hairline">
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-es-ink-muted">
                            <span>
                              Đã làm {folder.answeredCount}/{folder.totalQuestions}
                            </span>
                            <span>
                              <span className="text-es-pastel-mint-fg font-semibold">{folder.correctCount} đúng</span>
                              <span className="mx-1.5 text-es-ink-subtle">/</span>
                              <span className="text-es-pastel-rose-fg font-semibold">{folder.wrongCount} sai</span>
                            </span>
                          </div>

                          <div className="w-full bg-es-surface-inset h-1.5 rounded-full overflow-hidden flex">
                            <div
                              className="bg-es-pastel-mint-fg h-full transition-all duration-300"
                              style={{ width: `${correctPct}%` }}
                            />
                            <div
                              className="bg-es-pastel-rose-fg h-full transition-all duration-300"
                              style={{ width: `${wrongPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : (
              <section className="space-y-5">
                {/* Inside Folder Header: Clean Back Link + Single-Row Folder Title with ⋮ Action Trigger */}
                <div className="bg-es-surface border border-es-border-hairline rounded-2xl shadow-es-card p-4 sm:p-5 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFolderMenuOpen(false);
                      setTopicMenuTarget(null);
                      setSelectedFolder(null);
                    }}
                    className="min-h-[44px] -ml-2 -mt-1 px-2.5 inline-flex items-center gap-1.5 text-sm font-semibold text-es-ink-muted hover:text-es-ink rounded-xl es-pressable"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Quay lại danh sách thư mục</span>
                  </button>

                  <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-es-border-hairline">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 border border-es-border-hairline bg-es-surface-inset text-es-ink">
                        <FolderOpen className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-es-ink leading-snug text-balance">
                          {activeFolderMetric.folderTitle}
                        </h2>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-es-ink-subtle mt-1">
                          <span>{activeFolderMetric.topicCount} bộ đề</span>
                          <span aria-hidden="true">·</span>
                          <span>{activeFolderMetric.totalQuestions} câu</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-lg border font-semibold ${
                              activeFolderMetric.topicCount === 0
                                ? 'bg-es-surface-inset text-es-ink-muted border-es-border-hairline'
                                : activeFolderMetric.reviewPriorityPercent > 30
                                ? 'bg-es-pastel-rose text-es-pastel-rose-fg border-es-pastel-rose-fg/15'
                                : activeFolderMetric.reviewPriorityPercent >= 10
                                ? 'bg-es-pastel-peach text-es-pastel-peach-fg border-es-pastel-peach-fg/15'
                                : 'bg-es-pastel-mint text-es-pastel-mint-fg border-es-pastel-mint-fg/15'
                            }`}
                          >
                            Cần ôn {activeFolderMetric.reviewPriorityPercent}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={`Tùy chọn thư mục ${activeFolderMetric.folderTitle}`}
                      aria-haspopup="menu"
                      aria-expanded={folderMenuOpen}
                      onClick={() => setFolderMenuOpen((prev) => !prev)}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-[var(--es-surface-inset)] border border-es-border-hairline text-es-ink hover:bg-es-border-hairline/40 inline-flex items-center justify-center shrink-0 es-pressable"
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Child TopicPack Grid or Empty State */}
                {activeFolderMetric.topics.length === 0 ? (
                  <div className="bg-es-surface border border-dashed border-es-border-hairline rounded-2xl shadow-es-card p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-es-ink">
                      Thư mục này chưa có bài tập nào.
                    </p>
                    <p className="text-xs text-es-ink-muted">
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
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold min-h-[44px] es-pressable"
                      >
                        <Upload className="w-4 h-4" />
                        <span>+ Nạp chuyên đề JSON vào đây</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                    {activeFolderMetric.topics.map((metric) => {
                      const topic = topics.find((t) => t.topicId === metric.topicId);
                      if (!topic) return null;
                      const correctPct =
                        metric.totalQuestions > 0 ? (metric.correctCount / metric.totalQuestions) * 100 : 0;
                      const wrongPct =
                        metric.totalQuestions > 0 ? (metric.wrongCount / metric.totalQuestions) * 100 : 0;

                      const topicPriorityBadgeClass =
                        metric.reviewPriorityPercent > 30
                          ? 'bg-es-pastel-rose text-es-pastel-rose-fg border-es-pastel-rose-fg/15'
                          : metric.reviewPriorityPercent >= 10
                          ? 'bg-es-pastel-peach text-es-pastel-peach-fg border-es-pastel-peach-fg/15'
                          : 'bg-es-pastel-mint text-es-pastel-mint-fg border-es-pastel-mint-fg/15';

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
                          className="text-left bg-es-surface border border-es-border-hairline hover:border-es-ink-subtle/40 rounded-2xl shadow-es-card p-5 flex flex-col justify-between gap-4 group cursor-pointer es-pressable"
                        >
                          {/* Tier 1: Pastel Priority Badge + Question Count & Top-Right ⋮ Button */}
                          <div className="w-full space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs text-es-ink-subtle min-w-0">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-lg border font-mono tabular-nums font-semibold whitespace-nowrap ${topicPriorityBadgeClass}`}
                                >
                                  Cần ôn {metric.reviewPriorityPercent}%
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums whitespace-nowrap">
                                  {metric.totalQuestions} câu
                                </span>
                              </div>

                              <button
                                type="button"
                                title="Tùy chọn bài tập"
                                aria-label={`Tùy chọn bài ${topic.topicTitle}`}
                                aria-haspopup="menu"
                                aria-expanded={topicMenuTarget?.topicId === topic.topicId}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTopicMenuTarget(topic);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="min-w-[40px] min-h-[40px] w-10 h-10 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset shrink-0 es-pressable"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Tier 2: Topic Title */}
                            <h3 className="text-base sm:text-lg font-semibold text-es-ink leading-snug">
                              {topic.topicTitle}
                            </h3>
                          </div>

                          {/* Tier 3: Progress Stats + Thin Progress Bar */}
                          <div className="w-full space-y-2.5 pt-3 border-t border-es-border-hairline">
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-es-ink-muted">
                              <span>
                                Đã làm {metric.answeredCount}/{metric.totalQuestions}
                              </span>
                              <span>
                                <span className="text-es-pastel-mint-fg font-semibold">{metric.correctCount} đúng</span>
                                <span className="mx-1.5 text-es-ink-subtle">/</span>
                                <span className="text-es-pastel-rose-fg font-semibold">{metric.wrongCount} sai</span>
                              </span>
                            </div>

                            <div className="w-full bg-es-surface-inset h-1.5 rounded-full overflow-hidden flex">
                              <div
                                className="bg-es-pastel-mint-fg h-full transition-all duration-300"
                                style={{ width: `${correctPct}%` }}
                              />
                              <div
                                className="bg-es-pastel-rose-fg h-full transition-all duration-300"
                                style={{ width: `${wrongPct}%` }}
                              />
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
          <div className="w-full max-w-3xl mx-auto flex-1 flex flex-col">
            <div className="flex-1 space-y-4 sm:space-y-5 pb-4 sm:pb-5">
            {/* Compact Practice Header Strip (Warm Paper Craft) */}
            <div className="flex flex-col gap-3 pb-3.5 border-b border-es-border-hairline">
              <div className="flex items-start justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCompletionSummary(false);
                      setActiveTab('dashboard');
                    }}
                    className="min-h-[44px] -ml-2 -mt-1 px-2 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-es-ink-muted hover:text-es-ink rounded-xl es-pressable"
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>Danh sách chuyên đề</span>
                  </button>
                  <h2 className="text-base sm:text-xl font-bold tracking-tight text-es-ink leading-snug text-balance">
                    {selectedTopic.topicTitle}
                  </h2>
                </div>

                {isAllQuestionsAnswered && !showCompletionSummary && (
                  <div className="shrink-0 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCompletionSummary(true)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-es-pastel-mint-fg/20 bg-es-pastel-mint text-es-pastel-mint-fg hover:brightness-95 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap es-pressable"
                    >
                      <ClipboardCheck className="w-4 h-4 shrink-0" />
                      <span>Xem tổng kết</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Single-row horizontal scrollable filter chips (no reset buttons here) */}
              <div
                role="tablist"
                aria-label="Lọc câu hỏi trong bài này"
                className="flex items-center gap-2 overflow-x-auto no-scrollbar p-1 rounded-full bg-es-surface-inset border border-es-border-hairline w-fit max-w-full"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={practiceFilter === 'all'}
                  onClick={() => handleChangePracticeFilter('all')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 font-mono tabular-nums es-pressable ${
                    practiceFilter === 'all'
                      ? 'bg-es-surface text-es-ink shadow-es-card'
                      : 'text-es-ink-muted hover:text-es-ink'
                  }`}
                >
                  Tất cả ({practiceSummaryStats.totalQuestions})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={practiceFilter === 'wrong'}
                  onClick={() => handleChangePracticeFilter('wrong')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 font-mono tabular-nums es-pressable ${
                    practiceFilter === 'wrong'
                      ? 'bg-es-surface text-es-pastel-rose-fg shadow-es-card'
                      : practiceSummaryStats.wrongCount > 0
                      ? 'text-es-pastel-rose-fg hover:bg-es-surface/60'
                      : 'text-es-ink-muted hover:text-es-ink'
                  }`}
                >
                  Câu sai ({practiceSummaryStats.wrongCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={practiceFilter === 'bookmarked'}
                  onClick={() => handleChangePracticeFilter('bookmarked')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 font-mono tabular-nums es-pressable ${
                    practiceFilter === 'bookmarked'
                      ? 'bg-es-surface text-es-pastel-peach-fg shadow-es-card'
                      : practiceSummaryStats.bookmarkedCount > 0
                      ? 'text-es-pastel-peach-fg hover:bg-es-surface/60'
                      : 'text-es-ink-muted hover:text-es-ink'
                  }`}
                >
                  Đã lưu ({practiceSummaryStats.bookmarkedCount})
                </button>
              </div>

              {/* Row 1 (Metrics Strip + Thin Progress Bar) & Row 2 (Centered Quick Navigator) */}
              <div className="space-y-2.5 pt-0.5">
                {/* Hàng 1: Thanh thông số 1 dòng ngang duy nhất + thanh tiến độ mảnh ngay dưới */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span className="text-es-ink-muted whitespace-nowrap">
                      Đã làm {practiceSummaryStats.answeredCount}/{selectedTopic.questions.length} câu
                    </span>
                    <span className="inline-flex items-center whitespace-nowrap shrink-0">
                      <span className="text-es-pastel-mint-fg font-semibold">
                        {practiceSummaryStats.correctCount} đúng
                      </span>
                      <span className="mx-1.5 text-es-ink-subtle" aria-hidden="true">
                        •
                      </span>
                      <span className="text-es-pastel-rose-fg font-semibold">
                        {practiceSummaryStats.wrongCount} sai
                      </span>
                    </span>
                  </div>

                  <div className="w-full h-1.5 bg-es-surface-inset rounded-full overflow-hidden">
                    <div
                      className="h-full bg-es-cta rounded-full transition-all duration-200"
                      style={{
                        width: `${
                          filteredQuestionIndices.length > 0
                            ? practiceFilter !== 'all' && filteredPosition >= 0
                              ? ((filteredPosition + 1) / filteredQuestionIndices.length) * 100
                              : ((currentQuestionIndex + 1) / selectedTopic.questions.length) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Hàng 2: Bộ điều hướng nhanh căn giữa cân đối */}
                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Câu trước"
                    disabled={!canGoPrev || filteredQuestionIndices.length === 0}
                    onClick={handlePrevQuestion}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-es-border-hairline bg-es-surface shadow-es-card text-es-ink hover:bg-es-surface-inset disabled:opacity-40 disabled:cursor-not-allowed es-pressable"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={showNavigatorModal}
                    aria-label="Mở danh sách chọn nhanh câu hỏi"
                    onClick={() => setShowNavigatorModal(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface shadow-es-card hover:bg-es-surface-inset text-es-ink font-mono tabular-nums text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap es-pressable"
                  >
                    <LayoutGrid className="w-4 h-4 text-es-ink-muted shrink-0" aria-hidden="true" />
                    <span>
                      {practiceFilter !== 'all' && filteredQuestionIndices.length > 0 && filteredPosition >= 0
                        ? `Câu ${currentQuestionIndex + 1} (${filteredPosition + 1}/${filteredQuestionIndices.length})`
                        : `Câu ${currentQuestionIndex + 1} / ${selectedTopic.questions.length}`}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-es-ink-subtle shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Câu tiếp theo"
                    disabled={!hasNextInFilter || showCompletionSummary || filteredQuestionIndices.length === 0}
                    onClick={handleNextQuestion}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-es-border-hairline bg-es-surface shadow-es-card text-es-ink hover:bg-es-surface-inset disabled:opacity-40 disabled:cursor-not-allowed es-pressable"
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
              <div className="bg-es-surface border border-es-border-hairline rounded-3xl shadow-es-card p-8 sm:p-10 text-center space-y-4">
                <div
                  className={`w-12 h-12 rounded-full inline-flex items-center justify-center mx-auto ${
                    practiceFilter === 'wrong'
                      ? 'bg-es-pastel-mint text-es-pastel-mint-fg'
                      : 'bg-es-pastel-peach text-es-pastel-peach-fg'
                  }`}
                >
                  {practiceFilter === 'wrong' ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <Star className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-bold text-es-ink">
                    {practiceFilter === 'wrong'
                      ? 'Chưa có câu sai nào trong bài này'
                      : 'Chưa có câu nào được lưu trong bài này'}
                  </h3>
                  <p className="text-sm text-es-ink-muted max-w-md mx-auto leading-relaxed">
                    {practiceFilter === 'wrong'
                      ? 'Tất cả các câu bạn đã làm trong bài hiện đều chính xác hoặc chưa có câu làm sai.'
                      : 'Bấm biểu tượng ngôi sao ở góc trên câu hỏi để lưu nhanh những câu cần chú ý.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleChangePracticeFilter('all')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
                >
                  Xem tất cả câu hỏi
                </button>
              </div>
            ) : (
              <>
                {/* Main Exercise Paper Card (Warm Paper Craft) */}
                <article className="bg-es-surface border border-es-border-hairline rounded-3xl shadow-es-card p-5 sm:p-8 space-y-5 sm:space-y-6">
                  {/* Top Card Row: Quiet Unboxed Metadata + Translate & Bookmark Controls */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-es-ink-subtle pt-2">
                      <span className="font-medium text-es-ink-muted">{currentQuestion.section}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {currentQuestion.type === 'mcq'
                          ? 'Trắc nghiệm'
                          : currentQuestion.type === 'fill_blank'
                          ? 'Điền khuyết nhiều ô trống'
                          : 'Viết lại câu'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 -mt-1 -mr-1">
                      <button
                        type="button"
                        aria-expanded={showTranslation}
                        aria-label={
                          showTranslation
                            ? 'Ẩn bản dịch tiếng Việt'
                            : 'Dịch nghĩa câu hỏi sang tiếng Việt'
                        }
                        title={showTranslation ? 'Ẩn bản dịch tiếng Việt' : 'Dịch nghĩa câu hỏi'}
                        onClick={handleToggleTranslation}
                        className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 es-pressable ${
                          showTranslation
                            ? 'border-es-pastel-lavender-fg/25 bg-es-pastel-lavender text-es-pastel-lavender-fg'
                            : 'border-es-border-hairline bg-es-surface-inset text-es-ink-muted hover:text-es-pastel-lavender-fg hover:bg-es-pastel-lavender/65'
                        }`}
                      >
                        <Languages className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Dịch</span>
                      </button>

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
                        className={`min-w-[44px] min-h-[44px] w-11 h-11 inline-flex items-center justify-center rounded-xl border shrink-0 es-pressable ${
                          bookmarkedSet.has(currentQuestion.id)
                            ? 'bg-es-pastel-peach border-es-pastel-peach-fg/20 text-es-pastel-peach-fg'
                            : 'bg-es-surface-inset/70 border-es-border-hairline text-es-ink-subtle hover:text-es-pastel-peach-fg hover:bg-es-pastel-peach/60'
                        }`}
                      >
                        <Star
                          className={`w-5 h-5 transition-transform duration-150 ${
                            bookmarkedSet.has(currentQuestion.id)
                              ? 'fill-es-pastel-peach-fg text-es-pastel-peach-fg'
                              : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Exercise Body by Type */}
                  <div>
                    {currentQuestion.type === 'fill_blank' ? (
                      renderInlineFillBlankPrompt(currentQuestion)
                    ) : currentQuestion.type === 'mcq' ? (
                      <div className="space-y-5">
                        <div className="space-y-3">
                          <p className="font-english text-lg sm:text-[19px] font-medium text-es-ink whitespace-pre-wrap leading-relaxed">
                            {currentQuestion.prompt}
                          </p>
                          {renderTranslationPanel()}
                        </div>

                        <div className="space-y-2.5" role="radiogroup" aria-label="Các phương án trả lời">
                          {(currentQuestion.options ?? []).map((opt) => {
                            const isSelected = userAnswerMCQ === opt.id;
                            const isCorrectOpt = opt.id === currentQuestion.correctOptionId;

                            let stateClasses =
                              'border-es-border-hairline bg-es-surface text-es-ink hover:border-es-ink-subtle/40 hover:bg-es-surface-inset/60';

                            if (!isSubmitted && isSelected) {
                              stateClasses =
                                'border-es-cta bg-es-surface-inset text-es-ink ring-1 ring-es-cta';
                            } else if (isSubmitted && isCorrectOpt) {
                              stateClasses =
                                'border-es-pastel-mint-fg/35 bg-es-pastel-mint text-es-pastel-mint-fg';
                            } else if (isSubmitted && isSelected && !isCorrectOpt) {
                              stateClasses =
                                'border-es-pastel-rose-fg/35 bg-es-pastel-rose text-es-pastel-rose-fg';
                            } else if (isSubmitted) {
                              stateClasses =
                                'border-es-border-hairline bg-es-surface-inset/45 text-es-ink-subtle';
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
                                className={`w-full min-h-[52px] text-left px-4 py-3.5 rounded-xl border flex items-center justify-between gap-4 ${
                                  !isSubmitted ? 'es-pressable cursor-pointer' : 'cursor-default transition-colors duration-150'
                                } ${stateClasses}`}
                              >
                                <div className="flex items-center gap-3.5">
                                  <span
                                    className={`font-mono text-xs font-bold w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 border ${
                                      !isSubmitted && isSelected
                                        ? 'bg-es-cta text-es-cta-fg border-es-cta'
                                        : isSubmitted && isCorrectOpt
                                        ? 'bg-es-pastel-mint-fg text-es-surface border-es-pastel-mint-fg'
                                        : isSubmitted && isSelected && !isCorrectOpt
                                        ? 'bg-es-pastel-rose-fg text-es-surface border-es-pastel-rose-fg'
                                        : 'bg-es-surface-inset text-es-ink-muted border-es-border-hairline'
                                    }`}
                                  >
                                    {opt.id}
                                  </span>
                                  <span className="font-english text-base font-medium leading-relaxed">
                                    {opt.text}
                                  </span>
                                </div>

                                {isSubmitted && isCorrectOpt && (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-es-pastel-mint-fg shrink-0">
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Đúng</span>
                                  </span>
                                )}
                                {isSubmitted && isSelected && !isCorrectOpt && (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-es-pastel-rose-fg shrink-0">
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
                        <div className="space-y-3">
                          <p className="font-english text-lg sm:text-[19px] font-medium text-es-ink whitespace-pre-wrap leading-relaxed">
                            {currentQuestion.prompt}
                          </p>
                          {renderTranslationPanel()}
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
                                  ? 'border-es-pastel-mint-fg/40 bg-es-pastel-mint text-es-pastel-mint-fg'
                                  : 'border-es-pastel-rose-fg/40 bg-es-pastel-rose text-es-pastel-rose-fg'
                                : 'border-es-border-hairline bg-es-surface-inset/60 text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:border-es-cta focus:ring-es-cta/15'
                            }`}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Submit Action Bar Hint (Desktop only) */}
                  {!isSubmitted ? (
                    <div className="hidden md:flex items-center pt-4 border-t border-es-border-hairline">
                      <p className="text-xs text-es-ink-subtle text-left">
                        Mẹo: Nhấn{' '}
                        <kbd className="font-mono font-semibold text-es-ink-muted px-1.5 py-0.5 bg-es-surface-inset border border-es-border-hairline rounded">
                          Enter
                        </kbd>{' '}
                        để kiểm tra nhanh
                      </p>
                    </div>
                  ) : (
                    /* Post-Submission 2 Separated Explanation Layers (Verdict merged into Layer 1) */
                    <div className="space-y-5 pt-5 border-t border-es-border-hairline">
                      {/* KHỐI 1: Trạng thái Đúng/Sai + Giải thích giáo trình Mai Lan Hương */}
                      <section
                        role="status"
                        className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${
                          lastResult?.isCorrect
                            ? 'bg-es-pastel-mint/55 border-es-pastel-mint-fg/20'
                            : 'bg-es-pastel-rose/55 border-es-pastel-rose-fg/20'
                        }`}
                      >
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${
                            lastResult?.isCorrect
                              ? 'border-es-pastel-mint-fg/15'
                              : 'border-es-pastel-rose-fg/15'
                          }`}
                        >
                          <h3
                            className={`text-sm font-bold flex items-center gap-1.5 ${
                              lastResult?.isCorrect
                                ? 'text-es-pastel-mint-fg'
                                : 'text-es-pastel-rose-fg'
                            }`}
                          >
                            <span>
                              {lastResult?.isCorrect
                                ? '✓ Chính xác · Giải thích giáo trình'
                                : '✕ Chưa chính xác · Giải thích giáo trình'}
                            </span>
                          </h3>
                          <span className="text-xs text-es-ink-subtle font-mono">
                            Dữ liệu tĩnh · Offline
                          </span>
                        </div>

                        <div className="space-y-2 text-sm sm:text-[15px] text-es-ink leading-relaxed">
                          {formatStaticExplanation(currentQuestion.explanation).map((line, idx) => (
                            <p key={idx}>{line}</p>
                          ))}
                        </div>

                        {currentQuestion.type === 'mcq' && currentQuestion.optionExplanations && (
                          <div
                            className={`space-y-2.5 pt-3 border-t ${
                              lastResult?.isCorrect
                                ? 'border-es-pastel-mint-fg/15'
                                : 'border-es-pastel-rose-fg/15'
                            }`}
                          >
                            <p className="text-xs font-semibold text-es-ink-muted">
                              Phân tích từng phương án
                            </p>
                            <div className="space-y-2">
                              {(currentQuestion.options ?? []).map((opt) => {
                                const isCorrectOpt = opt.id === currentQuestion.correctOptionId;
                                const isUserPick = opt.id === userAnswerMCQ;
                                return (
                                  <div
                                    key={opt.id}
                                    className={`p-3.5 rounded-xl border text-sm leading-relaxed ${
                                      isCorrectOpt
                                        ? 'bg-es-pastel-mint border-es-pastel-mint-fg/25 text-es-pastel-mint-fg'
                                        : isUserPick
                                        ? 'bg-es-pastel-rose border-es-pastel-rose-fg/25 text-es-pastel-rose-fg'
                                        : 'bg-es-surface/90 border-es-border-hairline text-es-ink-muted'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                      {isCorrectOpt ? (
                                        <CheckCircle2 className="w-4 h-4 text-es-pastel-mint-fg shrink-0" />
                                      ) : (
                                        <XCircle className="w-4 h-4 text-es-pastel-rose-fg shrink-0" />
                                      )}
                                      <span className="font-mono text-xs font-bold">
                                        {opt.id}.
                                      </span>
                                      <span className="font-english font-semibold text-es-ink">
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
                          <div
                            className={`space-y-2 pt-3 border-t ${
                              lastResult?.isCorrect
                                ? 'border-es-pastel-mint-fg/15'
                                : 'border-es-pastel-rose-fg/15'
                            }`}
                          >
                            <p className="text-xs font-semibold text-es-ink-muted">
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
                                      className={`p-3 rounded-xl border text-sm ${
                                        ok
                                          ? 'bg-es-pastel-mint border-es-pastel-mint-fg/25 text-es-pastel-mint-fg'
                                          : 'bg-es-surface/90 border-es-border-hairline text-es-ink'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between text-xs font-semibold mb-1">
                                        <span className="font-mono tabular-nums">Ô trống {b.index}</span>
                                        <span
                                          className={
                                            ok ? 'text-es-pastel-mint-fg' : 'text-es-pastel-rose-fg'
                                          }
                                        >
                                          {ok ? 'Khớp' : 'Cần sửa'}
                                        </span>
                                      </div>
                                      <p className="font-english font-semibold text-es-ink">
                                        {b.acceptedAnswers.join('  /  ')}
                                      </p>
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        )}

                        {currentQuestion.type === 'rewrite' && (
                          <div
                            className={`space-y-2 pt-3 border-t ${
                              lastResult?.isCorrect
                                ? 'border-es-pastel-mint-fg/15'
                                : 'border-es-pastel-rose-fg/15'
                            }`}
                          >
                            <p className="text-xs font-semibold text-es-ink-muted">
                              Các câu đáp án chuẩn
                            </p>
                            <ul className="space-y-1.5 bg-es-surface/90 border border-es-border-hairline rounded-xl p-3.5">
                              {(currentQuestion.acceptedAnswers ?? []).map((ans, i) => (
                                <li
                                  key={i}
                                  className="font-english text-sm font-medium text-es-pastel-mint-fg flex items-start gap-2"
                                >
                                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                                  <span>{ans}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </section>

                      {/* KHỐI 2: Đánh giá lỗi sai bằng AI (Pastel Lavender) */}
                      <section className="space-y-4">
                        {!showAiPanel ? (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl bg-es-pastel-lavender/65 border border-es-pastel-lavender-fg/15">
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-es-pastel-lavender-fg">
                                Cần phân tích sâu hơn lỗi sai cá nhân?
                              </p>
                              <p className="text-xs text-es-ink-muted">
                                Chỉ gọi Gemini API khi bạn bấm nút · Chế độ đang chọn:{' '}
                                <span className="font-semibold text-es-ink">
                                  {currentAiModeOption.pillLabel}
                                </span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleAskAI()}
                              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-es-surface border border-es-pastel-lavender-fg/25 text-es-pastel-lavender-fg hover:bg-es-pastel-lavender shadow-es-card text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2 es-pressable"
                            >
                              <MessageSquareText className="w-4 h-4 shrink-0" />
                              <span>Đánh giá lỗi sai bằng AI</span>
                            </button>
                          </div>
                        ) : (
                          <div className="bg-es-pastel-lavender/55 border border-es-pastel-lavender-fg/20 rounded-2xl p-5 sm:p-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-es-pastel-lavender-fg/15">
                              <h3 className="text-sm font-bold text-es-pastel-lavender-fg flex items-center gap-2">
                                <MessageSquareText className="w-4 h-4 shrink-0" />
                                <span>Phân tích từ gia sư AI</span>
                              </h3>

                              {/* Compact Gemini-style Mode Pill Selector (Top-Right) */}
                              <div ref={headerModeMenuRef} className="relative shrink-0">
                                <button
                                  type="button"
                                  aria-haspopup="listbox"
                                  aria-expanded={aiModePopoverAnchor === 'header'}
                                  aria-label={`Chọn chế độ AI, hiện tại: ${currentAiModeOption.pillLabel}`}
                                  onClick={() =>
                                    setAiModePopoverAnchor((prev) =>
                                      prev === 'header' ? null : 'header'
                                    )
                                  }
                                  className="min-h-[36px] px-3 rounded-full bg-[var(--es-surface-inset)] border border-es-border-hairline hover:bg-es-surface text-xs font-semibold text-es-ink inline-flex items-center gap-1.5 whitespace-nowrap es-pressable"
                                >
                                  <span>{currentAiModeOption.pillLabel}</span>
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-es-ink-muted transition-transform duration-150 ${
                                      aiModePopoverAnchor === 'header' ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {aiModePopoverAnchor === 'header' && renderAiModePopover('header')}
                              </div>
                            </div>

                            {/* Mode-switched re-analyze prompt */}
                            {!aiLoading &&
                              lastAiAnalysisMode !== null &&
                              lastAiAnalysisMode !== aiMode && (
                                <div className="rounded-xl bg-es-surface/90 border border-es-pastel-lavender-fg/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs text-es-ink-muted leading-snug">
                                    Đã chọn{' '}
                                    <span className="font-semibold text-es-ink">
                                      {currentAiModeOption.pillLabel}
                                    </span>
                                    . Bạn có thể hỏi tiếp ngay hoặc chạy lại phân tích.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleAskAI(undefined, {
                                        modeOverride: aiMode,
                                        reanalyze: true,
                                      })
                                    }
                                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-es-pastel-lavender-fg hover:opacity-90 text-es-surface text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 es-pressable"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                                    <span>Phân tích lại bằng chế độ này</span>
                                  </button>
                                </div>
                              )}

                            {/* Chat Messages + Loading & Error States */}
                            <div className="space-y-3">
                              {aiChatHistory.map((msg, idx) => (
                                <div
                                  key={idx}
                                  className={`rounded-xl p-4 text-sm leading-relaxed border ${
                                    msg.role === 'user'
                                      ? 'bg-es-surface border-es-pastel-lavender-fg/20 text-es-ink ml-6 whitespace-pre-wrap'
                                      : 'bg-es-surface border-es-border-hairline text-es-ink'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-2">
                                    <p className="text-xs font-semibold text-es-pastel-lavender-fg">
                                      {msg.role === 'user'
                                        ? 'Câu hỏi của bạn'
                                        : 'Phân tích từ gia sư AI'}
                                    </p>
                                    {msg.role === 'assistant' && msg.meta && (
                                      <span
                                        title={
                                          msg.meta.fromCache
                                            ? `Đã lưu đệm cục bộ · ${formatAiModelDisplay(msg.meta.modelUsed, msg.meta.mode).label}`
                                            : msg.meta.modelUsed
                                        }
                                        className={`font-mono tabular-nums text-[11px] font-medium ${
                                          msg.meta.fromCache
                                            ? 'text-es-pastel-mint-fg'
                                            : 'text-es-ink-subtle'
                                        }`}
                                      >
                                        {formatAiMetaBadge(msg.meta)}
                                      </span>
                                    )}
                                  </div>
                                  {msg.role === 'user' ? (
                                    <div>{msg.content}</div>
                                  ) : (
                                    <FormattedAiText content={msg.content} className="text-es-ink" />
                                  )}
                                </div>
                              ))}

                              {!aiLoading && aiChatHistory.length === 0 && aiResponse && !aiError && (
                                <div className="rounded-xl p-4 text-sm leading-relaxed border bg-es-surface border-es-border-hairline text-es-ink">
                                  <FormattedAiText content={aiResponse} className="text-es-ink" />
                                </div>
                              )}

                              {!aiLoading && aiError && (
                                <div className="bg-es-pastel-rose border border-es-pastel-rose-fg/25 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                  <p className="text-sm text-es-pastel-rose-fg leading-relaxed">
                                    {aiError}
                                  </p>
                                  <div className="flex items-center gap-2 shrink-0">
                                    {aiError.toLowerCase().includes('api key') && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSettingsSavedMessage('');
                                          setActiveToolModal('settings');
                                        }}
                                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-es-surface border border-es-pastel-rose-fg/25 text-es-pastel-rose-fg hover:bg-es-pastel-rose text-xs font-semibold whitespace-nowrap es-pressable"
                                      >
                                        Cài đặt AI
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void (aiPrompt.trim()
                                          ? handleAskAI(aiPrompt)
                                          : handleAskAI(undefined, {
                                              modeOverride: aiMode,
                                              reanalyze: aiChatHistory.length === 0,
                                            }))
                                      }
                                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-es-surface border border-es-pastel-rose-fg/25 text-es-pastel-rose-fg hover:bg-es-pastel-rose text-xs font-semibold whitespace-nowrap es-pressable"
                                    >
                                      Thử lại
                                    </button>
                                  </div>
                                </div>
                              )}

                              {aiLoading && (
                                <div
                                  className="bg-es-surface/95 border border-es-border-hairline rounded-xl p-4 space-y-3"
                                  aria-busy="true"
                                  aria-label="Đang tải phân tích từ AI"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-es-pastel-lavender-fg">
                                      Đang phân tích bằng {currentAiModeOption.pillLabel}...
                                    </span>
                                  </div>
                                  <div className="space-y-2">
                                    <div className="h-3 w-full bg-es-surface-inset rounded" />
                                    <div className="h-3 w-11/12 bg-es-surface-inset rounded" />
                                    <div className="h-3 w-4/5 bg-es-surface-inset rounded" />
                                  </div>
                                  <div className="pt-1 space-y-2">
                                    <div className="h-3 w-5/6 bg-es-surface-inset rounded" />
                                    <div className="h-3 w-2/3 bg-es-surface-inset rounded" />
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Follow-up Question Input + Inline Mode Pill Selector */}
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1">
                              <div ref={composerModeMenuRef} className="relative shrink-0">
                                <button
                                  type="button"
                                  aria-haspopup="listbox"
                                  aria-expanded={aiModePopoverAnchor === 'composer'}
                                  aria-label={`Chế độ cho câu hỏi tiếp theo: ${currentAiModeOption.pillLabel}`}
                                  onClick={() =>
                                    setAiModePopoverAnchor((prev) =>
                                      prev === 'composer' ? null : 'composer'
                                    )
                                  }
                                  className="min-h-[36px] px-3 rounded-full bg-[var(--es-surface-inset)] border border-es-border-hairline hover:bg-es-surface text-xs font-semibold text-es-ink inline-flex items-center gap-1.5 whitespace-nowrap es-pressable"
                                >
                                  <span>{currentAiModeOption.pillLabel}</span>
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-es-ink-muted transition-transform duration-150 ${
                                      aiModePopoverAnchor === 'composer' ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {aiModePopoverAnchor === 'composer' &&
                                  renderAiModePopover('composer')}
                              </div>

                              <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                                <input
                                  type="text"
                                  data-ai-input="true"
                                  placeholder="Đặt câu hỏi thêm về điểm ngữ pháp này..."
                                  value={aiPrompt}
                                  onChange={(e) => setAiPrompt(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (
                                      e.key === 'Enter' &&
                                      !e.nativeEvent.isComposing &&
                                      aiPrompt.trim() &&
                                      !aiLoading
                                    ) {
                                      e.preventDefault();
                                      void handleAskAI(aiPrompt);
                                    }
                                  }}
                                  className="flex-1 min-h-[44px] bg-es-surface border border-es-border-hairline rounded-xl px-4 py-2 text-sm text-es-ink placeholder:text-es-ink-subtle focus:outline-none focus:border-es-pastel-lavender-fg focus:ring-2 focus:ring-es-pastel-lavender-fg/20"
                                />
                                <button
                                  type="button"
                                  aria-label="Gửi câu hỏi cho AI"
                                  disabled={aiLoading || !aiPrompt.trim()}
                                  onClick={() => void handleAskAI(aiPrompt)}
                                  className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-es-pastel-lavender-fg hover:opacity-90 disabled:bg-es-surface-inset disabled:text-es-ink-subtle disabled:cursor-not-allowed text-es-surface text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 es-pressable"
                                >
                                  <Send className="w-4 h-4" />
                                  <span className="hidden sm:inline">Gửi</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </section>

                      {/* Next Question Hint (Desktop only) */}
                      <div className="hidden md:flex items-center pt-4 border-t border-es-border-hairline">
                        <p className="text-xs text-es-ink-subtle text-left">
                          Nhấn{' '}
                          <kbd className="font-mono font-semibold text-es-ink-muted px-1.5 py-0.5 bg-es-surface-inset border border-es-border-hairline rounded">
                            Enter
                          </kbd>{' '}
                          để sang câu tiếp theo
                        </p>
                      </div>
                    </div>
                  )}
                </article>
              </>
            )}
            </div>

            {!showCompletionSummary && filteredQuestionIndices.length > 0 && (
              /* Sticky Bottom Action Bar (z-[60] + safe-area-inset-bottom) */
              <div className="mt-auto sticky bottom-0 sm:bottom-3 z-[60] -mx-4 sm:mx-0 bg-es-surface/95 backdrop-blur-md border-t border-es-border-hairline sm:border sm:rounded-2xl shadow-es-float pb-[env(safe-area-inset-bottom)]">
                  <div className="max-w-3xl mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
                    {/* Left: Previous Question (←) */}
                    <button
                      type="button"
                      aria-label="Câu trước"
                      title="Câu trước"
                      disabled={!canGoPrev}
                      onClick={handlePrevQuestion}
                      className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center shrink-0 es-pressable"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    {/* Center: Compact 2-Button Reset Cluster */}
                    <div className="flex items-center gap-2 shrink-0">
                      {practiceSummaryStats.wrongCount > 0 && (
                        <button
                          type="button"
                          aria-label={`Làm lại ${practiceSummaryStats.wrongCount} câu sai`}
                          title={`Làm lại câu sai (${practiceSummaryStats.wrongCount})`}
                          onClick={() => setShowResetWrongConfirmModal(true)}
                          className="relative min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-es-pastel-rose text-es-pastel-rose-fg border border-es-pastel-rose-fg/15 hover:brightness-95 inline-flex items-center justify-center shrink-0 es-pressable"
                        >
                          <RotateCcw className="w-4 h-4 shrink-0" />
                          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-es-pastel-rose-fg text-es-surface font-mono tabular-nums text-[10px] font-bold leading-none inline-flex items-center justify-center">
                            {practiceSummaryStats.wrongCount}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        aria-label="Làm lại toàn bộ bài từ câu 1"
                        title="Làm lại tất cả từ câu 1"
                        onClick={() => setShowResetConfirmModal(true)}
                        className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-es-surface-inset text-es-ink-muted hover:text-es-ink hover:bg-es-border-hairline/40 inline-flex items-center justify-center shrink-0 es-pressable"
                      >
                        <RefreshCw className="w-4 h-4 shrink-0" />
                      </button>
                    </div>

                    {/* Right: Primary Action (Kiểm tra / Câu tiếp →) */}
                    {!isSubmitted ? (
                      <button
                        type="button"
                        disabled={!canSubmitCurrent}
                        onClick={() => void handleCheckAnswer()}
                        className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-es-cta hover:opacity-90 disabled:bg-es-surface-inset disabled:text-es-ink-subtle disabled:cursor-not-allowed text-es-cta-fg text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1.5 shrink-0 es-pressable"
                      >
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Kiểm tra</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleNextQuestion}
                        className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-es-pastel-mint-fg hover:opacity-95 text-es-surface text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1.5 shrink-0 es-pressable"
                      >
                        <span>{hasNextInFilter ? 'Câu tiếp' : 'Tổng kết'}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
            )}
          </div>
        )}
      </main>

      {/* Floating Modal: Cài đặt AI (Mode mặc định & API Key) */}
      {activeToolModal === 'settings' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-settings-title"
          onClick={() => setActiveToolModal(null)}
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-es-surface border border-es-border-hairline rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-es-float animate-modal-in"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-es-border-hairline shrink-0">
              <div>
                <h2 id="modal-settings-title" className="text-lg font-bold text-es-ink">
                  Cài đặt AI
                </h2>
                <p className="text-xs text-es-ink-subtle mt-0.5">
                  Chọn chế độ gia sư mặc định và API Key cá nhân (dùng cả khi chạy tĩnh).
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng cài đặt AI"
                onClick={() => setActiveToolModal(null)}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center shrink-0 es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-5">
              {/* Quick 3-Mode Default Selector (Synced with aiMode) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-es-ink">Chế độ AI mặc định</span>
                  <span className="text-xs font-mono tabular-nums text-es-ink-subtle">
                    {currentAiModeOption.pillLabel}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {AI_MODE_OPTIONS.map((opt) => {
                    const isSelected = aiMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          handleSelectAiMode(opt.id);
                          setSettingsSavedMessage('');
                        }}
                        className={`min-h-[44px] p-3 rounded-xl border text-left transition-all es-pressable ${
                          isSelected
                            ? 'bg-es-pastel-lavender/75 border-es-pastel-lavender-fg/35 text-es-ink shadow-es-card'
                            : 'bg-es-surface-inset/70 border-es-border-hairline text-es-ink-muted hover:bg-es-surface-inset hover:text-es-ink'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-sm font-semibold text-es-ink">
                            {opt.icon} {opt.name}
                          </span>
                          {isSelected && (
                            <Check className="w-4 h-4 text-es-pastel-lavender-fg shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] font-mono tabular-nums text-es-ink-muted mt-1 leading-snug">
                          {opt.compactDetail}
                        </p>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-es-ink-subtle">
                  Nút Dịch nghĩa trên thẻ câu hỏi luôn dùng luồng nhanh 3.1 / 3.5 Flash Lite.
                </p>
              </div>

              {/* Personal Gemini API Key */}
              <div className="space-y-2">
                <label htmlFor="gemini-api-key" className="block text-sm font-semibold text-es-ink">
                  Gemini API Key cá nhân
                </label>
                <input
                  id="gemini-api-key"
                  type="password"
                  placeholder="Nhập API Key (AIzaSy...)"
                  value={apiKeyInput}
                  onChange={(e) => {
                    setApiKeyInput(e.target.value);
                    setModelCheckError('');
                    setCheckedModelsByMode(null);
                  }}
                  className="w-full min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-4 py-2.5 text-sm font-mono text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={checkingModels}
                    onClick={() => void handleCheckAvailableModels()}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-es-surface border border-es-border-hairline hover:bg-es-surface-inset text-xs font-semibold text-es-ink inline-flex items-center gap-1.5 disabled:opacity-60 es-pressable"
                  >
                    {checkingModels ? (
                      <>
                        <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-es-ink-muted border-t-transparent animate-spin shrink-0" />
                        <span>Đang kiểm tra model...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 text-es-ink-muted shrink-0" />
                        <span>Kiểm tra Model khả dụng</span>
                      </>
                    )}
                  </button>
                  <p className="text-xs text-es-ink-subtle">
                    Key chỉ lưu cục bộ trong localStorage trên trình duyệt.
                  </p>
                </div>

                {modelCheckError && (
                  <div className="rounded-xl bg-es-pastel-rose/70 border border-es-pastel-rose-fg/20 px-3 py-2 text-xs font-medium text-es-pastel-rose-fg flex items-start gap-2">
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modelCheckError}</span>
                  </div>
                )}

                {checkedModelsByMode && (
                  <div className="rounded-xl bg-es-surface-inset/75 border border-es-border-hairline px-3.5 py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-es-pastel-mint-fg">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Model khả dụng theo API Key hiện tại</span>
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-es-ink-subtle">
                        {checkedModelsByMode.totalAvailable} model
                      </span>
                    </div>
                    <div className="space-y-1.5 text-[11px] leading-relaxed">
                      {(
                        [
                          { key: 'fast', label: '⚡ Nhanh (fast)', ids: checkedModelsByMode.fast },
                          { key: 'advanced', label: '✨ Nâng cao (advanced)', ids: checkedModelsByMode.advanced },
                          { key: 'deep', label: '🧠 Chuyên sâu (deep)', ids: checkedModelsByMode.deep },
                        ] as const
                      ).map((group) => (
                        <div key={group.key} className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2">
                          <span className="font-semibold text-es-ink shrink-0 sm:w-36">
                            {group.label}:
                          </span>
                          <span className="font-mono text-es-ink-muted break-all">
                            {group.ids.length > 0 ? group.ids.join(', ') : 'Không có model khớp'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Advanced Optional Model Override (Collapsed by default when empty) */}
              <div className="rounded-2xl border border-es-border-hairline bg-es-surface-inset/50 overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showAdvancedModelConfig}
                  onClick={() => setShowAdvancedModelConfig((prev) => !prev)}
                  className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-es-ink-muted hover:text-es-ink es-pressable"
                >
                  <span>Tùy chỉnh nâng cao (để trống để dùng theo Mode)</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                      showAdvancedModelConfig ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showAdvancedModelConfig && (
                  <div className="px-4 pb-4 pt-1 space-y-1.5 border-t border-es-border-hairline">
                    <label
                      htmlFor="gemini-model-id"
                      className="block text-xs font-semibold text-es-ink"
                    >
                      Model ID thủ công (tùy chọn)
                    </label>
                    <input
                      id="gemini-model-id"
                      type="text"
                      placeholder="Để trống để tự chạy theo Mode đã chọn"
                      value={modelIdInput}
                      onChange={(e) => setModelIdInput(e.target.value)}
                      className="w-full min-h-[44px] bg-es-surface border border-es-border-hairline rounded-xl px-3.5 py-2 text-xs font-mono text-es-ink placeholder:text-es-ink-subtle focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
                    />
                    <p className="text-[11px] text-es-ink-subtle leading-relaxed">
                      Khuyến nghị để trống để hệ thống tự động xoay vòng model theo Mode và tránh gõ nhầm model hết hạn mức (0/0).
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    saveStoredAiMode(aiMode);
                    setStoredApiKey(apiKeyInput);
                    setStoredModelId(modelIdInput);
                    setSettingsSavedMessage('Đã lưu cài đặt thành công.');
                  }}
                  className="flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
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
                    setShowAdvancedModelConfig(false);
                    setModelCheckError('');
                    setCheckedModelsByMode(null);
                    setSettingsSavedMessage('Đã xóa API Key và Model tùy chỉnh.');
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-pastel-rose/70 hover:bg-es-pastel-rose border border-es-pastel-rose-fg/20 text-es-pastel-rose-fg text-sm font-semibold es-pressable"
                >
                  Xóa Key
                </button>
              </div>

              {settingsSavedMessage && (
                <p className="text-sm font-medium text-es-pastel-mint-fg">{settingsSavedMessage}</p>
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
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-es-float animate-modal-in"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-es-border-hairline shrink-0">
              <div>
                <h2 id="modal-backup-title" className="text-lg font-bold text-es-ink">
                  Sao lưu &amp; Phục hồi dữ liệu
                </h2>
                <p className="text-xs text-es-ink-subtle mt-0.5">
                  Xuất/khôi phục toàn bộ chuyên đề, lịch sử điểm, câu đã lưu và tiến trình làm bài.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng sao lưu và phục hồi"
                onClick={() => setActiveToolModal(null)}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center shrink-0 es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-6">
              {/* Khối 1: Xuất tệp sao lưu */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-es-ink">1. Xuất tệp sao lưu (.json)</h3>
                <p className="text-sm text-es-ink-muted">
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
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold inline-flex items-center gap-2 es-pressable"
                >
                  <Download className="w-4 h-4" />
                  <span>Tải xuống tệp Backup (.json)</span>
                </button>
              </div>

              <hr className="border-es-border-hairline" />

              {/* Khối 2: Khôi phục từ bản sao lưu */}
              <div className="space-y-3.5">
                <div>
                  <h3 className="text-base font-bold text-es-ink">2. Khôi phục từ bản sao lưu</h3>
                  <p className="text-sm text-es-ink-muted mt-0.5">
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
                  className="block w-full text-sm text-es-ink-muted file:mr-4 file:min-h-[44px] file:py-2 file:px-4 file:rounded-xl file:border file:border-es-border-hairline file:text-sm file:font-semibold file:bg-es-surface-inset file:text-es-ink hover:file:bg-es-border-hairline/40"
                />

                <textarea
                  rows={3}
                  placeholder="Hoặc dán nội dung JSON sao lưu vào đây..."
                  value={backupJsonInput}
                  onChange={(e) => setBackupJsonInput(e.target.value)}
                  className="w-full bg-es-surface-inset border border-es-border-hairline rounded-xl p-3.5 text-xs font-mono text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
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
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-pastel-mint-fg hover:opacity-90 text-es-surface text-sm font-semibold inline-flex items-center gap-2 es-pressable"
                >
                  <Upload className="w-4 h-4" />
                  <span>Khôi phục từ JSON</span>
                </button>

                {backupMessage && (
                  <p
                    className={`text-sm font-medium ${
                      backupMessage.includes('thành công') ? 'text-es-pastel-mint-fg' : 'text-es-pastel-rose-fg'
                    }`}
                  >
                    {backupMessage}
                  </p>
                )}
              </div>

              <hr className="border-es-border-hairline" />

              {/* Khối 3: Nạp thêm chuyên đề mới (TopicPack) */}
              <div className="space-y-3.5">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-es-ink">3. Nạp thêm chuyên đề mới (TopicPack)</h3>
                  <p className="text-sm text-es-ink-muted">
                    Thêm một chuyên đề mới (<code className="font-mono bg-es-surface-inset text-es-ink px-1.5 py-0.5 rounded-md">{'{ topicId, topicTitle, questions: [...] }'}</code>) vào IndexedDB mà không ghi đè dữ liệu cũ.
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
                  className="block w-full text-sm text-es-ink-muted file:mr-4 file:min-h-[44px] file:py-2 file:px-4 file:rounded-xl file:border file:border-es-border-hairline file:text-sm file:font-semibold file:bg-es-surface-inset file:text-es-ink hover:file:bg-es-border-hairline/40"
                />

                <textarea
                  rows={3}
                  placeholder="Hoặc dán nội dung JSON của TopicPack vào đây..."
                  value={backupTopicJsonInput}
                  onChange={(e) => setBackupTopicJsonInput(e.target.value)}
                  className="w-full bg-es-surface-inset border border-es-border-hairline rounded-xl p-3.5 text-xs font-mono text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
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
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold inline-flex items-center gap-2 es-pressable"
                >
                  <Upload className="w-4 h-4" />
                  <span>Nạp chuyên đề</span>
                </button>

                {backupTopicMessage && (
                  <p
                    className={`text-sm font-medium ${
                      backupTopicMessage.includes('thành công') ? 'text-es-pastel-mint-fg' : 'text-es-pastel-rose-fg'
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
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-import-topic-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-4 border-b border-es-border-hairline">
              <h2 id="modal-import-topic-title" className="text-lg font-bold text-es-ink">
                Nạp chuyên đề mới (TopicPack)
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại nạp chuyên đề"
                onClick={() => setShowTopicModal(false)}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <p className="text-sm text-es-ink-muted leading-relaxed">
                Chọn tệp <code className="font-mono bg-es-surface-inset text-es-ink px-1.5 py-0.5 rounded-md">.json</code> hoặc dán trực tiếp chuỗi JSON của một chuyên đề <code className="font-mono bg-es-surface-inset text-es-ink px-1.5 py-0.5 rounded-md">{'{ topicId, topicTitle, questions: [...] }'}</code>. Chuyên đề mới sẽ được lưu nối tiếp mà không ghi đè các bộ đề cũ.
              </p>

              {/* Folder selector/input */}
              <div className="space-y-1.5">
                <label htmlFor="import-folder-input" className="block text-sm font-semibold text-es-ink">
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
                    className="flex-1 min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-3.5 py-2 text-sm text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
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
                      className="min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-3 py-2 text-sm text-es-ink focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15 sm:max-w-[200px]"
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
                <p className="text-xs text-es-ink-subtle">
                  Nếu để trống, ứng dụng sẽ tự đọc <code className="font-mono bg-es-surface-inset text-es-ink px-1 py-0.5 rounded">folderTitle</code> có sẵn trong file JSON hoặc đưa vào nhóm &quot;Chưa phân loại&quot;.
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
                className="block w-full text-sm text-es-ink-muted file:mr-4 file:min-h-[44px] file:py-2 file:px-4 file:rounded-xl file:border file:border-es-border-hairline file:text-sm file:font-semibold file:bg-es-surface-inset file:text-es-ink hover:file:bg-es-border-hairline/40"
              />

              <textarea
                rows={6}
                placeholder="Hoặc dán nội dung JSON chuyên đề vào đây..."
                value={topicJsonInput}
                onChange={(e) => setTopicJsonInput(e.target.value)}
                className="w-full bg-es-surface-inset border border-es-border-hairline rounded-xl p-3.5 text-xs font-mono text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
              />

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTopicModal(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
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
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
                >
                  Nạp chuyên đề
                </button>
              </div>

              {topicImportMessage && (
                <p
                  className={`text-sm font-medium ${
                    topicImportMessage.includes('thành công') ? 'text-es-pastel-mint-fg' : 'text-es-pastel-rose-fg'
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
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-rename-folder-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-3 border-b border-es-border-hairline">
              <h2 id="modal-rename-folder-title" className="text-lg font-bold text-es-ink">
                Đổi tên thư mục
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại đổi tên"
                onClick={() => {
                  setRenamingFolder(null);
                  setRenameFolderError('');
                }}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label htmlFor="rename-folder-input" className="block text-sm font-semibold text-es-ink">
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
                className="w-full min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-4 py-2.5 text-sm text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
              />
              {renameFolderError && (
                <p className="text-xs font-medium text-es-pastel-rose-fg">{renameFolderError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRenamingFolder(null);
                  setRenameFolderError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleRenameFolderSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
              >
                Lưu tên mới
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận xóa thư mục */}
      {deletingFolder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-folder-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-3 border-b border-es-border-hairline">
              <h2 id="modal-delete-folder-title" className="text-lg font-bold text-es-ink">
                Xác nhận xóa thư mục
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận xóa"
                onClick={() => setDeletingFolder(null)}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-es-ink">
                Bạn có chắc muốn xóa thư mục{' '}
                <span className="font-bold text-es-ink">&quot;{deletingFolder}&quot;</span>?
              </p>
              <div className="p-3.5 rounded-xl bg-es-surface-inset border border-es-border-hairline text-sm text-es-ink-muted leading-relaxed">
                Chỉ xóa vỏ thư mục, các bài tập và lịch sử điểm bên trong sẽ được chuyển về mục Chưa phân loại
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteFolder()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-pastel-rose-fg hover:opacity-90 text-es-surface text-sm font-semibold es-pressable"
              >
                Xóa thư mục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Chuyển thư mục cho TopicPack */}
      {movingTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-move-topic-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-3 border-b border-es-border-hairline">
              <h2 id="modal-move-topic-title" className="text-lg font-bold text-es-ink">
                Chuyển thư mục
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại chuyển thư mục"
                onClick={() => setMovingTopic(null)}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="text-sm text-es-ink-muted">
                Bộ đề: <span className="font-semibold text-es-ink">{movingTopic.topicTitle}</span>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="move-folder-input" className="block text-sm font-semibold text-es-ink">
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
                  className="w-full min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-4 py-2.5 text-sm text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
                />
                <datalist id="move-folder-datalist">
                  {existingFolderNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <p className="text-xs text-es-ink-subtle">
                  Để trống để chuyển bộ đề về nhóm &quot;Chưa phân loại&quot;.
                </p>
              </div>

              {/* Quick select list of existing folders */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-es-ink-muted">Chọn nhanh:</p>
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => setMoveFolderInput('')}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium es-pressable ${
                      moveFolderInput.trim() === ''
                        ? 'bg-es-cta border-es-cta text-es-cta-fg font-semibold'
                        : 'bg-es-surface-inset border-es-border-hairline text-es-ink-muted hover:text-es-ink hover:bg-es-border-hairline/40'
                    }`}
                  >
                    Chưa phân loại
                  </button>
                  {existingFolderNames.map((name) => (
                    <button
                      type="button"
                      key={name}
                      onClick={() => setMoveFolderInput(name)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium es-pressable ${
                        moveFolderInput.trim() === name
                          ? 'bg-es-cta border-es-cta text-es-cta-fg font-semibold'
                          : 'bg-es-surface-inset border-es-border-hairline text-es-ink-muted hover:text-es-ink hover:bg-es-border-hairline/40'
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
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleMoveTopicSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
              >
                Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tạo thư mục mới */}
      {showCreateFolderModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-create-folder-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-3 border-b border-es-border-hairline">
              <h2 id="modal-create-folder-title" className="text-lg font-bold text-es-ink">
                Tạo thư mục mới
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại tạo thư mục"
                onClick={() => {
                  setShowCreateFolderModal(false);
                  setCreateFolderError('');
                }}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label htmlFor="create-folder-input" className="block text-sm font-semibold text-es-ink">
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
                className="w-full min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-4 py-2.5 text-sm text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
              />
              {createFolderError && (
                <p className="text-xs font-medium text-es-pastel-rose-fg">{createFolderError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowCreateFolderModal(false);
                  setCreateFolderError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleCreateFolderSubmit}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
              >
                Tạo thư mục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Đổi tên bài tập con */}
      {renamingTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-rename-topic-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-3 border-b border-es-border-hairline">
              <h2 id="modal-rename-topic-title" className="text-lg font-bold text-es-ink">
                Đổi tên bài tập
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại đổi tên bài tập"
                onClick={() => {
                  setRenamingTopic(null);
                  setRenameTopicError('');
                }}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label htmlFor="rename-topic-input" className="block text-sm font-semibold text-es-ink">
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
                className="w-full min-h-[44px] bg-es-surface-inset border border-es-border-hairline rounded-xl px-4 py-2.5 text-sm text-es-ink placeholder:text-es-ink-subtle focus:bg-es-surface focus:outline-none focus:border-es-cta focus:ring-2 focus:ring-es-cta/15"
              />
              {renameTopicError && (
                <p className="text-xs font-medium text-es-pastel-rose-fg">{renameTopicError}</p>
              )}
              <p className="text-xs text-es-ink-subtle">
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
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleRenameTopicSubmit()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-cta hover:opacity-90 text-es-cta-fg text-sm font-semibold es-pressable"
              >
                Lưu tên mới
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận xóa bài tập con */}
      {deletingTopic && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-topic-title"
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in">
            <div className="flex items-center justify-between pb-3 border-b border-es-border-hairline">
              <h2 id="modal-delete-topic-title" className="text-lg font-bold text-es-ink">
                Xác nhận xóa bài tập
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận xóa bài tập"
                onClick={() => setDeletingTopic(null)}
                className="p-2 rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset min-h-[44px] min-w-[44px] inline-flex items-center justify-center es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-es-ink">
                Bạn có chắc muốn xóa vĩnh viễn bài tập{' '}
                <span className="font-bold text-es-ink">&quot;{deletingTopic.topicTitle}&quot;</span>?
              </p>
              <div className="p-3.5 rounded-xl bg-es-pastel-rose border border-es-pastel-rose-fg/20 text-sm text-es-pastel-rose-fg leading-relaxed">
                Hành động này sẽ xóa vĩnh viễn bộ đề gồm {deletingTopic.questions.length} câu hỏi cùng toàn bộ lịch sử điểm làm bài liên quan và không thể hoàn tác.
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingTopic(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteTopic()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-pastel-rose-fg hover:opacity-90 text-es-surface text-sm font-semibold es-pressable"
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
          className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-es-border-hairline">
              <h2 id="reset-wrong-modal-title" className="text-lg font-bold text-es-ink">
                Làm lại các câu sai?
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận làm lại câu sai"
                disabled={isResettingWrong}
                onClick={() => setShowResetWrongConfirmModal(false)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset disabled:opacity-50 es-pressable"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-sm text-es-ink leading-relaxed">
                Đặt lại{' '}
                <span className="font-bold text-es-pastel-rose-fg font-mono tabular-nums">
                  {practiceSummaryStats.wrongCount} câu làm sai
                </span>{' '}
                trong bài này để làm lại? Các câu bạn đã làm đúng sẽ được giữ nguyên.
              </p>
              <p className="text-xs text-es-ink-subtle">
                Bộ đề: <span className="font-semibold text-es-ink-muted">{selectedTopic.topicTitle}</span>
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isResettingWrong}
                onClick={() => setShowResetWrongConfirmModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold disabled:opacity-50 es-pressable"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isResettingWrong}
                onClick={() => void handleConfirmResetWrongAttempts()}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-es-pastel-rose-fg hover:opacity-90 text-es-surface text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-2 es-pressable"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>{isResettingWrong ? 'Đang đặt lại...' : 'Làm lại câu sai'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Folder Action Menu with Blurred Backdrop (z-[900]) */}
      {folderMenuOpen && activeFolderMetric && (
        <div
          className="fixed inset-0 z-[900] bg-[#1C1B18]/35 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] animate-backdrop-in"
          onClick={() => setFolderMenuOpen(false)}
        >
          <div
            role="menu"
            aria-label={`Tùy chọn thư mục ${activeFolderMetric.folderTitle}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm sm:w-80 rounded-2xl bg-es-surface border border-es-border-hairline shadow-es-float p-2 space-y-1 animate-modal-in"
          >
            <div className="px-3 py-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-es-ink-subtle truncate">
                {activeFolderMetric.folderTitle}
              </span>
              <button
                type="button"
                aria-label="Đóng menu thư mục"
                onClick={() => setFolderMenuOpen(false)}
                className="min-w-[44px] min-h-[44px] -mr-1.5 -my-1 inline-flex items-center justify-center rounded-xl text-es-ink-subtle hover:text-es-ink hover:bg-es-surface-inset shrink-0 es-pressable"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setFolderMenuOpen(false);
                setTopicJsonInput('');
                setTopicFolderInput(
                  activeFolderMetric.isUncategorized ? '' : activeFolderMetric.folderTitle
                );
                setTopicImportMessage('');
                setShowTopicModal(true);
              }}
              className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-es-ink hover:bg-es-surface-inset flex items-center gap-3 es-pressable"
            >
              <span className="w-9 h-9 rounded-xl bg-es-cta text-es-cta-fg inline-flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-sm text-es-ink leading-tight">+ Nạp chuyên đề JSON</p>
                <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Thêm bộ đề vào thư mục này</p>
              </div>
            </button>

            {!activeFolderMetric.isUncategorized && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFolderMenuOpen(false);
                    setRenamingFolder(activeFolderMetric.folderTitle);
                    setRenameFolderInput(activeFolderMetric.folderTitle);
                    setRenameFolderError('');
                  }}
                  className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-es-ink hover:bg-es-surface-inset flex items-center gap-3 es-pressable"
                >
                  <span className="w-9 h-9 rounded-xl bg-es-surface-inset text-es-ink-muted inline-flex items-center justify-center shrink-0">
                    <Pencil className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-es-ink leading-tight">Đổi tên thư mục</p>
                    <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Cập nhật tên hiển thị</p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFolderMenuOpen(false);
                    setDeletingFolder(activeFolderMetric.folderTitle);
                  }}
                  className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--es-pastel-rose-fg)] hover:bg-es-pastel-rose/70 flex items-center gap-3 es-pressable"
                >
                  <span className="w-9 h-9 rounded-xl bg-es-pastel-rose text-[var(--es-pastel-rose-fg)] inline-flex items-center justify-center shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[var(--es-pastel-rose-fg)] leading-tight">
                      Xóa thư mục
                    </p>
                    <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Chuyển các bài con ra ngoài</p>
                  </div>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Floating Topic Action Menu with Blurred Backdrop (z-[900]) */}
      {topicMenuTarget && (
        <div
          className="fixed inset-0 z-[900] bg-[#1C1B18]/35 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] animate-backdrop-in"
          onClick={() => setTopicMenuTarget(null)}
        >
          <div
            role="menu"
            aria-label={`Tùy chọn bài ${topicMenuTarget.topicTitle}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm sm:w-80 rounded-2xl bg-es-surface border border-es-border-hairline shadow-es-float p-2 space-y-1 animate-modal-in"
          >
            <div className="px-3 py-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-es-ink-subtle truncate">
                {topicMenuTarget.topicTitle}
              </span>
              <button
                type="button"
                aria-label="Đóng menu bài tập"
                onClick={() => setTopicMenuTarget(null)}
                className="min-w-[44px] min-h-[44px] -mr-1.5 -my-1 inline-flex items-center justify-center rounded-xl text-es-ink-subtle hover:text-es-ink hover:bg-es-surface-inset shrink-0 es-pressable"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = topicMenuTarget;
                setTopicMenuTarget(null);
                setMovingTopic(target);
                setMoveFolderInput(target.folderTitle ?? '');
              }}
              className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-es-ink hover:bg-es-surface-inset flex items-center gap-3 es-pressable"
            >
              <span className="w-9 h-9 rounded-xl bg-es-surface-inset text-es-ink-muted inline-flex items-center justify-center shrink-0">
                <FolderInput className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-sm text-es-ink leading-tight">Chuyển thư mục</p>
                <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Di chuyển sang thư mục khác</p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = topicMenuTarget;
                setTopicMenuTarget(null);
                setRenamingTopic(target);
                setRenameTopicInput(target.topicTitle);
                setRenameTopicError('');
              }}
              className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-es-ink hover:bg-es-surface-inset flex items-center gap-3 es-pressable"
            >
              <span className="w-9 h-9 rounded-xl bg-es-surface-inset text-es-ink-muted inline-flex items-center justify-center shrink-0">
                <Pencil className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-sm text-es-ink leading-tight">Đổi tên bài tập</p>
                <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Chỉnh sửa tiêu đề bộ đề</p>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = topicMenuTarget;
                setTopicMenuTarget(null);
                setDeletingTopic(target);
              }}
              className="w-full min-h-[46px] text-left px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--es-pastel-rose-fg)] hover:bg-es-pastel-rose/70 flex items-center gap-3 es-pressable"
            >
              <span className="w-9 h-9 rounded-xl bg-es-pastel-rose text-[var(--es-pastel-rose-fg)] inline-flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-sm text-[var(--es-pastel-rose-fg)] leading-tight">
                  Xóa bài tập
                </p>
                <p className="text-xs text-es-ink-subtle mt-0.5 truncate">Xóa vĩnh viễn khỏi bộ nhớ máy</p>
              </div>
            </button>
          </div>
        </div>
      )}

      {activeTab !== 'practice' && (
        <footer className="border-t border-es-border-hairline bg-es-surface text-es-ink-subtle py-5 text-center text-xs mt-10">
          <p>GrammarMaster MLH · Luyện Ngữ Pháp Tiếng Anh (Mai Lan Hương – Nguyễn Thanh Loan)</p>
        </footer>
      )}
    </div>
  );
}
