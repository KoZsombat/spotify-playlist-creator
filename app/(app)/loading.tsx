export default function Loading() {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="space-y-10">
      <span className="sr-only">Loading your library</span>
      {/* design-allow: slop/pulse loading skeleton indicates an in-flight route load */}
      <div className="animate-pulse space-y-10 motion-reduce:animate-none">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-3">
            <div className="h-3 w-20 rounded-pill bg-surface-2" />
            <div className="h-8 w-72 max-w-full rounded-control bg-surface-2" />
            <div className="h-4 w-96 max-w-full rounded-control bg-surface-2" />
          </div>
          <div className="h-11 w-36 shrink-0 rounded-pill bg-surface-2" />
        </div>

        <div className="grid gap-px overflow-hidden rounded-panel bg-surface-2 sm:grid-cols-3">
          {[0, 1, 2].map((cell) => (
            <div key={cell} className="bg-surface p-4 sm:p-5">
              <div className="h-6 w-16 rounded-control bg-surface-2" />
              <div className="mt-2 h-3 w-32 rounded-pill bg-surface-2" />
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="space-y-2">
            <div className="h-5 w-40 rounded-control bg-surface-2" />
            <div className="h-3 w-56 rounded-pill bg-surface-2" />
          </div>
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center gap-3 rounded-control bg-surface p-3">
                <div className="size-12 shrink-0 rounded-control bg-surface-2" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-1/2 rounded-control bg-surface-2" />
                  <div className="h-3 w-1/3 rounded-pill bg-surface-2" />
                </div>
                <div className="h-6 w-16 shrink-0 rounded-pill bg-surface-2" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
