import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50">
      <main className="flex flex-col items-center gap-8 text-center px-8">
        <div className="flex flex-col items-center gap-3">
          <p className="text-4xl">📋</p>
          <h1 className="text-3xl font-bold text-zinc-800">業務日報エージェント</h1>
          <p className="text-zinc-500 text-base max-w-sm">
            AI との会話で日報の登録・検索・帳票出力ができます
          </p>
        </div>
        <Link
          href="/worklog-agent"
          style={{ background: '#3f3f46', color: '#ffffff' }}
          className="rounded-full px-8 py-3 font-semibold text-base transition-colors hover:opacity-80"
        >
          エージェントを開く →
        </Link>
      </main>
    </div>
  );
}
