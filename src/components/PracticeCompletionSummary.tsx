import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  MessageSquareText,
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
    <div className="space-y-6">
      {/* Main Completion Summary Card */}
      <article className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
          <div className="flex items-start gap-3.5">
            <span className="w-11 h-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] inline-flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#1E40AF]">
                Tổng kết bài làm
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                {topicTitle}
              </h3>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Đã hoàn thành {answeredCount} / {totalQuestions} câu
                {unansweredCount > 0 ? ` · Còn ${unansweredCount} câu chưa làm` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToQuestions}
            className="self-start min-h-[40px] px-3.5 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-95"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại bài làm</span>
          </button>
        </div>

        {/* 3-Column Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#ECFDF5]/70 border border-[#A7F3D0] rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#065F46]">
              <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" />
              <span>Số câu đúng</span>
            </div>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#047857]">
              {correctCount}
            </p>
          </div>

          <div className="bg-[#FEF2F2]/70 border border-[#FECACA] rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
              <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0" />
              <span>Số câu sai</span>
            </div>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#B91C1C]">
              {wrongCount}
            </p>
          </div>

          <div className="bg-[#EFF6FF]/70 border border-[#BFDBFE] rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-[#1E3A8A]">Độ chính xác</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#1E40AF]">
              {accuracyPercent}%
            </p>
          </div>
        </div>

        {/* Proportion Progress Bar */}
        <div className="space-y-2">
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
            <div
              className="bg-[#047857] h-full transition-all duration-300"
              style={{ width: `${correctPct}%` }}
            />
            <div
              className="bg-[#B91C1C] h-full transition-all duration-300"
              style={{ width: `${wrongPct}%` }}
            />
          </div>
          {wrongCount === 0 && answeredCount === totalQuestions && totalQuestions > 0 && (
            <p className="text-sm font-medium text-[#047857]">
              Xuất sắc! Bạn đã trả lời chính xác toàn bộ các câu hỏi trong bộ đề này.
            </p>
          )}
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E2E8F0]">
          {wrongCount > 0 && (
            <button
              type="button"
              onClick={onReviewWrongQuestions}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.98] inline-flex items-center justify-center gap-2 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] focus-visible:ring-offset-2"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Ôn ngay các câu sai của bài này ({wrongCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRequestReset}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-all duration-150 active:scale-[0.98] inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]"
          >
            <RotateCcw className="w-4 h-4 shrink-0 text-slate-600" />
            <span>Làm lại</span>
          </button>

          <button
            type="button"
            onClick={onBackToDashboard}
            className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-[#1E40AF] hover:bg-[#EFF6FF] transition-colors active:scale-95 sm:ml-auto"
          >
            Về danh sách chuyên đề
          </button>
        </div>
      </article>

      {/* Optional AI Mistake Summary Block (Only shown when wrongCount >= 1) */}
      {wrongCount > 0 && (
        <section className="bg-white border border-[#CBD5E1] rounded-xl p-6 sm:p-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MessageSquareText className="w-4 h-4 text-[#1E40AF] shrink-0" />
                <span>Tổng hợp lỗi sai &amp; Gợi ý ôn tập bằng AI</span>
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Phân tích {wrongCount} câu làm sai trong bài để chỉ ra lỗi lặp lại và 2–3 điểm ngữ pháp cốt lõi cần ôn kỹ. Chỉ gọi API khi bạn bấm nút để tiết kiệm hạn mức.
              </p>
            </div>

            {!aiSummaryText && !aiSummaryLoading && (
              <button
                type="button"
                onClick={onRequestAiSummary}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-sm font-semibold leading-snug text-center transition-all duration-150 active:scale-[0.98] shadow-sm inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2"
              >
                <MessageSquareText className="w-4 h-4 shrink-0" />
                <span>Nhận xét lỗi sai phổ biến &amp; Gợi ý ôn tập (AI 3.1/3.5)</span>
              </button>
            )}
          </div>

          {aiSummaryLoading && (
            <div
              className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 space-y-3"
              aria-busy="true"
              aria-label="Đang phân tích các lỗi sai phổ biến bằng AI"
            >
              <div className="h-4 w-52 bg-slate-200 rounded animate-pulse" />
              <div className="space-y-2">
                <div className="h-3.5 w-full bg-slate-200 rounded animate-pulse" />
                <div className="h-3.5 w-11/12 bg-slate-200 rounded animate-pulse" />
                <div className="h-3.5 w-4/5 bg-slate-200 rounded animate-pulse" />
              </div>
              <div className="pt-2 space-y-2">
                <div className="h-3.5 w-5/6 bg-slate-200 rounded animate-pulse" />
                <div className="h-3.5 w-2/3 bg-slate-200 rounded animate-pulse" />
              </div>
            </div>
          )}

          {!aiSummaryLoading && aiSummaryError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#991B1B] leading-relaxed">{aiSummaryError}</p>
              <button
                type="button"
                onClick={onRequestAiSummary}
                className="min-h-[40px] px-4 py-1.5 rounded-lg bg-white border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors active:scale-95"
              >
                Thử lại
              </button>
            </div>
          )}

          {!aiSummaryLoading && aiSummaryText && (
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <span className="text-xs font-semibold text-[#1E40AF]">
                  Nhận xét từ gia sư AI (3.1/3.5)
                </span>
                <button
                  type="button"
                  onClick={onRequestAiSummary}
                  className="min-h-[36px] px-3 py-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors active:scale-95"
                >
                  Phân tích lại
                </button>
              </div>
              <FormattedAiText content={aiSummaryText} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
