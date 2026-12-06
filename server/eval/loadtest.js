// Minimal dependency-free load tester (Node 18+ fetch).
// Usage: node eval/loadtest.js <url> [concurrency=200] [totalRequests=5000]
//   URL may contain {i} (replaced by request number) or {q} (replaced by a test question, URL-encoded).
import fs from "fs";
import { join } from "path";
import { HERE, percentile } from "./common.js";

const [url, cArg, nArg] = process.argv.slice(2);
if (!url) { console.log("Usage: node eval/loadtest.js <url> [concurrency] [totalRequests]"); process.exit(1); }
const C = Number(cArg || 200), TOTAL = Number(nArg || 5000);
const qFile = join(HERE, "questions.json");
const qs = fs.existsSync(qFile) ? JSON.parse(fs.readFileSync(qFile, "utf8")).map((q) => q.question) : ["What is a lean startup?"];

let next = 0, ok = 0, errors = 0;
const lat = [], codes = {};
const start = performance.now();
async function worker() {
  while (true) {
    const i = next++;
    if (i >= TOTAL) return;
    const u = url.replace("{i}", i).replace("{q}", encodeURIComponent(qs[i % qs.length]));
    const t = performance.now();
    try {
      const r = await fetch(u);
      await r.arrayBuffer();
      codes[r.status] = (codes[r.status] || 0) + 1;
      if (r.ok) { ok++; lat.push(performance.now() - t); } else errors++;
    } catch { errors++; codes.network_error = (codes.network_error || 0) + 1; }
  }
}
await Promise.all(Array.from({ length: C }, worker));
const secs = (performance.now() - start) / 1000;
lat.sort((a, b) => a - b);
const f = (x) => `${x.toFixed(1)} ms`;
console.log(`\nURL: ${url}\nConcurrency: ${C}   Requests: ${TOTAL}   Duration: ${secs.toFixed(1)} s`);
console.log(`Success: ${ok}   Errors: ${errors}   Status codes: ${JSON.stringify(codes)}`);
console.log(`Throughput: ${(ok / secs).toFixed(0)} req/s`);
console.log(`Latency  p50 ${f(percentile(lat, 50))}  p90 ${f(percentile(lat, 90))}  p95 ${f(percentile(lat, 95))}  p99 ${f(percentile(lat, 99))}  max ${f(lat[lat.length - 1] || NaN)}`);
