/** The page's shape while it opens: its name, five questions with the fold under them, and the box at the foot. */
export default function Loading() {
  return (
    <div role="status" className="mx-auto flex min-h-[calc(100dvh-88px)] w-full max-w-[720px] flex-col p-[16px]">
      <span className="sr-only">Opening Ask</span>
      <div aria-hidden className="flex-1 space-y-[12px] motion-safe:animate-pulse">
        <div className="h-[46px] w-1/2 rounded-control bg-well" />
        <div className="h-[352px] rounded-panel bg-well" />
      </div>
      <div aria-hidden className="mb-[72px] h-[60px] rounded-panel bg-well motion-safe:animate-pulse" />
    </div>
  );
}
