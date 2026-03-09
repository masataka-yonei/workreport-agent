/**
 * レポート解析ユーティリティ
 * JSON レスポンスからレポート情報を抽出する共通処理
 */

export interface DataSource {
  name: string;
  data: unknown[];
}

export interface ReportData {
  report: Record<string, unknown>;
  fileName: string;
  reportData?: string | null;
  dataSources?: DataSource[];
  parameters?: Record<string, unknown>;
}

export interface ParsedMessageResult {
  content: string;
  report?: Record<string, unknown>;
  reportData?: string | null;
  dataSources?: DataSource[];
  parameters?: Record<string, unknown>;
}

// ─── ヘルパー ─────────────────────────────────────────────

/**
 * report フィールドを確実にオブジェクトとして取得する。
 * - オブジェクトならそのまま返す
 * - JSON 文字列なら parse して返す
 * - それ以外は null
 */
function resolveReportObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // parse 失敗 → null
    }
  }
  return null;
}

/**
 * DataSource 配列を安全に取得する
 */
function resolveDataSources(value: unknown): DataSource[] | undefined {
  return Array.isArray(value) ? (value as DataSource[]) : undefined;
}

/**
 * パラメータを安全に取得する
 */
function resolveParameters(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

// ─── メインロジック ───────────────────────────────────────

/**
 * パース済みオブジェクトからレポート情報を抽出する。
 * 複数の形式に対応:
 *   A) { report (string|object), fileName, ... }            ← reportTool の標準出力
 *   B) { reportObject (object), fileName, ... }             ← reportTool の補助フィールド
 *   C) { Name, FixedPage|Page, fileName, ... }              ← トップレベル展開形式
 *   D) { tool_results: [{ report, fileName, ... }, ...] }   ← 複数ツール結果
 *   E) { toolUse: { result: { report, fileName, ... } } }   ← 単一ツール結果
 */
function extractReportFromObject(obj: Record<string, unknown>): ReportData | null {
  // --- A) report + fileName ---
  if (obj.fileName && obj.report !== undefined) {
    const reportObj = resolveReportObject(obj.report);
    if (reportObj) {
      return {
        report: reportObj,
        fileName: String(obj.fileName),
        reportData: typeof obj.reportData === 'string' ? obj.reportData : null,
        dataSources: resolveDataSources(obj.dataSources),
        parameters: resolveParameters(obj.parameters),
      };
    }
  }

  // --- B) reportObject + fileName ---
  if (obj.fileName && obj.reportObject !== undefined) {
    const reportObj = resolveReportObject(obj.reportObject);
    if (reportObj) {
      return {
        report: reportObj,
        fileName: String(obj.fileName),
        reportData: typeof obj.reportData === 'string' ? obj.reportData : null,
        dataSources: resolveDataSources(obj.dataSources),
        parameters: resolveParameters(obj.parameters),
      };
    }
  }

  // --- C) トップレベル展開形式（fileName + Name + FixedPage|Page） ---
  if (obj.fileName && obj.Name && (obj.FixedPage || obj.Page)) {
    const { fileName, reportData, parameters, dataSources, ...reportDef } = obj;
    return {
      report: reportDef as Record<string, unknown>,
      fileName: String(fileName),
      reportData: typeof reportData === 'string' ? reportData : null,
      dataSources: resolveDataSources(dataSources),
      parameters: resolveParameters(parameters),
    };
  }

  // --- D) tool_results 配列 ---
  if (Array.isArray(obj.tool_results)) {
    for (const item of obj.tool_results as Record<string, unknown>[]) {
      const result = extractReportFromObject(item);
      if (result) return result;
    }
  }

  // --- E) toolUse.result ---
  if (obj.toolUse && typeof obj.toolUse === 'object') {
    const toolUse = obj.toolUse as Record<string, unknown>;
    if (toolUse.result && typeof toolUse.result === 'object') {
      const result = extractReportFromObject(toolUse.result as Record<string, unknown>);
      if (result) return result;
    }
  }

  return null;
}

/**
 * JSON 文字列からレポート情報を抽出。
 * まず全体を JSON.parse し、失敗したらテキスト中の JSON ブロックを探す。
 */
function extractReportFromJson(text: string): ReportData | null {
  // 1) 全体が JSON の場合
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const result = extractReportFromObject(parsed);
    if (result) return result;
  } catch {
    // 全体が JSON でない → 2 へ
  }

  // 2) テキスト中に埋め込まれた JSON ブロックを探す（ ```json ... ``` や { ... } ）
  const jsonPatterns = [
    /```json\s*([\s\S]*?)```/g,     // Markdown コードブロック
    /(\{[\s\S]*"fileName"[\s\S]*\})/g, // fileName を含む JSON オブジェクト
  ];

  for (const pattern of jsonPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      try {
        const candidate = JSON.parse(match[1]) as Record<string, unknown>;
        const result = extractReportFromObject(candidate);
        if (result) return result;
      } catch {
        // この候補は無効 → 次へ
      }
    }
  }

  return null;
}

// ─── 公開 API ─────────────────────────────────────────────

/**
 * メッセージをパースしてレポート情報を抽出
 */
export function parseMessage(content: string): ParsedMessageResult {
  const reportData = extractReportFromJson(content);

  if (reportData) {
    const result = {
      content: `レポート「${reportData.fileName}」を読み込みました`,
      report: reportData.report,
      reportData: reportData.reportData,
      dataSources: reportData.dataSources,
      parameters: reportData.parameters,
    };
    return result;
  }

  return { content };
}

/**
 * 複数のメッセージをバッチパース
 */
export function parseMessages(contents: string[]): ParsedMessageResult[] {
  return contents.map(parseMessage);
}