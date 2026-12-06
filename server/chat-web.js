import { SerpAPI } from "@langchain/community/tools/serpapi"; // LangChain 现成的 SerpAPI 工具（Google 搜索）
import { ChatOpenAI } from "@langchain/openai";
import { PromptTemplate } from "@langchain/core/prompts";

// 路径 2：网络搜索（LangChain tool integration with SerpAPI）
// 用户问题 → LangChain 的 SerpAPI tool 去 Google 搜索 → GPT 根据搜索结果总结出答案

// 第一次用到时才创建（这时 .env 已经读进来了），之后每次提问都复用
let searchTool = null;
const getSearchTool = () => {
  if (!searchTool) {
    searchTool = new SerpAPI(process.env.SERPAPI_KEY, {
      engine: "google",
      num: "5", // 取前 5 条结果
    });
  }
  return searchTool;
};

const chatWeb = async (query) => {
  const apiKey = process.env.OPENAI_API_KEY;

  // step 1: 调用 LangChain tool，拿到搜索结果（字符串）
  let searchResults = "";
  try {
    searchResults = await getSearchTool().invoke(query);
  } catch (error) {
    console.error("Web search failed:", error.message);
  }

  // step 2: 让 GPT 只根据搜索结果来回答
  const model = new ChatOpenAI({
    model: "gpt-5",
    ...(apiKey && { apiKey }),
  });

  const template = `Answer the question using only the web search results below.
If the results don't contain the answer, just say that you don't know.

Search Results:
{searchResults}

Question: {question}
Helpful Answer:`;

  const prompt = PromptTemplate.fromTemplate(template);
  const formattedPrompt = await prompt.format({
    searchResults: searchResults || "No search results available",
    question: query,
  });

  const response = await model.invoke(formattedPrompt);
  return { text: response.content };
};

export default chatWeb;
