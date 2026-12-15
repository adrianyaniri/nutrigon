import {
  getWebInstrumentations,
  initializeFaro,
  type EventAttributes,
  type EventEvent,
  type Faro,
  type TransportItem,
} from "@grafana/faro-web-sdk";
import { envConfig } from "@/app/config/env";

const CONSENT_KEY = "nutrigon:analytics-consent";
const EVENT_DOMAIN = "storefront";

type Consent = "accepted" | "rejected";
type AnalyticsEvent =
  | "product_viewed"
  | "add_to_cart"
  | "checkout_started"
  | "whatsapp_checkout_clicked"
  | "catalog_search_completed"
  | "cart_checkout_blocked";

type EventProperties = {
  product_id?: string;
  product_name?: string;
  product_category?: string;
  category_name?: string;
  portion?: string;
  quantity?: number;
  cart_items_count?: number;
  results_count?: number;
  is_on_sale?: boolean;
  is_out_of_stock?: boolean;
  estimated_total?: number;
  fulfillment?: "pickup" | "delivery";
  block_reason?: "out_of_stock" | "unavailable" | "invalid_portion" | "mixed";
};

const ALLOWED_EVENTS = new Set([
  "page_view",
  "view_changed",
  "session_start",
  "product_viewed",
  "add_to_cart",
  "checkout_started",
  "whatsapp_checkout_clicked",
  "catalog_search_completed",
  "cart_checkout_blocked",
]);

let faroInstance: Faro | null = null;
let lastPagePath: string | null = null;
let lastApiPagePath: string | null = null;
let sessionActive = false;
let pendingPageReset: ReturnType<typeof setTimeout> | null = null;
let transientConsent: Consent | null = null;

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/catalogo" ||
    pathname.startsWith("/catalogo/")
  );
}

export function isPublicAnalyticsHostname(hostname: string): boolean {
  return hostname === "www.nutrigon.ar" || hostname === "nutrigon.ar";
}

function canUseAnalytics(): boolean {
  const { VITE_FARO_URL, VITE_APP_ENV, VITE_FARO_ALLOW_LOCAL } = envConfig.env;
  if (!VITE_FARO_URL) return false;
  if (import.meta.env.MODE === "test") return true;
  if (
    VITE_FARO_ALLOW_LOCAL &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1")
  ) {
    return true;
  }
  return (
    import.meta.env.PROD &&
    VITE_APP_ENV === "production" &&
    isPublicAnalyticsHostname(window.location.hostname)
  );
}

export function isAnalyticsAvailable(): boolean {
  return canUseAnalytics();
}

export function getAnalyticsConsent(): Consent | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === "accepted" || value === "rejected" ? value : null;
  } catch {
    return transientConsent;
  }
}

function saveConsent(value: Consent): void {
  transientConsent = value;
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // If storage is unavailable, consent applies only to this page load.
  }
}

export function sanitizeAnalyticsUrl(value: string): string {
  try {
    const url = new URL(value, window.location.origin);
    return `${url.origin}${url.pathname}`;
  } catch {
    return window.location.origin;
  }
}

function sanitizeEventAttributes(
  eventName: string,
  rawAttributes: Record<string, unknown> | undefined
): EventAttributes | null {
  const attrs = rawAttributes ?? {};

  if (eventName === "catalog_search_completed") {
    const rawCount = attrs.results_count;
    const parsedCount =
      typeof rawCount === "number"
        ? rawCount
        : typeof rawCount === "string" && rawCount.trim() !== ""
          ? Number(rawCount)
          : NaN;
    if (!Number.isSafeInteger(parsedCount) || parsedCount < 0) {
      return null;
    }
    return { results_count: String(parsedCount) };
  }

  const sanitized: EventAttributes = {};

  if (typeof attrs.path === "string" && eventName === "page_view") {
    sanitized.path = attrs.path.split(/[?#]/, 1)[0] ?? attrs.path;
  }
  if (typeof attrs.product_id === "string") {
    sanitized.product_id = attrs.product_id;
  }
  if (
    (eventName === "product_viewed" || eventName === "add_to_cart") &&
    typeof attrs.product_name === "string"
  ) {
    sanitized.product_name = attrs.product_name;
  }
  if (typeof attrs.product_category === "string") {
    sanitized.product_category = attrs.product_category;
  }
  if (
    (eventName === "product_viewed" || eventName === "add_to_cart") &&
    typeof attrs.category_name === "string"
  ) {
    sanitized.category_name = attrs.category_name;
  }
  if (eventName === "add_to_cart" && typeof attrs.portion === "string") {
    sanitized.portion = attrs.portion;
  }
  if (
    (eventName === "product_viewed" || eventName === "add_to_cart") &&
    (typeof attrs.is_on_sale === "boolean" ||
      attrs.is_on_sale === "true" ||
      attrs.is_on_sale === "false")
  ) {
    sanitized.is_on_sale = String(attrs.is_on_sale);
  }
  if (
    eventName === "product_viewed" &&
    (typeof attrs.is_out_of_stock === "boolean" ||
      attrs.is_out_of_stock === "true" ||
      attrs.is_out_of_stock === "false")
  ) {
    sanitized.is_out_of_stock = String(attrs.is_out_of_stock);
  }
  if (
    eventName === "whatsapp_checkout_clicked" &&
    (typeof attrs.estimated_total === "number" ||
      (typeof attrs.estimated_total === "string" &&
        attrs.estimated_total.trim() !== "" &&
        Number.isFinite(Number(attrs.estimated_total))))
  ) {
    sanitized.estimated_total = String(attrs.estimated_total);
  }
  if (
    eventName === "whatsapp_checkout_clicked" &&
    (attrs.fulfillment === "pickup" || attrs.fulfillment === "delivery")
  ) {
    sanitized.fulfillment = attrs.fulfillment;
  }
  if (
    eventName === "cart_checkout_blocked" &&
    (attrs.block_reason === "out_of_stock" ||
      attrs.block_reason === "unavailable" ||
      attrs.block_reason === "invalid_portion" ||
      attrs.block_reason === "mixed")
  ) {
    sanitized.block_reason = attrs.block_reason;
  }
  if (typeof attrs.quantity === "string" || typeof attrs.quantity === "number") {
    sanitized.quantity = String(attrs.quantity);
  }
  if (
    typeof attrs.cart_items_count === "string" ||
    typeof attrs.cart_items_count === "number"
  ) {
    sanitized.cart_items_count = String(attrs.cart_items_count);
  }

  return sanitized;
}

function scrubTransportItem(item: TransportItem): TransportItem | null {
  if (!isPublicPath(window.location.pathname)) return null;
  if (item.type === "log") return null;

  const meta = {
    ...item.meta,
    ...(item.meta?.page?.url
      ? {
          page: {
            ...item.meta.page,
            url: sanitizeAnalyticsUrl(item.meta.page.url),
          },
        }
      : {}),
  };
  delete meta.user;

  if (item.type === "event") {
    const eventPayload = item.payload as EventEvent;
    if (!ALLOWED_EVENTS.has(eventPayload.name)) return null;
    const attributes = sanitizeEventAttributes(
      eventPayload.name,
      eventPayload.attributes as Record<string, unknown> | undefined
    );
    if (attributes === null) return null;

    return {
      ...item,
      meta,
      payload: {
        ...eventPayload,
        attributes,
      },
    };
  }

  if (item.type === "measurement" || item.type === "exception") {
    return {
      ...item,
      meta,
    };
  }

  return null;
}

function serializeEventProperties(properties: EventProperties): EventAttributes {
  const attributes: EventAttributes = {};
  if (properties.product_id !== undefined) {
    attributes.product_id = properties.product_id;
  }
  if (properties.product_name !== undefined) {
    attributes.product_name = properties.product_name;
  }
  if (properties.product_category !== undefined) {
    attributes.product_category = properties.product_category;
  }
  if (properties.category_name !== undefined) {
    attributes.category_name = properties.category_name;
  }
  if (properties.portion !== undefined) {
    attributes.portion = properties.portion;
  }
  if (properties.quantity !== undefined) {
    attributes.quantity = String(properties.quantity);
  }
  if (properties.cart_items_count !== undefined) {
    attributes.cart_items_count = String(properties.cart_items_count);
  }
  if (properties.results_count !== undefined) {
    attributes.results_count = String(properties.results_count);
  }
  if (properties.is_on_sale !== undefined) {
    attributes.is_on_sale = String(properties.is_on_sale);
  }
  if (properties.is_out_of_stock !== undefined) {
    attributes.is_out_of_stock = String(properties.is_out_of_stock);
  }
  if (properties.estimated_total !== undefined) {
    attributes.estimated_total = String(properties.estimated_total);
  }
  if (properties.fulfillment !== undefined) {
    attributes.fulfillment = properties.fulfillment;
  }
  if (properties.block_reason !== undefined) {
    attributes.block_reason = properties.block_reason;
  }
  return attributes;
}

function initialize(): void {
  if (
    faroInstance ||
    !canUseAnalytics() ||
    !isPublicPath(window.location.pathname)
  ) {
    return;
  }

  const { VITE_FARO_URL, VITE_FARO_APP_NAME, VITE_APP_ENV } = envConfig.env;
  if (!VITE_FARO_URL) return;

  try {
    faroInstance = initializeFaro({
      url: VITE_FARO_URL,
      app: {
        name: VITE_FARO_APP_NAME || "nutrigon-web",
        environment: VITE_APP_ENV,
      },
      paused: false,
      sessionTracking: {
        persistent: false,
        samplingRate: 1,
      },
      instrumentations: [
        ...getWebInstrumentations({
          captureConsole: false,
          enableContentSecurityPolicyInstrumentation: false,
        }),
      ],
      beforeSend: scrubTransportItem,
    });
    sessionActive = true;
  } catch {
    // Analytics must never prevent catalog browsing or checkout.
  }
}

export function startAnalyticsIfConsented(): void {
  if (pendingPageReset !== null) {
    clearTimeout(pendingPageReset);
    pendingPageReset = null;
  }
  if (getAnalyticsConsent() !== "accepted") return;

  if (!faroInstance) {
    initialize();
  } else if (canUseAnalytics() && isPublicPath(window.location.pathname)) {
    try {
      if (!sessionActive) {
        faroInstance.unpause();
        sessionActive = true;
      }
    } catch {
      // Analytics is optional.
    }
  }
}

export function acceptAnalytics(): void {
  saveConsent("accepted");
  startAnalyticsIfConsented();
}

export function rejectAnalytics(): void {
  saveConsent("rejected");
  if (pendingPageReset !== null) clearTimeout(pendingPageReset);
  pendingPageReset = null;
  lastPagePath = null;
  if (faroInstance) {
    try {
      faroInstance.pause();
    } catch {
      // A failed analytics SDK must not block the privacy control.
    }
    sessionActive = false;
  }
}

export function stopAnalyticsSession(): void {
  if (faroInstance && sessionActive && !isPublicPath(window.location.pathname)) {
    try {
      faroInstance.pause();
    } catch {
      // Best-effort session cleanup.
    }
    sessionActive = false;
  }
  // StrictMode immediately remounts effects; a real route exit survives this tick.
  if (pendingPageReset !== null) clearTimeout(pendingPageReset);
  pendingPageReset = setTimeout(() => {
    lastPagePath = null;
    pendingPageReset = null;
  }, 0);
}

function extractBranchSlugFromPath(pathname: string): string | undefined {
  const match = pathname.match(/^\/catalogo\/([^/?#]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

function sendStorefrontEventToApi(payload: {
  event: "page_view" | AnalyticsEvent;
  path?: string;
  productName?: string;
  categoryName?: string;
  portion?: string;
  quantity?: number;
  cartItemsCount?: number;
  resultsCount?: number;
  isOnSale?: boolean;
  isOutOfStock?: boolean;
  estimatedTotal?: number;
  fulfillment?: "pickup" | "delivery";
  blockReason?: "out_of_stock" | "unavailable" | "invalid_portion" | "mixed";
}): void {
  if (import.meta.env.MODE === "test") return;
  const apiUrl = envConfig.env.VITE_API_URL?.replace(/\/+$/, "");
  if (!apiUrl) return;

  const isLocalhost =
    !import.meta.env.PROD &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1");
  if (!isLocalhost && getAnalyticsConsent() !== "accepted") return;

  const path = (payload.path ?? window.location.pathname).split(/[?#]/, 1)[0];
  if (!path || !isPublicPath(path)) return;

  const branchSlug = extractBranchSlugFromPath(path);
  try {
    void fetch(`${apiUrl}/api/v1/analytics/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        event: payload.event,
        ...(branchSlug ? { branchSlug } : {}),
        path,
        ...(payload.productName ? { productName: payload.productName } : {}),
        ...(payload.categoryName ? { categoryName: payload.categoryName } : {}),
        ...(payload.portion ? { portion: payload.portion } : {}),
        ...(payload.quantity !== undefined ? { quantity: payload.quantity } : {}),
        ...(payload.cartItemsCount !== undefined
          ? { cartItemsCount: payload.cartItemsCount }
          : {}),
        ...(payload.resultsCount !== undefined
          ? { resultsCount: payload.resultsCount }
          : {}),
        ...(payload.isOnSale !== undefined ? { isOnSale: payload.isOnSale } : {}),
        ...(payload.isOutOfStock !== undefined
          ? { isOutOfStock: payload.isOutOfStock }
          : {}),
        ...(payload.estimatedTotal !== undefined
          ? { estimatedTotal: payload.estimatedTotal }
          : {}),
        ...(payload.fulfillment ? { fulfillment: payload.fulfillment } : {}),
        ...(payload.blockReason ? { blockReason: payload.blockReason } : {}),
      }),
    });
  } catch {
    // Analytics must never interrupt storefront usage.
  }
}

export function trackPageView(pathname: string): void {
  startAnalyticsIfConsented();
  const path = pathname.split(/[?#]/, 1)[0] ?? pathname;
  if (!isPublicPath(path)) {
    return;
  }
  if (lastApiPagePath !== path) {
    lastApiPagePath = path;
    sendStorefrontEventToApi({ event: "page_view", path });
  }

  if (!faroInstance || !sessionActive || lastPagePath === path) {
    return;
  }
  lastPagePath = path;
  try {
    faroInstance.api.setView({ name: path });
    faroInstance.api.pushEvent("page_view", { path }, EVENT_DOMAIN, {
      skipDedupe: true,
    });
  } catch {
    // A failed analytics SDK must not affect navigation.
  }
}

export function captureAnalyticsEvent(
  event: AnalyticsEvent,
  properties: EventProperties
): void {
  if (!isPublicPath(window.location.pathname)) {
    return;
  }
  sendStorefrontEventToApi({
    event,
    productName: properties.product_name,
    categoryName: properties.category_name,
    portion: properties.portion,
    quantity: properties.quantity,
    cartItemsCount: properties.cart_items_count,
    resultsCount: properties.results_count,
    isOnSale: properties.is_on_sale,
    isOutOfStock: properties.is_out_of_stock,
    estimatedTotal: properties.estimated_total,
    fulfillment: properties.fulfillment,
    blockReason: properties.block_reason,
  });

  if (
    !faroInstance ||
    !sessionActive ||
    getAnalyticsConsent() !== "accepted"
  ) {
    return;
  }
  try {
    faroInstance.api.pushEvent(
      event,
      serializeEventProperties(properties),
      EVENT_DOMAIN,
      { skipDedupe: true }
    );
  } catch {
    // A failed analytics SDK must not affect cart or checkout actions.
  }
}
