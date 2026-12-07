# SPEC.md - Grammar Master MLH Technical Specification

## 1. Overview
Grammar Master MLH is a progressive web application (PWA) designed for mastering English grammar based on Mai Lan Hương curriculum and AI-powered learning enhancements. It supports multiple exercise formats (Multiple Choice, Fill-in-the-Blank, Sentence Rewrite), folder hierarchy organization, per-topic session isolation, AI translation, AI mistake summarization, and offline support.

## 2. Architecture & Key Features

### 2.1. Folder Hierarchy (Phân cấp Thư mục)
- **Data Model**: `TopicPack` includes an optional `folderTitle?: string` field to group related topic packs.
- **Custom Folders**: Managed via `localStorage` under `grammar_master_custom_folders` (storing an array of user-created empty folder titles).
- **Folder Deletion**: Deleting a folder only removes the folder wrapper (soft delete); associated topic packs are automatically reassigned to `"Chưa phân loại"` (Unclassified).

### 2.2. Topic-Level Isolation & Session Management (`topicId`)
- **Session Progress**: Saved per topic in `grammar_master_session_progress` (stores current question index, answers draft, submission status).
- **Bookmarks**: Saved per topic/question in `grammar_master_bookmarks` (`topicId` -> array of bookmarked question indices).
- **Filtering & Retrying**: Inside each topic practice view, users can filter questions by `Tất cả` (All), `Câu sai` (Wrong), or `Đã lưu` (Bookmarks). Retrying is isolated (`Làm lại câu sai` or `Làm lại tất cả`).

### 2.3. Read-Only State for Submitted Questions
- Once a question is submitted and checked, navigating back to it sets the state to **Read-only**:
  - Preserves selected/entered user answers.
  - Highlights correct/incorrect borders and status icons.
  - Displays curriculum textbook explanation panel.

### 2.4. AI-Powered Features & Formatting (`FormattedAiText`)
- **Sentence-level Translation**: Provided via JSON metadata or fetched via `/api/ai/translate` and permanently cached in `grammar_master_translations`.
- **Mistake Summarization**: Analyzes overall performance and common mistakes via `/api/ai/summarize-mistakes` at the end of a topic quiz.
- **LaTeX/Markdown Sanitization (`FormattedAiText.tsx`)**: Strips raw markdown (`###`, `**`), LaTeX math symbols (`$`), and arrow tokens (`\rightarrow`) to ensure clean rendering in UI.

### 2.5. Minimalist Header & Backdrop Blur Modals
- **Header Layout**: Minimalist design featuring app title + hamburger menu (`≡`) button.
- **Floating Modals**: Clicking the menu opens a `backdrop-blur-sm` blurred modal overlay for AI Settings, API Key configuration, and Data Backup/Restore. Closing the modal preserves the exact practice context and question position.
