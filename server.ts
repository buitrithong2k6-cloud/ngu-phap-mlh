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

export const AI_MODEL_CHAINS: Record<AiMode, readonly string[]> = {
  fast: [
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite-preview',
  ],
  advanced: [
    'gemini-3.8-flash-preview',
    'gemini-3.6-flash-preview',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite-preview',
  ],
  deep: [
    'gemini-4-hydrogen-preview',
    'gemini-3.8-flash-preview',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite-preview',
  ],
};

const VALID_AI_MODES: ReadonlySet<AiMode> = new Set(['fast', 'advanced', 'deep']);
const TRANSLATE_TIMEOUT_MS = 5000;
const TRANSLATE_MAX_OUTPUT_TOKENS = 160;
const FAST_MODEL_TIMEOUT_MS = 6000;
const ADVANCED_MODEL_TIMEOUT_MS = 8000;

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

function resolveRequestMode(rawMode: unknown): AiMode {
  if (typeof rawMode === 'string' && VALID_AI_MODES.has(rawMode as AiMode)) {
    return rawMode as AiMode;
  }
  return 'fast';
}

function getModelTimeoutMs(modelName: string, overrideTimeoutMs?: number): number {
  if (typeof overrideTimeoutMs === 'number' && overrideTimeoutMs > 0) {
    return overrideTimeoutMs;
  }
  const lower = modelName.toLowerCase();
  if (lower.includes('flash-lite') || lower.includes('lite')) {
    return FAST_MODEL_TIMEOUT_MS;
  }
  return ADVANCED_MODEL_TIMEOUT_MS;
}

function getErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const record = err as Record<string, unknown>;
    if (typeof record.status === 'number') return record.status;
    if (typeof record.statusCode === 'number') return record.statusCode;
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
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('502') ||
    msg.includes('404') ||
    msg.includes('400') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('not found') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound')
  );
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
  params: {
    contents: string;
    config: GenerateContentConfig;
    mode: AiMode;
    perModelTimeoutMs?: number;
  }
): Promise<AiGenerationResult> {
  const modelsToTry = AI_MODEL_CHAINS[params.mode];
  const startedAt = Date.now();
  let lastError: unknown = null;

  for (let idx = 0; idx < modelsToTry.length; idx += 1) {
    const modelName = modelsToTry[idx];
    const timeoutMs = getModelTimeoutMs(modelName, params.perModelTimeoutMs);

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
      lastError = err;
      if (isInvalidApiKeyError(err)) {
        const authErr = new Error(
          'Gemini API Key không hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong mục Cài đặt.'
        ) as Error & { status?: number };
        authErr.status = getErrorStatus(err) === 403 ? 403 : 401;
        throw authErr;
      }
      if (shouldFallbackToNextModel(err)) {
        console.warn(
          `Model ${modelName} quá giờ hoặc gặp lỗi (${getErrorMessage(err)}), chuyển sang model kế tiếp.`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Tất cả các model Gemini đều không thể phản hồi. Vui lòng thử lại sau.');
}

export function resolveGeminiClient(req: Request): GoogleGenAI | null {
  const customKey = req.header('x-gemini-api-key')?.trim() ?? '';
  const envKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const apiKey = (customKey || envKey).trim();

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

  app.post('/api/ai/diagnose', async (req: Request, res: Response) => {
    try {
      const ai = resolveGeminiClient(req);
      if (!ai) {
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

      const result = await generateWithModeFallback(ai, {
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
      const ai = resolveGeminiClient(req);
      if (!ai) {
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

      const result = await generateWithModeFallback(ai, {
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
      const ai = resolveGeminiClient(req);
      if (!ai) {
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

      const result = await generateWithModeFallback(ai, {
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
