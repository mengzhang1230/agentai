import React, { useState, useEffect } from "react" ; // Import useState
import { startQueryTimer, stopQueryTimer } from "../queryTimer"; // 测量提问时间（打字 vs 语音）
import axios from "axios";
import { Button, Input } from "antd"; // 为了放一个麦克风按钮、开始/停止录音按钮，或者切换模式的按钮

// new    , useEffect, Button ==> 顶部新加的 import：把“语音相关工具”引进来
import {AudioOutlined} from "@ant-design/icons";
import SpeechRecognition, {
  useSpeechRecognition,
} from "react-speech-recognition";

import Speech from "speak-tts";




// 搭一个聊天组件的基础框架

const { Search } = Input;

const DOMAIN = "http://localhost:5001";

const searchContainer = { // 输入框 
  display: "flex",
  justifyContent: "center",
};

const ChatComponent = (props) => {
    // Define a state variable to keep track of the search value
  const { handleResp, isLoading, setIsLoading } = props;
  const [searchValue, setSearchValue] = useState(""); // 这行是在创建一个 state，用来保存输入框里当前的文字 

  // new ==> 保存语音模式相关状态
  const [isChatModeOn, setIsChatModeOn] = useState(false); // 当前是不是开启了“对话模式 / 语音聊天模式” , false ： 普通文字问答模式
  const [isRecording, setIsRecording] = useState(false); // 当前是否正在录音 / 是否正在听用户说话
  const [speech, setSpeech] = useState();  // 给系统说话准备的，一般是用来保存 speak-tts 创建出来的语音实例对象

    // speech recognation： 真正“接住”语音识别的结果
    const {
      transcript, // 识别出来的文字
      listening, // 当前是不是在监听
      resetTranscript, // 清空识别文字
      browserSupportsSpeechRecognition, //浏览器支不支持语音识别
      isMicrophoneAvailable, // 麦克风能不能用
    } = useSpeechRecognition();

      // 两个新的 useEffect 。。。。。
    useEffect(() => { // 负责初始化语音播报器 ,  先把“AI开口说话”的功能准备好。
      const initialized_speech = new Speech();
      initialized_speech
        .init({
          volume: 1,
          lang: "en-US",
          rate: 1,
          pitch: 1,
          voice: "Google US English",
          splitSentences: false,
        })
        .then((data) => {
          // The "data" object contains the list of available voices and the voice synthesis params
          console.log("Speech is ready, voices are available", data);
          setSpeech(initialized_speech);
        })
        .catch((e) => {
          console.error("An error occured while initializing : ", e);
        });
    }, []);
  
    useEffect(() => {
      if (!listening && Boolean(transcript)) { //负责在用户说完话后自动把语音内容拿去提问
        (async () => await onSearch(transcript))();
        setIsRecording(false);
      }
    }, [listening, transcript]);
  
    // new
    const talk = (what2say) => {
      speech
        .speak({
          text: what2say,
          queue: false, // current speech will be interrupted,
          listeners: {
            onstart: () => {
              console.log("Start utterance");
            },
            onend: () => {
              console.log("End utterance");
            },
            onresume: () => {
              console.log("Resume utterance");
            },
            onboundary: (event) => {
              console.log(
                event.name +
                  " boundary reached after " +
                  event.elapsedTime +
                  " milliseconds."
              );
            },
          },
        })
        .then(() => {
          // if everyting went well, start listening again
          console.log("Success !");
          userStartConvo();
        })
        .catch((e) => {
          console.error("An error occurred :", e);
        });
    };
  
    const userStartConvo = () => {
      startQueryTimer("voice"); // 语音：开始听的时候开始计时
      SpeechRecognition.startListening();
      setIsRecording(true);
      resetTranscript();
    };

        // new 

    const chatModeClickHandler = () => {
      setIsChatModeOn(!isChatModeOn);
      setIsRecording(false);
      SpeechRecognition.stopListening();
  
      resetTranscript();
    };


  
    const recordingClickHandler = () => {
      if (isRecording) {
        setIsRecording(false);
        SpeechRecognition.stopListening();
  
        resetTranscript();
      } else {
        setIsRecording(true);
        startQueryTimer("voice"); // 语音：点击开始录音时开始计时
        SpeechRecognition.startListening();
      }
    };


  

  
  

// onsearch   // 这是用户提交问题时要执行的异步函数。它会：
// 先清空输入框
// 把 loading 状态打开（表示正在请求中）
// 用 axios.get 向后端 http://localhost:5001/chat 发送请求，并把用户问题作为 question 参数传过去
// 如果成功，就把后端返回的数据交给 handleResp(question, response.data) 处理
// 如果失败，就打印 error，并把错误也交给 handleResp
// 最后无论成功失败，都把 loading 关掉

  const onSearch = async (question) => { 
    stopQueryTimer(question); // 问题发出去了：停止计时，记录用时
    // Clear the search input
    setSearchValue("");
    setIsLoading(true);

    try {
      const response = await axios.get(`${DOMAIN}/chat`, {
        params: {
          question,
        },
      });
      handleResp(question, response.data);
      if (isChatModeOn) {
        talk(response.data?.ragAnswer);
      }
    } catch (error) {
      console.error(`Error: ${error}`);
      handleResp(question, error);
    } finally {
      setIsLoading(false);
    }
    };
    const handleChange = (e) => { // 这是用户打字时触发的函数。每次输入框内容变化，就把最新内容存进 searchValue，这样 React 就能一直记住用户现在输入了什么。
        // Update searchValue state when the user types in the input box
        setSearchValue(e.target.value);
        if (e.target.value) startQueryTimer("text"); // 打字：第一次按键时开始计时
      };
    

// 把前面写好的逻辑真正接到页面上的输入框组件里 ： 现在不再只是返回 "Chat Component" 这几个字了，而是开始真正渲染一个搜索框界面。
return (
  <div style={searchContainer}>
    {!isChatModeOn && (
      <Search
        placeholder="input search text"
        enterButton="Ask"
        size="large"
        onSearch={onSearch}
        loading={isLoading}
        value={searchValue} // Control the value
        onChange={handleChange} // Update the value when changed
      />
    )}
    <Button
      type="primary"
      size="large"
      danger={isChatModeOn}
      onClick={chatModeClickHandler}
      style={{ marginLeft: "5px" }}
    >
      Chat Mode: {isChatModeOn ? "On" : "Off"}
    </Button>
    {isChatModeOn && (
      <Button
        type="primary"
        icon={<AudioOutlined />}
        size="large"
        danger={isRecording}
        onClick={recordingClickHandler}
        style={{ marginLeft: "5px" }}
      >
        {isRecording ? "Recording..." : "Click to record"}
      </Button>
    )}
  </div>
);
};
// placeholder="input search text"
// 输入框里的提示文字
// enterButton="Ask"
// 右边按钮显示成 "Ask"
// size="large"
// 输入框变大一点
// onSearch={onSearch}
// 用户按下 Enter 或点 "Ask" 按钮时，会调用你前面写的 onSearch 函数，把问题发给后端
// loading={isLoading}
// 当正在请求后端时，输入框会显示加载状态
// value={searchValue}
// 让这个输入框的内容由 React state 控制，也就是所谓的 controlled component
// onChange={handleChange}
// 用户输入时，更新 searchValue


export default ChatComponent;
