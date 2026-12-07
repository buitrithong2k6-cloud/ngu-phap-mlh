# TASKS.md - GrammarMaster MLH

- [x] **Setup App Foundation & Metadata** (`metadata.json`, `index.html`, `vite.config.ts`, PWA manifest & service worker with v3 cache)
- [x] **Create Core Types and Data Models (`src/types/grammar.ts`)** with `folderTitle` support
- [x] **Implement Database & LocalStorage / IndexedDB Services** with custom folders (`grammar_master_custom_folders`), session progress (`grammar_master_session_progress`), and bookmarks (`grammar_master_bookmarks`)
- [x] **Implement Robust Grading Engine (`src/services/gradingEngine.ts`)** with normalization, contraction expansion, and multi-blank checking
- [x] **Implement Gemini API Client & Server Proxy (`server.ts`, `src/services/aiClient.ts`, `FormattedAiText.tsx`)** for translation caching and mistake summarization with LaTeX/Markdown stripping
- [x] **Build UI Components**:
  - Minimalist Header with hamburger menu (`≡`) opening `backdrop-blur-sm` floating modals
  - Folder Management & Topic Packs grouping with soft delete fallback to "Chưa phân loại"
  - Exercise Practice View with question grid, draft saving, read-only submitted state, and retry options
  - Per-topic isolation (`topicId` filters: All, Wrong, Bookmarks)
  - AI Translation toggle & End-of-quiz AI Mistake Summary
  - Settings & Backup/Restore modals preserving navigation context
- [x] **Final Verification & Build Check** (`compile_applet`, `lint_applet`, PWA cache bump)
