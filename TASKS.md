# TASKS.md - GrammarMaster MLH

- [x] **Setup App Foundation & Metadata** (`metadata.json`, `index.html`, `vite.config.ts`, PWA manifest & service worker)
- [x] **Create Core Types and Data Models (`src/types/grammar.ts`)**
- [x] **Implement Database & IndexedDB Service (`src/services/dbService.ts`)** with initial Mai Lan Hương grammar topic packs and exercises across 3 types (`mcq`, `fill_blank`, `rewrite`).
- [x] **Implement Robust Grading Engine (`src/services/gradingEngine.ts`)** with normalization, contraction expansion, and multi-blank checking.
- [x] **Implement Gemini 4-Layer API & Client (`server/geminiModels.ts`, `server.ts`, `src/services/apiKeyStorage.ts`, `src/services/aiClient.ts`)**
- [x] **Build UI Components**:
  - Dashboard & Topic List with statistics (`% Needs Review`, wrong count, correct count)
  - Exercise Practice View supporting all 3 question types (`mcq`, `fill_blank`, `rewrite`)
  - Layer 1 Textbook Explanation Modal / Panel
  - Layer 2 AI Diagnostic & Q&A Assistant
  - "Ôn tập câu sai" (Wrong answers review mode)
  - Settings (API Key configuration, Model selection, Backup Export / Import)
- [x] **Final Verification & Build Check** (`compile_applet`, `lint_applet`)
