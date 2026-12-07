import { RefreshCw, X } from 'lucide-react';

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
      className="fixed inset-0 z-[1000] bg-[#1C1B18]/35 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-es-surface border border-es-border-hairline rounded-2xl max-w-md w-full p-6 space-y-5 shadow-es-float animate-modal-in"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-es-border-hairline">
          <h2 id="reset-topic-modal-title" className="text-lg font-bold text-es-ink">
            Làm lại toàn bộ bài từ câu 1?
          </h2>
          <button
            type="button"
            aria-label="Đóng hộp thoại xác nhận làm lại"
            onClick={onCancel}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-es-ink-muted hover:bg-es-surface-inset es-pressable"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          <p className="text-sm text-es-ink leading-relaxed">
            Đặt lại toàn bộ câu trả lời của bài này và bắt đầu làm lại từ câu 1?
          </p>
          <p className="text-xs text-es-ink-subtle">
            Bộ đề: <span className="font-semibold text-es-ink-muted">{topicTitle}</span>
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={isResetting}
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-es-border-hairline bg-es-surface-inset text-es-ink hover:bg-es-border-hairline/40 text-sm font-semibold disabled:opacity-50 es-pressable"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isResetting}
            onClick={onConfirm}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-es-pastel-rose-fg hover:opacity-90 text-es-surface text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-2 es-pressable"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>{isResetting ? 'Đang đặt lại...' : 'Làm lại từ câu 1'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
