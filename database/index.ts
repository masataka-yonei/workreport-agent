import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import path from 'path';
import fs from 'fs';
import * as schema from './schema';

/**
 * プロジェクトルートディレクトリを取得
 * 
 * 問題：同じ database モジュールが開発時と本番時で異なる場所から実行される
 * - 開発時: ソースコード（TypeScript）から直接実行
 * - 本番時: コンパイル済みコード（.mastra/output/）から実行
 * 
 * 前提条件：
 * - ローカル開発時（npm run dev）:
 *   __filename は .mastra を含まないパス
 *   → process.cwd() でプロジェクトルートを取得
 * 
 * - Mastraビルド・本番時（npx mastra dev または npm run build → start）:
 *   __filename は .mastra/output 配下のパス
 *   例）project-root/.mastra/output/xxx/database/index.js
 *   → 3階層上に遡ってプロジェクトルートに到達
 * 
 * 処理ロジック：
 * - .mastra を含むパスの場合: 3階層上に遡る (../../../../) でプロジェクトルートに到達
 * - そうでない場合: process.cwd() をプロジェクトルートとする
 */
const getProjectRoot = (): string => {
  // Mastraでビルドされたファイルの場合、__filename から推定
  console.log('[Database] __filename:', __filename);
  console.log('[Database] __filename includes .mastra:', __filename.includes('.mastra'));
  
  if (typeof __filename !== 'undefined' && __filename.includes('.mastra')) {
    const root = path.resolve(__filename, '../../..');
    console.log('[Database] Mastra build detected. Resolved root:', root);
    console.log('[Database] __filename parts:', __filename.split(path.sep));
    return root;
  }
  
  // ローカル開発時はプロセスの作業ディレクトリをプロジェクトルートとする
  const root = process.cwd();
  console.log('[Database] Local dev mode. Project root:', root);
  return root;
};

const projectRoot = getProjectRoot();
const dataDir = path.join(projectRoot, 'database');

console.log('[Database] Project root:', projectRoot);
console.log('[Database] Data dir:', dataDir);

// フォルダが存在しなければ作成
if (!fs.existsSync(dataDir)) {
  console.log('[Database] Data directory does not exist. Creating...');
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'workreports.db');
console.log('[Database] Database path:', dbPath);
console.log('[Database] Database exists:', fs.existsSync(dbPath));

// SQLite データベース接続
const sqlite = new Database(dbPath);
console.log('[Database] SQLite connection established');

// テーブル確認
try {
  const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  console.log('[Database] Tables found:', (tables as any[]).map(t => t.name));
} catch (error) {
  console.error('[Database] Error checking tables:', error);
}

// Drizzle ORM インスタンス
export const db = drizzle(sqlite, { schema });
console.log('[Database] Drizzle ORM instance created');

// データベース接続テスト
export function testConnection() {
  try {
    sqlite.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}
