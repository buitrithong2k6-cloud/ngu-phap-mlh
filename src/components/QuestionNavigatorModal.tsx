import { Star, X } from 'lucide-react';
import type { AttemptStatus, GrammarQuestion } from '../types/grammar';

interface QuestionNavigatorModalProps {
  topicTitle: string;
  questions: GrammarQuestion[];
  currentIndex: number;
  getQuestionStatus: (question: GrammarQuestion) => AttemptStatus;
  bookmarkedSet: ReadonlySet<string>;
  onSelectQuestion: (index: number) => void;
  onClose: () => void;
}

export default function QuestionNavigatorModal({
  topicTitle,
  questions,
  currentIndex,
  getQuestionStatus,
  bookmarkedSet,
  onSelectQuestion,
  onClose,
}: QuestionNavigatorModalProps) {
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let bookmarkedCount = 0;

  const statuses = questions.map((q) => {
    const status = getQuestionStatus(q);
    if (status === 'correct') correctCount += 1;
    else if (status === 'wrong') wrongCount += 1;
    else unansweredCount += 1;
    if (bookmarkedSet.has(q.id)) bookmarkedCount += 1;
    return status;
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-navigator-title"
      onClick={onClose}
      className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-es-surface border border-es-border-hairline rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-es-float animate-modal-in pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-es-border-hairline shrink-0">
          <div className="min-w-0">
            <h2
              id="question-navigator-title"
              className="text-base sm:text-lg font-bold text-es-ink truncate"
            >
              Danh sách câu hỏi
            </h2>
            <p className="text-xs text-es-ink-subtle mt-0.5 truncate">
              {topicTitle} · {questions.length} câu
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng danh sách câu hỏi"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-es-ink-muted hover:bg-es-surface-inset shrink-0 es-pressable"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Legend */}
        <div className="px-5 sm:px-6 py-3 bg-es-surface-inset/75 border-b border-es-border-hairline flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-es-ink-muted shrink-0">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-es-pastel-mint border border-es-pastel-mint-fg/40" aria-hidden="true" />
            <span>Đúng</span>
            <span className="font-mono tabular-nums font-semibold text-es-pastel-mint-fg">({correctCount})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-es-pastel-rose border border-es-pastel-rose-fg/40" aria-hidden="true" />
            <span>Sai</span>
            <span className="font-mono tabular-nums font-semibold text-es-pastel-rose-fg">({wrongCount})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-es-surface-inset border border-es-border-hairline" aria-hidden="true" />
            <span>Chưa làm</span>
            <span className="font-mono tabular-nums font-semibold text-es-ink">({unansweredCount})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-es-surface border-2 border-es-cta" aria-hidden="true" />
            <span>Đang mở</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Star className="w-3.5 h-3.5 fill-es-pastel-peach-fg text-es-pastel-peach-fg" aria-hidden="true" />
            <span>Đã lưu</span>
            <span className="font-mono tabular-nums font-semibold text-es-pastel-peach-fg">({bookmarkedCount})</span>
          </span>
        </div>

        {/* Scrollable Number Grid */}
        <div className="overflow-y-auto p-5 sm:p-6">
          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2">
            {questions.map((question, idx) => {
              const status = statuses[idx];
              const isCurrent = idx === currentIndex;
              const isSaved = bookmarkedSet.has(question.id);

              let colorClasses =
                'bg-es-surface-inset text-es-ink border-es-border-hairline hover:bg-es-border-hairline/40';
              if (status === 'correct') {
                colorClasses =
                  'bg-es-pastel-mint text-es-pastel-mint-fg border-es-pastel-mint-fg/30 hover:brightness-95';
              } else if (status === 'wrong') {
                colorClasses =
                  'bg-es-pastel-rose text-es-pastel-rose-fg border-es-pastel-rose-fg/30 hover:brightness-95';
              }

              const currentClasses = isCurrent
                ? 'border-2 border-es-cta ring-2 ring-es-cta/20 font-bold shadow-es-card'
                : 'border font-semibold';

              const statusLabel =
                status === 'correct'
                  ? 'đã làm đúng'
                  : status === 'wrong'
                  ? 'đang làm sai'
                  : 'chưa làm';

              return (
                <button
                  key={question.id}
                  type="button"
                  aria-label={`Câu ${idx + 1}, ${statusLabel}${isCurrent ? ', đang mở' : ''}${isSaved ? ', đã lưu' : ''}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => onSelectQuestion(idx)}
                  className={`relative min-h-[44px] rounded-xl font-mono tabular-nums text-sm inline-flex items-center justify-center cursor-pointer es-pressable ${colorClasses} ${currentClasses}`}
                >
                  <span>{idx + 1}</span>
                  {isSaved && (
                    <Star
                      className="w-3 h-3 fill-es-pastel-peach-fg text-es-pastel-peach-fg absolute top-1 right-1 pointer-events-none"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
