# CHANGELOG.md - Grammar Master MLH

## [2026-12-08] - AI Speed Optimization, Dynamic ListModels Discovery & PWA v6 Upgrade (v6)

### Added & Refined Features:
- **Dynamic ListModels Discovery & 404 Fix**:
  - Tự động dò Model ID thực tế qua endpoint `ListModels` (`fetchSupportedGenerateModels` / `resolveModelChain`), loại bỏ hoàn toàn lỗi `404 NOT_FOUND` do hậu tố `-preview` cũ.
  - Bổ sung nút `"Kiểm tra Model khả dụng"` ngay bên dưới ô nhập API Key trong Modal Cài đặt AI để kiểm tra nhanh danh sách model theo Key cá nhân.
- **4G Mobile Timeout Resilience & Offline Bypass**:
  - Nới thời gian chờ hợp lý cho mạng di động: 8s cho Dịch nghĩa (`maxOutputTokens: 160`), 12s cho mode `fast`, và 18s cho mode `advanced` / `deep`.
  - Tự động bỏ qua vòng gọi backend khi chạy trên `*.github.io` hoặc khi backend mất kết nối để gọi trực tiếp `callBrowserGeminiText`.
  - Gom nhóm và hiển thị chi tiết các model đã thử khi toàn bộ chuỗi thất bại để hỗ trợ chẩn đoán.
- **AI Assistant Panel Mode Selector & Caching**:
  - Tích hợp bộ chọn Mode dạng pill dropdown (`⚡ Nhanh` / `✨ Nâng cao` / `🧠 Chuyên sâu`) trực tiếp trong khung chat Gia sư AI.
  - Lưu đệm kết quả lời giải AI trong `localStorage` (`grammar_master_ai_cache`) và hiển thị nhãn tên model cùng thời gian phản hồi thực tế.
- **PWA Cache v6 Bump (`public/service-worker.js`)**:
  - Nâng `CACHE_NAME` lên `grammar-master-mlh-v6` để đảm bảo Safari iPadOS và mobile tự động xóa cache cũ và nạp bản tối ưu AI mới nhất.

## [2026-12-07] - Minimalist UI Refinements for Home, Folders, and Practice View (v5)

### Added & Refined Features:
- **Home & Folder Minimalism**:
  - Lược bỏ mô tả phụ dài và chữ thừa "Mở thư mục →" trên Trang chủ.
  - Gom các nút thao tác thư mục (`+ Nạp chuyên đề JSON`, `Đổi tên`, `Xóa`) vào 1 nút menu ba chấm dọc `⋮` mở ngăn nổi làm mờ nền `z-[900] bg-[#1C1B18]/35 backdrop-blur-sm`.
  - Rút gọn thẻ bài tập con và gom các thao tác (`Chuyển thư mục`, `Đổi tên`, `Xóa`) vào nút `⋮` góc trên bên phải.
- **Practice View UI Refinements**:
  - Đưa nút `Dịch` gọn gàng (`min-h-[36px] px-2.5 rounded-xl`) lên ngang hàng ngay bên trái nút **Ngôi sao (Bookmark)** ở góc trên bên phải thẻ câu hỏi.
  - Gộp trạng thái Đúng/Sai trực tiếp vào tiêu đề thẻ Giải thích giáo trình (`✓ Chính xác · Giải thích giáo trình` / `✕ Chưa chính xác · Giải thích giáo trình`) và tự động ngắt dòng trước các mốc `Ô (2):`, `Ô (3):`, `Ô (4):`, `Câu 2`.
  - Ẩn dòng gợi ý `"Nhấn Enter..."` trên thiết bị cảm ứng (`hidden md:flex`) và ẩn chân trang bản quyền bên trong màn hình Làm bài để thanh neo đáy hiển thị gọn gàng không khoảng trắng thừa.
- **PWA Cache v5 Bump (`public/service-worker.js`)**:
  - Nâng `CACHE_NAME` lên `grammar-master-mlh-v5` để đảm bảo Safari iPadOS và mobile tự động xóa cache cũ và nạp giao diện mới nhất.

## [2026-12-07] - Warm Paper Craft Design System & Mobile Layout Optimization
- Established the 60-30-10 semantic color hierarchy via CSS variables (`--es-*`), bilingual typography (`Plus Jakarta Sans` + `JetBrains Mono` with `tabular-nums`), `.es-pressable` tactile feedback, and strict 6-tier `z-index` stacking (`z-40` to `z-[1000]`).
- Anchored bottom action bar (`z-[60] pb-[env(safe-area-inset-bottom)]`) with 4 distinct zones.
