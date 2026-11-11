import { StrictMode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CartProvider } from "@/features/cart";
import { catalogRepository } from "../data/catalog-repository";
import type { BranchCatalogPage } from "../types";
import { CatalogPage } from "./catalog-page";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/app/analytics/posthog", () => ({ captureAnalyticsEvent: capture }));

function renderSearchPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/catalogo/centro"]}>
          <CartProvider>
            <Routes><Route path="/catalogo/:branchSlug" element={<CatalogPage />} /></Routes>
          </CartProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>
  );
  return client;
}
const advance = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const search = (value: string) => fireEvent.change(
  screen.getByRole("searchbox", { name: "Buscar productos" }), { target: { value } }
);
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); capture.mockClear(); });

it("counts settled searches without text and ignores refetches and empty searches", async () => {
  const client = renderSearchPage();
  await advance(600);
  expect(screen.getByText("Almendras nonpareil")).toBeInTheDocument();
  expect(capture).not.toHaveBeenCalled();
  search("private");
  search("private@example.test 123456789");
  await advance();
  expect(screen.getByText("No encontramos productos")).toBeInTheDocument();
  expect(capture).not.toHaveBeenCalled();
  await advance(500);
  expect(capture).toHaveBeenCalledExactlyOnceWith(
    "catalog_search_completed", { results_count: 0 }
  );
  await act(async () => { await client.refetchQueries(); });
  await advance(600);
  expect(capture).toHaveBeenCalledTimes(1);
  search(" ");
  await advance();
  expect(screen.getByText("Almendras nonpareil")).toBeInTheDocument();
  search("private@example.test 123456789");
  await advance();
  await advance(500);
  expect(capture).toHaveBeenCalledTimes(2);
  search("quinoa");
  await advance();
  expect(screen.getByText("Quinoa real")).toBeInTheDocument();
  await advance(500);
  expect(capture).toHaveBeenLastCalledWith(
    "catalog_search_completed", { results_count: 1 }
  );
  expect(capture).toHaveBeenCalledTimes(3);
});

it("waits for successful results, uses API totals, and cancels superseded searches", async () => {
  const template = await catalogRepository.getBranchCatalogPage("centro", { page: 1, limit: 24 });
  const original = catalogRepository.getBranchCatalogPage;
  let resolveSearch!: (value: BranchCatalogPage) => void;
  const requests = vi.spyOn(catalogRepository, "getBranchCatalogPage").mockImplementation(
    (branch, request) => request.search
      ? new Promise<BranchCatalogPage>((resolve) => { resolveSearch = resolve; })
      : original(branch, request)
  );
  renderSearchPage();
  await advance();
  expect(screen.getByText("Almendras nonpareil")).toBeInTheDocument();
  search("almendras");
  await advance(600);
  expect(requests).toHaveBeenLastCalledWith("centro", expect.objectContaining({ search: "almendras" }));
  expect(capture).not.toHaveBeenCalled();
  await act(async () => resolveSearch({ ...template, products: template.products.slice(0, 1), total: 27, totalPages: 2 }));
  await advance();
  await advance(500);
  expect(capture).toHaveBeenCalledExactlyOnceWith(
    "catalog_search_completed", { results_count: 27 }
  );
  search("superseded");
  await advance();
  expect(requests).toHaveBeenLastCalledWith("centro", expect.objectContaining({ search: "superseded" }));
  search("");
  await act(async () => resolveSearch({ ...template, products: [], total: 0 }));
  await advance(600);
  expect(capture).toHaveBeenCalledTimes(1);
});

it("does not count failed catalog requests as searches with no results", async () => {
  const original = catalogRepository.getBranchCatalogPage;
  vi.spyOn(catalogRepository, "getBranchCatalogPage").mockImplementation(
    (branch, request) => request.search ? Promise.reject(new Error("Unavailable")) : original(branch, request)
  );
  renderSearchPage();
  await advance();
  expect(screen.getByText("Almendras nonpareil")).toBeInTheDocument();
  search("private failure");
  await advance(600);
  expect(capture).not.toHaveBeenCalled();
});
