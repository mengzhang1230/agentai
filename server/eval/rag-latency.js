// End-to-end latency of the real RAG functions in chat.js.
// Indexing (PDF load + chunk + embedding) now happens once at upload, so it is timed separately
// from per-question latency (retrieval + GPT answer). Does NOT call SerpAPI.
// Uses a temporary index folder, so the server's real ./faiss-index is never touched.
// Usage: node eval/rag-latency.js [runs=5]
import fs from "fs";
import os from "os";
import { join } from "path";
import { HERE, PDF_PATH, percentile } from "./common.js";
import { addDocument, ask } from "../chat.js";

const RUNS = Number(process.argv[2] || 5);
const tmpDir = fs.mkdtempSync(join(os.tmpdir(), "rag-latency-"));
process.env.FAISS_INDEX_DIR = tmpDir;

const qFile = join(HERE, "questions.json");
const qs = fs.existsSync(qFile) ? JSON.parse(fs.readFileSync(qFile, "utf8")).map((q) => q.question) : ["What is a lean startup?"];

let t = performance.now();
const { chunks } = await addDocument(PDF_PATH);
console.log(`Indexing at upload (once): ${((performance.now() - t) / 1000).toFixed(2)} s, ${chunks} chunks`);

const times = [];
for (let i = 0; i < RUNS; i++) {
  t = performance.now();
  await ask(qs[i % qs.length]);
  const ms = performance.now() - t;
  times.push(ms);
  console.log(`run ${i + 1}: ${(ms / 1000).toFixed(2)} s`);
}
times.sort((a, b) => a - b);
console.log(`Per-question RAG latency over ${RUNS} runs: p50 ${(percentile(times, 50) / 1000).toFixed(2)} s, max ${(times[times.length - 1] / 1000).toFixed(2)} s`);
fs.rmSync(tmpDir, { recursive: true, force: true });
