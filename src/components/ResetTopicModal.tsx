import { RotateCcw, X } from 'lucide-react';

interface ResetTopicModalProps {
  topicTitle: string;
  isResetting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ResetTopicModal({
  topicTitle,
  isResetting,
  onCancel,
  onConfirm,
}: ResetTopicModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-topic-modal-title"
      onClick={onCancel}
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-modal-in"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
          <h2 id="reset-topic-modal-title" className="text-lg font-bold text-slate-900">
            Làm lại bài tập
          </h2>
          <button
            type="button"
            aria-label="Đóng hộp thoại xác nhận làm lại"
            onClick={onCancel}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          <p className="text-sm text-slate-800 leading-relaxed">
            Đặt lại toàn bộ câu trả lời của bài này và làm lại từ câu 1?
          </p>
          <p className="text-xs text-slate-500">
            Bộ đề: <span className="font-semibold text-slate-700">{topicTitle}</span>
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={isResetting}
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-all active:scale-95 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isResetting}
            onClick={onConfirm}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isResetting ? 'Đang đặt lại...' : 'Làm lại từ câu 1'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
