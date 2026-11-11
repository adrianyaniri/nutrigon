import { useEffect, useRef } from "react";
import { captureAnalyticsEvent } from "@/app/analytics/posthog";

/** Observe settled results without recording the search text in analytics. */
export function useSearchAnalytics(
  branchSlug: string | undefined,
  search: string,
  resultsCount: number | undefined
) {
  const last = useRef({ branchSlug, search: "", reported: false });
  useEffect(() => {
    const normalized = search.trim();
    if (last.current.branchSlug !== branchSlug || last.current.search !== normalized)
      last.current = { branchSlug, search: normalized, reported: false };
    if (!branchSlug || !normalized || resultsCount === undefined || last.current.reported)
      return;
    const timer = setTimeout(() => {
      last.current.reported = true;
      captureAnalyticsEvent("catalog_search_completed", { results_count: resultsCount });
    }, 500);
    return () => clearTimeout(timer);
  }, [branchSlug, search, resultsCount]);
}
