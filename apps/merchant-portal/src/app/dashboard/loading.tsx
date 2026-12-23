import { PageName } from "@/components/PageName";
import { PageHeader } from "@/components/ui/PageHeader";

/**
 * What a dashboard page shows while its server render runs. Every page reads the
 * database per request, so a click on a slow connection used to leave the old page on
 * screen with no sign anything was happening.
 */
export default function Loading() {
  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8" role="status" aria-label="Loading">
      {/* The green top and the page's name are there at once, so the page does not flash when it arrives. */}
      <PageHeader title={<PageName />} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-36 rounded-panel bg-canvas shadow-card p-5">
            <div className="h-3 w-20 rounded bg-sunken animate-pulse" />
            <div className="h-7 w-16 rounded bg-sunken animate-pulse mt-5" />
          </div>
        ))}
      </div>
      <div className="mt-8 rounded-panel bg-canvas shadow-card divide-y divide-line">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-4 p-4">
            <div className="h-9 w-9 rounded-full bg-sunken animate-pulse" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-1/3 rounded bg-sunken animate-pulse" />
              <div className="h-3 w-1/4 rounded bg-sunken animate-pulse" />
            </div>
            <div className="h-6 w-16 rounded-md bg-sunken animate-pulse" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
