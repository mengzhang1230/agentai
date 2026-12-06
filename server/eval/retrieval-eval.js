// Retrieval accuracy eval: hit@k and MRR on an LLM-generated, chunk-labeled question set.
// Usage: node eval/retrieval-eval.js            (default 50 questions)
//        N=80 node eval/retrieval-eval.js
import fs from "fs";
import { join } from "path";
import { ChatOpenAI } from "@langchain/openai";
import { HERE, DRY_RUN, loadChunks, getEmbeddings, buildStore } from "./common.js";

const N = Number(process.env.N || 50);
const KS = [1, 3, 4, 5]; // k=4 is LangChain's default retriever setting used in chat.js
const MAX_K = Math.max(...KS);
const Q_FILE = join(HERE, "questions.json");
const OUT_FILE = join(HERE, "retrieval-results.json");
const MODEL = process.env.EVAL_MODEL || "gpt-5";

async function makeQuestion(model, text) {
  if (DRY_RUN) return text.split(/[.?!]/)[0].slice(0, 120);
  const prompt = `You are building a test set for a document search system.
Write ONE specific question that a reader could answer using ONLY the passage below.
Paraphrase: do not copy long phrases from the passage. Output only the question.

Passage:
"""${text}"""`;
  const r = await model.invoke(prompt);
  return String(r.content).trim();
}

const docs = await loadChunks();
console.log(`Loaded ${docs.length} chunks (chunkSize=500, overlap=0)`);

// 1) Build / reuse labeled question set
let questions;
if (fs.existsSync(Q_FILE) && !DRY_RUN) {
  questions = JSON.parse(fs.readFileSync(Q_FILE, "utf8"));
  console.log(`Reusing ${questions.length} questions from eval/questions.json (delete it to regenerate)`);
} else {
  const candidates = docs.filter((d) => d.pageContent.trim().length >= 200); // skip tiny fragments
  const step = candidates.length / Math.min(N, candidates.length);
  const sample = Array.from({ length: Math.min(N, candidates.length) }, (_, i) => candidates[Math.floor(i * step)]);
  const model = DRY_RUN ? null : new ChatOpenAI({ model: MODEL, apiKey: process.env.OPENAI_API_KEY });
  questions = [];
  const BATCH = 5;
  for (let i = 0; i < sample.length; i += BATCH) {
    const part = await Promise.all(sample.slice(i, i + BATCH).map(async (d) => ({
      chunkId: d.metadata.chunkId,
      page: d.metadata.loc?.pageNumber,
      question: await makeQuestion(model, d.pageContent),
    })));
    questions.push(...part);
    process.stdout.write(`\rGenerated ${questions.length}/${sample.length} questions`);
  }
  console.log();
  if (!DRY_RUN) fs.writeFileSync(Q_FILE, JSON.stringify(questions, null, 2));
}

// 2) Index all chunks with FAISS (same as chat.js)
const store = await buildStore(docs, getEmbeddings());

// 3) Retrieve and score
const hits = Object.fromEntries(KS.map((k) => [k, 0]));
let rrSum = 0;
const perQuestion = [];
for (const q of questions) {
  const res = await store.similaritySearch(q.question, MAX_K);
  const ids = res.map((d) => d.metadata.chunkId);
  const rank = ids.indexOf(q.chunkId) + 1; // 0 = miss
  for (const k of KS) if (rank > 0 && rank <= k) hits[k]++;
  if (rank > 0) rrSum += 1 / rank;
  perQuestion.push({ ...q, retrieved: ids, rank });
}

const n = questions.length;
console.log(`\nRetrieval accuracy on ${n} questions (${DRY_RUN ? "DRY RUN - fake embeddings, numbers meaningless" : "OpenAI embeddings + FAISS"})`);
for (const k of KS) console.log(`  hit@${k}: ${((hits[k] / n) * 100).toFixed(1)}%  (${hits[k]}/${n})`);
console.log(`  MRR@${MAX_K}: ${(rrSum / n).toFixed(3)}`);
console.log(`  Note: hit@4 matches the app's real setting (retriever default k=4).`);

if (!DRY_RUN) {
  fs.writeFileSync(OUT_FILE, JSON.stringify({
    date: new Date().toISOString(), pdf: "hbs-lean-startup.pdf", chunks: docs.length, questions: n,
    questionModel: MODEL, embeddings: "OpenAI text-embedding (LangChain default)", index: "FAISS IndexFlatL2",
    hitAtK: Object.fromEntries(KS.map((k) => [k, hits[k] / n])), mrr: rrSum / n, perQuestion,
  }, null, 2));
  console.log(`Saved details to eval/retrieval-results.json`);
}
