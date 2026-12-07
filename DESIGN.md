# DESIGN.md — Grammar Master MLH Design System

> **Phong cách chủ đạo:** Warm Paper Craft & Tactile Studio  
> **Mục tiêu:** Tinh gọn, ấm mắt khi học tập thời gian dài, độ tương phản cao, cảm giác phản hồi xúc giác rõ ràng và tối ưu mượt mà **60fps** cho Safari trên iPadOS và điện thoại.

Tệp `DESIGN.md` này kết hợp với bộ Design Tokens trong `src/index.css` là chuẩn bắt buộc cho mọi giao diện và thành phần mới hoặc nâng cấp trong toàn bộ ứng dụng **Grammar Master MLH**.

---

## 1. Triết lý thị giác (Anti-AI-Slop)

1. **Nói KHÔNG với thẩm mỹ công nghiệp rẻ tiền:**
   - Tuyệt đối **KHÔNG** dùng nền đen/tím neon, gradient cầu vồng, glow phát sáng, hiệu ứng 3D nặng nề hay đổ bóng gắt.
   - Tuyệt đối **KHÔNG** dùng viền đen cứng (`border-black`) hoặc viền màu trái dày kiểu callout cũ (`border-l-4`).
   - Không đặt các chấm màu trang trí nhấp nháy (`animate-pulse`), không dùng tiền tố giả lập code (`// 01`, `>_`), không chèn thanh trạng thái giả lập hệ thống.
2. **Phân cấp bằng bề mặt & đường viền mảnh (`1px`):**
   - Tạo chiều sâu tự nhiên bằng 3 lớp giấy ấm: `--es-canvas` (nền chính) → `--es-surface` (thẻ nội dung) → `--es-surface-inset` (vùng chìm, thanh tiến độ, nút phụ).
   - Mọi ranh giới giữa các khối chỉ dùng đường viền mảnh `1px` theo token `--es-border-hairline` kết hợp đổ bóng giấy mềm `--es-shadow-card` (tối đa 1 tầng elevation cho thẻ trên cùng một màn hình).
3. **Kỷ luật ngữ cảnh dự án:**
   - Mọi công cụ phụ trợ trên Header (Cài đặt AI, Sao lưu/Khôi phục, v.v.) bắt buộc mở dạng **Modal nổi có nền mờ `backdrop-blur-sm`** để giữ nguyên ngữ cảnh bài đang làm.
   - Mọi nội dung sinh ra từ Gemini API đều phải đi qua `FormattedAiText` trước khi hiển thị.

---

## 2. Hệ màu ngữ nghĩa 60-30-10

Toàn bộ màu sắc được khai báo dưới dạng CSS Variables trong `:root` của `src/index.css` và ánh xạ sẵn vào `@theme inline` của Tailwind CSS (`bg-es-*`, `text-es-*`, `border-es-*`, `shadow-es-*`).

### 2.1. Nền & Bề mặt — 60% (Canvas & Surfaces)

| CSS Variable | Tailwind Class | Giá trị | Vai trò sử dụng |
| :--- | :--- | :--- | :--- |
| `--es-canvas` | `bg-es-canvas` | `#F7F6F2` | Nền giấy ấm mặc định toàn ứng dụng (`html`, `body`) |
| `--es-surface` | `bg-es-surface` | `#FFFFFF` | Bề mặt thẻ câu hỏi, thẻ chủ điểm, modal, drawer, thanh điều hướng |
| `--es-surface-inset` | `bg-es-surface-inset` | `#EFECE6` | Vùng chìm bên trong thẻ, nền input nghỉ, thanh track tiến độ, segmented control |
| `--es-border-hairline` | `border-es-border-hairline` | `rgba(28, 27, 24, 0.09)` | Viền mảnh `1px` phân tách thẻ, đường kẻ ngang, khung input |

### 2.2. Chữ & Tương phản — 30% (Ink & Hierarchy)

| CSS Variable | Tailwind Class | Giá trị | Vai trò sử dụng |
| :--- | :--- | :--- | :--- |
| `--es-ink` | `text-es-ink` | `#1C1B18` | Chữ chính, tiêu đề, đề bài tiếng Anh, đáp án đang chọn (tương phản cao trên nền giấy) |
| `--es-ink-muted` | `text-es-ink-muted` | `#5C5A52` | Chữ phụ, mô tả chủ điểm, nội dung giải thích ngữ pháp, nhãn nút phụ |
| `--es-ink-subtle` | `text-es-ink-subtle` | `#8C897E` | Metadata ít ưu tiên, placeholder, ghi chú phụ, icon không hoạt động |

### 2.3. Nút hành động chính & Pastel chức năng — 10% (CTA & Semantic Pastels)

| Nhóm | Nền (`bg`) | Chữ (`fg`) | Tailwind Classes | Ngữ nghĩa & Ứng dụng |
| :--- | :--- | :--- | :--- | :--- |
| **Primary CTA** | `--es-cta` (`#1C1B18`) | `--es-cta-fg` (`#F7F6F2`) | `bg-es-cta text-es-cta-fg` | Nút hành động chính: Kiểm tra, Câu tiếp theo, Bắt đầu học, Lưu |
| **Mint (Đúng / Xong)** | `--es-pastel-mint` (`#E3F3EA`) | `--es-pastel-mint-fg` (`#165B38`) | `bg-es-pastel-mint text-es-pastel-mint-fg` | Đáp án đúng, chủ điểm hoàn thành, thông báo lưu thành công |
| **Peach (Lưu / Chú ý)** | `--es-pastel-peach` (`#FDECD8`) | `--es-pastel-peach-fg` (`#8A450A`) | `bg-es-pastel-peach text-es-pastel-peach-fg` | Cảnh báo nhẹ, mức tiến độ trung bình, câu đã đánh dấu lưu (Bookmark) |
| **Rose (Lỗi / Ôn lại)** | `--es-pastel-rose` (`#FCE4E6`) | `--es-pastel-rose-fg` (`#8E202B`) | `bg-es-pastel-rose text-es-pastel-rose-fg` | Đáp án sai, cần ôn lại, nút làm lại câu sai, hành động xóa dữ liệu |
| **Lavender (Gia sư AI)** | `--es-pastel-lavender` (`#ECE8FA`) | `--es-pastel-lavender-fg` (`#45328A`) | `bg-es-pastel-lavender text-es-pastel-lavender-fg` | Gia sư AI, dịch nghĩa AI, tóm tắt lỗi sai bằng AI |

> **Quy tắc Accessibility (Khả năng tiếp cận):** Không bao giờ chỉ dựa vào màu sắc để báo trạng thái đúng/sai/cảnh báo. Luôn đi kèm biểu tượng ngữ nghĩa (ví dụ: dấu tích, dấu chéo, dấu sao) hoặc nhãn văn bản rõ ràng.

### 2.4. Đổ bóng mềm (Soft Elevation)

| CSS Variable | Tailwind Class | Giá trị | Phạm vi áp dụng |
| :--- | :--- | :--- | :--- |
| `--es-shadow-card` | `shadow-es-card` | `0 2px 10px -2px rgba(28, 27, 24, 0.05), 0 1px 3px rgba(28, 27, 24, 0.03)` | Thẻ nội dung nổi nhẹ trên nền `--es-canvas` |
| `--es-shadow-float` | `shadow-es-float` | `0 16px 36px -8px rgba(28, 27, 24, 0.14), 0 4px 12px -2px rgba(28, 27, 24, 0.06)` | Popover, Floating Bar, Bottom Sheet, AI Drawer, System Modal |

---

## 3. Typography chuẩn song ngữ (Việt — Anh)

### 3.1. Bộ phông chữ (Google Fonts trong `index.html`)

- **Chữ giao diện & Nội dung học tập (`--font-sans`):** `Plus Jakarta Sans` với các trọng lượng `400`, `500`, `600`, `700` (kèm italic `400`). Hiển thị đồng nhất, sắc nét cả dấu tiếng Việt và câu ngữ pháp tiếng Anh.
- **Số liệu, tiến độ & nhãn mã (`--font-mono`):** `JetBrains Mono` với các trọng lượng `400`, `500`, `600`. Bắt buộc kết hợp lớp `tabular-nums` (`font-variant-numeric: tabular-nums`) cho bộ đếm câu (`12/40`), phần trăm hoàn thành (`85%`), điểm số và mã chuyên đề để tránh rung giật chiều rộng khi giá trị thay đổi.

### 3.2. Thang chữ gợi ý (Type Scale)

| Vai trò | Lớp Tailwind gợi ý | Ghi chú |
| :--- | :--- | :--- |
| Tiêu đề màn hình | `text-2xl sm:text-3xl font-bold tracking-tight text-es-ink` | Áp dụng `text-balance` để tránh rớt 1 từ lẻ |
| Tiêu đề thẻ / Chủ điểm | `text-base sm:text-lg font-semibold leading-snug text-es-ink` | Tối đa 2 dòng, tránh chật chội |
| Câu hỏi ngữ pháp (Tiếng Anh) | `text-lg sm:text-[19px] font-medium leading-relaxed text-es-ink` | Tối ưu độ dễ đọc cho điền từ & trắc nghiệm |
| Văn bản giải thích / Nội dung chính | `text-sm sm:text-[15px] leading-relaxed text-es-ink-muted` | Chiều dài dòng tối ưu `60ch–72ch` |
| Số liệu / Tiến độ / Mã nhãn | `font-mono tabular-nums text-xs sm:text-sm font-medium` | Không rung layout khi tăng/giảm số |
| Chú thích / Metadata | `text-xs text-es-ink-subtle` | Dạng chữ thuần với dấu ngăn `·`, không bọc pill |

### 3.3. Quy tắc Safe-Area cho iOS / iPadOS

- Áp dụng nền `var(--es-canvas)` và màu chữ `var(--es-ink)` mặc định trên `html` và `body`.
- **Tuyệt đối KHÔNG đặt `padding` safe-area (`env(safe-area-inset-*)`) trên thẻ `body`** để tránh lệch nền hoặc tạo khoảng hở thừa trên các thiết bị không có tai thỏ/Dynamic Island.
- Safe-area chỉ được áp dụng cục bộ trên các thành phần neo cạnh màn hình (Sticky Header, Floating Action Bar, Bottom Sheet, AI Drawer).

---

## 4. Hệ thống Bo góc (Border Radius Scale)

Giữ nhịp điệu bo góc đồng nhất theo quy tắc lồng nhau (`r_inner ≈ r_outer - padding`):

| Token Tailwind | Kích thước | Thành phần áp dụng |
| :--- | :--- | :--- |
| `rounded-3xl` | `24px` | System Modal, Bottom Sheet (`rounded-t-3xl`), AI Drawer, các container lớn nổi bật |
| `rounded-2xl` | `16px` | Thẻ câu hỏi chính, Thẻ chủ điểm (Topic Card), Thẻ thư mục (Folder Card), khối giải thích 2 lớp, Popover |
| `rounded-xl` | `12px` | Nút hành động chính/phụ, ô nhập liệu (`input`/`textarea`), hàng phương án trắc nghiệm, hộp cảnh báo nội tuyến |
| `rounded-full` | `9999px` | Dải chip lọc tương tác (`Tất cả`, `Câu sai`, `Đã lưu`), nút icon tròn, thanh tiến độ (Progress bar), thanh kéo Sheet |

---

## 5. Thang phân lớp `z-index` (Layering Scale)

Mọi thành phần nổi và lớp phủ phải tuân thủ nghiêm ngặt thứ tự phân lớp duy nhất sau đây để không bao giờ xảy ra lỗi đè che chéo nhau:

```text
Header (z-40) < Floating (z-[60]) < Bottom Sheet (z-[700]) < AI Drawer (z-[800]) < Popover (z-[900]) < System Modal (z-[1000])
```

| Tầng lớp | Class `z-index` | Thành phần tiêu biểu | Hành vi nền phủ |
| :--- | :--- | :--- | :--- |
| **1. Header** | `z-40` | Thanh điều hướng trên cùng cố định (`sticky top-0`) | Nền giấy bán trong suốt hoặc `bg-es-canvas/90 backdrop-blur-sm` |
| **2. Floating** | `z-[60]` | Thanh điều hướng câu hỏi nổi, nút CTA neo đáy, Toast thông báo cục bộ | Không che màn hình, đổ bóng `--es-shadow-float` |
| **3. Bottom Sheet** | `z-[700]` | Bảng chọn câu hỏi nhanh, bộ lọc trên mobile/iPad | Lớp phủ mờ `bg-[#1C1B18]/25 backdrop-blur-sm` |
| **4. AI Drawer** | `z-[800]` | Ngăn kéo Gia sư AI, dịch nghĩa, tổng kết lỗi sai | Có thể mở chồng trên nội dung đang làm bài hoặc Sheet |
| **5. Popover** | `z-[900]` | Menu hành động nhanh (`⋯` trên thư mục/chủ điểm), Tooltip ngữ cảnh | Đổ bóng `--es-shadow-float`, viền `--es-border-hairline` |
| **6. System Modal** | `z-[1000]` | Cài đặt AI, Sao lưu/Khôi phục JSON, Xác nhận xóa/làm lại chủ điểm | Lớp phủ `backdrop-blur-sm` bắt buộc (theo `AGENTS.md`) |

---

## 6. Lớp tiện ích & Chuyển động 60fps

### 6.1. Lớp tiện ích bắt buộc trong `src/index.css`

- **`.es-pressable`**:
  - Gồm: `transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20`, kết hợp `-webkit-tap-highlight-color: transparent` và `touch-action: manipulation`.
  - Áp dụng cho mọi nút bấm, thẻ có thể nhấn, chip lọc và mục menu để tạo phản hồi xúc giác tức thì không độ trễ trên Safari iPadOS/iOS.
- **`.no-scrollbar`**:
  - Ẩn thanh cuộn mặc định trên Chrome, Safari và Firefox cho các dải chip lọc hoặc thanh chủ điểm cuộn ngang.

### 6.2. Ngân sách hiệu năng & Cảm ứng

- **60fps Compositor-Only:** Chỉ animate `transform` và `opacity` (tránh animate `width`, `height`, `top`, `left`, `margin`).
- **Tốc độ phản hồi:** Micro-interaction hoàn tất trong `120ms–180ms`.
- **Vùng chạm tối thiểu (Touch Target):** Tối thiểu `44×44px` (`min-h-[44px] min-w-[44px]`) cho mọi nút icon, phương án trắc nghiệm và chip lọc trên thiết bị cảm ứng.
- **Tôn trọng giảm chuyển động:** Đã cấu hình sẵn `@media (prefers-reduced-motion: reduce)` trong `src/index.css`.

---

## 7. Ma trận 5 Trạng thái UX (5-State UX Matrix)

Mọi luồng nghiệp vụ chính (Danh sách chủ điểm, Luyện tập câu hỏi, Dịch nghĩa/Tóm tắt AI, Sao lưu/Khôi phục) phải thiết kế đầy đủ 5 trạng thái sau:

| Trạng thái UX | Token màu chủ đạo | Biểu hiện trực quan | Hành động tiếp theo / Khôi phục | Áp dụng trong Grammar Master MLH |
| :--- | :--- | :--- | :--- | :--- |
| **1. Default (Có dữ liệu)** | `--es-canvas`, `--es-surface`, `--es-ink`, `--es-border-hairline` | Bố cục rõ ràng, phân cấp giấy ấm, số liệu `JetBrains Mono` căn thẳng hàng (`tabular-nums`), CTA nổi bật bằng `--es-cta`. | Người dùng thực hiện tác vụ chính trực tiếp (chọn đáp án, mở chủ điểm, lọc câu). | Danh sách thư mục/chủ điểm, thẻ câu hỏi chưa nộp, chế độ đọc lại câu đã nộp. |
| **2. Loading (Đang tải / AI xử lý)** | `--es-surface-inset` hoặc `--es-pastel-lavender` (với tác vụ AI) | Khung skeleton tĩnh/nhịp dịu trùng kích thước nội dung thật hoặc nút có spinner mảnh kèm nhãn hành động cụ thể (`Đang dịch câu...`). Không khóa toàn trang nếu chỉ tải cục bộ. | Cho phép người dùng tiếp tục đọc câu hỏi trong lúc chờ AI; vô hiệu hóa nút gửi lặp để tránh gọi trùng. | Tải dữ liệu từ IndexedDB, gọi `/api/ai/translate` hoặc `/api/ai/summarize-mistakes`. |
| **3. Empty (Trống dữ liệu)** | `--es-surface`, `--es-ink-muted`, `--es-ink-subtle`, `--es-border-hairline` | Khối nội dung gọn gàng, 1 dòng tiêu đề giải thích lý do trống + 1 dòng gợi ý ngắn gọn. Không dùng hình minh họa lòe loẹt hay khoảng trắng chết. | Luôn cung cấp 1 nút CTA rõ ràng để thoát trạng thái trống (ví dụ: `Xem tất cả câu hỏi`, `Nhập bộ bài tập JSON`, `Tạo thư mục mới`). | Thư mục chưa có chủ điểm, bộ lọc `Câu sai` hoặc `Đã lưu` bằng `0`. |
| **4. Error (Lỗi hệ thống / Đầu vào)** | `--es-pastel-rose`, `--es-pastel-rose-fg` | Thông báo nội tuyến nền `--es-pastel-rose` chữ `--es-pastel-rose-fg` đi kèm icon cảnh báo, giải thích ngắn gọn nguyên nhân bằng tiếng Việt tự nhiên (không đổ raw stack trace). | Bắt buộc có nút khôi phục rõ ràng (`Thử lại`, `Kiểm tra Cài đặt AI`, `Chọn lại tệp JSON`). | Lỗi kết nối Gemini API, sai cấu trúc JSON khi nhập bài tập, đáp án học viên chọn sai. |
| **5. Success (Hoàn thành / Đúng)** | `--es-pastel-mint`, `--es-pastel-mint-fg` | Phản hồi tích cực dịu mắt bằng nền `--es-pastel-mint` chữ `--es-pastel-mint-fg` kèm icon xác nhận, hiển thị ngay giải thích 2 lớp hoặc tổng kết điểm số. | Điều hướng sang bước tiếp theo tự nhiên (`Câu tiếp theo`, `Tổng kết AI`, `Quay lại danh sách`). | Trả lời đúng câu hỏi, hoàn thành 100% chủ điểm, sao lưu/khôi phục dữ liệu thành công. |

---

## 8. Quy ước kiểm duyệt nhanh trước khi triển khai giao diện

- [ ] Chỉ sử dụng màu từ bộ biến `--es-*` (không dùng màu neon, gradient cầu vồng hay `border-black`).
- [ ] Mọi thẻ tương tác và nút bấm đều gắn `.es-pressable` và đạt kích thước chạm tối thiểu `44×44px` trên mobile/iPad.
- [ ] Mọi chỉ số, bộ đếm, phần trăm đều dùng `font-mono tabular-nums`.
- [ ] Thứ tự `z-index` khớp chính xác thang `40 < 60 < 700 < 800 < 900 < 1000`.
- [ ] Các dải chip cuộn ngang gắn `.no-scrollbar`.
- [ ] Modal công cụ trên Header dùng `backdrop-blur-sm` và không làm mất vị trí câu hỏi hiện tại.
- [ ] Đủ 5 trạng thái UX (Default, Loading, Empty, Error, Success) cho mọi vùng hiển thị dữ liệu.
