import express from "express";
import cors from "cors";
import dotenv from "dotenv"; // 读取 .env 里的配置
import multer from "multer"; // Import multer
import { addDocument, ask, loadIndex } from "./chat.js"; // 上传时建索引、提问时只检索 + 生成
import chatMCP from "./chat-mcp.js"; // 旧版：通过 MCP 调用 SerpAPI（保留，现在不用）
import chatWeb from "./chat-web.js"; // 新版：通过 LangChain tool 调用 SerpAPI


dotenv.config();

const app = express();
app.use(cors()); // 允许前端和后端跨域通信

// Configure multer
const storage = multer.diskStorage({ // multer 是专门处理上传文件的中间件 ， 帮 Express 接收并保存用户上传的文件
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
  },
});
const upload = multer({ storage: storage }); // 造轮子 直接使用这个multer这个轮子： multer 这个package 可以直接存储文件

const PORT = 5001;

// 1. Handle file upload
// 多文档：每个上传的文件都加进同一个 FAISS 索引 ==> 提问时会在所有文件里检索
app.post("/upload", upload.single("file"), async (req, res) => { // 上传的文件会被存到 uploads/ 文件夹里
  // Use multer to handle file upload
  const filePath = req.file.path; // The path where the file is saved
  try {
    // 上传时就做 RAG 的 step 1-3（读 PDF、切块、embedding、存进索引），每个文件只做一次
    const { status, chunks } = await addDocument(filePath);
    console.log(`[upload] ${filePath}: ${status}, ${chunks} chunks`);
    res.send(filePath + " upload successfully."); // 后端发送给前端的内容
  } catch (error) {
    console.error("[Indexing failed]", filePath, error);
    res.status(500).send("Could not process " + filePath);
  }
});

// 给一个 promise 加超时：到时间还没返回就当失败（reject），不再等它
// 注意：这里只是"不再等"，底层发出去的请求不会被真正取消
const RAG_TIMEOUT_MS = 30000; // RAG 要检索 + GPT 生成（索引已经在上传时建好了）
const WEB_TIMEOUT_MS = 10000; // 网络搜索一般几秒就回来
const withTimeout = (promise, ms, name) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${name} timed out after ${ms} ms`)), ms)
    ),
  ]);

// 2. Handle chat requests
app.get("/chat", async (req, res) => {
  const question = req.query.question;

  // 两条路径互不依赖 ==> 用 Promise.allSettled 并行跑
  // allSettled 不会因为一条失败就整体 reject：一条挂了，另一条的答案照样返回
  const [rag, web] = await Promise.allSettled([
    // 路径 1：在建好的索引里检索（RAG）；还没上传文件时，用 chat.js 里的默认文件
    withTimeout(ask(question), RAG_TIMEOUT_MS, "RAG"),
    // 路径 2：LangChain tool + SerpAPI 网络搜索
    withTimeout(chatWeb(question), WEB_TIMEOUT_MS, "Web search"),
  ]);

  // 失败时打日志（给自己 debug 用），给用户返回看得懂的提示
  if (rag.status === "rejected") console.error("[RAG failed]", rag.reason);
  if (web.status === "rejected") console.error("[Web search failed]", web.reason);

  res.send({
    ragAnswer:
      rag.status === "fulfilled"
        ? rag.value.text
        : "Document search is temporarily unavailable. Please try again later.",
    mcpAnswer:
      web.status === "fulfilled"
        ? web.value.text
        : "Web search is temporarily unavailable. Please try again later.",
  });
});

// 启动时先把硬盘上存的索引读回来 ==> 重启后不用重新上传
const restored = await loadIndex();
console.log(`Restored FAISS index: ${restored} document(s)`);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});













// Two things this file will do:
// 1. Handle file upload ==>前端传文件过来，它帮忙保存到 uploads/ 文件夹 ， 
// 前端传来的文件 是用户的输入文件，前端传文件过来，它帮忙保存到 uploads/ 文件夹 


// 2. Handle chat requests ==> 前端传问题过来，它帮忙调用 chat.js 
// 当用户将问题传过来的时候，它会调用 chat.js， 然后进行一系列的RAG流程




// 前端和 chat.js 之间的中间总控 
// 后端的API的定义 


