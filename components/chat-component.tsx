'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useMastra } from '../app/hooks/use-mastra';
import { parseMessage, type DataSource } from '../lib/report-parser';

// SSR を避けるため動的インポート（ActiveReports ビューワー + PDF/Excel エクスポート付き）
const ReportViewer = dynamic<Record<string, unknown>>(
  async () => (await import('./report-viewer')).default,
  { ssr: false },
);

// ─── 型定義 ───────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  report?: Record<string, unknown>;
  reportData?: string | null;
  dataSources?: DataSource[];
  parameters?: Record<string, unknown>;
}

interface ChatComponentProps {
  agentId?: string;
}

// ─── 定数 ─────────────────────────────────────────────────

const HEADER_BG = '#697481';
const USER_BUBBLE_BG = '#505050';
const MESSAGE_AREA_BG = '#EFEDEA';
const REPORT_HEIGHT = 500;
const REPORT_INNER_HEIGHT = 490;

// ─── サブコンポーネント ────────────────────────────────────

/** ページ上部のヘッダー */
function ChatHeader() {
  return (
    <div
      className="border-b border-gray-100 px-6 py-2 shadow-sm"
      style={{ background: HEADER_BG }}
    >
      <h1 className="text-2xl font-bold text-white">
        業務日報エージェント
      </h1>
      <p className="text-sm text-white">
        日報の登録・ユーザー管理・帳票表示をサポートします
      </p>
    </div>
  );
}

/** メッセージが無いときのウェルカム表示 */
function WelcomeMessage() {
  return (
    <div className="rounded-lg bg-white p-8 text-center shadow">
      <p className="text-lg text-gray-500">
        👋 ようこそ！業務日報エージェントです
      </p>
      <p className="mt-2 text-sm text-gray-400">
        以下のような操作ができます：
      </p>
      <ul className="mt-3 space-y-1 text-sm text-gray-400">
        <li>📝 日報の登録・更新・削除 ― 例：「今日の作業報告を登録して」</li>
        <li>👤 ユーザーの登録・一覧 ― 例：「ユーザーを登録して」</li>
        <li>📊 帳票の表示 ― 例：「〇月×日の業務日報を表示して」</li>
      </ul>
    </div>
  );
}

/** 個々のチャットメッセージ（吹き出し + レポート） */
function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';

  return (
    <div className="space-y-2">
      {/* 吹き出し */}
      <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
        <div
          className={`max-w-xs rounded-lg px-4 py-3 lg:max-w-md ${
            isUser ? 'text-white' : 'bg-white text-gray-900 shadow'
          }`}
          style={isUser ? { background: USER_BUBBLE_BG } : undefined}
        >
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {message.content}
          </p>
          <p
            className={`mt-2 text-xs ${
              isUser ? 'text-blue-100' : 'text-gray-500'
            }`}
          >
            {message.timestamp.toLocaleTimeString()}
          </p>
        </div>
      </div>

      {/* レポートビューア */}
      {message.report && <ReportPanel report={message.report} reportData={message.reportData} parameters={message.parameters} />}
    </div>
  );
}

/** レポートの埋め込み表示 */
function ReportPanel({
  report,
  reportData,
  parameters,
}: {
  report: Record<string, unknown>;
  reportData?: string | null;
  parameters?: Record<string, unknown>;
}) {
  return (
    <div className="mx-auto mt-4 w-full max-w-3xl">
      <div
        className="rounded-lg bg-gray-100 shadow-lg overflow-hidden p-4"
        style={{ height: REPORT_HEIGHT }}
      >
        <div
          style={{
            width: '100%',
            height: REPORT_INNER_HEIGHT,
            transformOrigin: 'top center',
            overflow: 'hidden',
          }}
        >
          <ReportViewer report={report} reportData={reportData} language="ja" parameters={parameters} />
        </div>
      </div>
    </div>
  );
}

/** ローディングアニメーション */
function LoadingIndicator() {
  return (
    <div className="flex justify-start">
      <div className="rounded-lg bg-white px-4 py-3 shadow">
        <div className="flex gap-2">
          {[0, 0.2, 0.4].map((delay) => (
            <div
              key={delay}
              className="h-3 w-3 animate-bounce rounded-full bg-gray-400"
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** エラー表示 */
function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="flex justify-start">
      <div className="rounded-lg bg-red-100 px-4 py-3 text-red-900 shadow">
        <p className="font-semibold">エラー</p>
        <p className="text-sm">{message}</p>
      </div>
    </div>
  );
}

/** メッセージ入力フォーム */
function ChatInput({
  value,
  onChange,
  onSubmit,
  loading,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  loading: boolean;
}) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <div className="border-t border-gray-200 bg-white px-6 py-4 shadow-lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="mx-auto max-w-3xl"
      >
        <div className="flex gap-3">
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="日報の登録、ユーザー管理、帳票表示などを依頼できます (Shift+Enter で改行)"
            rows={3}
            className="flex-1 rounded-lg border border-gray-300 px-4 py-3 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !value.trim()}
            className="rounded-lg bg-blue-500 px-6 py-3 font-semibold text-white hover:bg-blue-600 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? '...' : '送信'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── メインコンポーネント ──────────────────────────────────

export function ChatComponent({ agentId = 'workreport-agent' }: ChatComponentProps) {
  const { messages: hookMessages, loading, error, sendMessage } = useMastra({ agentId });
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // フックのメッセージをパースして ChatMessage 形式に変換
  const chatMessages = useMemo<ChatMessage[]>(
    () =>
      hookMessages.map((msg, index) => {
        const parsed = parseMessage(msg.content);
        return {
          id: `msg-${index}`,
          role: msg.role as 'user' | 'assistant',
          content: parsed.content,
          timestamp: msg.timestamp || new Date(), // hook から付与された timestamp を使用
          report: parsed.report,
          reportData: parsed.reportData,
          dataSources: parsed.dataSources,
          parameters: parsed.parameters,
        };
      }),
    [hookMessages],
  );

  // 新しいメッセージ追加時に自動スクロール
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSubmit = async () => {
    if (!input.trim() || loading) return;
    const userInput = input;
    setInput('');
    try {
      await sendMessage(userInput);
    } catch (err) {
      console.error('メッセージ送信エラー:', err);
    }
  };

  return (
    <div className="flex h-screen flex-col bg-gradient-to-br from-blue-50 to-indigo-50">
      <ChatHeader />

      {/* メッセージ表示エリア */}
      <div
        className="flex-1 overflow-y-auto px-6 py-4"
        style={{ background: MESSAGE_AREA_BG }}
      >
        <div className="mx-auto max-w-3xl space-y-4">
          {chatMessages.length === 0 && !loading && <WelcomeMessage />}

          {chatMessages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}

          {loading && <LoadingIndicator />}
          {error && <ErrorMessage message={error} />}

          <div ref={messagesEndRef} />
        </div>
      </div>

      <ChatInput
        value={input}
        onChange={setInput}
        onSubmit={handleSubmit}
        loading={loading}
      />
    </div>
  );
}
