import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"; // 导入一种通讯方式 ：因为 MCP server 不是自己凭空运行就能被调用的，它要通过某种“通道”跟外部程序通信
import { z } from "zod"; // 保证传进 MCP tool 的参数是合法的，减少报错，提高稳定性。 
import { getJson } from "serpapi";  // 把 MCP server 变成一个可以连接外部互联网信息源的工具层， 调用外部搜索引擎 实现实时回答

const SERPAPI_KEY = process.env.SERPAPI_KEY;  // 这一行是在读取环境变量里的 API key。

// 真正把“搜索功能”注册进你的 MCP server 里
// Create MCP server instance
const server = new McpServer({ // 创建一个 MCP server
    name: "serpapi-search",
    version: "1.0.0",
  });
  
  // Register the search tool
  server.registerTool( // 这个文件 在定义一个“AI 可以调用的搜索工具服务”
    "search_web", // 这是这个工具的名字， 以后外部如果想调用这个工具，会按名字来找它
    {
      description: // 这个部分是在告诉 MCP 这个工具是做什么的，以及调用它时参数必须长什么样。
        "Search the web using SerpAPI. Returns search results including organic results, snippets, and related information.",
      inputSchema: {
        query: z.string().describe("The search query to execute"),
        num: z
          .number()
          .optional()
          .describe("Number of results to return (default: 10)"),
      },
    },
    // 拿用户给的关键词，去 Google 上搜一下，并通过 SerpAPI 拿回搜索结果。
    async ({ query, num = 10 }) => { // 这里是真正实行的搜索函数 因为里面要调用外部 API， 网络请求是异步的，所以这里必须用 async/await
      try {
        const results = await getJson({ // 搜索部分 整个工具最核心的干活部分
          engine: "google", //  表示用 Google 搜索引擎 
          q: query,
          num: num,
          api_key: SERPAPI_KEY, // 用你的 API key 认证
        });
  
        // Return all results as plain text
        const fullResults = JSON.stringify(results); // SerpAPI 返回的 results 一般是一个 JS 对象， 而 MCP tool 返回内容时，你这里想把它塞进文本里，所以先 把对象转成一个字符串
  
        return {
          content: [
            {
              type: "text",
              text: fullResults,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error performing web search: ${error.message}`,
            },
          ],
        };
      }
    }
  ); 

  // ---------
  // Main function to run the server
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("SerpAPI MCP Server running on stdio");
  }
  
  // Always run the server when this file is executed
  // This is needed when spawned as a child process
  main().catch((error) => {
    console.error("Fatal error in MCP server:", error);
    process.exit(1);
  });
  
  export default server;
  
  
