import { Agent } from '@mastra/core/agent';　           // Mastraフレームワークのコアコンポーネントをインポート
import { Memory } from '@mastra/memory';                // メモリ機能のインポート（会話履歴を永続化）
import { LibSQLStore } from '@mastra/libsql';           // LibSQL（SQLiteラッパー）のインポート（メモリの永続ストレージ）
import { weatherTool } from '../tools/weather-tool';　  // 天気情報取得ツールのインポート
import { crudTool } from '../tools/crud-tool';          // 日報のCRUD操作ツールのインポート
import { reportTool } from '../tools/reports-tool';     // レポート生成・管理ツールのインポート
import { workreportInstructions } from '../instructions/workreport-instructions'; // 日報エージェントの指示文をインポート

// 日報を管理・支援するAIエージェント
// CRUDツールとレポートツールで仕事情報を管理し、メモリ機能で会話履歴を保持
export const workreportAgent = new Agent({
  // エージェントの名前
  id: 'workreport-agent',
  name: 'Workreport Agent',
  
  // エージェントの行動指針（日報の専門家ロール）
  instructions: workreportInstructions,
  
  // 使用するLLMモデル（Azure OpenAI GPT-4.1）
  model: "azure-openai/gpt-4.1",
  // エージェントが使用できるツール（CRUD操作とレポート管理）
  tools: { weatherTool, crudTool, reportTool },

  // 会話履歴を永続化するメモリシステム
  memory: new Memory({
    // SQLiteデータベースでメモリを保存
    storage: new LibSQLStore({
      id: 'workreport-agent-storage',
      url: 'file:../mastra.db',
    }),
  }),
});
