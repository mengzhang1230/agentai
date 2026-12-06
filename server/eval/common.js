// Shared setup for the eval scripts: same loading/splitting as chat.js.
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { OpenAIEmbeddings } from "@langchain/openai";

export const HERE = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(HERE, "..", ".env") });

export const DRY_RUN = process.env.DRY_RUN === "1"; // offline self-test only (fake embeddings, no API calls)
export const PDF_PATH = process.env.PDF_PATH || join(HERE, "..", "uploads", "hbs-lean-startup.pdf");

// Same settings as chat.js
export async function loadChunks(pdfPath = PDF_PATH) {
  const data = await new PDFLoader(pdfPath).load();
  const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 500, chunkOverlap: 0 });
  const docs = await splitter.splitDocuments(data);
  docs.forEach((d, i) => (d.metadata.chunkId = i));
  return docs;
}

// Offline fake embeddings (bag-of-words hashing) used only when DRY_RUN=1
class FakeEmbeddings {
  vec(t) {
    const v = new Array(256).fill(0);
    for (const w of t.toLowerCase().match(/[a-z]{3,}/g) || []) {
      let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      v[h % 256] += 1;
    }
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  }
  async embedDocuments(ts) { return ts.map((t) => this.vec(t)); }
  async embedQuery(t) { return this.vec(t); }
}

export function getEmbeddings() {
  if (DRY_RUN) return new FakeEmbeddings();
  const apiKey = process.env.OPENAI_API_KEY;
  return new OpenAIEmbeddings(apiKey ? { apiKey } : {});
}

export async function buildStore(docs, embeddings) {
  if (process.env.VSTORE === "memory") { // only for offline self-test where faiss-node isn't installed
    const { MemoryVectorStore } = await import("@langchain/classic/vectorstores/memory");
    return MemoryVectorStore.fromDocuments(docs, embeddings);
  }
  const { FaissStore } = await import("@langchain/community/vectorstores/faiss");
  return FaissStore.fromDocuments(docs, embeddings);
}

export function percentile(sorted, p) {
  if (!sorted.length) return NaN;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}
