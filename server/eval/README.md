# Eval scripts (run from the `server/` folder, after `npm install`)

1. Retrieval accuracy (hit@k, MRR):      node eval/retrieval-eval.js
2. Start benchmark server (port 5002):    node eval/bench-server.js
3. In a 2nd terminal, load tests:
   - FAISS + Express, 200 concurrent:     node eval/loadtest.js "http://localhost:5002/search?i={i}" 200 5000
   - Real retrieval incl. OpenAI embedding (keep concurrency modest, rate limits):
                                          node eval/loadtest.js "http://localhost:5002/retrieve?q={q}" 20 200
4. End-to-end RAG latency (real chat.js): node eval/rag-latency.js 5

DRY_RUN=1 VSTORE=memory = offline self-test with fake embeddings (numbers meaningless).
