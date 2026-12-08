import type {
  AiDiagnosisCacheEntry,
  AiMode,
  AppBackupPayload,
  AttemptStatus,
  FolderMetric,
  GrammarQuestion,
  QuestionAttempt,
  QuestionType,
  SessionProgressMap,
  TopicMetric,
  TopicPack,
  TopicSessionProgress,
} from '../types/grammar';
import { samplePack } from '../data/sampleTopicPack';

const DB_NAME = 'GrammarMasterDB';
const DB_VERSION = 1;
const TOPIC_PACKS_STORE = 'topicPacks';
const ATTEMPTS_STORE = 'attempts';
const SEED_FLAG_KEY = 'grammarmaster_sample_seeded_v1';
const SESSION_PROGRESS_KEY = 'grammar_master_session_progress';
const BOOKMARKS_KEY = 'grammar_master_bookmarks';
const TRANSLATIONS_KEY = 'grammar_master_translations';
const AI_CACHE_KEY = 'grammar_master_ai_cache';
const AI_CACHE_MAX_ENTRIES = 150;
const AI_MODE_KEY = 'grammar_master_ai_mode';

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
  if (raw.translation !== undefined && typeof raw.translation !== 'string') return false;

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

function parseTopicPack(raw: unknown, overrideFolderTitle?: string): TopicPack {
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
  if (raw.folderTitle !== undefined && typeof raw.folderTitle !== 'string') {
    throw new Error('Trường folderTitle phải là chuỗi ký tự.');
  }
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    throw new Error('Chuyên đề phải có ít nhất 1 câu hỏi hợp lệ.');
  }

  for (let i = 0; i < raw.questions.length; i += 1) {
    if (!validateQuestion(raw.questions[i])) {
      throw new Error(`Câu hỏi thứ ${i + 1} không đúng định dạng yêu cầu.`);
    }
  }

  let folderTitle: string | undefined = undefined;
  if (typeof overrideFolderTitle === 'string' && overrideFolderTitle.trim().length > 0) {
    folderTitle = overrideFolderTitle.trim();
  } else if (typeof raw.folderTitle === 'string' && raw.folderTitle.trim().length > 0) {
    folderTitle = raw.folderTitle.trim();
  }

  return {
    topicId: raw.topicId.trim(),
    topicTitle: raw.topicTitle.trim(),
    description: typeof raw.description === 'string' ? raw.description : undefined,
    folderTitle,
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

export async function importTopicPack(
  rawJson: unknown,
  overrideFolderTitle?: string
): Promise<TopicPack> {
  const parsedUnknown: unknown =
    typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;

  if (isRecord(parsedUnknown) && parsedUnknown.version === 1 && Array.isArray(parsedUnknown.topicPacks)) {
    await importFullBackup(parsedUnknown);
    return parseTopicPack(parsedUnknown.topicPacks[0] ?? samplePack, overrideFolderTitle);
  }

  const pack = parseTopicPack(parsedUnknown, overrideFolderTitle);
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

export function getCustomFolders(): string[] {
  try {
    const raw = localStorage.getItem('grammar_master_custom_folders');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((s) => s.trim());
    }
  } catch {
    // safe fallback for Safari private mode / storage restrictions
  }
  return [];
}

export function saveCustomFolders(folders: string[]): void {
  try {
    const cleaned = Array.from(
      new Set(
        folders
          .map((f) => (typeof f === 'string' ? f.trim() : ''))
          .filter((f) => f.length > 0 && f.toLowerCase() !== 'chưa phân loại')
      )
    );
    localStorage.setItem('grammar_master_custom_folders', JSON.stringify(cleaned));
  } catch {
    // safe fallback
  }
}

export function createFolder(folderTitle: string): void {
  if (typeof folderTitle !== 'string') return;
  const trimmed = folderTitle.trim();
  if (!trimmed || trimmed.toLowerCase() === 'chưa phân loại') return;

  const current = getCustomFolders();
  const exists = current.some((f) => f.toLowerCase() === trimmed.toLowerCase());
  if (!exists) {
    current.push(trimmed);
    saveCustomFolders(current);
  }
}

export async function updateTopicFolder(
  topicId: string,
  newFolderTitle?: string
): Promise<void> {
  const db = await getDB();
  const trimmedFolder =
    typeof newFolderTitle === 'string' && newFolderTitle.trim().length > 0
      ? newFolderTitle.trim()
      : undefined;

  if (trimmedFolder) {
    createFolder(trimmedFolder);
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(TOPIC_PACKS_STORE, 'readwrite');
    const store = tx.objectStore(TOPIC_PACKS_STORE);
    const req = store.get(topicId);

    req.onsuccess = () => {
      const pack = req.result as TopicPack | undefined;
      if (!pack) {
        reject(new Error(`Không tìm thấy bộ đề với ID ${topicId}`));
        return;
      }
      pack.folderTitle = trimmedFolder;
      store.put(pack);
    };
    req.onerror = () =>
      reject(req.error ?? new Error('Lỗi đọc bộ đề để cập nhật thư mục.'));
    tx.oncomplete = () => resolve();
    tx.onerror = (e) =>
      reject(
        (e.target as IDBRequest).error ??
          tx.error ??
          new Error('Lỗi cập nhật thư mục bộ đề.')
      );
  });
}

export async function renameFolder(
  oldTitle: string,
  newTitle: string
): Promise<void> {
  const db = await getDB();
  const trimmedOld = typeof oldTitle === 'string' ? oldTitle.trim() : '';
  const trimmedNew =
    typeof newTitle === 'string' && newTitle.trim().length > 0
      ? newTitle.trim()
      : undefined;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(TOPIC_PACKS_STORE, 'readwrite');
    const store = tx.objectStore(TOPIC_PACKS_STORE);
    const req = store.getAll();

    req.onsuccess = () => {
      const packs = (req.result as TopicPack[]) || [];
      for (const pack of packs) {
        if (pack.folderTitle?.trim().toLowerCase() === trimmedOld.toLowerCase()) {
          pack.folderTitle = trimmedNew;
          store.put(pack);
        }
      }
    };
    req.onerror = () =>
      reject(req.error ?? new Error('Lỗi đọc bộ đề khi đổi tên thư mục.'));
    tx.oncomplete = () => resolve();
    tx.onerror = (e) =>
      reject(
        (e.target as IDBRequest).error ??
          tx.error ??
          new Error('Lỗi đổi tên thư mục.')
      );
  });

  try {
    const customFolders = getCustomFolders();
    const updated = customFolders
      .map((f) => {
        if (f.toLowerCase() === trimmedOld.toLowerCase()) {
          return trimmedNew && trimmedNew.toLowerCase() !== 'chưa phân loại' ? trimmedNew : null;
        }
        return f;
      })
      .filter((f): f is string => f !== null);

    if (trimmedNew && trimmedNew.toLowerCase() !== 'chưa phân loại') {
      if (!updated.some((f) => f.toLowerCase() === trimmedNew.toLowerCase())) {
        updated.push(trimmedNew);
      }
    }
    saveCustomFolders(updated);
  } catch {
    // ignore storage errors
  }
}

export async function deleteFolder(folderTitle: string): Promise<void> {
  const db = await getDB();
  const trimmedTarget = typeof folderTitle === 'string' ? folderTitle.trim() : '';

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(TOPIC_PACKS_STORE, 'readwrite');
    const store = tx.objectStore(TOPIC_PACKS_STORE);
    const req = store.getAll();

    req.onsuccess = () => {
      const packs = (req.result as TopicPack[]) || [];
      for (const pack of packs) {
        if (pack.folderTitle?.trim().toLowerCase() === trimmedTarget.toLowerCase()) {
          pack.folderTitle = undefined;
          store.put(pack);
        }
      }
    };
    req.onerror = () =>
      reject(req.error ?? new Error('Lỗi đọc bộ đề khi xóa thư mục.'));
    tx.oncomplete = () => resolve();
    tx.onerror = (e) =>
      reject(
        (e.target as IDBRequest).error ??
          tx.error ??
          new Error('Lỗi xóa thư mục.')
      );
  });

  try {
    const customFolders = getCustomFolders();
    const filtered = customFolders.filter(
      (f) => f.toLowerCase() !== trimmedTarget.toLowerCase()
    );
    saveCustomFolders(filtered);
  } catch {
    // ignore storage errors
  }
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

export async function renameTopicPack(
  topicId: string,
  newTitle: string
): Promise<void> {
  const db = await getDB();
  const trimmedTitle = typeof newTitle === 'string' ? newTitle.trim() : '';
  if (!trimmedTitle) {
    throw new Error('Tên bài tập không được để trống.');
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(TOPIC_PACKS_STORE, 'readwrite');
    const store = tx.objectStore(TOPIC_PACKS_STORE);
    const req = store.get(topicId);

    req.onsuccess = () => {
      const pack = req.result as TopicPack | undefined;
      if (!pack) {
        reject(new Error(`Không tìm thấy bộ đề với ID ${topicId}`));
        return;
      }
      pack.topicTitle = trimmedTitle;
      store.put(pack);
    };
    req.onerror = () =>
      reject(req.error ?? new Error('Lỗi đọc bộ đề để đổi tên.'));
    tx.oncomplete = () => resolve();
    tx.onerror = (e) =>
      reject(
        (e.target as IDBRequest).error ??
          tx.error ??
          new Error('Lỗi đổi tên bài tập.')
      );
  });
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

export function computeFolderMetrics(
  packs: TopicPack[],
  attempts: QuestionAttempt[]
): FolderMetric[] {
  const topicMetrics = computeTopicMetrics(packs, attempts);
  const metricMap = new Map<string, TopicMetric>();
  for (const m of topicMetrics) {
    metricMap.set(m.topicId, m);
  }

  const folderMap = new Map<
    string,
    { isUncategorized: boolean; topics: TopicMetric[] }
  >();

  const customFolders = getCustomFolders();
  for (const cf of customFolders) {
    const trimmedCF = cf.trim();
    if (trimmedCF && trimmedCF.toLowerCase() !== 'chưa phân loại') {
      folderMap.set(trimmedCF, { isUncategorized: false, topics: [] });
    }
  }

  for (const pack of packs) {
    const rawFolder = pack.folderTitle;
    const hasFolder = typeof rawFolder === 'string' && rawFolder.trim().length > 0;
    const folderTitle = hasFolder ? rawFolder.trim() : 'Chưa phân loại';
    const isUncategorized = !hasFolder;

    if (!folderMap.has(folderTitle)) {
      folderMap.set(folderTitle, { isUncategorized, topics: [] });
    }

    const metric = metricMap.get(pack.topicId);
    if (metric) {
      folderMap.get(folderTitle)!.topics.push(metric);
    }
  }

  const uncatData = folderMap.get('Chưa phân loại');
  if (uncatData && uncatData.topics.length === 0) {
    folderMap.delete('Chưa phân loại');
  }

  const folderMetrics: FolderMetric[] = [];

  for (const [folderTitle, data] of folderMap.entries()) {
    let totalQuestions = 0;
    let answeredCount = 0;
    let correctCount = 0;
    let wrongCount = 0;

    for (const t of data.topics) {
      totalQuestions += t.totalQuestions;
      answeredCount += t.answeredCount;
      correctCount += t.correctCount;
      wrongCount += t.wrongCount;
    }

    const reviewPriorityPercent =
      answeredCount === 0 ? 0 : Math.round((wrongCount / answeredCount) * 100);

    folderMetrics.push({
      folderTitle,
      isUncategorized: data.isUncategorized,
      topicCount: data.topics.length,
      totalQuestions,
      answeredCount,
      correctCount,
      wrongCount,
      reviewPriorityPercent,
      topics: data.topics.sort(
        (a, b) => b.reviewPriorityPercent - a.reviewPriorityPercent
      ),
    });
  }

  return folderMetrics.sort((a, b) => {
    if (a.isUncategorized && !b.isUncategorized) return 1;
    if (!a.isUncategorized && b.isUncategorized) return -1;

    if (b.reviewPriorityPercent !== a.reviewPriorityPercent) {
      return b.reviewPriorityPercent - a.reviewPriorityPercent;
    }
    return a.folderTitle.localeCompare(b.folderTitle, 'vi');
  });
}

function sanitizeDrafts(raw: unknown): Record<string, string | string[]> {
  if (!isRecord(raw)) return {};
  const result: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof key !== 'string' || key.length === 0) continue;
    if (typeof value === 'string') {
      result[key] = value;
    } else if (isStringArray(value)) {
      result[key] = [...value];
    }
  }
  return result;
}

function sanitizeTopicProgress(raw: unknown): TopicSessionProgress | null {
  if (!isRecord(raw)) return null;
  const lastIndex =
    typeof raw.lastIndex === 'number' && Number.isFinite(raw.lastIndex) && raw.lastIndex >= 0
      ? Math.floor(raw.lastIndex)
      : 0;
  const drafts = sanitizeDrafts(raw.drafts);
  return { lastIndex, drafts };
}

function sanitizeSessionProgressMap(raw: unknown): SessionProgressMap {
  if (!isRecord(raw)) return {};
  const map: SessionProgressMap = {};
  for (const [topicId, value] of Object.entries(raw)) {
    if (typeof topicId !== 'string' || topicId.trim().length === 0) continue;
    const progress = sanitizeTopicProgress(value);
    if (progress) {
      map[topicId.trim()] = progress;
    }
  }
  return map;
}

function getAllSessionProgress(): SessionProgressMap {
  try {
    const raw = localStorage.getItem(SESSION_PROGRESS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSessionProgressMap(parsed);
  } catch {
    return {};
  }
}

function saveAllSessionProgress(progressMap: SessionProgressMap): void {
  try {
    localStorage.setItem(SESSION_PROGRESS_KEY, JSON.stringify(progressMap));
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
  }
}

export function saveTopicProgress(
  topicId: string,
  lastIndex: number,
  drafts: Record<string, string | string[]>
): void {
  if (typeof topicId !== 'string' || topicId.trim().length === 0) return;
  const key = topicId.trim();
  const safeIndex =
    typeof lastIndex === 'number' && Number.isFinite(lastIndex) && lastIndex >= 0
      ? Math.floor(lastIndex)
      : 0;
  const safeDrafts = sanitizeDrafts(drafts);

  const current = getAllSessionProgress();
  current[key] = {
    lastIndex: safeIndex,
    drafts: safeDrafts,
  };
  saveAllSessionProgress(current);
}

export function getTopicProgress(topicId: string): TopicSessionProgress | null {
  if (typeof topicId !== 'string' || topicId.trim().length === 0) return null;
  const current = getAllSessionProgress();
  return current[topicId.trim()] ?? null;
}

export async function resetTopicProgress(topicId: string): Promise<void> {
  if (typeof topicId !== 'string' || topicId.trim().length === 0) return;
  const key = topicId.trim();

  const current = getAllSessionProgress();
  if (key in current) {
    delete current[key];
    saveAllSessionProgress(current);
  }

  const db = await getDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ATTEMPTS_STORE, 'readwrite');
    const attemptStore = tx.objectStore(ATTEMPTS_STORE);
    const topicIndex = attemptStore.index('topicId');
    const cursorReq = topicIndex.openCursor(IDBKeyRange.only(key));

    cursorReq.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    cursorReq.onerror = () =>
      reject(cursorReq.error ?? new Error('Lỗi xóa lịch sử làm bài của chuyên đề.'));
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Lỗi đặt lại tiến trình làm bài trong IndexedDB.'));
  });
}

export async function resetWrongAttemptsInTopic(topicId: string): Promise<void> {
  if (typeof topicId !== 'string' || topicId.trim().length === 0) return;
  const key = topicId.trim();

  const db = await getDB();
  const { pack, wrongQuestionIds } = await new Promise<{
    pack: TopicPack | undefined;
    wrongQuestionIds: Set<string>;
  }>((resolve, reject) => {
    const tx = db.transaction([TOPIC_PACKS_STORE, ATTEMPTS_STORE], 'readwrite');
    const packStore = tx.objectStore(TOPIC_PACKS_STORE);
    const attemptStore = tx.objectStore(ATTEMPTS_STORE);

    let foundPack: TopicPack | undefined;
    const deletedWrongIds = new Set<string>();

    const packReq = packStore.get(key);
    packReq.onsuccess = () => {
      foundPack = packReq.result as TopicPack | undefined;
    };
    packReq.onerror = () =>
      reject(packReq.error ?? new Error('Lỗi đọc thông tin chuyên đề khi đặt lại câu sai.'));

    const topicIndex = attemptStore.index('topicId');
    const cursorReq = topicIndex.openCursor(IDBKeyRange.only(key));

    cursorReq.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (cursor) {
        const attempt = cursor.value as QuestionAttempt;
        if (attempt.topicId === key && attempt.status === 'wrong') {
          deletedWrongIds.add(attempt.questionId);
          cursor.delete();
        }
        cursor.continue();
      }
    };
    cursorReq.onerror = () =>
      reject(cursorReq.error ?? new Error('Lỗi xóa các câu làm sai của chuyên đề.'));

    tx.oncomplete = () =>
      resolve({ pack: foundPack, wrongQuestionIds: deletedWrongIds });
    tx.onerror = () =>
      reject(tx.error ?? new Error('Lỗi đặt lại các câu làm sai trong IndexedDB.'));
  });

  if (wrongQuestionIds.size === 0) {
    return;
  }

  const current = getAllSessionProgress();
  const existingProgress = current[key];
  const nextDrafts: Record<string, string | string[]> = existingProgress
    ? { ...existingProgress.drafts }
    : {};

  for (const qId of wrongQuestionIds) {
    delete nextDrafts[qId];
  }

  let firstWrongIndex = 0;
  if (pack && Array.isArray(pack.questions)) {
    const idx = pack.questions.findIndex((q) => wrongQuestionIds.has(q.id));
    if (idx >= 0) {
      firstWrongIndex = idx;
    } else if (existingProgress) {
      firstWrongIndex = existingProgress.lastIndex;
    }
  }

  current[key] = {
    lastIndex: firstWrongIndex,
    drafts: nextDrafts,
  };
  saveAllSessionProgress(current);
}

function sanitizeTranslationsMap(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const map: Record<string, string> = {};
  for (const [questionId, value] of Object.entries(raw)) {
    if (typeof questionId !== 'string' || questionId.trim().length === 0) continue;
    if (typeof value !== 'string' || value.trim().length === 0) continue;
    map[questionId.trim()] = value.trim();
  }
  return map;
}

function getAllCachedTranslations(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TRANSLATIONS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return sanitizeTranslationsMap(parsed);
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
    return {};
  }
}

function saveAllCachedTranslations(translations: Record<string, string>): void {
  try {
    const cleaned = sanitizeTranslationsMap(translations);
    localStorage.setItem(TRANSLATIONS_KEY, JSON.stringify(cleaned));
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
  }
}

export function getCachedTranslation(questionId: string): string | null {
  if (typeof questionId !== 'string' || questionId.trim().length === 0) return null;
  try {
    const all = getAllCachedTranslations();
    const translation = all[questionId.trim()];
    return typeof translation === 'string' && translation.length > 0 ? translation : null;
  } catch {
    return null;
  }
}

export function saveCachedTranslation(questionId: string, translation: string): void {
  if (typeof questionId !== 'string' || questionId.trim().length === 0) return;
  if (typeof translation !== 'string' || translation.trim().length === 0) return;
  try {
    const all = getAllCachedTranslations();
    all[questionId.trim()] = translation.trim();
    saveAllCachedTranslations(all);
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
  }
}

function saveBookmarkedIds(ids: string[]): void {
  try {
    const cleaned = Array.from(
      new Set(
        ids
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => id.length > 0)
      )
    );
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(cleaned));
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
  }
}

export function getBookmarkedIds(): string[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === 'string')
          .map((id) => id.trim())
          .filter((id) => id.length > 0)
      )
    );
  } catch {
    return [];
  }
}

export function isBookmarked(questionId: string): boolean {
  if (typeof questionId !== 'string' || questionId.trim().length === 0) return false;
  return getBookmarkedIds().includes(questionId.trim());
}

export function toggleBookmark(questionId: string): boolean {
  if (typeof questionId !== 'string' || questionId.trim().length === 0) return false;
  const targetId = questionId.trim();
  const current = getBookmarkedIds();
  const exists = current.includes(targetId);
  const next = exists ? current.filter((id) => id !== targetId) : [...current, targetId];
  saveBookmarkedIds(next);
  return !exists;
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
    bookmarks: getBookmarkedIds(),
    sessionProgress: getAllSessionProgress(),
    translations: getAllCachedTranslations(),
  };
}

export async function importFullBackup(rawJson: unknown): Promise<void> {
  const parsedUnknown: unknown =
    typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;

  if (!isRecord(parsedUnknown)) {
    throw new Error('Dữ liệu sao lưu không hợp lệ.');
  }

  if (typeof parsedUnknown.topicId === 'string' && Array.isArray(parsedUnknown.questions)) {
    await importTopicPack(parsedUnknown);
    return;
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

  let validatedBookmarks: string[] | undefined;
  if (parsedUnknown.bookmarks !== undefined) {
    if (!Array.isArray(parsedUnknown.bookmarks)) {
      throw new Error('Danh sách đánh dấu (bookmarks) trong bản sao lưu không hợp lệ.');
    }
    validatedBookmarks = Array.from(
      new Set(
        parsedUnknown.bookmarks
          .filter((item): item is string => typeof item === 'string')
          .map((id) => id.trim())
          .filter((id) => id.length > 0)
      )
    );
  }

  let validatedSessionProgress: SessionProgressMap | undefined;
  if (parsedUnknown.sessionProgress !== undefined) {
    if (!isRecord(parsedUnknown.sessionProgress)) {
      throw new Error('Tiến trình làm bài (sessionProgress) trong bản sao lưu không hợp lệ.');
    }
    validatedSessionProgress = sanitizeSessionProgressMap(parsedUnknown.sessionProgress);
  }

  let validatedTranslations: Record<string, string> | undefined;
  if (parsedUnknown.translations !== undefined) {
    if (!isRecord(parsedUnknown.translations)) {
      throw new Error('Dữ liệu bản dịch (translations) trong bản sao lưu không hợp lệ.');
    }
    validatedTranslations = sanitizeTranslationsMap(parsedUnknown.translations);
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

  if (validatedBookmarks !== undefined) {
    saveBookmarkedIds(validatedBookmarks);
  }
  if (validatedSessionProgress !== undefined) {
    saveAllSessionProgress(validatedSessionProgress);
  }
  if (validatedTranslations !== undefined) {
    saveAllCachedTranslations(validatedTranslations);
  }

  markSampleSeeded();
}

const VALID_AI_MODES: ReadonlySet<AiMode> = new Set(['fast', 'advanced', 'deep']);

export function isValidAiMode(value: unknown): value is AiMode {
  return typeof value === 'string' && VALID_AI_MODES.has(value as AiMode);
}

export function normalizeAiAnswerForCache(userAnswer: unknown): string {
  if (Array.isArray(userAnswer)) {
    return userAnswer
      .map((item) => String(item ?? '').trim().toLowerCase().replace(/\s+/g, ' '))
      .join('||');
  }
  if (typeof userAnswer === 'string') {
    return userAnswer.trim().toLowerCase().replace(/\s+/g, ' ');
  }
  if (userAnswer === null || userAnswer === undefined) {
    return '';
  }
  return String(userAnswer).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function buildAiDiagnosisCacheKey(
  questionId: string,
  userAnswer: unknown,
  mode: AiMode = 'fast'
): string {
  const safeQuestionId = typeof questionId === 'string' ? questionId.trim() : '';
  const safeMode: AiMode = isValidAiMode(mode) ? mode : 'fast';
  const normalizedUserAnswer = normalizeAiAnswerForCache(userAnswer);
  return `${safeQuestionId}::${normalizedUserAnswer}::${safeMode}`;
}

function sanitizeAiDiagnosisCacheEntry(raw: unknown): AiDiagnosisCacheEntry | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.text !== 'string' || raw.text.trim().length === 0) return null;
  if (typeof raw.modelUsed !== 'string' || raw.modelUsed.trim().length === 0) return null;
  const latencyMs =
    typeof raw.latencyMs === 'number' && Number.isFinite(raw.latencyMs) && raw.latencyMs >= 0
      ? Math.round(raw.latencyMs)
      : 0;
  const mode: AiMode = isValidAiMode(raw.mode) ? raw.mode : 'fast';
  const cachedAt =
    typeof raw.cachedAt === 'number' && Number.isFinite(raw.cachedAt) && raw.cachedAt > 0
      ? raw.cachedAt
      : Date.now();
  const entry: AiDiagnosisCacheEntry = {
    text: raw.text,
    modelUsed: raw.modelUsed.trim(),
    latencyMs,
    mode,
    cachedAt,
  };
  if (typeof raw.fallbackUsed === 'boolean') {
    entry.fallbackUsed = raw.fallbackUsed;
  }
  return entry;
}

function readAllCachedAiDiagnoses(): Record<string, AiDiagnosisCacheEntry> {
  try {
    const raw = localStorage.getItem(AI_CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const map: Record<string, AiDiagnosisCacheEntry> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const trimmedKey = key.trim();
      if (!trimmedKey) continue;
      const sanitized = sanitizeAiDiagnosisCacheEntry(value);
      if (sanitized) {
        map[trimmedKey] = sanitized;
      }
    }
    return map;
  } catch {
    return {};
  }
}

function pruneAiDiagnosisCache(
  entriesMap: Record<string, AiDiagnosisCacheEntry>,
  maxEntries: number
): Record<string, AiDiagnosisCacheEntry> {
  const entries = Object.entries(entriesMap);
  if (entries.length <= maxEntries) {
    return entriesMap;
  }
  entries.sort((a, b) => b[1].cachedAt - a[1].cachedAt);
  const pruned: Record<string, AiDiagnosisCacheEntry> = {};
  for (let i = 0; i < maxEntries; i += 1) {
    const [k, v] = entries[i];
    pruned[k] = v;
  }
  return pruned;
}

export function getCachedAiDiagnosis(key: string): AiDiagnosisCacheEntry | null {
  if (typeof key !== 'string' || key.trim().length === 0) return null;
  try {
    const all = readAllCachedAiDiagnoses();
    return all[key.trim()] ?? null;
  } catch {
    return null;
  }
}

export function saveCachedAiDiagnosis(
  key: string,
  entry: Omit<AiDiagnosisCacheEntry, 'cachedAt'> & { cachedAt?: number }
): void {
  if (typeof key !== 'string' || key.trim().length === 0) return;
  if (!entry || typeof entry.text !== 'string' || entry.text.trim().length === 0) return;

  const trimmedKey = key.trim();
  const normalizedEntry: AiDiagnosisCacheEntry = {
    text: entry.text,
    modelUsed:
      typeof entry.modelUsed === 'string' && entry.modelUsed.trim().length > 0
        ? entry.modelUsed.trim()
        : 'unknown',
    latencyMs:
      typeof entry.latencyMs === 'number' && Number.isFinite(entry.latencyMs) && entry.latencyMs >= 0
        ? Math.round(entry.latencyMs)
        : 0,
    mode: isValidAiMode(entry.mode) ? entry.mode : 'fast',
    ...(typeof entry.fallbackUsed === 'boolean' ? { fallbackUsed: entry.fallbackUsed } : {}),
    cachedAt:
      typeof entry.cachedAt === 'number' && Number.isFinite(entry.cachedAt) && entry.cachedAt > 0
        ? entry.cachedAt
        : Date.now(),
  };

  try {
    const current = readAllCachedAiDiagnoses();
    current[trimmedKey] = normalizedEntry;
    const pruned = pruneAiDiagnosisCache(current, AI_CACHE_MAX_ENTRIES);
    try {
      localStorage.setItem(AI_CACHE_KEY, JSON.stringify(pruned));
    } catch {
      const compact = pruneAiDiagnosisCache(pruned, Math.floor(AI_CACHE_MAX_ENTRIES / 2));
      localStorage.setItem(AI_CACHE_KEY, JSON.stringify(compact));
    }
  } catch {
    // Safe fallback for Safari private mode / storage quota restrictions
  }
}

export function getStoredAiMode(): AiMode {
  try {
    const raw = localStorage.getItem(AI_MODE_KEY);
    if (isValidAiMode(raw)) {
      return raw;
    }
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
  }
  return 'fast';
}

export function saveStoredAiMode(mode: AiMode): void {
  if (!isValidAiMode(mode)) return;
  try {
    localStorage.setItem(AI_MODE_KEY, mode);
  } catch {
    // Safe fallback for Safari private mode / storage restrictions
  }
}

