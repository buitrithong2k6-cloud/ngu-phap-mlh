import { GoogleGenAI, type GenerateContentConfig } from '@google/genai';
import type { AiMode, AiModeConfig, AiTextResult } from '../types/grammar';
import { getStoredApiKey, getStoredModelId, setStoredApiKey } from './apiKeyStorage';
import {
  buildAiDiagnosisCacheKey,
  getCachedAiDiagnosis,
  getStoredAiMode,
  isValidAiMode,
  saveCachedAiDiagnosis,
} from './dbService';

export type { AiMode, AiModeConfig, AiTextResult };

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DiagnoseRequest {
  question: unknown;
  userAnswer: unknown;
  followUpMessage?: string;
  chatHistory?: ChatHistoryMessage[];
  mode?: AiMode;
  bypassCache?: boolean;
}

export interface DiagnoseResponse {
  answer: string;
  text?: string;
  modelUsed?: string;
  latencyMs?: number;
  fallbackUsed?: boolean;
  fromCache?: boolean;
}

export interface WrongMistakeItem {
  prompt: string;
  userAnswer: string | string[];
  correctAnswer: string | string[];
  explanation: string;
}

export interface SummarizeMistakesRequest {
  topicTitle: string;
  wrongItems: WrongMistakeItem[];
  mode?: AiMode;
}

export interface SummarizeMistakesResponse {
  summary: string;
  text?: string;
  modelUsed?: string;
  latencyMs?: number;
  fallbackUsed?: boolean;
  fromCache?: boolean;
}

export interface TranslateQuestionRequest {
  prompt: string;
}

export interface TranslateQuestionResponse {
  translation: string;
  text?: string;
  modelUsed?: string;
  latencyMs?: number;
  fallbackUsed?: boolean;
  fromCache?: boolean;
}

export const AI_MODEL_PRIORITY_KEYWORDS: Record<AiMode, readonly string[]> = {
  fast: [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
  ],
  advanced: [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3-flash',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
  ],
  deep: [
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
  ],
};

function dedupeModels(models: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of models) {
    const cleaned = raw.replace(/^models\//i, '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function buildFallbackChainFromKeywords(keywords: readonly string[]): string[] {
  const expanded: string[] = [];
  for (const keyword of keywords) {
    expanded.push(keyword, `${keyword}-preview`);
  }
  return dedupeModels(expanded);
}

export const AI_MODEL_CHAINS: Record<AiMode, readonly string[]> = {
  fast: buildFallbackChainFromKeywords(AI_MODEL_PRIORITY_KEYWORDS.fast),
  advanced: buildFallbackChainFromKeywords(AI_MODEL_PRIORITY_KEYWORDS.advanced),
  deep: buildFallbackChainFromKeywords(AI_MODEL_PRIORITY_KEYWORDS.deep),
};

export const AI_MODE_CONFIGS: readonly AiModeConfig[] = [
  {
    id: 'fast',
    label: 'Nhanh',
    quotaLabel: '1000 lượt/ngày',
    models: AI_MODEL_CHAINS.fast,
  },
  {
    id: 'advanced',
    label: 'Nâng cao',
    quotaLabel: '20 lượt/ngày/model',
    models: AI_MODEL_CHAINS.advanced,
  },
  {
    id: 'deep',
    label: 'Chuyên sâu',
    quotaLabel: '20 lượt/ngày',
    models: AI_MODEL_CHAINS.deep,
  },
];

const LIST_MODELS_TIMEOUT_MS = 8000;
const TRANSLATE_TIMEOUT_MS = 8000;
const TRANSLATE_MAX_OUTPUT_TOKENS = 160;
const FAST_MODE_TIMEOUT_MS = 12000;
const ADVANCED_DEEP_MODE_TIMEOUT_MS = 18000;

const NON_TEXT_MODEL_MARKERS = [
  '-image',
  '-tts',
  '-live',
  '-audio',
  '-transcribe',
  'embedding',
  'imagen',
  'veo',
  'lyria',
  'robotics',
  'computer-use',
  'aqa',
] as const;

const DEPRECATED_MODEL_MARKERS = [
  'gemini-1.5-',
  'gemini-2.0-',
  'gemini-1.0-',
] as const;

const supportedModelsCache = new Map<string, string[]>();
const supportedModelsInFlight = new Map<string, Promise<string[]>>();

let backendUnavailable = false;

interface ListModelsApiModel {
  name?: unknown;
  supportedGenerationMethods?: unknown;
}

interface ListModelsApiResponse {
  models?: ListModelsApiModel[];
  nextPageToken?: unknown;
  error?: {
    code?: unknown;
    message?: unknown;
    status?: unknown;
  };
}

interface ModelAttemptFailure {
  model: string;
  reason: string;
}

function isSpecializedNonTextModel(modelId: string, keyword: string): boolean {
  const lower = modelId.toLowerCase();
  const lowerKw = keyword.toLowerCase();
  return NON_TEXT_MODEL_MARKERS.some(
    (marker) => lower.includes(marker) && !lowerKw.includes(marker)
  );
}

function isDeprecatedModelId(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-pro' || lower === 'gemini-pro-vision') {
    return true;
  }
  return DEPRECATED_MODEL_MARKERS.some((marker) => lower.startsWith(marker));
}

function rankKeywordMatch(modelId: string, keyword: string): number {
  const lower = modelId.toLowerCase();
  const kw = keyword.toLowerCase();
  if (lower === kw) return 0;
  if (lower === `${kw}-preview`) return 1;
  if (lower === `${kw}-latest`) return 2;
  if (lower.startsWith(`${kw}-`) && (kw.includes('lite') || !lower.includes('lite'))) {
    return 3;
  }
  if (kw.includes('lite') || !lower.includes('lite')) {
    return 4;
  }
  return 5;
}

export async function fetchSupportedGenerateModels(apiKey: string): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return [];
  }

  const cached = supportedModelsCache.get(trimmedKey);
  if (cached) {
    return [...cached];
  }

  const existingPromise = supportedModelsInFlight.get(trimmedKey);
  if (existingPromise) {
    return existingPromise.then((list) => [...list]);
  }

  const requestPromise = (async (): Promise<string[]> => {
    const collected: string[] = [];
    let pageToken = '';

    for (let page = 0; page < 5; page += 1) {
      const baseUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedKey)}`;
      const url = pageToken
        ? `${baseUrl}&pageToken=${encodeURIComponent(pageToken)}`
        : baseUrl;

      const controller = new AbortController();
      const timerId = setTimeout(() => controller.abort(), LIST_MODELS_TIMEOUT_MS);

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'GET',
          signal: controller.signal,
        });
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          throw new Error(`LIST_MODELS_TIMEOUT:${LIST_MODELS_TIMEOUT_MS}ms`);
        }
        throw err;
      } finally {
        clearTimeout(timerId);
      }

      let data: ListModelsApiResponse | null = null;
      try {
        data = (await response.json()) as ListModelsApiResponse;
      } catch {
        data = null;
      }

      if (!response.ok) {
        const apiMsg =
          typeof data?.error?.message === 'string' && data.error.message.trim().length > 0
            ? data.error.message.trim()
            : `HTTP ${response.status}`;
        const httpErr = new Error(apiMsg) as Error & { status?: number };
        httpErr.status = response.status;
        throw httpErr;
      }

      const models = Array.isArray(data?.models) ? data.models : [];
      for (const item of models) {
        const methods = Array.isArray(item.supportedGenerationMethods)
          ? item.supportedGenerationMethods
          : [];
        if (!methods.includes('generateContent')) {
          continue;
        }
        if (typeof item.name !== 'string') {
          continue;
        }
        const cleaned = item.name.replace(/^models\//i, '').trim();
        if (cleaned) {
          collected.push(cleaned);
        }
      }

      if (typeof data?.nextPageToken === 'string' && data.nextPageToken.trim().length > 0) {
        pageToken = data.nextPageToken.trim();
      } else {
        break;
      }
    }

    const uniqueModels = dedupeModels(collected);
    if (supportedModelsCache.size >= 10) {
      supportedModelsCache.clear();
    }
    supportedModelsCache.set(trimmedKey, uniqueModels);
    return uniqueModels;
  })();

  supportedModelsInFlight.set(trimmedKey, requestPromise);
  try {
    const result = await requestPromise;
    return [...result];
  } finally {
    supportedModelsInFlight.delete(trimmedKey);
  }
}

export function resolveModelChain(mode: AiMode, availableModels: string[]): string[] {
  const normalizedAvailable = dedupeModels(availableModels);
  if (normalizedAvailable.length === 0) {
    return [...AI_MODEL_CHAINS[mode]];
  }

  const keywords = AI_MODEL_PRIORITY_KEYWORDS[mode];
  const matched: string[] = [];

  for (const keyword of keywords) {
    const lowerKw = keyword.toLowerCase();
    const candidates = normalizedAvailable
      .filter((modelId) => {
        const lower = modelId.toLowerCase();
        return lower.includes(lowerKw) && !isSpecializedNonTextModel(modelId, keyword);
      })
      .sort((a, b) => {
        const rankDiff = rankKeywordMatch(a, keyword) - rankKeywordMatch(b, keyword);
        if (rankDiff !== 0) return rankDiff;
        if (a.length !== b.length) return a.length - b.length;
        return a.localeCompare(b);
      });

    matched.push(...candidates);
  }

  const uniqueMatched = dedupeModels(matched);
  if (uniqueMatched.length > 0) {
    return uniqueMatched;
  }

  const secondaryKeywords = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'];
  const secondaryMatched: string[] = [];
  for (const keyword of secondaryKeywords) {
    const lowerKw = keyword.toLowerCase();
    const candidates = normalizedAvailable
      .filter((modelId) => {
        const lower = modelId.toLowerCase();
        return (
          lower.includes(lowerKw) &&
          !isSpecializedNonTextModel(modelId, keyword) &&
          !isDeprecatedModelId(modelId)
        );
      })
      .sort((a, b) => {
        const rankDiff = rankKeywordMatch(a, keyword) - rankKeywordMatch(b, keyword);
        if (rankDiff !== 0) return rankDiff;
        return a.localeCompare(b);
      });
    secondaryMatched.push(...candidates);
  }

  const uniqueSecondary = dedupeModels(secondaryMatched);
  if (uniqueSecondary.length > 0) {
    return uniqueSecondary;
  }

  return [...AI_MODEL_CHAINS[mode]];
}

export async function fetchSupportedModelsViaServer(): Promise<string[]> {
  if (isGithubPagesHost() || backendUnavailable) {
    return [];
  }
  const response = await fetch('/api/ai/models', { method: 'GET' });
  if (response.status === 404 || response.status === 405) {
    backendUnavailable = true;
    return [];
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const serverError =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : undefined;
    throw buildVietnameseHttpError(response.status, serverError);
  }
  if (
    typeof data === 'object' &&
    data !== null &&
    'models' in data &&
    Array.isArray((data as { models: unknown }).models)
  ) {
    return dedupeModels(
      (data as { models: unknown[] }).models.filter((item): item is string => typeof item === 'string')
    );
  }
  return [];
}

export function saveTrimmedApiKey(rawKey: string): void {
  setStoredApiKey(rawKey.trim());
}

export function getTrimmedApiKey(): string {
  return getStoredApiKey().trim();
}

export function isBackendUnavailable(): boolean {
  return backendUnavailable;
}

function isGithubPagesHost(): boolean {
  if (typeof window === 'undefined' || !window.location?.hostname) {
    return false;
  }
  return window.location.hostname.toLowerCase().endsWith('.github.io');
}

function shouldSkipBackendFetch(apiKey: string): boolean {
  if (isGithubPagesHost()) {
    backendUnavailable = true;
    return true;
  }
  if (backendUnavailable && apiKey.length > 0) {
    return true;
  }
  return false;
}

function resolveAiMode(mode?: AiMode): AiMode {
  if (isValidAiMode(mode)) {
    return mode;
  }
  return getStoredAiMode();
}

function getModeTimeoutMs(mode: AiMode, overrideTimeoutMs?: number): number {
  if (typeof overrideTimeoutMs === 'number' && overrideTimeoutMs > 0) {
    return overrideTimeoutMs;
  }
  return mode === 'fast' ? FAST_MODE_TIMEOUT_MS : ADVANCED_DEEP_MODE_TIMEOUT_MS;
}

function getErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const record = err as Record<string, unknown>;
    if (typeof record.status === 'number') return record.status;
    if (typeof record.statusCode === 'number') return record.statusCode;
    if (typeof record.code === 'number') return record.code;
    if (typeof record.error === 'object' && record.error !== null) {
      const nested = record.error as Record<string, unknown>;
      if (typeof nested.code === 'number') return nested.code;
      if (typeof nested.status === 'number') return nested.status;
    }
  }
  return 0;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null) {
    const record = err as Record<string, unknown>;
    if (typeof record.message === 'string') return record.message;
  }
  return String(err ?? '');
}

function isInvalidApiKeyError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 401 || status === 403) {
    return true;
  }
  const msg = getErrorMessage(err).toLowerCase();
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key') ||
    msg.includes('permission_denied') ||
    msg.includes('permission denied')
  );
}

function shouldJumpToNextModel(err: unknown): boolean {
  if (isInvalidApiKeyError(err)) {
    return false;
  }
  const status = getErrorStatus(err);
  if (
    status === 429 ||
    status === 503 ||
    status === 504 ||
    status === 502 ||
    status === 500 ||
    status === 404 ||
    status === 400
  ) {
    return true;
  }
  const msg = getErrorMessage(err).toLowerCase();
  return (
    msg.includes('ai_model_timeout') ||
    msg.includes('ai_empty_response') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('abort') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('502') ||
    msg.includes('500') ||
    msg.includes('404') ||
    msg.includes('400') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('internal') ||
    msg.includes('network') ||
    msg.includes('fetch')
  );
}

function summarizeModelErrorReason(err: unknown): string {
  const status = getErrorStatus(err);
  const msg = getErrorMessage(err).toLowerCase();

  if (
    msg.includes('ai_model_timeout') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('abort') ||
    msg.includes('deadline_exceeded')
  ) {
    return 'timeout';
  }
  if (status === 404 || msg.includes('not_found') || msg.includes('not found') || msg.includes('404')) {
    return '404';
  }
  if (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  ) {
    return '429';
  }
  if (status === 503 || msg.includes('503') || msg.includes('unavailable') || msg.includes('overloaded')) {
    return '503';
  }
  if (status === 504 || msg.includes('504')) {
    return '504';
  }
  if (status === 502 || msg.includes('502')) {
    return '502';
  }
  if (status === 400 || msg.includes('400')) {
    return '400';
  }
  if (msg.includes('ai_empty_response')) {
    return 'phản hồi rỗng';
  }
  if (status > 0) {
    return `lỗi ${status}`;
  }
  return 'lỗi mạng';
}

function buildAllModelsFailedError(failedAttempts: readonly ModelAttemptFailure[]): Error {
  const triedSummary = failedAttempts
    .map((item) => `${item.model} (${item.reason})`)
    .join(', ');
  return new Error(
    triedSummary
      ? `Tất cả model AI đều thất bại. Đã thử: ${triedSummary}.`
      : 'Không thể kết nối tới các model Gemini. Vui lòng thử lại sau.'
  );
}

function buildVietnameseHttpError(status: number, serverMessage?: string): Error {
  if (serverMessage && serverMessage.trim().length > 0) {
    return new Error(serverMessage.trim());
  }
  if (status === 401) {
    return new Error('Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.');
  }
  if (status === 403) {
    return new Error('API Key không có quyền truy cập dịch vụ Gemini. Vui lòng kiểm tra lại Key.');
  }
  if (status === 429) {
    return new Error('Hệ thống AI đang quá tải hoặc vượt giới hạn lượt gọi. Vui lòng thử lại sau ít phút.');
  }
  if (status >= 500) {
    return new Error('Máy chủ AI tạm thời gặp sự cố. Vui lòng thử lại sau.');
  }
  return new Error(`Yêu cầu AI thất bại (mã lỗi ${status}).`);
}

function buildBrowserDiagnosePrompt(payload: DiagnoseRequest): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'Bạn là trợ lý giảng dạy ngữ pháp tiếng Anh theo giáo trình Mai Lan Hương. Trả lời bằng tiếng Việt ngắn gọn, rõ công thức, chỉ thẳng lỗi sai của học sinh và mẹo ghi nhớ nhanh.';

  const historyBlock =
    Array.isArray(payload.chatHistory) && payload.chatHistory.length > 0
      ? `\nLịch sử trao đổi trước đó:\n${payload.chatHistory
          .map((m) => `- ${m.role === 'user' ? 'Học sinh' : 'Trợ lý'}: ${m.content}`)
          .join('\n')}\n`
      : '';

  const baseContext = `
Thông tin câu hỏi ngữ pháp:
- Câu hỏi: ${JSON.stringify(payload.question)}
- Câu trả lời của học sinh: ${JSON.stringify(payload.userAnswer)}
${historyBlock}`.trim();

  if (payload.followUpMessage && payload.followUpMessage.trim().length > 0) {
    return {
      systemInstruction,
      prompt: `${baseContext}\n\nCâu hỏi thắc mắc tiếp theo của học sinh: "${payload.followUpMessage.trim()}"\nHãy giải đáp ngắn gọn, rõ công thức và đi thẳng vào trọng tâm.`,
    };
  }

  return {
    systemInstruction,
    prompt: `${baseContext}\n\nHãy phân tích ngắn gọn bằng tiếng Việt:\n1. Vì sao đáp án của học sinh đúng hoặc sai.\n2. Công thức ngữ pháp cốt lõi áp dụng cho câu này.\n3. Lưu ý nhanh để không mắc lỗi tương tự.`,
  };
}

function formatBrowserAnswerValue(val: unknown): string {
  if (Array.isArray(val)) {
    return val.map((item) => String(item ?? '').trim()).join(' | ');
  }
  if (typeof val === 'string') {
    return val.trim() || '(bỏ trống)';
  }
  return String(val ?? '').trim() || '(bỏ trống)';
}

function buildBrowserSummarizeMistakesPrompt(payload: SummarizeMistakesRequest): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'Bạn là trợ lý giảng dạy ngữ pháp tiếng Anh theo giáo trình Mai Lan Hương. Trả lời bằng tiếng Việt ngắn gọn, rõ công thức, đúng trọng tâm và dễ nhớ.';

  const topicTitle = payload.topicTitle.trim() || 'Bài luyện tập ngữ pháp';
  const formattedItems = payload.wrongItems
    .map((item, idx) => {
      return [
        `Câu ${idx + 1}: ${item.prompt}`,
        `- Đáp án của học sinh: ${formatBrowserAnswerValue(item.userAnswer)}`,
        `- Đáp án đúng: ${formatBrowserAnswerValue(item.correctAnswer)}`,
        `- Giải thích gốc: ${item.explanation || '(không có)'}`,
      ].join('\n');
    })
    .join('\n\n');

  const prompt = `
Chuyên đề: ${topicTitle}
Số câu làm sai: ${payload.wrongItems.length}

Danh sách các câu sai:
${formattedItems}

Hãy phân tích ngắn gọn bằng tiếng Việt theo đúng 2 phần rõ ràng:
1. Các lỗi sai phổ biến nhất mà người dùng hay lặp lại trong bài vừa làm.
2. 2–3 điểm ngữ pháp cốt lõi cần ôn kỹ lại kèm ví dụ ngắn minh họa cho từng điểm.
`.trim();

  return { systemInstruction, prompt };
}

function buildBrowserTranslatePrompt(sourcePrompt: string): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'Bạn là dịch giả chuyên dịch câu bài tập ngữ pháp tiếng Anh sang tiếng Việt tự nhiên, sát ngữ cảnh ngữ pháp. Chỉ trả về duy nhất bản dịch tiếng Việt thuần văn bản, tuyệt đối không dùng Markdown (không **, *, _, #, `), không dùng ký tự $, không giải thích thêm và không chèn nhãn mở đầu.';

  const prompt = `Hãy dịch câu bài tập tiếng Anh sau sang tiếng Việt thật tự nhiên và sát ngữ cảnh ngữ pháp. Nếu câu có chỗ trống dạng {{1}}, {{2}} hoặc kèm từ gợi ý trong ngoặc như {{1}} (verb), hãy dịch mượt theo nghĩa hoàn chỉnh của câu (không giữ lại ký hiệu {{1}} hay từ gợi ý tiếng Anh trong bản dịch). Chỉ trả về duy nhất bản dịch tiếng Việt thuần văn bản, không markdown, không ký tự $:

${sourcePrompt.trim()}`;

  return { systemInstruction, prompt };
}

function cleanBrowserTranslationOutput(rawText: string): string {
  return rawText
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/[*_`#$]+/g, '')
    .replace(/^\s*(?:bản dịch|dịch nghĩa|tiếng việt)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface BrowserGeminiOptions {
  mode?: AiMode;
  perModelTimeoutMs?: number;
  maxOutputTokens?: number;
  allowCustomModelOverride?: boolean;
}

async function generateSingleModelWithTimeout(
  ai: GoogleGenAI,
  modelName: string,
  prompt: string,
  config: GenerateContentConfig,
  timeoutMs: number
): Promise<string> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  const requestPromise = ai.models.generateContent({
    model: modelName,
    contents: prompt,
    config: {
      ...config,
      abortSignal: controller.signal,
    },
  });

  // Prevent unhandled rejections if timeout wins the race
  requestPromise.catch(() => {});

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      reject(new Error(`AI_MODEL_TIMEOUT:${modelName}:${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([requestPromise, timeoutPromise]);
    if (response && typeof response.text === 'string' && response.text.trim().length > 0) {
      return response.text;
    }
    throw new Error(`AI_EMPTY_RESPONSE:${modelName}`);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

async function callBrowserGeminiText(
  systemInstruction: string,
  prompt: string,
  options: BrowserGeminiOptions = {}
): Promise<AiTextResult> {
  const apiKey = getTrimmedApiKey();
  if (!apiKey) {
    throw new Error('Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.');
  }

  const mode: AiMode = isValidAiMode(options.mode) ? options.mode : 'fast';

  let availableModels: string[] = [];
  try {
    availableModels = await fetchSupportedGenerateModels(apiKey);
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      throw new Error('Gemini API Key cá nhân không hợp lệ. Vui lòng kiểm tra lại trong mục Cài đặt.');
    }
    console.warn(
      `Không thể lấy danh sách ListModels (${getErrorMessage(err)}), chuyển sang danh sách model dự phòng.`
    );
  }

  const resolvedChain = resolveModelChain(mode, availableModels);
  const customModel = options.allowCustomModelOverride ? getStoredModelId().trim() : '';
  const modelsToTry = dedupeModels(
    customModel ? [customModel, ...resolvedChain] : resolvedChain
  );

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const baseConfig: GenerateContentConfig = {
    systemInstruction,
    ...(typeof options.maxOutputTokens === 'number' && options.maxOutputTokens > 0
      ? { maxOutputTokens: options.maxOutputTokens }
      : {}),
  };

  const startedAt = Date.now();
  const failedAttempts: ModelAttemptFailure[] = [];

  for (let idx = 0; idx < modelsToTry.length; idx += 1) {
    const modelName = modelsToTry[idx];
    const timeoutMs = getModeTimeoutMs(mode, options.perModelTimeoutMs);

    try {
      const text = await generateSingleModelWithTimeout(
        ai,
        modelName,
        prompt,
        baseConfig,
        timeoutMs
      );
      return {
        text,
        modelUsed: modelName,
        latencyMs: Math.max(0, Date.now() - startedAt),
        fallbackUsed: idx > 0,
        fromCache: false,
      };
    } catch (err: unknown) {
      if (isInvalidApiKeyError(err)) {
        throw new Error('Gemini API Key cá nhân không hợp lệ. Vui lòng kiểm tra lại trong mục Cài đặt.');
      }

      const reason = summarizeModelErrorReason(err);
      failedAttempts.push({ model: modelName, reason });

      if (shouldJumpToNextModel(err)) {
        console.warn(
          `Model ${modelName} gặp lỗi (${reason}: ${getErrorMessage(err)}), chuyển sang model kế tiếp.`
        );
        continue;
      }
      throw err;
    }
  }

  throw buildAllModelsFailedError(failedAttempts);
}

async function callBrowserGeminiFallback(payload: DiagnoseRequest): Promise<DiagnoseResponse> {
  const effectiveMode = resolveAiMode(payload.mode);
  const { systemInstruction, prompt } = buildBrowserDiagnosePrompt(payload);
  const result = await callBrowserGeminiText(systemInstruction, prompt, {
    mode: effectiveMode,
    allowCustomModelOverride: !payload.mode,
  });
  return {
    answer: result.text,
    text: result.text,
    modelUsed: result.modelUsed,
    latencyMs: result.latencyMs,
    fallbackUsed: result.fallbackUsed,
    fromCache: false,
  };
}

async function callBrowserSummarizeMistakesFallback(
  payload: SummarizeMistakesRequest
): Promise<SummarizeMistakesResponse> {
  if (!Array.isArray(payload.wrongItems) || payload.wrongItems.length === 0) {
    throw new Error('Thiếu danh sách câu sai để AI tổng kết.');
  }
  const effectiveMode = resolveAiMode(payload.mode);
  const { systemInstruction, prompt } = buildBrowserSummarizeMistakesPrompt(payload);
  const result = await callBrowserGeminiText(systemInstruction, prompt, {
    mode: effectiveMode,
    allowCustomModelOverride: !payload.mode,
  });
  return {
    summary: result.text,
    text: result.text,
    modelUsed: result.modelUsed,
    latencyMs: result.latencyMs,
    fallbackUsed: result.fallbackUsed,
    fromCache: false,
  };
}

async function callBrowserTranslateFallback(
  payload: TranslateQuestionRequest
): Promise<TranslateQuestionResponse> {
  const sourcePrompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
  if (!sourcePrompt) {
    throw new Error('Thiếu nội dung câu hỏi cần dịch.');
  }
  const { systemInstruction, prompt } = buildBrowserTranslatePrompt(sourcePrompt);
  const result = await callBrowserGeminiText(systemInstruction, prompt, {
    mode: 'fast',
    perModelTimeoutMs: TRANSLATE_TIMEOUT_MS,
    maxOutputTokens: TRANSLATE_MAX_OUTPUT_TOKENS,
    allowCustomModelOverride: false,
  });
  const translation = cleanBrowserTranslationOutput(result.text);
  if (!translation) {
    throw new Error('Không nhận được bản dịch hợp lệ từ Gemini AI.');
  }
  return {
    translation,
    text: translation,
    modelUsed: result.modelUsed,
    latencyMs: result.latencyMs,
    fallbackUsed: result.fallbackUsed,
    fromCache: false,
  };
}

async function runBrowserFallbackForEndpoint<TReq, TRes>(
  endpoint: string,
  payload: TReq
): Promise<TRes | null> {
  if (endpoint.endsWith('/api/ai/diagnose')) {
    return (await callBrowserGeminiFallback(payload as unknown as DiagnoseRequest)) as unknown as TRes;
  }
  if (endpoint.endsWith('/api/ai/summarize-mistakes')) {
    return (await callBrowserSummarizeMistakesFallback(
      payload as unknown as SummarizeMistakesRequest
    )) as unknown as TRes;
  }
  if (endpoint.endsWith('/api/ai/translate')) {
    return (await callBrowserTranslateFallback(
      payload as unknown as TranslateQuestionRequest
    )) as unknown as TRes;
  }
  return null;
}

export async function postAiJson<TReq, TRes>(
  endpoint: string,
  payload: TReq
): Promise<TRes> {
  const apiKey = getTrimmedApiKey();

  if (shouldSkipBackendFetch(apiKey)) {
    const directRes = await runBrowserFallbackForEndpoint<TReq, TRes>(endpoint, payload);
    if (directRes !== null) {
      return directRes;
    }
    throw new Error('Không tìm thấy dịch vụ AI trên máy chủ tĩnh.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['x-gemini-api-key'] = apiKey;
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    const fallbackRes = await runBrowserFallbackForEndpoint<TReq, TRes>(endpoint, payload);
    if (fallbackRes !== null) {
      return fallbackRes;
    }
    throw new Error('Không thể kết nối tới máy chủ AI. Vui lòng kiểm tra kết nối mạng.');
  }

  if (response.status === 404 || response.status === 405) {
    backendUnavailable = true;
    const fallbackRes = await runBrowserFallbackForEndpoint<TReq, TRes>(endpoint, payload);
    if (fallbackRes !== null) {
      return fallbackRes;
    }
    throw new Error('Không tìm thấy dịch vụ AI trên máy chủ tĩnh.');
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const serverError =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : undefined;
    throw buildVietnameseHttpError(response.status, serverError);
  }

  return data as TRes;
}

function extractQuestionId(question: unknown): string | null {
  if (typeof question === 'object' && question !== null && 'id' in question) {
    const id = (question as { id: unknown }).id;
    if (typeof id === 'string' && id.trim().length > 0) {
      return id.trim();
    }
  }
  return null;
}

function normalizeAiTextResult(
  fallbackText: string,
  metaSource: {
    text?: string;
    modelUsed?: string;
    latencyMs?: number;
    fallbackUsed?: boolean;
    fromCache?: boolean;
  },
  fallbackLatencyMs: number,
  defaultModel: string
): AiTextResult {
  const text =
    typeof metaSource.text === 'string' && metaSource.text.length > 0
      ? metaSource.text
      : fallbackText;
  return {
    text,
    modelUsed:
      typeof metaSource.modelUsed === 'string' && metaSource.modelUsed.trim().length > 0
        ? metaSource.modelUsed.trim()
        : defaultModel,
    latencyMs:
      typeof metaSource.latencyMs === 'number' && Number.isFinite(metaSource.latencyMs)
        ? Math.max(0, Math.round(metaSource.latencyMs))
        : Math.max(0, Math.round(fallbackLatencyMs)),
    ...(typeof metaSource.fallbackUsed === 'boolean'
      ? { fallbackUsed: metaSource.fallbackUsed }
      : {}),
    ...(typeof metaSource.fromCache === 'boolean' ? { fromCache: metaSource.fromCache } : {}),
  };
}

export async function diagnoseGrammarWithMeta(payload: DiagnoseRequest): Promise<AiTextResult> {
  const effectiveMode = resolveAiMode(payload.mode);
  const hasFollowUp =
    typeof payload.followUpMessage === 'string' && payload.followUpMessage.trim().length > 0;
  const questionId = !hasFollowUp ? extractQuestionId(payload.question) : null;
  const cacheKey = questionId
    ? buildAiDiagnosisCacheKey(questionId, payload.userAnswer, effectiveMode)
    : null;

  if (cacheKey && !payload.bypassCache) {
    const cached = getCachedAiDiagnosis(cacheKey);
    if (cached) {
      return {
        text: cached.text,
        modelUsed: cached.modelUsed,
        latencyMs: 0,
        fallbackUsed: cached.fallbackUsed,
        fromCache: true,
      };
    }
  }

  const startedAt = Date.now();
  const res = await postAiJson<DiagnoseRequest, DiagnoseResponse>('/api/ai/diagnose', {
    ...payload,
    mode: effectiveMode,
  });

  const result = normalizeAiTextResult(
    res.answer,
    res,
    Date.now() - startedAt,
    AI_MODEL_CHAINS[effectiveMode][0]
  );

  if (cacheKey && result.text.trim().length > 0) {
    saveCachedAiDiagnosis(cacheKey, {
      text: result.text,
      modelUsed: result.modelUsed,
      latencyMs: result.latencyMs,
      mode: effectiveMode,
      fallbackUsed: result.fallbackUsed,
    });
  }

  return result;
}

export async function summarizeMistakesWithMeta(
  payload: SummarizeMistakesRequest
): Promise<AiTextResult> {
  const effectiveMode = resolveAiMode(payload.mode);
  const startedAt = Date.now();
  const res = await postAiJson<SummarizeMistakesRequest, SummarizeMistakesResponse>(
    '/api/ai/summarize-mistakes',
    {
      ...payload,
      mode: effectiveMode,
    }
  );
  return normalizeAiTextResult(
    res.summary,
    res,
    Date.now() - startedAt,
    AI_MODEL_CHAINS[effectiveMode][0]
  );
}

export async function translateQuestionPromptWithMeta(
  payload: TranslateQuestionRequest
): Promise<AiTextResult> {
  const startedAt = Date.now();
  const res = await postAiJson<TranslateQuestionRequest, TranslateQuestionResponse>(
    '/api/ai/translate',
    payload
  );
  return normalizeAiTextResult(
    res.translation,
    res,
    Date.now() - startedAt,
    AI_MODEL_CHAINS.fast[0]
  );
}

export function diagnoseGrammar(
  payload: DiagnoseRequest & { includeMeta: true }
): Promise<AiTextResult>;
export function diagnoseGrammar(payload: DiagnoseRequest): Promise<string>;
export async function diagnoseGrammar(
  payload: DiagnoseRequest & { includeMeta?: boolean }
): Promise<string | AiTextResult> {
  const result = await diagnoseGrammarWithMeta(payload);
  return payload.includeMeta ? result : result.text;
}

export function summarizeMistakes(
  payload: SummarizeMistakesRequest & { includeMeta: true }
): Promise<AiTextResult>;
export function summarizeMistakes(payload: SummarizeMistakesRequest): Promise<string>;
export async function summarizeMistakes(
  payload: SummarizeMistakesRequest & { includeMeta?: boolean }
): Promise<string | AiTextResult> {
  const result = await summarizeMistakesWithMeta(payload);
  return payload.includeMeta ? result : result.text;
}

export function translateQuestionPrompt(
  payload: TranslateQuestionRequest & { includeMeta: true }
): Promise<AiTextResult>;
export function translateQuestionPrompt(payload: TranslateQuestionRequest): Promise<string>;
export async function translateQuestionPrompt(
  payload: TranslateQuestionRequest & { includeMeta?: boolean }
): Promise<string | AiTextResult> {
  const result = await translateQuestionPromptWithMeta(payload);
  return payload.includeMeta ? result : result.text;
}
