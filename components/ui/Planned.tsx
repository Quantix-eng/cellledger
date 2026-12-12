// Placeholder for a page that is planned but not built. Says so plainly.
export function Planned({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-4 text-ink-2">{children}</div>
      <p className="mt-8 inline-block rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-[13px] font-medium text-brand-strong">
        Not built yet
      </p>
    </div>
  );
}
