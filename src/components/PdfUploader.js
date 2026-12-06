import React from "react";
import axios from "axios"; // Import axios for HTTP requests
import { InboxOutlined } from "@ant-design/icons";
import { message, Upload } from "antd"; 
// 先实现“把用户选中的文件传到后端

const { Dragger } = Upload;

const DOMAIN = "http://localhost:5001"; 
// Domain 在工业界 一般写在 .env里面


// 它先准备了一个上传文件的工具函数 uploadToBackend：把用户选中的文件装进 FormData，
//然后用 axios.post 发到后端的 /upload 接口；如果上传成功就返回 response，失败就报错并返回 null
const uploadToBackend = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  try {
    const response = await axios.post(`${DOMAIN}/upload`, formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    return response;
  } catch (error) {
    console.error("Error uploading file: ", error);
    return null;
  }

  
}; 
// 告诉 Dragger/Upload：用户选文件或拖文件进来之后，应该怎么上传、上传成功后做什么、失败后做什么
const attributes = {
    name: "file",
    multiple: true,
    customRequest: async ({ file, onSuccess, onError }) => {
      const response = await uploadToBackend(file);
      if (response && response.status === 200) {
        // Handle success
        onSuccess(response.data);
      } else {
        // Handle error
        onError(new Error("Upload failed"));
      }
    },
    onChange(info) {
      const { status } = info.file;
      if (status !== "uploading") {
        console.log(info.file, info.fileList);
      }
      if (status === "done") {
        message.success(`${info.file.name} file uploaded successfully.`);
      } else if (status === "error") {
        message.error(`${info.file.name} file upload failed.`);
      }
    },
    onDrop(e) {
      console.log("Dropped files", e.dataTransfer.files);
    },
  };
// name: "file"
// 告诉前端和后端，这个上传字段的名字叫 "file"。要和你后端 upload.single("file") 对上。
// multiple: true
// 允许用户一次上传多个文件。
// customRequest: async (...) => { ... }
// 这是最核心的部分。
// 它覆盖了 antd 默认上传行为，改成用你自己写的 uploadToBackend(file) 去上传文件。
// 如果后端返回成功并且状态码是 200，就调用 onSuccess(...)
// 否则就调用 onError(...)
// onChange(info) { ... }
// 这是监听上传状态变化的函数。
// 每次文件状态变化时都会触发。
// 如果不是 "uploading"，就把当前文件和文件列表打印出来
// 如果状态是 "done"，弹出上传成功提示
// 如果状态是 "error"，弹出上传失败提示
// onDrop(e) { ... }
// 当用户把文件拖进上传框时触发，这里先只是把拖进来的文件打印出来，方便调试
  

// 真正把文件上传组件渲染到页面上
//前面你写的 attributes 只是先定义好了“上传时的规则和行为”，而这里的 PdfUploader 才是把 antd 的 Dragger 拖拽上传框显示出来，
//并把那些规则通过 {...attributes} 传进去。里面的 <InboxOutlined />、提示文字和说明文字，就是用户在页面上实际看到的上传区域内容
const PdfUploader = () => {
    return (
      <Dragger {...attributes}>
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">
          Click or drag file to this area to upload
        </p>
        <p className="ant-upload-hint">
          Support for a single or bulk upload. Strictly prohibited from uploading
          company data or other banned files.
        </p>
      </Dragger>
    );
  };
  
  export default PdfUploader;
  








