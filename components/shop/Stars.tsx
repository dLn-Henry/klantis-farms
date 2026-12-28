export function Stars({ rating, count }: { rating: number; count?: number }) {
  const full = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <span role="img" aria-label={`${rating} out of 5 stars`} className="text-gold tracking-tight">{"★".repeat(full)}<span className="text-border">{"★".repeat(5 - full)}</span></span>
      {count !== undefined && <span className="text-ink-soft">({count})</span>}
    </span>
  );
}
