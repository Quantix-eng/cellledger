// Full-screen hero shared by the home page and the cell line check, so the search bar sits at
// exactly the same place on both: rows [1fr, bar, 1fr] put the bar at the vertical centre whatever
// the heading above or the links below. `scroll-mt-16` = header height, so /#check lands at the top.
export function HeroSearch({
  id,
  heading,
  bar,
  below,
  background,
  overlay,
}: {
  id?: string;
  heading: React.ReactNode;
  bar: React.ReactNode;
  below?: React.ReactNode;
  background?: React.ReactNode;
  /** Absolutely positioned extras (e.g. the scroll hint), kept out of the layout. */
  overlay?: React.ReactNode;
}) {
  return (
    <section id={id} className="relative flex min-h-[calc(100svh-4rem)] scroll-mt-16 flex-col overflow-hidden">
      {background}
      <div className="relative mx-auto grid w-full max-w-6xl flex-1 grid-rows-[1fr_auto_1fr] justify-items-center px-5 text-center">
        <div className="self-end pt-12 pb-9">{heading}</div>
        <div className="w-full max-w-2xl">{bar}</div>
        <div className="w-full self-start pb-20">{below}</div>
      </div>
      {overlay}
    </section>
  );
}
