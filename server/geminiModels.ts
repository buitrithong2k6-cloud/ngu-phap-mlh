import { GoogleGenAI, type GenerateContentConfig, type ContentListUnion } from '@google/genai';

export const PRIMARY_MODELS = [
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-lite',
] as const;

export const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite-preview',
  'gemini-3.5-flash-lite',
] as const;

export const MODEL_FALLBACK_CHAIN: readonly string[] = [
  ...PRIMARY_MODELS,
  ...FALLBACK_MODELS,
];

export interface GenerateFallbackParams {
  contents: ContentListUnion;
  config?: GenerateContentConfig;
  preferredModel?: string;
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

export function isRetryableGeminiError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 429 || status === 503 || status === 502 || status === 504 || status === 404) {
    return true;
  }
  const msg = getErrorMessage(err).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('not found') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound')
  );
}

export async function generateWithFallback(
  ai: GoogleGenAI,
  params: GenerateFallbackParams
): Promise<string> {
  const modelsToTry = params.preferredModel?.trim()
    ? [params.preferredModel.trim(), ...MODEL_FALLBACK_CHAIN.filter((m) => m !== params.preferredModel?.trim())]
    : MODEL_FALLBACK_CHAIN;

  let lastError: unknown = null;

  for (const modelName of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: params.contents,
        config: params.config,
      });

      if (response && typeof response.text === 'string' && response.text.trim().length > 0) {
        return response.text;
      }
      lastError = new Error(`Model ${modelName} trả về nội dung rỗng.`);
    } catch (err: unknown) {
      lastError = err;
      if (isRetryableGeminiError(err)) {
        console.warn(`Model ${modelName} gặp sự cố tạm thời, chuyển sang model dự phòng:`, getErrorMessage(err));
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Tất cả các model Gemini đều không thể phản hồi. Vui lòng thử lại sau.');
}

export function parseJsonSafely<T>(rawText: string): T {
  let cleaned = rawText.trim();
  const fencedMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch && typeof fencedMatch[1] === 'string') {
    cleaned = fencedMatch[1].trim();
  } else {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return JSON.parse(cleaned) as T;
}
