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
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-[#E2E8F0] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl animate-modal-in"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#E2E8F0] shrink-0">
          <div className="min-w-0">
            <h2
              id="question-navigator-title"
              className="text-base sm:text-lg font-bold text-slate-900 truncate"
            >
              Danh sách câu hỏi
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {topicTitle} · {questions.length} câu
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng danh sách câu hỏi"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors active:scale-95 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Legend */}
        <div className="px-5 sm:px-6 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 shrink-0">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-[#ECFDF5] border border-[#047857]" aria-hidden="true" />
            <span>Đúng</span>
            <span className="font-mono tabular-nums font-semibold text-[#047857]">({correctCount})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-[#FEF2F2] border border-[#B91C1C]" aria-hidden="true" />
            <span>Sai</span>
            <span className="font-mono tabular-nums font-semibold text-[#B91C1C]">({wrongCount})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-slate-100 border border-slate-300" aria-hidden="true" />
            <span>Chưa làm</span>
            <span className="font-mono tabular-nums font-semibold text-slate-700">({unansweredCount})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded bg-white border-2 border-[#1E40AF]" aria-hidden="true" />
            <span>Đang mở</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#D97706]" aria-hidden="true" />
            <span>Đã lưu</span>
            <span className="font-mono tabular-nums font-semibold text-[#B45309]">({bookmarkedCount})</span>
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
                'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/80 hover:border-slate-300';
              if (status === 'correct') {
                colorClasses =
                  'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7] hover:bg-[#D1FAE5]';
              } else if (status === 'wrong') {
                colorClasses =
                  'bg-[#FEF2F2] text-[#991B1B] border-[#FCA5A5] hover:bg-[#FEE2E2]';
              }

              const currentClasses = isCurrent
                ? 'border-2 border-[#1E40AF] ring-2 ring-[#1E40AF]/25 font-bold shadow-xs'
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
                  className={`relative min-h-[44px] rounded-xl font-mono tabular-nums text-sm inline-flex items-center justify-center transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-1 cursor-pointer ${colorClasses} ${currentClasses}`}
                >
                  <span>{idx + 1}</span>
                  {isSaved && (
                    <Star
                      className="w-3 h-3 fill-[#F59E0B] text-[#D97706] absolute top-1 right-1 pointer-events-none"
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
