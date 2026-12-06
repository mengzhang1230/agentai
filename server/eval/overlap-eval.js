// Compare chunkOverlap settings on the SAME question set (eval/questions.json).
// questions.json labels the answer by chunkId under overlap=0. Changing overlap re-numbers chunks,
// so here a retrieved chunk counts as a hit if it is on the same page and covers >= 50% of the
// original (overlap=0) answer chunk's words. overlap=0 is also scored this way as the baseline.
// Usage (from server/): node eval/overlap-eval.js            (default overlaps 0,50,100)
//                       OVERLAPS=0,100 node eval/overlap-eval.js
import fs from "fs";
import { join } from "path";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { HERE, PDF_PATH, getEmbeddings, buildStore } from "./common.js";

const OVERLAPS = (process.env.OVERLAPS || "0,50,100").split(",").map(Number);
const KS = [1, 3, 4, 5];
const MAX_K = Math.max(...KS);
const COVER = 0.5;

const questions = JSON.parse(fs.readFileSync(join(HERE, "questions.json"), "utf8"));
const pages = await new PDFLoader(PDF_PATH).load();

const split = async (overlap) => {
  const s = new RecursiveCharacterTextSplitter({ chunkSize: 500, chunkOverlap: overlap });
  const docs = await s.splitDocuments(pages);
  docs.forEach((d, i) => (d.metadata.chunkId = i));
  return docs;
};

const words = (t) => t.toLowerCase().match(/[a-z0-9]+/g) || [];
// fraction of the original chunk's words (multiset) that appear in the candidate chunk
const coverage = (orig, cand) => {
  const bag = new Map();
  for (const w of words(cand)) bag.set(w, (bag.get(w) || 0) + 1);
  const ow = words(orig);
  let hit = 0;
  for (const w of ow) if (bag.get(w) > 0) { hit++; bag.set(w, bag.get(w) - 1); }
  return ow.length ? hit / ow.length : 0;
};

const original = await split(0); // the chunks the questions were generated from
const embeddings = getEmbeddings();
const results = [];

for (const overlap of OVERLAPS) {
  const docs = await split(overlap);
  const store = await buildStore(docs, embeddings);
  const hits = Object.fromEntries(KS.map((k) => [k, 0]));
  let rrSum = 0, strict4 = 0;
  const perQuestion = [];
  for (const q of questions) {
    const target = original[q.chunkId];
    const res = await store.similaritySearch(q.question, MAX_K);
    const idx = res.findIndex((d) =>
      d.metadata.loc?.pageNumber === target.metadata.loc?.pageNumber &&
      coverage(target.pageContent, d.pageContent) >= COVER);
    const rank = idx + 1;
    for (const k of KS) if (rank > 0 && rank <= k) hits[k]++;
    if (rank > 0) rrSum += 1 / rank;
    if (overlap === 0 && res.slice(0, 4).some((d) => d.metadata.chunkId === q.chunkId)) strict4++;
    perQuestion.push({ chunkId: q.chunkId, question: q.question, rank });
  }
  const n = questions.length;
  const row = { overlap, chunks: docs.length, hitAtK: Object.fromEntries(KS.map((k) => [k, hits[k] / n])), mrr: rrSum / n, perQuestion };
  if (overlap === 0) row.strictHit4 = strict4 / n;
  results.push(row);
  console.log(`overlap=${overlap}  chunks=${docs.length}  ` +
    KS.map((k) => `hit@${k}=${((hits[k] / n) * 100).toFixed(0)}%`).join("  ") +
    `  MRR=${(rrSum / n).toFixed(3)}` + (overlap === 0 ? `  (strict chunkId hit@4=${(strict4 / n * 100).toFixed(0)}%)` : ""));
}

// questions whose hit@4 outcome differs between settings
const base = results[0];
for (const r of results.slice(1)) {
  base.perQuestion.forEach((b, i) => {
    const a = r.perQuestion[i];
    const was = b.rank > 0 && b.rank <= 4, now = a.rank > 0 && a.rank <= 4;
    if (was !== now) console.log(`  overlap=${r.overlap}: ${was ? "LOST" : "GAINED"} q#${i} (chunk ${b.chunkId}): ${b.question}`);
  });
}

fs.writeFileSync(join(HERE, "overlap-results.json"), JSON.stringify({ date: new Date().toISOString(), coverThreshold: COVER, results }, null, 2));
console.log("Saved details to eval/overlap-results.json");
