import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Not found</h1>
      <p className="mt-3 text-ink-2">This page or report does not exist. Reports exist only for preprints in the last scan.</p>
      <Link href="/" className="link mt-6 inline-block text-sm">Back to the start</Link>
    </div>
  );
}
