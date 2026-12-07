# AGENTS.md - Core Project Guidelines for Grammar Master MLH

## Hard Project Rules (Quy tắc cứng của dự án)

1. **Do not bump IndexedDB version when adding optional fields**:
   - Khi thêm các trường tùy chọn vào dữ liệu bài tập hoặc cấu trúc lưu trữ, tuyệt đối không tăng version của IndexedDB để tránh làm mất dữ liệu người dùng hiện có.

2. **Header auxiliary tools must open as `backdrop-blur-sm` floating modals**:
   - Mọi công cụ phụ trợ trên Header (Cài đặt AI, Sao lưu/Khôi phục, v.v.) bắt buộc phải mở dạng Modal nổi có hiệu ứng làm mờ nền `backdrop-blur-sm` để không làm mất ngữ cảnh làm bài hiện tại của người dùng.

3. **All Gemini API responses must pass through `FormattedAiText`**:
   - Mọi phản hồi, văn bản sinh ra từ Gemini API (dịch nghĩa, tóm tắt lỗi sai, giải thích) bắt buộc phải đi qua `FormattedAiText` để lọc sạch ký tự `$` (LaTeX) và các ký tự Markdown thô (`###`, `**`, `\rightarrow`) trước khi render ra giao diện.
