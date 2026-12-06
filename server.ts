import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { generateWithFallback } from './server/geminiModels';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DiagnoseRequestPayload {
  question: unknown;
  userAnswer: unknown;
  followUpMessage?: string;
  chatHistory?: ChatHistoryMessage[];
}

export function resolveGeminiClient(req: Request): GoogleGenAI | null {
  const customKey = req.header('x-gemini-api-key')?.trim();
  const envKey = process.env.GEMINI_API_KEY?.trim();
  const apiKey = customKey || envKey;

  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({ apiKey });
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

      const { systemInstruction, prompt } = buildDiagnosePrompt({
        question: body.question,
        userAnswer: body.userAnswer ?? '',
        followUpMessage: body.followUpMessage,
        chatHistory: body.chatHistory,
      });

      const answer = await generateWithFallback(ai, {
        contents: prompt,
        config: { systemInstruction },
      });

      res.json({ answer });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        err instanceof Error ? err.message : 'Lỗi kết nối tới Gemini AI. Vui lòng thử lại sau.';

      console.error('API /api/ai/diagnose error:', err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error:
          status === 401 || status === 403
            ? 'Gemini API Key không hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong mục Cài đặt.'
            : message,
      });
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
