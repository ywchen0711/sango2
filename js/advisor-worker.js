// AI 軍師的語言模型在這個背景執行緒裡跑，生成文字時遊戲畫面不會卡住 (advisor.js 建立)
import { WebWorkerMLCEngineHandler } from 'https://esm.run/@mlc-ai/web-llm@0.2.89';
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
