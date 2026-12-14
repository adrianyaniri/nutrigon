# Grafana Cloud observability consolidation
Consolidate storefront analytics, frontend observability, and backend OpenTelemetry into Grafana Cloud, removing PostHog and duplicate Cloudflare Web Analytics tracking.
Branch: `feat/grafana-cloud-observability`; delivery: ask-on-risk, forecast ~450 authored lines; runner: Vitest and `pnpm turbo run lint typecheck test`.

## Specs
- S1: User: "En este proyecto tenemos metricas en grafana cloud, en posthog y en cloudflare. Podes verificar que esto es asi, y que no tengamos duplicidad, en caso de tener duplicidad armar una estrategia para tener la informacion en un solo l ugar" -> Verify active telemetry across Grafana Cloud, PostHog, and Cloudflare, eliminate duplicate tracking (including Cloudflare's auto-injected `beacon.min.js`), and consolidate observability into one place.
- S2: User: "Opción 1 vamos a centrar todo en grafana cuando tengamos todo centralizado vamos a crear los paneles mas improtatase" -> Replace `posthog-js` in `apps/web` with `@grafana/faro-web-sdk`, preserving strict opt-in consent, public-hostname & public-route gating (`/` and `/catalogo*` only; never `/admin`), URL query/hash stripping, Web Vitals + JS error capture, and all 6 storefront events (`page_view`, `product_viewed`, `add_to_cart`, `checkout_started`, `whatsapp_checkout_clicked`, `catalog_search_completed`).
- S3: Instrument `apps/api` with lightweight ESM-safe OpenTelemetry OTLP HTTP export (traces, metrics, logs) + `ObservabilityModule` (`HttpTelemetryMiddleware` + `TelemetryExceptionFilter`) targeting Grafana Cloud OTLP Gateway, safely no-op when `OTEL_EXPORTER_OTLP_ENDPOINT` is unset, and suppressing `2xx` healthcheck logs on `/api/v1/health`.
- S4: Clean up broken `deou6myaduvi8f` (`ngrok`) datasource in Grafana Cloud, provision `nutrigon-web` Frontend Observability app, disable Cloudflare duplicate Web Analytics beacon (or document exact toggle if MCP transport blocks execution), replace `docs/posthog-analytics.md` with `docs/grafana-observability.md`, and verify zero residual PostHog references plus passing `lint typecheck test` and `build`. Do not create dashboards yet or push/deploy without separate authorization.

## Tasks
- T1 | S1, S4 | inline (cloud provisioning & cleanup) | completed with manual follow-ups | Risk: item 5 (external environment config)
- T2 | S2 | inline (frontend migration PostHog -> Faro) | in_progress | Risk: item 2 (consent & privacy allowlist), item 3 (shared analytics boundary)
- T3 | S3 | inline (backend OpenTelemetry OTLP instrumentation) | pending | Risk: item 3 (global HTTP middleware & exception filter), item 5 (OTel dependencies)
- T4 | S1, S4 | inline (documentation, full monorepo checks & commits) | pending | Risk: none

## Log
- L1: User requests verbatim: "En este proyecto tenemos metricas en grafana cloud, en posthog y en cloudflare. Podes verificar que esto es asi, y que no tengamos duplicidad, en caso de tener duplicidad armar una estrategia para tener la informacion en un solo l ugar"; followed by "si te autorizo, vamos por el camino b, pero antes verifica todo antes de modificar codigo"; followed by "Opción 1 vamos a centrar todo en grafana cuando tengamos todo centralizado vamos a crear los paneles mas improtatase".
- L2: Baseline `c07edf2` (`feat/storefront-search-analytics`). Preserve and exclude pre-existing untracked `opencode.json` and `odd/tasks/storefront-search-analytics.md`. No push, deployment, or dashboard creation authorized in this phase.
- L3: T1 Cloud provisioning results:
  - Created Grafana Cloud Frontend Observability app `nutrigon-web` (id `1816`), collector URL `https://faro-collector-prod-sa-east-1.grafana.net/collect/1528daf3487a50436c558e5a582b3efe`, CORS origins `https://www.nutrigon.ar` and `https://nutrigon.ar`, `sessionTracking: { persistent: false, samplingRate: 1 }`.
  - Attempted `DELETE /api/datasources/uid/deou6myaduvi8f` (broken `ngrok` Loki datasource): HTTP 403 (`Permissions needed: datasources:delete`, `accessErrorId: ACE3992698477`). Requires manual delete in Grafana Cloud UI.
  - `cloudflare_cloudflare:execute` is rejected by MCP transport (`Forbidden: rejected by transport`). Disabling auto-injected Web Analytics (`token: 8abbdc7dcd64417897466e8e36441f8d`) requires manual toggle in Cloudflare Dashboard.
