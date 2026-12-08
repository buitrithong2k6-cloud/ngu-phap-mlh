# AGENTS.md - Core Project Guidelines for Grammar Master MLH

## Hard Project Rules (Quy tắc cứng của dự án)

1. **Do not bump IndexedDB version when adding optional fields**:
   - Khi thêm các trường tùy chọn vào dữ liệu bài tập hoặc cấu trúc lưu trữ, tuyệt đối không tăng version của IndexedDB để tránh làm mất dữ liệu người dùng hiện có.

2. **Header auxiliary tools must open as `backdrop-blur-sm` floating modals**:
   - Mọi công cụ phụ trợ trên Header (Cài đặt AI, Sao lưu/Khôi phục, v.v.) bắt buộc phải mở dạng Modal nổi có hiệu ứng làm mờ nền `backdrop-blur-sm` để không làm mất ngữ cảnh làm bài hiện tại của người dùng.

3. **All Gemini API responses must pass through `FormattedAiText`**:
   - Mọi phản hồi, văn bản sinh ra từ Gemini API (dịch nghĩa, tóm tắt lỗi sai, giải thích) bắt buộc phải đi qua `FormattedAiText` để lọc sạch ký tự `$` (LaTeX) và các ký tự Markdown thô (`###`, `**`, `\rightarrow`) trước khi render ra giao diện.

4. **Mandatory DESIGN.md Compliance**:
   - Mọi giao diện/component mới bắt buộc tuân thủ `DESIGN.md` (dùng biến `--es-*`, không dùng `border-black`, không đặt safe-area padding lên thẻ `body`, vùng chạm tối thiểu `44px`, tuân thủ thang `z-index`).

5. **Mobile Practice Bottom Anchored Bar Structure**:
   - Duy trì cấu trúc thanh neo đáy màn hình Làm bài gồm đủ 4 vùng (`←`, `Làm lại câu sai`, `Làm lại tất cả`, `Câu tiếp →`) để không làm phình phần đầu trang trên mobile.

7. **Never hardcode single -preview Model IDs for Gemini API calls; always resolve via `resolveModelChain`**:
   - Tuyệt đối không hardcode đơn lẻ một Model ID hậu tố `-preview` khi gọi Gemini API; luôn sử dụng `fetchSupportedGenerateModels` và `resolveModelChain` (kèm `.trim()` trên API Key và cơ chế timeout chống treo trên mạng di động) để tự động tương thích với các Model ID khả dụng mới nhất.

8. **Lightweight auxiliary tasks (such as translation) must always run on the `fast` chain**:
   - Các tác vụ nhẹ cố định như dịch nghĩa câu hỏi (`translateQuestionPrompt`) luôn chạy trên chuỗi `fast` (`3.1`/`3.5 Flash Lite`), không phụ thuộc vào `aiMode` mà người dùng đang chọn cho khung phân tích chuyên sâu.
