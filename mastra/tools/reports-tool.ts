import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { promises as fs } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { crudTool } from './crud-tool';

// レポートデータの型定義（任意のキーと値のペアを持つオブジェクト）
type ReportData = Record<string, unknown>;

// 現在のファイルのディレクトリを取得（ES モジュール環境用）
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// レポート読み込み結果の型定義
type ReportResult = {
  report: ReportData;           // パースされたレポート定義
  fileName: string;              // ロードされた帳票レイアウトファイルの名前
  parameters?: Record<string, unknown>; // レポートに渡されるパラメータ
};

/**
 * ========================================
 * レポート生成ツール
 * ========================================
 *
 * 機能：
 * 1. RDLX-JSON形式のレポート定義ファイルを読み込む
 * 2. 不要な場合は、reportData パラメータから渡されたデータを使用
 * 3. 必要な場合は、reportName と filters（reportDate, userId）から
 *    このツール内で crud-tool 相当の処理を実行してデータ取得
 *
 * 用途：複数のレポートテンプレートから、指定されたレポートを
 *       動的にロードしてエージェントに提供する
 *       + データ取得も一元化（エージェント側で crud-tool を呼ぶ必要がない）
 */
export const reportTool = createTool({
  id: 'reports-tool',
  description: 'RDLX-JSON形式のレポート定義ファイルをロードし、必要に応じてデータ取得してレポート定義を返します。',

  // ========== 入力スキーマ（ユーザーやエージェントからの入力） ==========
  inputSchema: z.object({
    reportName: z.string().describe('帳票レイアウトファイルの名前（拡張子なし）。例: "daily_reports"、"test"'),
    reportData: z.string().optional().describe('レポートに渡すデータ（JSON文字列形式、外部で取得済みの場合）'),
    filters: z.object({
      reportDate: z.string().optional().describe('絞込: 報告日（YYYY-MM-DD）'),
      userId: z.number().optional().describe('絞込: ユーザーID'),
    }).optional().describe('データベースから取得する場合のフィルタ条件（reportData が未指定時に使用）'),
    parameters: z.record(z.string(), z.any()).optional().describe('レポートに渡すパラメータ'),
  }),

  // ========== 出力スキーマ（このツールの戻り値） ==========
  outputSchema: z.object({
    // レポートはJSON文字列で返される
    report: z.string().describe('レポート定義のJSON文字列'),
    fileName: z.string().describe('ロードされた帳票レイアウトファイル名'),
    reportData: z.string().optional().describe('レポートに渡すデータ（JSON文字列）'),
    parameters: z.record(z.string(), z.unknown()).optional().describe('ビューアに渡すレポートパラメータ'),
  }),

  // ========== メイン処理 ==========
  execute: async (args: unknown) => {
    /**
     * Mastra や createTool からツール入力を受け取る際、複数の形式が考えられるため、
     * それぞれのケースに対応する処理を行う：
     * 1. 直接オブジェクトで渡される場合
     * 2. { context: {...} } の形で渡される場合
     * 3. JSON文字列で渡される場合
     * 4. { argsJson: '...' } の形で渡される場合
     */
    let payload: unknown = args;

    // ========== パターン1: JSON文字列として渡された場合の処理 ==========
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch {
        // パースに失敗しても続行（下流のバリデーションでエラーが出る）
      }
    }

    // ========== パターン2: { argsJson: '...' } の形で渡された場合の処理 ==========
    // 一部のランタイムでは、引数がこのフォーマットで包装されることがある
    const argsObj = args as Record<string, unknown> | null;
    if (!payload && argsObj?.argsJson) {
      try {
        payload = JSON.parse(argsObj.argsJson as string);
      } catch {
        // パースに失敗した場合はpayloadのままで続行
      }
    }

    // ========== パターン3: { context: {...} } の形で渡された場合の処理 ==========
    // この場合は、context内に実際の引数が含まれているため抽出する
    const payloadObj = payload as Record<string, unknown> | null;
    if (payloadObj?.context && typeof payloadObj.context === 'object') {
      payload = { ...payloadObj.context };
    }

    const finalPayload = payload as Record<string, unknown> | null;
    const reportName = finalPayload?.reportName as string | undefined;
    const parameters = finalPayload?.parameters as Record<string, unknown> | undefined;
    let reportData = finalPayload?.reportData as string | undefined;
    const filters = finalPayload?.filters as Record<string, unknown> | undefined;

    // ========== 必須パラメータの検証 ==========
    // reportName は帳票レイアウトファイルを特定するために必須
    if (!reportName) {
      throw new Error('reportName is required');
    }
    
    // ========== [短縮] reportData が未指定の場合は DB から取得 ==========
    // filters がなくても全件取得する（条件なし = 全件）
    // crud-tool を使用して汎用的にデータ取得（エージェント側で crud-tool を呼ぶ必要がない）
    // ただし、テストレポートなどデータ不要なレポートはスキップ
    const noDataReports = ['test'];  // データが不要なレポート名
    
    if (!reportData && !noDataReports.includes(reportName)) {

      try {
        // テーブル名とフィルタ条件をマッピング
        const tableMapping: Record<string, string> = {
          'daily_reports': 'dailyReports',
        };

        const tableName = tableMapping[reportName] || reportName;

        // crud-tool の read 操作を使用してデータを取得
        // filters がない場合は undefined または空オブジェクト を渡して全件取得
        const crudResult = await crudTool.execute({
          operation: 'read',
          table: tableName,
          where: (filters && Object.keys(filters).length > 0) ? (filters as Record<string, unknown>) : undefined,
        });

        if (crudResult.success) {
          reportData = JSON.stringify(crudResult.data || []);
        } else {
          console.error('[reportTool] crud-tool read error:', crudResult.message);
          throw new Error(crudResult.message || 'Failed to fetch data from crud-tool');
        }
      } catch (err) {
        console.error('[reportTool] DB fetch error:', err);
        throw err;
      }
    } else if (!reportData && noDataReports.includes(reportName)) {
      // テストレポート等、データが不要な場合は空配列を設定
      reportData = JSON.stringify([]);
    }

    // ========== レポート定義のロード ==========
    // 指定された帳票レイアウトファイルを各候補ディレクトリから検索して読み込む
    const res = await loadReportDefinition(reportName, parameters);

    // ========== レスポンスの作成 ==========
    // レポートはJSON文字列で返す（LLMコンテキストを軽減）
    const singleJson = JSON.stringify(res.report);
    const response: Record<string, unknown> = {
      report: singleJson,
      fileName: res.fileName,
    };

    // reportData が渡されている場合は結果に含める
    if (reportData) {
      response.reportData = reportData;
    }

    // parameters が存在する場合も結果に含める
    if (res.parameters && Object.keys(res.parameters).length > 0) {
      response.parameters = res.parameters;
    }

    return response;
  },
});

/**
 * ========================================
 * レポート定義ロード関数
 * ========================================
 *
 * 機能：指定されたレポート名から、RDLX-JSON形式のレポート定義ファイルを
 *       プロジェクト直下のreportsフォルダから検索してロードする
 *
 * パラメータ：
 *   @param reportName - 帳票レイアウトファイルの名前（拡張子なし）
 *   @param parameters - レポートに渡す動的パラメータ（ユーザーデータなど）
 *
 * 戻り値：
 *   @returns レポート定義、ファイル名、パラメータを含むオブジェクト
 */
async function loadReportDefinition(reportName: string, parameters?: Record<string, unknown>): Promise<ReportResult> {
  // ========== 帳票レイアウトファイルのパス ==========
  // プロジェクト直下の reports フォルダを参照
  // 複数のレポートフォルダの候補を試す：
  // 1. process.cwd() をベースにしたパス（通常はプロジェクトルート）
  // 2. __dirname から相対的に上がったパス
  const candidates = [
    join(process.cwd(), 'reports'),
    resolve(__dirname, '../../../reports'),  // コンパイル出力からプロジェクトルートへのパス
  ];

  let reportPath: string | null = null;

  // ========== 複数の候補パスから検索 ==========
  for (const candidate of candidates) {
    const path = join(candidate, `${reportName}.rdlx-json`);
    try {
      await fs.access(path);
      reportPath = path;
      break;
    } catch {
      // このパスは見つからない、次を試す
    }
  }

  if (!reportPath) {
    throw new Error(
      `レポート "${reportName}" をロードできません。次の場所を検索しました: ${candidates
        .map((c) => join(c, `${reportName}.rdlx-json`))
        .join(', ')}`
    );
  }

  // ========== ファイルを読み込んでパース ==========
  try {
    const fileContent = await fs.readFile(reportPath, 'utf8');
    const report = JSON.parse(fileContent) as ReportData;

    const result: ReportResult = {
      report,
      fileName: `${reportName}.rdlx-json`,
    };

    // ========== パラメータを結果に含める ==========
    // パラメータが存在する場合のみ結果に含める
    if (parameters && Object.keys(parameters).length > 0) {
      result.parameters = parameters;
    }

    return result;
  } catch (error) {
    // ========== ファイル読み込み/パースエラーの処理 ==========
    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`レポート "${reportName}" をロードできません（パス: ${reportPath}）: ${errorMessage}`);
  }
}