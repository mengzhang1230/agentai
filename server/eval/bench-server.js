// Benchmark server: builds the FAISS index ONCE at startup, then serves retrieval.
//   GET /search?i=N   -> FAISS top-4 search with a pre-computed query vector (Express + FAISS only)
//   GET /retrieve?q=  -> full retrieval path: OpenAI query embedding + FAISS top-4
// Usage: node eval/bench-server.js   (port 5002; run retrieval-eval.js first to create questions.json)
import fs from "fs";
import express from "express";
import { join } from "path";
import { HERE, loadChunks, getEmbeddings, buildStore } from "./common.js";

const PORT = Number(process.env.BENCH_PORT || 5002);
const K = 4;

const t0 = Date.now();
const docs = await loadChunks();
const embeddings = getEmbeddings();
const store = await buildStore(docs, embeddings);
const qFile = join(HERE, "questions.json");
const questions = fs.existsSync(qFile)
  ? JSON.parse(fs.readFileSync(qFile, "utf8")).map((q) => q.question)
  : docs.slice(0, 50).map((d) => d.pageContent.slice(0, 100));
const qVecs = await embeddings.embedDocuments(questions);
console.log(`Index built: ${docs.length} chunks, ${qVecs.length} cached query vectors, ${Date.now() - t0} ms`);

const app = express();
const shape = (res) => res.map(([d, score]) => ({ chunkId: d.metadata.chunkId, score }));

app.get("/search", async (req, res) => {
  const i = Number(req.query.i || 0) % qVecs.length;
  const r = await store.similaritySearchVectorWithScore(qVecs[i], K);
  res.json(shape(r));
});

app.get("/retrieve", async (req, res) => {
  try {
    const v = await embeddings.embedQuery(String(req.query.q || "What is a lean startup?"));
    const r = await store.similaritySearchVectorWithScore(v, K);
    res.json(shape(r));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/count", (req, res) => res.json({ questions: questions.length }));

app.listen(PORT, () => console.log(`Bench server on http://localhost:${PORT}`));
