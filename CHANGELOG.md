# CHANGELOG.md - Grammar Master MLH

## [2026-12-07] - Feature Complete & Documentation Sync

### Added & Refined Features:
- **Folder Hierarchy (Phân cấp Thư mục)**: Added `folderTitle?: string` in `TopicPack` and `grammar_master_custom_folders` storage. Soft-deleting custom folders unlinks associated topics back to `"Chưa phân loại"`.
- **Topic-Level Session Isolation (`topicId`)**: Implemented persistent position & draft saving (`grammar_master_session_progress`), question bookmarking (`grammar_master_bookmarks`), and isolated filters (`All`, `Wrong`, `Saved`) plus retry modes.
- **Read-Only Mode for Submitted Questions**: Returning to already submitted questions locks user inputs and preserves correct/incorrect visual highlights and textbook explanations.
- **AI Translation & Mistake Summarization**: Sentence-level translation with permanent caching (`grammar_master_translations`) and `/api/ai/summarize-mistakes` for end-of-quiz analysis.
- **LaTeX & Markdown Sanitization**: `FormattedAiText.tsx` strips raw markdown (`###`, `**`), math symbols (`$`), and arrow tokens (`\rightarrow`).
- **Minimalist Header & Modal System**: Clean header with hamburger menu (`≡`) opening `backdrop-blur-sm` floating modals for Settings and Backup, keeping user quiz state completely intact when closed.
- **PWA Cache Bump**: Updated `public/service-worker.js` to cache version `grammar-master-mlh-v3` for seamless Progressive Web App updates.
