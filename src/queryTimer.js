// 测量"提问时间"（query time）：从用户开始提问 → 问题发送出去
// 打字模式：从第一次按键开始计时；语音模式：从开始录音开始计时
// 每次提问的结果都存在浏览器的 localStorage 里，
// 在浏览器 Console 里输入 queryTimeReport() 就能看到打字 vs 语音的平均时间和减少比例

const STORAGE_KEY = "queryTimes";
let startTime = null;
let mode = null; // "text" 或 "voice"

// 开始计时（打字模式：只在第一次按键时开始）
export const startQueryTimer = (newMode) => {
  if (newMode === "text" && startTime !== null) return;
  startTime = performance.now();
  mode = newMode;
};

// 问题发送出去时调用：算出用时，存起来
export const stopQueryTimer = (question) => {
  if (startTime === null) return;
  const ms = performance.now() - startTime;
  const record = { mode, ms: Math.round(ms), question, at: new Date().toISOString() };
  startTime = null;
  mode = null;

  let records = [];
  try {
    records = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (e) {}
  records.push(record);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (e) {}
  console.log(`[query time] ${record.mode}: ${(record.ms / 1000).toFixed(2)} s`);
};

// 在 Console 里调用：打字 vs 语音的平均时间，以及减少的比例
const queryTimeReport = () => {
  let records = [];
  try {
    records = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (e) {}
  const avg = (m) => {
    const list = records.filter((r) => r.mode === m);
    return list.length ? list.reduce((s, r) => s + r.ms, 0) / list.length : NaN;
  };
  const count = (m) => records.filter((r) => r.mode === m).length;
  const text = avg("text");
  const voice = avg("voice");
  const reduction = ((text - voice) / text) * 100;
  console.table(records);
  console.log(`Typing: ${count("text")} questions, average ${(text / 1000).toFixed(2)} s`);
  console.log(`Voice:  ${count("voice")} questions, average ${(voice / 1000).toFixed(2)} s`);
  console.log(`Query time reduced by ${reduction.toFixed(1)}%`);
  return { typingAvgMs: text, voiceAvgMs: voice, reductionPercent: reduction };
};

// 清空记录，重新测
const clearQueryTimes = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {}
  console.log("Query time records cleared.");
};

window.queryTimeReport = queryTimeReport;
window.clearQueryTimes = clearQueryTimes;
