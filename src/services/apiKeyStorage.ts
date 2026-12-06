/**
 * Client-side localStorage management for personal Gemini API Key and optional Model override.
 * Never reads import.meta.env.VITE_GEMINI_API_KEY.
 */

const API_KEY_STORAGE_KEY = 'grammarmaster_gemini_api_key';
const MODEL_ID_STORAGE_KEY = 'grammarmaster_model_id';

export function getStoredApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStoredApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed.length === 0) {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    } else {
      localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
    }
  } catch (err) {
    console.error('Không thể lưu Gemini API Key vào localStorage:', err);
  }
}

export function clearStoredApiKey(): void {
  try {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch (err) {
    console.error('Không thể xóa Gemini API Key khỏi localStorage:', err);
  }
}

export function getStoredModelId(): string {
  try {
    return localStorage.getItem(MODEL_ID_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStoredModelId(modelId: string): void {
  try {
    const trimmed = modelId.trim();
    if (trimmed.length === 0) {
      localStorage.removeItem(MODEL_ID_STORAGE_KEY);
    } else {
      localStorage.setItem(MODEL_ID_STORAGE_KEY, trimmed);
    }
  } catch (err) {
    console.error('Không thể lưu Model ID vào localStorage:', err);
  }
}

export function clearStoredModelId(): void {
  try {
    localStorage.removeItem(MODEL_ID_STORAGE_KEY);
  } catch (err) {
    console.error('Không thể xóa Model ID khỏi localStorage:', err);
  }
}
