import Converter from "@/components/Converter";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-5xl px-4 py-12 sm:py-16">
        <header className="mb-10 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Messy bank statement in, clean QuickBooks &amp; Xero CSV out
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-slate-600">
            Upload any bank&apos;s CSV or Excel export. We find the header, map columns like &ldquo;Txn Date&rdquo;,
            &ldquo;Posted&rdquo; and &ldquo;Paid out&rdquo;, fix dates and amounts, and give you a file that imports
            the first time.
          </p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-sm text-emerald-800">
            <span aria-hidden>🔒</span> Processed in your browser. Your statement is never uploaded.
          </p>
        </header>
        <Converter />
      </div>
    </main>
  );
}
