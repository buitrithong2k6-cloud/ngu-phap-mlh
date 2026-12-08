import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, type GenerateContentConfig } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type AiMode = 'fast' | 'advanced' | 'deep';

export interface AiGenerationResult {
  text: string;
  modelUsed: string;
  latencyMs: number;
  fallbackUsed: boolean;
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

const VALID_AI_MODES: ReadonlySet<AiMode> = new Set(['fast', 'advanced', 'deep']);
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

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DiagnoseRequestPayload {
  question: unknown;
  userAnswer: unknown;
  followUpMessage?: string;
  chatHistory?: ChatHistoryMessage[];
  mode?: AiMode;
}

export interface WrongMistakeItem {
  prompt: string;
  userAnswer: string | string[];
  correctAnswer: string | string[];
  explanation: string;
}

export interface SummarizeMistakesRequestPayload {
  topicTitle: string;
  wrongItems: WrongMistakeItem[];
  mode?: AiMode;
}

export interface TranslateRequestPayload {
  prompt: string;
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

      let response: globalThis.Response;
      try {
        response = await fetch(url, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent': 'aistudio-build',
          },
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
    if (supportedModelsCache.size >= 20) {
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

function resolveRequestMode(rawMode: unknown): AiMode {
  if (typeof rawMode === 'string' && VALID_AI_MODES.has(rawMode as AiMode)) {
    return rawMode as AiMode;
  }
  return 'fast';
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

function shouldFallbackToNextModel(err: unknown): boolean {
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
    msg.includes('fetch') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound')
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

function buildAllModelsFailedError(
  failedAttempts: readonly ModelAttemptFailure[]
): Error & { status?: number } {
  const triedSummary = failedAttempts
    .map((item) => `${item.model} (${item.reason})`)
    .join(', ');
  const err = new Error(
    triedSummary
      ? `Tất cả model AI đều thất bại. Đã thử: ${triedSummary}.`
      : 'Tất cả các model Gemini đều không thể phản hồi. Vui lòng thử lại sau.'
  ) as Error & { status?: number };
  const allRateLimited =
    failedAttempts.length > 0 && failedAttempts.every((item) => item.reason === '429');
  err.status = allRateLimited ? 429 : 502;
  return err;
}

async function generateSingleModelWithTimeout(
  ai: GoogleGenAI,
  modelName: string,
  contents: string,
  config: GenerateContentConfig,
  timeoutMs: number
): Promise<string> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  const requestPromise = ai.models.generateContent({
    model: modelName,
    contents,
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

async function generateWithModeFallback(
  ai: GoogleGenAI,
  apiKey: string,
  params: {
    contents: string;
    config: GenerateContentConfig;
    mode: AiMode;
    perModelTimeoutMs?: number;
  }
): Promise<AiGenerationResult> {
  let availableModels: string[] = [];
  try {
    availableModels = await fetchSupportedGenerateModels(apiKey);
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      const authErr = new Error(
        'Gemini API Key không hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong mục Cài đặt.'
      ) as Error & { status?: number };
      authErr.status = getErrorStatus(err) === 403 ? 403 : 401;
      throw authErr;
    }
    console.warn(
      `Không thể lấy danh sách ListModels (${getErrorMessage(err)}), chuyển sang danh sách model dự phòng.`
    );
  }

  const modelsToTry = dedupeModels(resolveModelChain(params.mode, availableModels));
  const startedAt = Date.now();
  const failedAttempts: ModelAttemptFailure[] = [];

  for (let idx = 0; idx < modelsToTry.length; idx += 1) {
    const modelName = modelsToTry[idx];
    const timeoutMs = getModeTimeoutMs(params.mode, params.perModelTimeoutMs);

    try {
      const text = await generateSingleModelWithTimeout(
        ai,
        modelName,
        params.contents,
        params.config,
        timeoutMs
      );
      return {
        text,
        modelUsed: modelName,
        latencyMs: Math.max(0, Date.now() - startedAt),
        fallbackUsed: idx > 0,
      };
    } catch (err: unknown) {
      if (isInvalidApiKeyError(err)) {
        const authErr = new Error(
          'Gemini API Key không hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong mục Cài đặt.'
        ) as Error & { status?: number };
        authErr.status = getErrorStatus(err) === 403 ? 403 : 401;
        throw authErr;
      }

      const reason = summarizeModelErrorReason(err);
      failedAttempts.push({ model: modelName, reason });

      if (shouldFallbackToNextModel(err)) {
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

function resolveRequestApiKey(req: Request): string {
  const customKey = req.header('x-gemini-api-key')?.trim() ?? '';
  const envKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  return (customKey || envKey).trim();
}

export function resolveGeminiClient(req: Request): GoogleGenAI | null {
  const apiKey = resolveRequestApiKey(req);

  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildDiagnosePrompt(body: DiagnoseRequestPayload): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'Bạn là trợ lý giảng dạy ngữ pháp tiếng Anh theo giáo trình Mai Lan Hương. Trả lời bằng tiếng Việt ngắn gọn, rõ công thức, chỉ thẳng lỗi sai của học sinh và mẹo ghi nhớ nhanh.';

  const historyBlock =
    Array.isArray(body.chatHistory) && body.chatHistory.length > 0
      ? `\nLịch sử trao đổi trước đó:\n${body.chatHistory
          .map((m) => `- ${m.role === 'user' ? 'Học sinh' : 'Trợ lý'}: ${m.content}`)
          .join('\n')}\n`
      : '';

  const baseContext = `
Thông tin câu hỏi ngữ pháp:
- Câu hỏi: ${JSON.stringify(body.question)}
- Câu trả lời của học sinh: ${JSON.stringify(body.userAnswer)}
${historyBlock}`.trim();

  if (body.followUpMessage && body.followUpMessage.trim().length > 0) {
    return {
      systemInstruction,
      prompt: `${baseContext}\n\nCâu hỏi thắc mắc tiếp theo của học sinh: "${body.followUpMessage.trim()}"\nHãy giải đáp ngắn gọn, rõ công thức và đi thẳng vào trọng tâm.`,
    };
  }

  return {
    systemInstruction,
    prompt: `${baseContext}\n\nHãy phân tích ngắn gọn bằng tiếng Việt:\n1. Vì sao đáp án của học sinh đúng hoặc sai.\n2. Công thức ngữ pháp cốt lõi áp dụng cho câu này.\n3. Lưu ý nhanh để không mắc lỗi tương tự.`,
  };
}

function formatAnswerValue(val: unknown): string {
  if (Array.isArray(val)) {
    return val.map((item) => String(item ?? '').trim()).join(' | ');
  }
  if (typeof val === 'string') {
    return val.trim() || '(bỏ trống)';
  }
  return String(val ?? '').trim() || '(bỏ trống)';
}

function buildSummarizeMistakesPrompt(body: SummarizeMistakesRequestPayload): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'Bạn là trợ lý giảng dạy ngữ pháp tiếng Anh theo giáo trình Mai Lan Hương. Trả lời bằng tiếng Việt ngắn gọn, rõ công thức, đúng trọng tâm và dễ nhớ.';

  const topicTitle = body.topicTitle.trim() || 'Bài luyện tập ngữ pháp';
  const formattedItems = body.wrongItems
    .map((item, idx) => {
      return [
        `Câu ${idx + 1}: ${item.prompt}`,
        `- Đáp án của học sinh: ${formatAnswerValue(item.userAnswer)}`,
        `- Đáp án đúng: ${formatAnswerValue(item.correctAnswer)}`,
        `- Giải thích gốc: ${item.explanation || '(không có)'}`,
      ].join('\n');
    })
    .join('\n\n');

  const prompt = `
Chuyên đề: ${topicTitle}
Số câu làm sai: ${body.wrongItems.length}

Danh sách các câu sai:
${formattedItems}

Hãy phân tích ngắn gọn bằng tiếng Việt theo đúng 2 phần rõ ràng:
1. Các lỗi sai phổ biến nhất mà người dùng hay lặp lại trong bài vừa làm.
2. 2–3 điểm ngữ pháp cốt lõi cần ôn kỹ lại kèm ví dụ ngắn minh họa cho từng điểm.
`.trim();

  return { systemInstruction, prompt };
}

function buildTranslatePrompt(sourcePrompt: string): {
  systemInstruction: string;
  prompt: string;
} {
  const systemInstruction =
    'Bạn là dịch giả chuyên dịch câu bài tập ngữ pháp tiếng Anh sang tiếng Việt tự nhiên, sát ngữ cảnh ngữ pháp. Chỉ trả về duy nhất bản dịch tiếng Việt thuần văn bản, tuyệt đối không dùng Markdown (không **, *, _, #, `), không dùng ký tự $, không giải thích thêm và không chèn nhãn mở đầu.';

  const prompt = `Hãy dịch câu bài tập tiếng Anh sau sang tiếng Việt thật tự nhiên và sát ngữ cảnh ngữ pháp. Nếu câu có chỗ trống dạng {{1}}, {{2}} hoặc kèm từ gợi ý trong ngoặc như {{1}} (verb), hãy dịch mượt theo nghĩa hoàn chỉnh của câu (không giữ lại ký hiệu {{1}} hay từ gợi ý tiếng Anh trong bản dịch). Chỉ trả về duy nhất bản dịch tiếng Việt thuần văn bản, không markdown, không ký tự $:

${sourcePrompt.trim()}`;

  return { systemInstruction, prompt };
}

function cleanTranslationOutput(rawText: string): string {
  return rawText
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/[*_`#$]+/g, '')
    .replace(/^\s*(?:bản dịch|dịch nghĩa|tiếng việt)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function handleAiRouteError(res: Response, err: unknown, routePath: string): void {
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message =
    err instanceof Error ? err.message : 'Lỗi kết nối tới Gemini AI. Vui lòng thử lại sau.';

  console.error(`API ${routePath} error:`, err);
  res.status(status >= 400 && status < 600 ? status : 500).json({
    error:
      status === 401 || status === 403
        ? 'Gemini API Key không hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong mục Cài đặt.'
        : message,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/ai/models', async (req: Request, res: Response) => {
    try {
      const apiKey = resolveRequestApiKey(req);
      if (!apiKey) {
        res.status(401).json({
          error: 'Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.',
        });
        return;
      }

      const models = await fetchSupportedGenerateModels(apiKey);
      res.json({
        models,
        resolved: {
          fast: resolveModelChain('fast', models),
          advanced: resolveModelChain('advanced', models),
          deep: resolveModelChain('deep', models),
        },
      });
    } catch (err: unknown) {
      handleAiRouteError(res, err, '/api/ai/models');
    }
  });

  app.post('/api/ai/diagnose', async (req: Request, res: Response) => {
    try {
      const apiKey = resolveRequestApiKey(req);
      const ai = resolveGeminiClient(req);
      if (!ai || !apiKey) {
        res.status(401).json({
          error: 'Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.',
        });
        return;
      }

      const body = req.body as Partial<DiagnoseRequestPayload> | undefined;
      if (!body || body.question === undefined) {
        res.status(400).json({
          error: 'Thiếu dữ liệu câu hỏi để AI phân tích.',
        });
        return;
      }

      const mode = resolveRequestMode(body.mode);
      const { systemInstruction, prompt } = buildDiagnosePrompt({
        question: body.question,
        userAnswer: body.userAnswer ?? '',
        followUpMessage: body.followUpMessage,
        chatHistory: body.chatHistory,
        mode,
      });

      const result = await generateWithModeFallback(ai, apiKey, {
        contents: prompt,
        config: { systemInstruction },
        mode,
      });

      res.json({
        answer: result.text,
        text: result.text,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
        fallbackUsed: result.fallbackUsed,
      });
    } catch (err: unknown) {
      handleAiRouteError(res, err, '/api/ai/diagnose');
    }
  });

  app.post('/api/ai/summarize-mistakes', async (req: Request, res: Response) => {
    try {
      const apiKey = resolveRequestApiKey(req);
      const ai = resolveGeminiClient(req);
      if (!ai || !apiKey) {
        res.status(401).json({
          error: 'Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.',
        });
        return;
      }

      const body = req.body as Partial<SummarizeMistakesRequestPayload> | undefined;
      if (!body || !Array.isArray(body.wrongItems) || body.wrongItems.length === 0) {
        res.status(400).json({
          error: 'Thiếu danh sách câu sai để AI tổng kết.',
        });
        return;
      }

      const sanitizedItems: WrongMistakeItem[] = body.wrongItems
        .filter(
          (item): item is WrongMistakeItem =>
            typeof item === 'object' &&
            item !== null &&
            typeof item.prompt === 'string' &&
            item.prompt.trim().length > 0
        )
        .map((item) => ({
          prompt: item.prompt.trim(),
          userAnswer:
            typeof item.userAnswer === 'string' || Array.isArray(item.userAnswer)
              ? item.userAnswer
              : '',
          correctAnswer:
            typeof item.correctAnswer === 'string' || Array.isArray(item.correctAnswer)
              ? item.correctAnswer
              : '',
          explanation: typeof item.explanation === 'string' ? item.explanation : '',
        }));

      if (sanitizedItems.length === 0) {
        res.status(400).json({
          error: 'Danh sách câu sai không hợp lệ.',
        });
        return;
      }

      const mode = resolveRequestMode(body.mode);
      const topicTitle =
        typeof body.topicTitle === 'string' && body.topicTitle.trim().length > 0
          ? body.topicTitle.trim()
          : 'Bài luyện tập ngữ pháp';

      const { systemInstruction, prompt } = buildSummarizeMistakesPrompt({
        topicTitle,
        wrongItems: sanitizedItems,
        mode,
      });

      const result = await generateWithModeFallback(ai, apiKey, {
        contents: prompt,
        config: { systemInstruction },
        mode,
      });

      res.json({
        summary: result.text,
        text: result.text,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
        fallbackUsed: result.fallbackUsed,
      });
    } catch (err: unknown) {
      handleAiRouteError(res, err, '/api/ai/summarize-mistakes');
    }
  });

  app.post('/api/ai/translate', async (req: Request, res: Response) => {
    try {
      const apiKey = resolveRequestApiKey(req);
      const ai = resolveGeminiClient(req);
      if (!ai || !apiKey) {
        res.status(401).json({
          error: 'Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.',
        });
        return;
      }

      const body = req.body as Partial<TranslateRequestPayload> | undefined;
      const sourcePrompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
      if (!sourcePrompt) {
        res.status(400).json({
          error: 'Thiếu nội dung câu hỏi cần dịch.',
        });
        return;
      }

      if (sourcePrompt.length > 4000) {
        res.status(400).json({
          error: 'Nội dung câu hỏi quá dài để dịch.',
        });
        return;
      }

      const { systemInstruction, prompt } = buildTranslatePrompt(sourcePrompt);

      const result = await generateWithModeFallback(ai, apiKey, {
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens: TRANSLATE_MAX_OUTPUT_TOKENS,
        },
        mode: 'fast',
        perModelTimeoutMs: TRANSLATE_TIMEOUT_MS,
      });

      const translation = cleanTranslationOutput(result.text);
      if (!translation) {
        res.status(502).json({
          error: 'Không nhận được bản dịch hợp lệ từ Gemini AI.',
        });
        return;
      }

      res.json({
        translation,
        text: translation,
        modelUsed: result.modelUsed,
        latencyMs: result.latencyMs,
        fallbackUsed: result.fallbackUsed,
      });
    } catch (err: unknown) {
      handleAiRouteError(res, err, '/api/ai/translate');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`GrammarMaster MLH server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err: unknown) => {
  console.error('Failed to start server:', err);
});
