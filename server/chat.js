import fs from "fs";
import crypto from "crypto";
import { join } from "path";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { OpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss"; // FAISS vector index (IndexFlatL2, exact search)
import { ChatOpenAI } from "@langchain/openai";
import { PromptTemplate } from "@langchain/core/prompts";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";

// 这个文件是 整个 Rag的流程，分成两部分：
//   1. addDocument(filePath)：上传时调用 —— 读 PDF → 切块 → embedding → 加进 FAISS 索引 → 存到硬盘（每个文件只做一次）
//   2. ask(query)：提问时调用 —— 只做 检索 top 4 → 拼 prompt → GPT 回答
// 以前每次提问都要把所有 PDF 重新读、切、embedding 一遍；现在提问时直接用建好的索引。

// NOTE: 还没有上传任何文件时，用这个默认文件
const DEFAULT_FILE = "./uploads/hbs-lean-startup.pdf";
// 索引存在硬盘上的这个文件夹里 ==> 重启后自动读回来，不用重新上传（测试脚本可以用环境变量换一个文件夹）
const indexDir = () => process.env.FAISS_INDEX_DIR || "./faiss-index";
const filesJson = () => join(indexDir(), "files.json"); // 记录已经处理过的文件：路径 → 内容 hash

let vectorStore = null; // 建好的 FAISS 索引，一直留在内存里，所有提问共用
let indexedFiles = {}; // { "uploads/a.pdf": "<sha256>" }

// 第一次用到时才创建（这时 .env 已经读进来了），之后一直复用
let embeddings = null;
const getEmbeddings = () => {
  if (!embeddings) {
    const apiKey = process.env.OPENAI_API_KEY;
    embeddings = new OpenAIEmbeddings(apiKey ? { apiKey } : {}); // 初始化 embeddings
  }
  return embeddings;
};

const fileHash = (filePath) =>
  crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");

const loadAndSplit = async (filePath) => {
  // step 1: document loader —— 把 PDF 读进来
  // 每一页的 metadata.source 会记住它来自哪个文件
  const data = await new PDFLoader(filePath).load();

  // step 2: text splitting
  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 500, //  (in terms of number of characters)
    chunkOverlap: 0, // adding overlap didn't improve the accuracy for retrieval, thus keep it as 0.
  });
  return textSplitter.splitDocuments(data); // 把所有页切成小块（chunk）， size: 500, overlap:0
};

const saveIndex = async () => {
  await vectorStore.save(indexDir()); // 写出 faiss.index（向量）+ docstore.json（原文和 metadata）
  fs.writeFileSync(filesJson(), JSON.stringify(indexedFiles, null, 2));
};

// 后端启动时调用：硬盘上有之前存的索引，就读回内存（"存档"）
export const loadIndex = async () => {
  if (!fs.existsSync(join(indexDir(), "faiss.index"))) return 0;
  vectorStore = await FaissStore.load(indexDir(), getEmbeddings());
  indexedFiles = fs.existsSync(filesJson()) ? JSON.parse(fs.readFileSync(filesJson(), "utf8")) : {};
  return Object.keys(indexedFiles).length;
};

// 把所有已记录的文件从头建一次索引（同名文件被新版本覆盖时用）
const rebuildAll = async () => {
  const docs = [];
  for (const file of Object.keys(indexedFiles)) docs.push(...(await loadAndSplit(file)));
  vectorStore = await FaissStore.fromDocuments(docs, getEmbeddings());
  return docs.length;
};

const addDocumentNow = async (filePath) => {
  const hash = fileHash(filePath);
  if (indexedFiles[filePath] === hash) return { status: "skipped", chunks: 0 }; // 同一个文件传了两次：不重复加

  let chunks;
  if (indexedFiles[filePath]) {
    // 同名文件、内容变了（multer 会直接覆盖旧文件）==> 旧的 chunk 要清掉，所以整个重建
    indexedFiles[filePath] = hash;
    chunks = await rebuildAll();
  } else {
    // step 3: save to vector stores ： turn the splits into embedding vectors
    // 新文件直接加进已有的索引，不用重建
    const docs = await loadAndSplit(filePath);
    if (vectorStore) await vectorStore.addDocuments(docs);
    else vectorStore = await FaissStore.fromDocuments(docs, getEmbeddings());
    indexedFiles[filePath] = hash;
    chunks = docs.length;
  }
  await saveIndex();
  return { status: "indexed", chunks };
};

// 同时有两个上传时排队一个一个处理，避免两边同时改索引
let queue = Promise.resolve();
export const addDocument = (filePath) => {
  const result = queue.then(() => addDocumentNow(filePath));
  queue = result.catch(() => {}); // 一个失败了，不影响后面排队的
  return result;
};

// 提问时只做 step 4（检索）+ step 5（生成）
export const ask = async (query) => {
  if (!vectorStore) await addDocument(DEFAULT_FILE); // 还没上传过任何文件：用默认文件

  // Get API key from environment
  const apiKey = process.env.OPENAI_API_KEY;
  const model = new ChatOpenAI({
    model: "gpt-5",
    ...(apiKey && { apiKey }),
  });

  const template = `Use the following pieces of context to answer the question at the end.
    If you don't know the answer, just say that you don't know, don't try to make up an answer.
    Use three sentences maximum and keep the answer as concise as possible.

    {context}
    Question: {question}
    Helpful Answer:`;

  const prompt = PromptTemplate.fromTemplate(template);

  // step 4: Use retriever（用户提问的问题） to get the top 4 relevant chunks
  // turn the user's query into an embedding vector and find the most relevant chunks
  const retriever = vectorStore.asRetriever();
  const relevantDocs = await retriever.invoke(query);

  // put top 4 chunks into a context string, with the file name each chunk came from
  const context = relevantDocs
    .map((doc) => `[Source: ${doc.metadata.source}]\n${doc.pageContent}`) // 标上每段来自哪个文件
    .join("\n\n"); // 把相关文本拼接成一个大字符串

  const formattedPrompt = await prompt.format({ // 把相关文本和用户提问的问题传入 上面的prompt template
    context, // 上一步拼接好的相关文本
    question: query, // 用户提问的问题
  });
  // includes: instructions for GPT-5, context (top 4 chunks), question (user's query)

  // step 5: 拿着拼好的完整字符串，发送网络请求给 OpenAI 的服务器，生成答案
  const response = await model.invoke(formattedPrompt);
  return { text: response.content }; // 把 GPT 的答案返回给调用 ask() 的地方
};
