import { beforeEach, describe, expect, it, vi } from "vitest";
import { envConfig } from "@/app/config/env";

const faroInstance = vi.hoisted(() => ({
  pause: vi.fn(),
  unpause: vi.fn(),
  api: {
    pushEvent: vi.fn(),
    setView: vi.fn(),
  },
}));

const sdk = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  initializeFaro: vi.fn((_config?: any) => faroInstance),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getWebInstrumentations: vi.fn((_opts?: any) => [{ name: "mock-web-instrumentation" }]),
}));

vi.mock("@grafana/faro-web-sdk", () => sdk);
vi.mock("@/app/config/env", () => ({
  envConfig: {
    env: {
      VITE_APP_ENV: "test",
      VITE_FARO_URL:
        "https://faro-collector-prod-sa-east-1.grafana.net/collect/test-app-key",
      VITE_FARO_APP_NAME: "nutrigon-web",
    },
  },
}));

import {
  acceptAnalytics,
  captureAnalyticsEvent,
  getAnalyticsConsent,
  isPublicAnalyticsHostname,
  rejectAnalytics,
  sanitizeAnalyticsUrl,
  stopAnalyticsSession,
  trackPageView,
} from "./faro";

describe("privacy-first Grafana Faro analytics", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
  });

  it("does not initialize or capture without consent", () => {
    expect(getAnalyticsConsent()).toBeNull();
    trackPageView("/catalogo/centro?search=private");
    captureAnalyticsEvent("product_viewed", { product_id: "p-1" });
    captureAnalyticsEvent("catalog_search_completed", { results_count: 0 });
    expect(sdk.initializeFaro).not.toHaveBeenCalled();
    expect(faroInstance.api.pushEvent).not.toHaveBeenCalled();
    expect(faroInstance.api.setView).not.toHaveBeenCalled();
  });

  it("removes query strings and fragments from URLs", () => {
    expect(
      sanitizeAnalyticsUrl("https://example.com/catalogo/centro?name=Ana#secret")
    ).toBe("https://example.com/catalogo/centro");
  });

  it("excludes local, admin, and IP-literal hosts from production analytics", () => {
    expect(isPublicAnalyticsHostname("localhost")).toBe(false);
    expect(isPublicAnalyticsHostname("catalog.localhost")).toBe(false);
    expect(isPublicAnalyticsHostname("admin.nutrigon.ar")).toBe(false);
    expect(isPublicAnalyticsHostname("nutrigon.pages.dev")).toBe(false);
    expect(isPublicAnalyticsHostname("169.254.4.7")).toBe(false);
    expect(isPublicAnalyticsHostname("192.168.1.3")).toBe(false);
    expect(isPublicAnalyticsHostname("[fd00::1]")).toBe(false);
    expect(isPublicAnalyticsHostname("[fe80::1]")).toBe(false);
    expect(isPublicAnalyticsHostname("www.nutrigon.ar")).toBe(true);
    expect(isPublicAnalyticsHostname("nutrigon.ar")).toBe(true);
  });

  it("persists rejection without initializing analytics", () => {
    rejectAnalytics();
    expect(getAnalyticsConsent()).toBe("rejected");
    expect(sdk.initializeFaro).not.toHaveBeenCalled();
  });

  it("remains inactive when Faro collector URL is missing", () => {
    const previousUrl = envConfig.env.VITE_FARO_URL;
    envConfig.env.VITE_FARO_URL = undefined;
    acceptAnalytics();
    trackPageView("/catalogo/centro");
    expect(sdk.initializeFaro).not.toHaveBeenCalled();
    expect(faroInstance.api.pushEvent).not.toHaveBeenCalled();
    envConfig.env.VITE_FARO_URL = previousUrl;
  });

  it("initializes with privacy controls, filters payloads in beforeSend, deduplicates routes, and respects pause/unpause", async () => {
    acceptAnalytics();

    expect(sdk.getWebInstrumentations).toHaveBeenCalledWith({
      captureConsole: false,
      enableContentSecurityPolicyInstrumentation: false,
    });

    const config = sdk.initializeFaro.mock.calls[0]?.[0];
    expect(config).toBeDefined();
    if (!config) throw new Error("Expected Faro config");
    expect(config).toMatchObject({
      url: "https://faro-collector-prod-sa-east-1.grafana.net/collect/test-app-key",
      paused: false,
      app: {
        name: "nutrigon-web",
        environment: "test",
      },
      sessionTracking: {
        persistent: false,
        samplingRate: 1,
      },
    });

    // beforeSend drops logs
    expect(
      config.beforeSend({
        type: "log",
        payload: { message: "secret" },
        meta: { page: { url: "https://www.nutrigon.ar/catalogo?q=secret" } },
      })
    ).toBeNull();

    // beforeSend allows measurements (Web Vitals) and exceptions while scrubbing URL & user
    const webVital = config.beforeSend({
      type: "measurement",
      payload: { type: "web-vitals", values: { lcp: 1200 } },
      meta: {
        user: { id: "u-1" },
        page: { url: "https://www.nutrigon.ar/catalogo?name=Ana#hash" },
      },
    });
    expect(webVital).not.toBeNull();
    expect(webVital.meta.user).toBeUndefined();
    expect(webVital.meta.page.url).toBe("https://www.nutrigon.ar/catalogo");

    const jsError = config.beforeSend({
      type: "exception",
      payload: { type: "TypeError", value: "boom" },
      meta: {
        user: { email: "ana@example.com" },
        page: { url: "https://www.nutrigon.ar/catalogo?token=123" },
      },
    });
    expect(jsError).not.toBeNull();
    expect(jsError.meta.user).toBeUndefined();
    expect(jsError.meta.page.url).toBe("https://www.nutrigon.ar/catalogo");

    // beforeSend filters event allowlist & properties
    expect(
      config.beforeSend({
        type: "event",
        payload: { name: "unexpected_click", attributes: {} },
        meta: { page: { url: "https://www.nutrigon.ar/" } },
      })
    ).toBeNull();

    const productViewed = config.beforeSend({
      type: "event",
      payload: {
        name: "product_viewed",
        attributes: {
          product_id: "p-1",
          product_name: "Almendras nonpareil",
          customerName: "Ana",
        },
      },
      meta: { page: { url: "https://www.nutrigon.ar/catalogo/centro?name=Ana" } },
    });
    expect(productViewed.payload.attributes).toEqual({
      product_id: "p-1",
      product_name: "Almendras nonpareil",
    });
    expect(productViewed.meta.page.url).toBe(
      "https://www.nutrigon.ar/catalogo/centro"
    );

    const searchEvent = config.beforeSend({
      type: "event",
      payload: {
        name: "catalog_search_completed",
        attributes: {
          results_count: "0",
          search: "private@example.test",
          query: "private",
          product_id: "private",
          product_name: "private",
          quantity: "1",
        },
      },
      meta: { page: { url: "https://www.nutrigon.ar/catalogo/centro?q=private" } },
    });
    expect(searchEvent).not.toBeNull();
    expect(searchEvent.payload.attributes).toEqual({ results_count: "0" });

    for (const invalid of ["-1", "0.5", "NaN", "Infinity", undefined, "abc"]) {
      expect(
        config.beforeSend({
          type: "event",
          payload: {
            name: "catalog_search_completed",
            attributes: invalid === undefined ? {} : { results_count: invalid },
          },
          meta: { page: { url: "https://www.nutrigon.ar/catalogo/centro" } },
        })
      ).toBeNull();
    }

    expect(
      config.beforeSend({
        type: "event",
        payload: {
          name: "product_viewed",
          attributes: { product_name: { customerName: "Ana" } },
        },
        meta: { page: { url: "https://www.nutrigon.ar/catalogo" } },
      }).payload.attributes
    ).not.toHaveProperty("product_name");

    expect(
      config.beforeSend({
        type: "event",
        payload: {
          name: "add_to_cart",
          attributes: {
            product_id: "p-1",
            product_name: "Almendras nonpareil",
            quantity: "2",
          },
        },
        meta: { page: { url: "https://www.nutrigon.ar/catalogo" } },
      }).payload.attributes
    ).toEqual({
      product_id: "p-1",
      product_name: "Almendras nonpareil",
      quantity: "2",
    });

    for (const eventName of [
      "page_view",
      "checkout_started",
      "whatsapp_checkout_clicked",
    ]) {
      const attrs = {
        product_id: "p-1",
        product_category: "c-1",
        quantity: "2",
        cart_items_count: "1",
      };
      expect(
        config.beforeSend({
          type: "event",
          payload: {
            name: eventName,
            attributes: {
              ...attrs,
              product_name: "Almendras nonpareil",
              customerName: "Ana",
            },
          },
          meta: { page: { url: "https://www.nutrigon.ar/catalogo" } },
        }).payload.attributes
      ).toEqual(
        config.beforeSend({
          type: "event",
          payload: { name: eventName, attributes: attrs },
          meta: { page: { url: "https://www.nutrigon.ar/catalogo" } },
        }).payload.attributes
      );
    }

    // Route tracking & StrictMode re-entry deduplication
    trackPageView("/catalogo/centro?search=first");
    trackPageView("/catalogo/centro?search=second");
    stopAnalyticsSession();
    trackPageView("/catalogo/centro");
    expect(faroInstance.api.setView).toHaveBeenCalledTimes(1);
    expect(faroInstance.api.setView).toHaveBeenCalledWith({
      name: "/catalogo/centro",
    });
    expect(faroInstance.api.pushEvent).toHaveBeenCalledTimes(1);
    expect(faroInstance.api.pushEvent).toHaveBeenCalledWith(
      "page_view",
      { path: "/catalogo/centro" },
      "storefront",
      { skipDedupe: true }
    );

    trackPageView("/catalogo/sur");
    expect(faroInstance.api.setView).toHaveBeenCalledTimes(2);
    expect(faroInstance.api.pushEvent).toHaveBeenCalledTimes(2);

    stopAnalyticsSession();
    await new Promise((resolve) => setTimeout(resolve, 0));
    trackPageView("/catalogo/sur");
    expect(faroInstance.api.pushEvent).toHaveBeenCalledTimes(3);

    // Consecutive cart additions pass skipDedupe: true and stringified numbers
    faroInstance.api.pushEvent.mockClear();
    captureAnalyticsEvent("add_to_cart", {
      product_id: "p-1",
      product_name: "Almendras",
      quantity: 1,
    });
    captureAnalyticsEvent("add_to_cart", {
      product_id: "p-1",
      product_name: "Almendras",
      quantity: 1,
    });
    expect(faroInstance.api.pushEvent).toHaveBeenCalledTimes(2);
    expect(faroInstance.api.pushEvent).toHaveBeenCalledWith(
      "add_to_cart",
      {
        product_id: "p-1",
        product_name: "Almendras",
        quantity: "1",
      },
      "storefront",
      { skipDedupe: true }
    );

    // Non-public paths (/admin) block capture & beforeSend
    window.history.replaceState({}, "", "/admin");
    faroInstance.api.pushEvent.mockClear();
    captureAnalyticsEvent("catalog_search_completed", { results_count: 0 });
    expect(faroInstance.api.pushEvent).not.toHaveBeenCalled();
    expect(
      config.beforeSend({
        type: "event",
        payload: {
          name: "catalog_search_completed",
          attributes: { results_count: "0" },
        },
        meta: { page: { url: "https://www.nutrigon.ar/admin" } },
      })
    ).toBeNull();

    // Revocation pauses Faro and stops capture; re-accept unpauses
    window.history.replaceState({}, "", "/");
    rejectAnalytics();
    expect(faroInstance.pause).toHaveBeenCalledOnce();
    faroInstance.api.pushEvent.mockClear();
    captureAnalyticsEvent("catalog_search_completed", { results_count: 0 });
    expect(faroInstance.api.pushEvent).not.toHaveBeenCalled();

    acceptAnalytics();
    expect(faroInstance.unpause).toHaveBeenCalledOnce();

    // New Phase 2 business attributes & cart_checkout_blocked event allowlist
    const blockedEvent = config.beforeSend({
      type: "event",
      payload: {
        name: "cart_checkout_blocked",
        attributes: {
          cart_items_count: "2",
          block_reason: "out_of_stock",
          customerName: "Ana",
        },
      },
      meta: { page: { url: "https://www.nutrigon.ar/catalogo/centro" } },
    });
    expect(blockedEvent).not.toBeNull();
    expect(blockedEvent.payload.attributes).toEqual({
      cart_items_count: "2",
      block_reason: "out_of_stock",
    });

    const whatsappEvent = config.beforeSend({
      type: "event",
      payload: {
        name: "whatsapp_checkout_clicked",
        attributes: {
          cart_items_count: "3",
          estimated_total: "12500",
          fulfillment: "delivery",
          notes: "Timbre 2B",
        },
      },
      meta: { page: { url: "https://www.nutrigon.ar/catalogo/centro" } },
    });
    expect(whatsappEvent.payload.attributes).toEqual({
      cart_items_count: "3",
      estimated_total: "12500",
      fulfillment: "delivery",
    });
  });
});
