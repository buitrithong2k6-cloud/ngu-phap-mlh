import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import FormattedAiText from './FormattedAiText';

interface PracticeCompletionSummaryProps {
  topicTitle: string;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  accuracyPercent: number;
  aiSummaryLoading: boolean;
  aiSummaryText: string;
  aiSummaryError: string;
  onRequestAiSummary: () => void;
  onReviewWrongQuestions: () => void;
  onRequestReset: () => void;
  onBackToQuestions: () => void;
  onBackToDashboard: () => void;
}

export default function PracticeCompletionSummary({
  topicTitle,
  totalQuestions,
  answeredCount,
  correctCount,
  wrongCount,
  accuracyPercent,
  aiSummaryLoading,
  aiSummaryText,
  aiSummaryError,
  onRequestAiSummary,
  onReviewWrongQuestions,
  onRequestReset,
  onBackToQuestions,
  onBackToDashboard,
}: PracticeCompletionSummaryProps) {
  const correctPct = totalQuestions > 0 ? (correctCount / totalQuestions) * 100 : 0;
  const wrongPct = totalQuestions > 0 ? (wrongCount / totalQuestions) * 100 : 0;
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);

  return (
    <div className="space-y-5">
      {/* Main Completion Summary Card */}
      <article className="bg-es-surface border border-es-border-hairline rounded-3xl shadow-es-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-es-border-hairline">
          <div className="flex items-start gap-3.5">
            <span className="w-11 h-11 rounded-2xl bg-es-pastel-mint border border-es-pastel-mint-fg/15 text-es-pastel-mint-fg inline-flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-es-ink-muted">
                Tổng kết bài làm
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-es-ink leading-snug text-balance">
                {topicTitle}
              </h3>
              <p className="text-xs text-es-ink-subtle font-mono tabular-nums">
                Đã hoàn thành {answeredCount} / {totalQuestions} câu
                {unansweredCount > 0 ? ` · Còn ${unansweredCount} câu chưa làm` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToQuestions}
            className="self-start min-h-[44px] px-3.5 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset hover:bg-es-border-hairline/40 text-es-ink text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap es-pressable"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại bài làm</span>
          </button>
        </div>

        {/* 3-Column Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-es-pastel-mint border border-es-pastel-mint-fg/15 rounded-2xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-es-pastel-mint-fg">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Số câu đúng</span>
            </div>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-es-pastel-mint-fg">
              {correctCount}
            </p>
          </div>

          <div className="bg-es-pastel-rose border border-es-pastel-rose-fg/15 rounded-2xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-es-pastel-rose-fg">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>Số câu sai</span>
            </div>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-es-pastel-rose-fg">
              {wrongCount}
            </p>
          </div>

          <div className="bg-es-surface-inset border border-es-border-hairline rounded-2xl p-4 space-y-1">
            <p className="text-xs font-semibold text-es-ink-muted">Độ chính xác</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-es-ink">
              {accuracyPercent}%
            </p>
          </div>
        </div>

        {/* Proportion Progress Bar */}
        <div className="space-y-2">
          <div className="w-full h-2 bg-es-surface-inset rounded-full overflow-hidden flex">
            <div
              className="bg-es-pastel-mint-fg h-full transition-all duration-300"
              style={{ width: `${correctPct}%` }}
            />
            <div
              className="bg-es-pastel-rose-fg h-full transition-all duration-300"
              style={{ width: `${wrongPct}%` }}
            />
          </div>
          {wrongCount === 0 && answeredCount === totalQuestions && totalQuestions > 0 && (
            <p className="text-sm font-medium text-es-pastel-mint-fg">
              Xuất sắc! Bạn đã trả lời chính xác toàn bộ các câu hỏi trong bộ đề này.
            </p>
          )}
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-es-border-hairline">
          {wrongCount > 0 && (
            <button
              type="button"
              onClick={onReviewWrongQuestions}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-es-pastel-rose-fg hover:opacity-90 text-es-surface text-sm font-semibold inline-flex items-center justify-center gap-2 es-pressable"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Ôn ngay các câu sai của bài này ({wrongCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRequestReset}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-es-border-hairline bg-es-surface-inset hover:bg-es-border-hairline/40 text-es-ink text-sm font-semibold inline-flex items-center justify-center gap-2 es-pressable"
          >
            <RefreshCw className="w-4 h-4 shrink-0 text-es-ink-muted" />
            <span>Làm lại</span>
          </button>

          <button
            type="button"
            onClick={onBackToDashboard}
            className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-es-ink-muted hover:text-es-ink hover:bg-es-surface-inset sm:ml-auto es-pressable"
          >
            Về danh sách chuyên đề
          </button>
        </div>
      </article>

      {/* Optional AI Mistake Summary Block (Only shown when wrongCount >= 1) */}
      {wrongCount > 0 && (
        <section className="bg-es-pastel-lavender/60 border border-es-pastel-lavender-fg/20 rounded-3xl p-6 sm:p-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-es-pastel-lavender-fg flex items-center gap-2">
                <MessageSquareText className="w-4 h-4 shrink-0" />
                <span>Tổng hợp lỗi sai &amp; Gợi ý ôn tập bằng AI</span>
              </h3>
              <p className="text-xs text-es-ink-muted leading-relaxed">
                Phân tích {wrongCount} câu làm sai trong bài để chỉ ra lỗi lặp lại và 2–3 điểm ngữ pháp cốt lõi cần ôn kỹ. Chỉ gọi API khi bạn bấm nút để tiết kiệm hạn mức.
              </p>
            </div>

            {!aiSummaryText && !aiSummaryLoading && (
              <button
                type="button"
                onClick={onRequestAiSummary}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-es-pastel-lavender-fg hover:opacity-90 text-es-surface text-sm font-semibold leading-snug text-center inline-flex items-center justify-center gap-2 es-pressable"
              >
                <MessageSquareText className="w-4 h-4 shrink-0" />
                <span>Nhận xét lỗi sai phổ biến &amp; Gợi ý ôn tập (AI 3.1/3.5)</span>
              </button>
            )}
          </div>

          {aiSummaryLoading && (
            <div
              className="bg-es-surface/90 border border-es-border-hairline rounded-2xl p-5 space-y-3"
              aria-busy="true"
              aria-label="Đang phân tích các lỗi sai phổ biến bằng AI"
            >
              <div className="h-4 w-52 bg-es-pastel-lavender rounded animate-pulse" />
              <div className="space-y-2">
                <div className="h-3.5 w-full bg-es-pastel-lavender/80 rounded animate-pulse" />
                <div className="h-3.5 w-11/12 bg-es-pastel-lavender/80 rounded animate-pulse" />
                <div className="h-3.5 w-4/5 bg-es-pastel-lavender/80 rounded animate-pulse" />
              </div>
              <div className="pt-2 space-y-2">
                <div className="h-3.5 w-5/6 bg-es-pastel-lavender/80 rounded animate-pulse" />
                <div className="h-3.5 w-2/3 bg-es-pastel-lavender/80 rounded animate-pulse" />
              </div>
            </div>
          )}

          {!aiSummaryLoading && aiSummaryError && (
            <div className="bg-es-pastel-rose border border-es-pastel-rose-fg/25 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-es-pastel-rose-fg leading-relaxed">{aiSummaryError}</p>
              <button
                type="button"
                onClick={onRequestAiSummary}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-es-surface border border-es-pastel-rose-fg/25 text-es-pastel-rose-fg hover:bg-es-pastel-rose text-xs font-semibold whitespace-nowrap shrink-0 es-pressable"
              >
                Thử lại
              </button>
            </div>
          )}

          {!aiSummaryLoading && aiSummaryText && (
            <div className="bg-es-surface border border-es-border-hairline rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-es-border-hairline">
                <span className="text-xs font-semibold text-es-pastel-lavender-fg">
                  Nhận xét từ gia sư AI (3.1/3.5)
                </span>
                <button
                  type="button"
                  onClick={onRequestAiSummary}
                  className="min-h-[36px] px-3 py-1 rounded-xl border border-es-border-hairline bg-es-surface-inset hover:bg-es-border-hairline/40 text-es-ink-muted text-xs font-semibold es-pressable"
                >
                  Phân tích lại
                </button>
              </div>
              <FormattedAiText content={aiSummaryText} className="text-es-ink" />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
