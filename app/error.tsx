"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="min-h-[60vh] flex items-center justify-center p-6 text-center">
      <div>
        <h1 className="text-xl font-extrabold mb-2">Something went wrong</h1>
        <p className="text-sm text-ink-soft mb-5">Please try again. If you were paying or ordering, check My orders first.{error.digest && <span className="block mt-1">Reference {error.digest}</span>}</p>
        <div className="flex gap-3 justify-center"><button className="btn-solid" onClick={reset}>Try again</button><a className="btn-outline" href="/">Home</a></div>
      </div>
    </main>
  );
}
