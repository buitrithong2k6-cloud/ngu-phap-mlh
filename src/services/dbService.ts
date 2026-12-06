import type {
  AppBackupPayload,
  AttemptStatus,
  GrammarQuestion,
  QuestionAttempt,
  QuestionType,
  TopicMetric,
  TopicPack,
} from '../types/grammar';
import { samplePack } from '../data/sampleTopicPack';

const DB_NAME = 'GrammarMasterDB';
const DB_VERSION = 1;
const TOPIC_PACKS_STORE = 'topicPacks';
const ATTEMPTS_STORE = 'attempts';
const SEED_FLAG_KEY = 'grammarmaster_sample_seeded_v1';

const VALID_QUESTION_TYPES: ReadonlySet<QuestionType> = new Set([
  'mcq',
  'fill_blank',
  'rewrite',
]);

const VALID_ATTEMPT_STATUSES: ReadonlySet<AttemptStatus> = new Set([
  'unanswered',
  'correct',
  'wrong',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function validateQuestion(raw: unknown): raw is GrammarQuestion {
  if (!isRecord(raw)) return false;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) return false;
  if (typeof raw.section !== 'string') return false;
  if (typeof raw.type !== 'string' || !VALID_QUESTION_TYPES.has(raw.type as QuestionType)) {
    return false;
  }
  if (typeof raw.prompt !== 'string' || raw.prompt.trim().length === 0) return false;
  if (typeof raw.explanation !== 'string') return false;

  if (raw.type === 'mcq') {
    if (!Array.isArray(raw.options) || raw.options.length === 0) return false;
    const validOptions = raw.options.every(
      (opt) => isRecord(opt) && typeof opt.id === 'string' && typeof opt.text === 'string'
    );
    if (!validOptions) return false;
    if (typeof raw.correctOptionId !== 'string' || raw.correctOptionId.trim().length === 0) {
      return false;
    }
    if (raw.optionExplanations !== undefined) {
      if (!isRecord(raw.optionExplanations)) return false;
      const allStrings = Object.values(raw.optionExplanations).every((v) => typeof v === 'string');
      if (!allStrings) return false;
    }
  }

  if (raw.type === 'fill_blank') {
    if (!Array.isArray(raw.blanks) || raw.blanks.length === 0) return false;
    const validBlanks = raw.blanks.every(
      (slot) =>
        isRecord(slot) &&
        typeof slot.index === 'number' &&
        isStringArray(slot.acceptedAnswers) &&
        slot.acceptedAnswers.length > 0
    );
    if (!validBlanks) return false;
  }

  if (raw.type === 'rewrite') {
    if (!isStringArray(raw.acceptedAnswers) || raw.acceptedAnswers.length === 0) {
      return false;
    }
  }

  return true;
}

function parseTopicPack(raw: unknown): TopicPack {
  if (!isRecord(raw)) {
    throw new Error('Dữ liệu chuyên đề không hợp lệ (không phải đối tượng JSON).');
  }
  if (typeof raw.topicId !== 'string' || raw.topicId.trim().length === 0) {
    throw new Error('Thiếu trường topicId hợp lệ trong chuyên đề.');
  }
  if (typeof raw.topicTitle !== 'string' || raw.topicTitle.trim().length === 0) {
    throw new Error('Thiếu trường topicTitle hợp lệ trong chuyên đề.');
  }
  if (raw.description !== undefined && typeof raw.description !== 'string') {
    throw new Error('Trường description phải là chuỗi ký tự.');
  }
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    throw new Error('Chuyên đề phải có ít nhất 1 câu hỏi hợp lệ.');
  }

  for (let i = 0; i < raw.questions.length; i += 1) {
    if (!validateQuestion(raw.questions[i])) {
      throw new Error(`Câu hỏi thứ ${i + 1} không đúng định dạng yêu cầu.`);
    }
  }

  return {
    topicId: raw.topicId.trim(),
    topicTitle: raw.topicTitle.trim(),
    description: typeof raw.description === 'string' ? raw.description : undefined,
    questions: raw.questions as GrammarQuestion[],
    importedAt: typeof raw.importedAt === 'number' ? raw.importedAt : Date.now(),
  };
}

function validateAttempt(raw: unknown): raw is QuestionAttempt {
  if (!isRecord(raw)) return false;
  if (typeof raw.questionId !== 'string' || raw.questionId.trim().length === 0) return false;
  if (typeof raw.topicId !== 'string' || raw.topicId.trim().length === 0) return false;
  if (typeof raw.status !== 'string' || !VALID_ATTEMPT_STATUSES.has(raw.status as AttemptStatus)) {
    return false;
  }
  const validUserAnswer =
    typeof raw.userAnswer === 'string' || isStringArray(raw.userAnswer);
  if (!validUserAnswer) return false;
  if (typeof raw.wrongCount !== 'number') return false;
  if (typeof raw.updatedAt !== 'number') return false;
  return true;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch (err) {
    console.warn('Unable to request persistent storage:', err);
  }
  return false;
}

function openRawDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      reject(request.error ?? new Error('Không thể mở IndexedDB GrammarMasterDB.'));
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(TOPIC_PACKS_STORE)) {
        db.createObjectStore(TOPIC_PACKS_STORE, { keyPath: 'topicId' });
      }
      if (!db.objectStoreNames.contains(ATTEMPTS_STORE)) {
        const attemptsStore = db.createObjectStore(ATTEMPTS_STORE, { keyPath: 'questionId' });
        attemptsStore.createIndex('topicId', 'topicId', { unique: false });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };
  });
}

function deleteDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Không thể reset IndexedDB cũ.'));
    req.onblocked = () => resolve();
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

async function getDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      void requestPersistentStorage();
      let db = await openRawDatabase();
      if (
        !db.objectStoreNames.contains(TOPIC_PACKS_STORE) ||
        !db.objectStoreNames.contains(ATTEMPTS_STORE)
      ) {
        db.close();
        await deleteDatabase();
        db = await openRawDatabase();
      }
      return db;
    })();
  }
  return dbPromise;
}

function markSampleSeeded(): void {
  try {
    localStorage.setItem(SEED_FLAG_KEY, '1');
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function isSampleSeeded(): boolean {
  try {
    return localStorage.getItem(SEED_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export async function importTopicPack(rawJson: unknown): Promise<TopicPack> {
  const pack = parseTopicPack(rawJson);
  const db = await getDB();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(TOPIC_PACKS_STORE, 'readwrite');
    const store = tx.objectStore(TOPIC_PACKS_STORE);
    store.put(pack);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Lỗi lưu chuyên đề vào IndexedDB.'));
  });

  markSampleSeeded();
  return pack;
}

export async function getAllTopicPacks(): Promise<TopicPack[]> {
  const db = await getDB();

  const existingPacks = await new Promise<TopicPack[]>((resolve, reject) => {
    const tx = db.transaction(TOPIC_PACKS_STORE, 'readonly');
    const store = tx.objectStore(TOPIC_PACKS_STORE);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as TopicPack[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Lỗi đọc danh sách chuyên đề.'));
  });

  if (existingPacks.length === 0 && !isSampleSeeded()) {
    await importTopicPack(samplePack);
    return [samplePack];
  }

  return existingPacks.sort((a, b) => a.importedAt - b.importedAt);
}

export async function deleteTopicPack(topicId: string): Promise<void> {
  const db = await getDB();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([TOPIC_PACKS_STORE, ATTEMPTS_STORE], 'readwrite');
    const packStore = tx.objectStore(TOPIC_PACKS_STORE);
    const attemptStore = tx.objectStore(ATTEMPTS_STORE);

    packStore.delete(topicId);

    const topicIndex = attemptStore.index('topicId');
    const cursorReq = topicIndex.openCursor(IDBKeyRange.only(topicId));
    cursorReq.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Lỗi xóa chuyên đề và lịch sử liên quan.'));
  });
}

export async function saveAttempt(attempt: QuestionAttempt): Promise<void> {
  const db = await getDB();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ATTEMPTS_STORE, 'readwrite');
    const store = tx.objectStore(ATTEMPTS_STORE);
    store.put(attempt);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Lỗi lưu kết quả làm bài.'));
  });
}

export async function getAttemptsByTopic(topicId: string): Promise<QuestionAttempt[]> {
  const db = await getDB();

  return new Promise<QuestionAttempt[]>((resolve, reject) => {
    const tx = db.transaction(ATTEMPTS_STORE, 'readonly');
    const store = tx.objectStore(ATTEMPTS_STORE);
    const index = store.index('topicId');
    const req = index.getAll(IDBKeyRange.only(topicId));

    req.onsuccess = () => resolve((req.result as QuestionAttempt[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Lỗi đọc lịch sử theo chuyên đề.'));
  });
}

export async function getAllAttempts(): Promise<QuestionAttempt[]> {
  const db = await getDB();

  return new Promise<QuestionAttempt[]>((resolve, reject) => {
    const tx = db.transaction(ATTEMPTS_STORE, 'readonly');
    const store = tx.objectStore(ATTEMPTS_STORE);
    const req = store.getAll();

    req.onsuccess = () => resolve((req.result as QuestionAttempt[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Lỗi đọc toàn bộ lịch sử làm bài.'));
  });
}

export function computeTopicMetrics(
  packs: TopicPack[],
  attempts: QuestionAttempt[]
): TopicMetric[] {
  const attemptMap = new Map<string, QuestionAttempt>();
  for (const att of attempts) {
    attemptMap.set(`${att.topicId}::${att.questionId}`, att);
  }

  const metrics: TopicMetric[] = packs.map((pack) => {
    const totalQuestions = pack.questions.length;
    let answeredCount = 0;
    let correctCount = 0;
    let wrongCount = 0;

    for (const q of pack.questions) {
      const att = attemptMap.get(`${pack.topicId}::${q.id}`);
      if (att && att.status !== 'unanswered') {
        answeredCount += 1;
        if (att.status === 'correct') {
          correctCount += 1;
        } else if (att.status === 'wrong') {
          wrongCount += 1;
        }
      }
    }

    const reviewPriorityPercent =
      answeredCount === 0 ? 0 : Math.round((wrongCount / answeredCount) * 100);

    return {
      topicId: pack.topicId,
      topicTitle: pack.topicTitle,
      totalQuestions,
      answeredCount,
      correctCount,
      wrongCount,
      reviewPriorityPercent,
    };
  });

  return metrics.sort((a, b) => b.reviewPriorityPercent - a.reviewPriorityPercent);
}

export async function exportFullBackup(): Promise<AppBackupPayload> {
  const [topicPacks, attempts] = await Promise.all([
    getAllTopicPacks(),
    getAllAttempts(),
  ]);

  return {
    version: 1,
    exportedAt: Date.now(),
    topicPacks,
    attempts,
  };
}

export async function importFullBackup(rawJson: unknown): Promise<void> {
  const parsedUnknown: unknown =
    typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;

  if (!isRecord(parsedUnknown)) {
    throw new Error('Dữ liệu sao lưu không hợp lệ.');
  }
  if (parsedUnknown.version !== 1) {
    throw new Error('Phiên bản tệp sao lưu không được hỗ trợ.');
  }
  if (!Array.isArray(parsedUnknown.topicPacks)) {
    throw new Error('Tệp sao lưu thiếu danh sách topicPacks.');
  }
  if (!Array.isArray(parsedUnknown.attempts)) {
    throw new Error('Tệp sao lưu thiếu danh sách attempts.');
  }

  const validatedPacks = parsedUnknown.topicPacks.map((pack) => parseTopicPack(pack));
  const validatedAttempts: QuestionAttempt[] = [];
  for (let i = 0; i < parsedUnknown.attempts.length; i += 1) {
    const att = parsedUnknown.attempts[i];
    if (!validateAttempt(att)) {
      throw new Error(`Lịch sử làm bài thứ ${i + 1} trong bản sao lưu không hợp lệ.`);
    }
    validatedAttempts.push(att);
  }

  const db = await getDB();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([TOPIC_PACKS_STORE, ATTEMPTS_STORE], 'readwrite');
    const packStore = tx.objectStore(TOPIC_PACKS_STORE);
    const attemptStore = tx.objectStore(ATTEMPTS_STORE);

    packStore.clear();
    attemptStore.clear();

    for (const pack of validatedPacks) {
      packStore.put(pack);
    }
    for (const att of validatedAttempts) {
      attemptStore.put(att);
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Lỗi khôi phục dữ liệu từ bản sao lưu.'));
  });

  markSampleSeeded();
}
