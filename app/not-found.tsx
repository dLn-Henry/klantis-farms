import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-[60vh] flex items-center justify-center p-6 text-center">
      <div>
        <h1 className="text-xl font-extrabold mb-2">We couldn&apos;t find that page</h1>
        <p className="text-sm text-ink-soft mb-5">Looks like this path doesn&apos;t lead anywhere on the farm.</p>
        <div className="flex gap-3 justify-center"><Link className="btn-solid" href="/shop">Visit the shop</Link><Link className="btn-outline" href="/">Home</Link></div>
      </div>
    </main>
  );
}
