// Placeholder for a page that is planned but not built. Says so plainly.
export function Planned({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <h1 className="font-serif text-3xl tracking-tight">{title}</h1>
      <div className="mt-4 text-ink-2">{children}</div>
      <p className="mt-8 inline-block rounded-md border border-dashed border-rule-strong px-3 py-1.5 text-sm text-muted">
        Not built yet
      </p>
    </div>
  );
}
