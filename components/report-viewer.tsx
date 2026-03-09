'use client';

import { Viewer } from '@mescius/activereportsjs-react';
import { Props as ViewerProps } from '@mescius/activereportsjs-react';
import '@mescius/activereportsjs/pdfexport';
import '@mescius/activereportsjs/xlsxexport';
import '@mescius/activereportsjs-i18n';
import React from 'react';
import '@mescius/activereportsjs/styles/ar-js-ui.css';
import '@mescius/activereportsjs/styles/ar-js-viewer.css';
import * as Core from "@mescius/activereportsjs/core";

//配布ライセンスキーを設定（トライアル版で利用する場合は、以下のコードは不要です）
Core.setLicenseKey(process.env.NEXT_PUBLIC_ACTIVEREPORTSJS_KEY?.toString() || '');

// ─── 型定義 ───────────────────────────────────────────────

// レポート定義（JSON）の最小型
interface ReportData {
  id?: string;
  title?: string;
  [key: string]: unknown;
}

// Viewer の標準 props + 画面専用 props
export type ViewerWrapperProps = ViewerProps & {
  report?: ReportData;
  language?: string;
  parameters?: Record<string, unknown>;
  reportData?: string | null;
};

// DataSource の接続設定
type ReportConnectionProperties = {
  DataProvider?: string;
  ConnectString?: string;
};

// DataSource まわりのみ扱う最小型
type ReportWithDataSources = {
  DataSources?: { ConnectionProperties?: ReportConnectionProperties }[];
};

// ツールバー追加ボタン
type ToolbarButton = {
  key: string;
  icon: {
    type: 'font';
    iconCssClass: string;
    fontSize: string;
  };
  text: string;
  enabled: boolean;
  action: () => void;
};

// ツールバーのレイアウト
type ToolbarLayout = {
  default: string[];
};

// export API のフォーマット
type ExportFormat = 'pdf' | 'xlsx';

// export API の戻り値
type ExportResult = {
  download?: (fileName: string) => void;
};

// Viewer の内部 API（公開型にない部分）
type ViewerInternalApi = {
  toolbar?: {
    addItem: (item: ToolbarButton) => void;
    updateLayout: (layout: ToolbarLayout) => void;
  };
  toggleSidebar?: () => void;
};

// Viewer 型 + 内部 API + export
type ViewerWithInternalApi = Viewer & {
  Viewer?: ViewerInternalApi;
  export: (format: ExportFormat, options: { filename: string }) => Promise<ExportResult>;
};

// ─── メインコンポーネント ──────────────────────────────────

const ViewerWrapper = (props: ViewerWrapperProps) => {
  // Viewer インスタンス参照
  const viewerRef = React.useRef<Viewer>(null);

  // reportData を JSON データソース接続文字列へ変換
  const getConnectionString = React.useCallback((reportData: string | null): string => {
    // データなしの場合
    if (!reportData) {
      return 'jsondata=null';
    }
    try {
      // オブジェクトの場合は JSON 文字列へ変換
      const jsonData = typeof reportData === 'string' ? reportData : JSON.stringify(reportData);
      const result = `jsondata=${jsonData}`;
      
      return result;
    } catch (error) {
      // 変換失敗時は安全側へフォールバック
      console.error('[ReportViewer] 接続文字列の生成中にエラーが発生しました:', error);
      return 'jsondata=null';
    }
  }, []);

  // レポート定義の JSON 接続文字列を更新
  const setReportDataConnection = React.useCallback((
    report: ReportWithDataSources | null,
    reportData: string | null,
  ): void => {
    try {
      if (report?.DataSources?.[0]?.ConnectionProperties) {
        const connectionProperties = report.DataSources[0].ConnectionProperties;
        if (
          connectionProperties?.DataProvider?.includes('JSON') &&
          connectionProperties?.ConnectString?.includes('jsondata')
        ) {
          const newConnectionString = getConnectionString(reportData);
          connectionProperties.ConnectString = newConnectionString;
        } else {
          console.warn('[ReportViewer] 接続プロパティが必要な条件を満たしていません。');
          console.warn('[ReportViewer] DataProvider:', connectionProperties?.DataProvider);
          console.warn('[ReportViewer] ConnectString:', connectionProperties?.ConnectString);
        }
      } else {
        console.warn('[ReportViewer] レポートに有効な接続プロパティがありません。');
        console.warn('[ReportViewer] DataSources:', report?.DataSources);
      }
    } catch (error) {
      console.error('[ReportViewer] 接続プロパティの更新中にエラーが発生しました:', error);
    }
  }, [getConnectionString]);

  // 初回表示時にツールバーを拡張
  React.useEffect(() => {
    if (!viewerRef.current) return;

    // ツールバー初期化処理
    const handleReportLoaded = () => {
      try {
        // 非公開 API を型付けして扱う
        const viewer = viewerRef.current as unknown as ViewerWithInternalApi;

        // toolbar 未初期化なら処理しない
        if (!viewer?.Viewer?.toolbar || typeof viewer.Viewer.toolbar !== 'object') {
          return;
        }

        // 初期表示時はサイドバーを閉じる
        if (
          viewer?.Viewer?.toggleSidebar &&
          typeof viewer.Viewer.toggleSidebar === 'function'
        ) {
          try {
            viewer.Viewer.toggleSidebar();
          } catch (e) {
            console.debug('[ReportViewer] toggleSidebar error:', e);
          }
        }

        // PDF 出力ボタン
        const pdfExportButton: ToolbarButton = {
          key: '$pdfExport',
          icon: {
            type: 'font',
            iconCssClass: 'mdi mdi-file-pdf-box',
            fontSize: '26px',
          },
          text: '',
          enabled: true,
          action: function () {
            viewer
              .export('pdf', { filename: 'レポート' })
              .then((result: ExportResult) => result.download?.('レポート'))
              .catch((e: unknown) =>
                console.error('[ReportViewer] PDF export failed:', e),
              );
          },
        };

        // Excel 出力ボタン
        const excelExportButton: ToolbarButton = {
          key: '$excelExport',
          icon: {
            type: 'font',
            iconCssClass: 'mdi mdi-file-excel-box',
            fontSize: '26px',
          },
          text: '',
          enabled: true,
          action: function () {
            viewer
              .export('xlsx', { filename: 'レポート' })
              .then((result: ExportResult) => result.download?.('レポート'))
              .catch((e: unknown) =>
                console.error('[ReportViewer] Excel export failed:', e),
              );
          },
        };

        // ボタン追加 + レイアウト更新
        if (
          viewer.Viewer.toolbar &&
          typeof viewer.Viewer.toolbar.addItem === 'function'
        ) {
          viewer.Viewer.toolbar.addItem(pdfExportButton);
          viewer.Viewer.toolbar.addItem(excelExportButton);
          viewer.Viewer.toolbar.updateLayout({
            default: ['$navigation', '$zoom',  '$print',  '$pdfExport', '$excelExport'],
          });          
        }
      } catch (e) {
        console.error('[ReportViewer] Toolbar customization failed:', e);
      }
    };

    // Viewer の内部初期化完了後に実行
    const timer = setTimeout(handleReportLoaded, 0);
    return () => clearTimeout(timer);
  }, []);

  // report / reportData / parameters 変更時に再オープン
  React.useEffect(() => {
    if (!props.report || !viewerRef.current) return;

    // open へ渡すレポート定義
    const reportDef = props.report as Record<string, unknown>;

    // Viewer 初期化待ちのため、少し遅延して open
    const timer = setTimeout(() => {
      try {
        // 先に接続文字列を更新
        setReportDataConnection(
          reportDef as ReportWithDataSources | null,
          props.reportData || null,
        );

        // parameters がある場合は reportParameters として渡す
        if (props.parameters && typeof props.parameters === 'object') {
          const reportSettings = {
            reportParameters: props.parameters as Record<string, unknown>,
          };
          // open(レポート定義, 設定)
          viewerRef.current?.open(
            reportDef as unknown as Parameters<typeof viewerRef.current.open>[0],
            reportSettings as unknown as Parameters<typeof viewerRef.current.open>[1],
          );
        } else {
          // parameters がない場合はレポート定義のみ
          viewerRef.current?.open(reportDef as unknown as Parameters<typeof viewerRef.current.open>[0]);
        }
      } catch (e) {
        console.error('[ReportViewer] Report open failed:', e);
      }
    }, 10);

    // タイマーのクリーンアップ
    return () => clearTimeout(timer);
  }, [props.report, props.reportData, props.parameters, setReportDataConnection]);

  const { ...rest } = props;
  return (
    <Viewer
      {...rest}
      ref={viewerRef}
      language={props.language || 'ja'}
      zoom="FitToWidth"
    />
  );
};

export default ViewerWrapper;
