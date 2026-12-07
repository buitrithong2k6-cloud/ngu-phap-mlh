import { GoogleGenAI } from '@google/genai';
import { getStoredApiKey, getStoredModelId } from './apiKeyStorage';

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DiagnoseRequest {
  question: unknown;
  userAnswer: unknown;
  followUpMessage?: string;
  chatHistory?: ChatHistoryMessage[];
}

export interface DiagnoseResponse {
  answer: string;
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
}

export interface SummarizeMistakesResponse {
  summary: string;
}

export interface TranslateQuestionRequest {
  prompt: string;
}

export interface TranslateQuestionResponse {
  translation: string;
}

const PRIMARY_MODELS = [
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-lite',
] as const;

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite-preview',
  'gemini-3.5-flash-lite',
] as const;

const BROWSER_MODEL_CHAIN: readonly string[] = [
  ...PRIMARY_MODELS,
  ...FALLBACK_MODELS,
];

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

async function callBrowserGeminiText(
  systemInstruction: string,
  prompt: string
): Promise<string> {
  const apiKey = getStoredApiKey();
  if (!apiKey) {
    throw new Error('Chưa cấu hình Gemini API Key. Vui lòng nhập API Key cá nhân trong mục Cài đặt.');
  }

  const customModel = getStoredModelId();
  const modelsToTry = customModel
    ? [customModel, ...BROWSER_MODEL_CHAIN.filter((m) => m !== customModel)]
    : BROWSER_MODEL_CHAIN;

  const ai = new GoogleGenAI({ apiKey });

  let lastError: unknown = null;

  for (const modelName of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: { systemInstruction },
      });
      if (response && typeof response.text === 'string' && response.text.trim().length > 0) {
        return response.text;
      }
    } catch (err: unknown) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message.toLowerCase() : '';
      if (errMsg.includes('api key not valid') || errMsg.includes('401')) {
        throw new Error('Gemini API Key cá nhân không hợp lệ. Vui lòng kiểm tra lại trong mục Cài đặt.');
      }
      continue;
    }
  }

  throw lastError instanceof Error
    ? new Error(`Không thể kết nối trực tiếp tới Gemini AI: ${lastError.message}`)
    : new Error('Không thể kết nối tới các model Gemini (3.1 / 3.5). Vui lòng thử lại sau.');
}

async function callBrowserGeminiFallback(payload: DiagnoseRequest): Promise<DiagnoseResponse> {
  const { systemInstruction, prompt } = buildBrowserDiagnosePrompt(payload);
  const answer = await callBrowserGeminiText(systemInstruction, prompt);
  return { answer };
}

async function callBrowserSummarizeMistakesFallback(
  payload: SummarizeMistakesRequest
): Promise<SummarizeMistakesResponse> {
  if (!Array.isArray(payload.wrongItems) || payload.wrongItems.length === 0) {
    throw new Error('Thiếu danh sách câu sai để AI tổng kết.');
  }
  const { systemInstruction, prompt } = buildBrowserSummarizeMistakesPrompt(payload);
  const summary = await callBrowserGeminiText(systemInstruction, prompt);
  return { summary };
}

async function callBrowserTranslateFallback(
  payload: TranslateQuestionRequest
): Promise<TranslateQuestionResponse> {
  const sourcePrompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
  if (!sourcePrompt) {
    throw new Error('Thiếu nội dung câu hỏi cần dịch.');
  }
  const { systemInstruction, prompt } = buildBrowserTranslatePrompt(sourcePrompt);
  const rawTranslation = await callBrowserGeminiText(systemInstruction, prompt);
  const translation = cleanBrowserTranslationOutput(rawTranslation);
  if (!translation) {
    throw new Error('Không nhận được bản dịch hợp lệ từ Gemini AI.');
  }
  return { translation };
}

export async function postAiJson<TReq, TRes>(
  endpoint: string,
  payload: TReq
): Promise<TRes> {
  const apiKey = getStoredApiKey();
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
    throw new Error('Không thể kết nối tới máy chủ AI. Vui lòng kiểm tra kết nối mạng.');
  }

  if (response.status === 404 || response.status === 405) {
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
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : undefined;
    throw buildVietnameseHttpError(response.status, serverError);
  }

  return data as TRes;
}

export async function diagnoseGrammar(payload: DiagnoseRequest): Promise<string> {
  const res = await postAiJson<DiagnoseRequest, DiagnoseResponse>('/api/ai/diagnose', payload);
  return res.answer;
}

export async function summarizeMistakes(payload: SummarizeMistakesRequest): Promise<string> {
  const res = await postAiJson<SummarizeMistakesRequest, SummarizeMistakesResponse>(
    '/api/ai/summarize-mistakes',
    payload
  );
  return res.summary;
}

export async function translateQuestionPrompt(payload: TranslateQuestionRequest): Promise<string> {
  const res = await postAiJson<TranslateQuestionRequest, TranslateQuestionResponse>(
    '/api/ai/translate',
    payload
  );
  return res.translation;
}
