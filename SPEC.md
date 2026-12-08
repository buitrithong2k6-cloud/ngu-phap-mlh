# SPEC.md - Grammar Master MLH Technical Specification

## 1. Overview
Grammar Master MLH is a progressive web application (PWA) designed for mastering English grammar based on Mai Lan Hương curriculum and AI-powered learning enhancements. It supports multiple exercise formats (Multiple Choice, Fill-in-the-Blank, Sentence Rewrite), folder hierarchy organization, per-topic session isolation, AI translation, AI mistake summarization, and offline support.

## 2. Design System & Visual Philosophy (`DESIGN.md`)
- **Theme**: "Warm Paper Craft & Tactile Studio" focusing on high contrast, warm paper textures (`--es-canvas`, `--es-surface`, `--es-surface-inset`), and 60-30-10 semantic color hierarchy via CSS variables (`--es-*`).
- **Typography**: Bilingual font pairing with `--font-sans` (`Plus Jakarta Sans`) for UI/learning texts and `--font-mono` (`JetBrains Mono` with `tabular-nums`) for counters, percentages, and indices.
- **Interactions & Accessibility**: `.es-pressable` for immediate tactile feedback (`active:scale-[0.98]`), minimum touch targets of `44x44px`, and strict adherence to iOS/iPadOS safe-area rules (avoiding padding on `body`).
- **Layering Scale (`z-index`)**: Strict 6-tier stacking order: Header (`z-40`) < Floating (`z-[60]`) < Bottom Sheet (`z-[700]`) < AI Drawer (`z-[800]`) < Popover (`z-[900]`) < System Modal (`z-[1000]`).

## 3. Architecture & Key Features

### 3.1. Folder Hierarchy (Phân cấp Thư mục) & Minimalist Home UI
- **Data Model**: `TopicPack` includes an optional `folderTitle?: string` field to group related topic packs.
- **Custom Folders**: Managed via `localStorage` under `grammar_master_custom_folders` (storing an array of user-created empty folder titles).
- **Folder Deletion**: Deleting a folder only removes the folder wrapper (soft delete); associated topic packs are automatically reassigned to `"Chưa phân loại"` (Unclassified).
- **Home & Folder Minimalism**: 
  - Trang chủ lược bỏ mô tả phụ dài và chữ thừa "Mở thư mục →" (chạm toàn bộ thẻ để mở).
  - Màn hình Thư mục gom 3 nút thao tác (`+ Nạp chuyên đề JSON`, `Đổi tên thư mục`, `Xóa thư mục`) vào 1 nút menu ba chấm dọc `⋮` (`44x44px`) đặt sát bên phải tiêu đề thư mục; mở menu nổi nền làm mờ `z-[900] bg-[#1C1B18]/35 backdrop-blur-sm`.
  - Thẻ bài tập con rút gọn còn 3 tầng dọc, gom `Chuyển thư mục`, `Đổi tên`, `Xóa` vào 1 nút `⋮` góc trên bên phải (chặn nổi bọt `e.stopPropagation()`) và bỏ dòng "Mở bài luyện tập →".

### 3.2. Topic-Level Isolation & Session Management (`topicId`)
- **Session Progress**: Saved per topic in `grammar_master_session_progress` (stores current question index, answers draft, submission status).
- **Bookmarks**: Saved per topic/question in `grammar_master_bookmarks` (`topicId` -> array of bookmarked question indices).
- **Filtering & Retrying**: Inside each topic practice view, users can filter questions by `Tất cả` (All), `Câu sai` (Wrong), or `Đã lưu` (Bookmarks). Retrying is isolated (`Làm lại câu sai` or `Làm lại tất cả`).

### 3.3. Practice View & Mobile Layout Optimization
- **Filter Chips Bar**: Horizontal scrolling single row (`overflow-x-auto no-scrollbar`) for `Tất cả` / `Câu sai` / `Đã lưu`.
- **Progress & Navigation**: Progress bar condensed into a single horizontal line above a thin bar; question navigation cluster `[ ← | ⊞ Câu X/Y ▾ | → ]` separated into a balanced row.
- **Top Card Actions**: Nút **`Dịch`** (kèm icon ngôn ngữ, nền `--es-pastel-lavender` chữ `--es-pastel-lavender-fg` khi bật, nền `--es-surface-inset` khi tắt) đặt ngang hàng ngay bên trái nút **Ngôi sao (Bookmark)** ở góc trên bên phải thẻ câu hỏi.
- **Merged Curriculum Explanation & Auto-Line Breaks**: Gộp trạng thái Đúng/Sai (`✓ Chính xác` / `✕ Chưa chính xác`) vào ngay header thẻ Giải thích giáo trình (xóa hộp thông báo rời phía trên); tự động ngắt dòng sạch sẽ trước các mốc `Ô (2):`, `Ô (3):`, `Ô (4):`, `Câu 2`.
- **Clean Bottom & Desktop Enter Hint**: Dòng gợi ý `"Nhấn Enter để sang câu tiếp theo"` được ẩn trên mobile/tablet (`hidden md:flex`), và chân trang bản quyền được ẩn khi đang ở bên trong màn hình Làm bài để thanh công cụ neo đáy không bị hở khoảng trắng thừa.
- **Bottom Anchored Action Bar (`z-[60] pb-[env(safe-area-inset-bottom)]`)**: Contains 4 distinct zones:
  1. Back button (`←`)
  2. Compact dual icon buttons in the center (`Làm lại câu sai` with `--es-pastel-rose` tone and `Làm lại tất cả` with `--es-surface-inset`, both featuring 2-step confirmation)
  3. Concise primary button **`Câu tiếp →`**.

### 3.4. Read-Only State for Submitted Questions
- Once a question is submitted and checked, navigating back to it sets the state to **Read-only**:
  - Preserves selected/entered user answers.
  - Highlights correct/incorrect borders and status icons.
  - Displays curriculum textbook explanation panel with merged result header.

### 3.5. AI-Powered Features & Formatting (`FormattedAiText`)
- **Phân luồng 3 chế độ AI (`AiMode = 'fast' | 'advanced' | 'deep'`)**:
  * `fast` (Nhanh · 1.000 lượt/ngày): chuỗi ưu tiên `3.1 Flash Lite` -> `3.5 Flash Lite` -> `2.5 Flash Lite` (mặc định, cố định riêng cho tính năng Dịch nghĩa câu với `maxOutputTokens: 160`).
  * `advanced` (Nâng cao · 20 lượt/ngày/model): chuỗi `3.8 Flash` -> `3.6 Flash` -> `3 Flash` -> hạ cấp về `fast`.
  * `deep` (Chuyên sâu · 20 lượt/ngày): chuỗi `4 Hydrogen` -> `3.8 Flash` -> hạ cấp về `fast`.
- **Tự động dò Model ID thật (`fetchSupportedGenerateModels` / `resolveModelChain`)**:
  * Gọi `GET https://generativelanguage.googleapis.com/v1beta/models?key=...` để lọc các model có `supportedGenerationMethods?.includes('generateContent')`, loại bỏ hậu tố `models/`, lọc bỏ model không hỗ trợ văn bản hoặc đã ngừng hỗ trợ, và cache theo phiên API Key.
  * Khớp chuỗi theo từ khóa không phân biệt hoa thường và dự phòng thông minh (tự động thử cả bản có và không có hậu tố `-preview` để triệt tiêu hoàn toàn lỗi `404 NOT_FOUND`).
  * Bổ sung nút `"Kiểm tra Model khả dụng"` gọn gàng ngay dưới ô nhập API Key trong Modal Cài đặt AI để kiểm tra danh sách Model ID thực tế.
- **Tối ưu tốc độ & Chống treo trên mạng 4G**:
  * Tự động bỏ qua vòng gọi `/api/ai/...` khi chạy trên môi trường tĩnh `*.github.io` hoặc khi `backendUnavailable = true` để gọi thẳng `callBrowserGeminiText`.
  * Gắn `AbortController` timeout hợp lý cho thiết bị di động: **8 giây/model** cho Dịch nghĩa (`maxOutputTokens: 160`), **12 giây/model** cho mode `fast`, và **18 giây/model** cho mode `advanced` / `deep`.
  * Khi toàn bộ chuỗi model thất bại, ghi nhận chi tiết lỗi của từng model (`timeout`, `404`, `429`, `503`, v.v.) và hiển thị ngắn gọn danh sách model đã thử để dễ chẩn đoán.
- **Bộ nhớ đệm & Giao diện khung AI**:
  * Lưu cache kết quả phân tích giải thích AI trong `localStorage` (`grammar_master_ai_cache`, tối đa 150 bản ghi) để truy xuất tức thì không gọi lại mạng khi xem lại câu hỏi cũ.
  * Tích hợp bộ chọn Mode dạng pill dropdown gọn (`⚡ Nhanh` / `✨ Nâng cao` / `🧠 Chuyên sâu`) ngay bên trong khung Gia sư AI (đồng bộ với Modal Cài đặt AI).
  * Hiển thị nhãn tên model sử dụng thực tế và thời gian phản hồi (ms/s) trong mỗi khung phản hồi của AI.
- **LaTeX/Markdown Sanitization (`FormattedAiText.tsx`)**: Strips raw markdown (`###`, `**`), LaTeX math symbols (`$`), and arrow tokens (`\rightarrow`) to ensure clean rendering in UI.

### 3.6. Minimalist Header & Backdrop Blur Modals
- **Header Layout**: Minimalist design featuring app title + hamburger menu (`≡`) button.
- **Floating Modals**: Clicking the menu opens a `backdrop-blur-sm` blurred modal overlay for AI Settings, API Key configuration, and Data Backup/Restore. Closing the modal preserves the exact practice context and question position.
