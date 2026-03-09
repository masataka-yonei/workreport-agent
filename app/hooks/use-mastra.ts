'use client';

import { useState, useCallback } from 'react';

// ─── 型定義 ───────────────────────────────────────────────
export interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date; // 画面表示用の送信時刻
}

export interface UseMastraOptions {
  agentId: string;
}

// ─── 定数 ─────────────────────────────────────────────────
// API のベースURL（末尾の / は消しておく）
const MASTRA_API_BASE_URL =
  (process.env.NEXT_PUBLIC_MASTRA_API_BASE_URL ?? 'http://localhost:4111').replace(/\/$/, '');

// ─── メインフック ──────────────────────────────────────────
/** Mastra エージェントとのチャット通信を管理するカスタムフック */
export function useMastra({ agentId }: UseMastraOptions) {
  // 画面で使う状態
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false); // 送信中なら true
  const [error, setError] = useState<string | null>(null); // エラーメッセージ

  // メッセージを送って、返答を履歴に追加する
  const sendMessage = useCallback(
    async (userMessage: string) => {
      try {
        // 新しい送信を始めるので、前回エラーをリセット
        setError(null);
        // 送信中フラグを ON（ボタン無効化などに使える）
        setLoading(true);

        // 1) ユーザー発言を先に履歴へ追加（即時に画面へ表示）
        const userMsg: Message = { 
          role: 'user', 
          content: userMessage,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, userMsg]);

        // 2) Mastra の generate API を呼び出す
        const response = await fetch(`${MASTRA_API_BASE_URL}/api/agents/${agentId}/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            // setMessages は非同期なので、最新履歴をここで明示的に組み立てて送る
            messages: [...messages, userMsg],
          }),
        });

        // 3) HTTP エラーはここで例外化
        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Mastra API error: ${response.status} - ${errorText}`);
        }

        // 4) JSON レスポンスを受け取る
        const data = await response.json();

        // 5) まずは通常テキストを返答として採用
        let responseText = data.text || JSON.stringify(data);
        
        // 6) toolResults から帳票データ（reportTool）を探す
        //    見つかったら JSON 文字列にして responseText を上書きする
        if (Array.isArray(data.toolResults)) {
          for (const tr of data.toolResults) {
            const payload = tr?.payload;
            if (payload?.toolName === 'reportTool' && payload?.result?.report) {
              // 後段の parseMessage() が解釈できる形で保持
              responseText = JSON.stringify(payload.result);
              break;
            }
          }
        }

        // 7) 上で見つからない場合は、steps 側も確認する
        if (!responseText.includes('"report"') && Array.isArray(data.steps)) {
          for (const step of data.steps) {
            if (!Array.isArray(step.toolResults)) continue;
            for (const tr of step.toolResults) {
              const payload = tr?.payload;
              if (payload?.toolName === 'reportTool' && payload?.result?.report) {
                responseText = JSON.stringify(payload.result);
                break;
              }
            }
            if (responseText.includes('"report"')) break;
          }
        }

        // 8) アシスタント返答を履歴へ追加
        const assistantMsg: Message = {
          role: 'assistant',
          content: responseText,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMsg]);

        // 呼び出し元でも使えるよう返答本文を返す
        return assistantMsg.content;
      } catch (err) {
        // 9) 例外を画面表示用のエラー状態へ反映
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error('[Hook] Error:', errorMessage);
        setError(errorMessage);
        throw err;
      } finally {
        // 成功/失敗どちらでも送信中フラグを OFF
        setLoading(false);
      }
    },
    [agentId, messages]
  );

  // チャット履歴とエラーを初期化
  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  return {
    messages,
    loading,
    error,
    sendMessage,
    clearMessages,
  };
}
