# AgentAI — RAG Chatbot with Document + Web Retrieval

AgentAI is a conversational assistant for internal documents. You upload PDFs and ask questions by typing or by voice. For each question it returns **two answers side by side**: one grounded in the uploaded documents (RAG over a FAISS vector index) and one from real-time web search (SerpAPI). Answers can also be read aloud.

**Tech stack:** React · Ant Design · react-speech-recognition · speak-tts · Node.js · Express · LangChain · OpenAI (embeddings + chat) · FAISS · SerpAPI · Model Context Protocol (MCP)

## Architecture

```
React UI (text / voice input, spoken answers)
      │  POST /upload (PDF)          GET /chat?question=
      ▼                               ▼
Express server ── on upload: PDF → chunks (500 chars) → OpenAI embeddings → FAISS index (saved to disk)
      │
      └─ on question, two paths run in parallel (Promise.allSettled + per-path timeouts)
           ├─ RAG path:  FAISS retriever (top-4 chunks) → prompt → LLM → document-grounded answer
           └─ Web path:  LangChain tool → SerpAPI → LLM → real-time web answer
```

- **Ingestion** (`server/chat.js`): PDFs are loaded with LangChain's `PDFLoader`, split with `RecursiveCharacterTextSplitter`, embedded with OpenAI embeddings, and stored in a **FAISS** index (`IndexFlatL2`, exact search). The index is built once at upload time and persisted, so asking a question only does retrieval and generation.
- **Dual-path retrieval** (`server/server.js`): the document path and the web path run concurrently with `Promise.allSettled`. Each path has its own timeout (30 s for RAG, 10 s for web), so if one path fails or hangs, the other path's answer is still returned along with a short message saying which path failed.
- **Web search tools:** `server/chat-web.js` calls SerpAPI through a LangChain tool. `server/mcp-server.js` / `server/chat-mcp.js` expose the same search as an **MCP server tool** (stdio transport, zod-validated input). This is an alternative integration that is kept in the repo.
- **Voice I/O** (`src/components/ChatComponent.js`): speech-to-text with `react-speech-recognition` and text-to-speech with `speak-tts`.

## Evaluation

The scripts are in [`server/eval/`](server/eval) (see its README).

**Retrieval accuracy**: 50 questions were generated from a 212-chunk PDF, each tied to the chunk that contains its answer, and the test checks whether that chunk is retrieved:

| hit@1 | hit@3 | hit@4 (retriever default) | hit@5 | MRR |
|---|---|---|---|---|
| 0.76 | 0.88 | **0.96** | 0.96 | 0.83 |

Raw results are in [`server/eval/retrieval-results.json`](server/eval/retrieval-results.json). `overlap-eval.js` compares different chunk-overlap settings; adding overlap did not improve retrieval, so overlap is set to 0.

Load and latency scripts are also included: `loadtest.js` (concurrent requests against the FAISS retrieval layer through Express) and `rag-latency.js` (end-to-end RAG latency).

## Run locally

```bash
# 1. Install
npm install
cd server && npm install && cd ..

# 2. Configure keys
cp server/.env.example server/.env   # then fill in OPENAI_API_KEY and SERPAPI_KEY

# 3. Start frontend (http://localhost:3000) and backend (http://localhost:5001) together
npm run dev
```

## API

| Method | Path | Description |
|---|---|---|
| POST | `/upload` | Upload a PDF (multipart field `file`); builds or updates the FAISS index |
| GET | `/chat?question=...` | Returns the document-grounded answer and the web answer |

## Project structure

```
src/            React client (chat UI, PDF uploader, voice input/output)
server/         Express API, RAG pipeline, web search (LangChain tool + MCP server)
server/eval/    Retrieval-accuracy, overlap, load and latency evaluation scripts
```
