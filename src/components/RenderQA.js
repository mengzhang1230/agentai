import React from "react";
import { Spin } from "antd"; // 缓存

const containerStyle = {
  display: "flex",
  justifyContent: "space-between",
  flexDirection: "column",
  marginBottom: "20px",
};

const userContainer = {
  textAlign: "right",
};

const agentContainer = {
  textAlign: "left",
};

const userStyle = {
  maxWidth: "50%",
  textAlign: "left",
  backgroundColor: "#1677FF",
  color: "white",
  display: "inline-block",
  borderRadius: "10px",
  padding: "10px",
  marginBottom: "10px",
};

const answerContainer = {
  marginBottom: "10px",
};

const answerLabel = {
  fontSize: "12px",
  fontWeight: "bold",
  color: "#666",
  marginBottom: "5px",
};

const ragAnswerStyle = {
  maxWidth: "50%",
  textAlign: "left",
  backgroundColor: "#E6F7FF",
  color: "black",
  display: "inline-block",
  borderRadius: "10px",
  padding: "10px",
  marginBottom: "5px",
  borderLeft: "4px solid #1890FF",
};

const mcpAnswerStyle = {
  maxWidth: "50%",
  textAlign: "left",
  backgroundColor: "#F6FFED",
  color: "black",
  display: "inline-block",
  borderRadius: "10px",
  padding: "10px",
  marginBottom: "5px",
  borderLeft: "4px solid #52C41A",
};



// 这部分代码是在把聊天历史渲染到页面上，让用户看到自己问了什么，以及系统返回的两种不同答案
//它会读取 props 里的 conversation 和 isLoading：如果 conversation 里有多组问答，就用 map 把每一组都渲染出来，
//显示用户的问题 each.question，以及下面两种回答——RAG Answer（文档检索得到的回答）和 MCP Answer（结合 web search 的回答）；
//如果还在加载中，就额外显示一个 Spin 加载圈。

const RenderQA = (props) => {
    const { conversation, isLoading } = props;

    return (
      <>
        {conversation?.map((each, index) => {
          return (
            <div key={index} style={containerStyle}>
              <div style={userContainer}>
                <div style={userStyle}>{each.question}</div>
              </div>
              <div style={agentContainer}>
                <div>
                  <div style={answerContainer}>
                    <div style={answerLabel}>RAG Answer (from document):</div>
                    <div style={ragAnswerStyle}>{each.answer.ragAnswer}</div>
                  </div>
                  <div style={answerContainer}>
                    <div style={answerLabel}>MCP Answer (with web search):</div>
                    <div style={mcpAnswerStyle}>{each.answer.mcpAnswer}</div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {isLoading && <Spin size="large" style={{ margin: "10px" }} />}
      </>
    );
  };

export default RenderQA;