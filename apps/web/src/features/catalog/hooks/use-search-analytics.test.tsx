import { StrictMode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSearchAnalytics } from "./use-search-analytics";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/app/analytics/posthog", () => ({ captureAnalyticsEvent: capture }));
afterEach(() => { cleanup(); vi.useRealTimers(); capture.mockReset(); });

it("cancels unsettled, superseded and unmounted searches without duplicate captures", () => {
  vi.useFakeTimers();
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const { rerender, unmount } = renderHook(
    ({ branch, query, count }) => useSearchAnalytics(branch, query, count),
    { initialProps: { branch: "centro", query: "initial", count: undefined as number | undefined }, wrapper: StrictMode }
  );
  advance(1000);
  expect(capture).not.toHaveBeenCalled();
  rerender({ branch: "centro", query: "initial", count: 9 });
  advance(499);
  expect(capture).not.toHaveBeenCalled();
  rerender({ branch: "centro", query: "initial", count: undefined });
  advance(1000);
  expect(capture).not.toHaveBeenCalled();
  rerender({ branch: "centro", query: "old", count: 9 });
  advance(499);
  rerender({ branch: "centro", query: "new", count: 0 });
  advance(499);
  expect(capture).not.toHaveBeenCalled();
  advance(1);
  expect(capture).toHaveBeenCalledExactlyOnceWith("catalog_search_completed", { results_count: 0 });
  rerender({ branch: "centro", query: "new", count: undefined });
  rerender({ branch: "centro", query: "new", count: 5 });
  advance(1000);
  expect(capture).toHaveBeenCalledTimes(1);
  rerender({ branch: "centro", query: " ", count: 20 });
  advance(1000);
  expect(capture).toHaveBeenCalledTimes(1);
  rerender({ branch: "centro", query: "new", count: 5 });
  advance(500);
  expect(capture).toHaveBeenCalledTimes(2);
  rerender({ branch: "sur", query: "new", count: 7 });
  advance(500);
  expect(capture).toHaveBeenLastCalledWith("catalog_search_completed", { results_count: 7 });
  rerender({ branch: "sur", query: "pending", count: 7 });
  unmount();
  advance(1000);
  expect(capture).toHaveBeenCalledTimes(3);
});
