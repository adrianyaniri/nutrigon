# Storefront search and cart analytics
Add public product names to cart analytics and count searches without recording their text.
Branch: `feat/storefront-search-analytics`; delivery: ask-on-risk, forecast ~350 authored lines; runner: Vitest and `pnpm turbo run lint typecheck test`.

## Specs
- S1: User: "ok implementa la recomendacion" accepts "productos más agregados con nombre y búsquedas sin resultados". Add the actual public product name to every storefront add-to-cart path, retaining existing IDs, quantities, portions and cart behavior. Verify direct adds, modal adds and drawer increments.
- S2: User: "si empeza si tesxto" accepts the immediately preceding recommendation "sin texto". Count settled searches and those returning no results without sending query text, hashes or personal data. Preserve consent, private-route exclusion and URL sanitization; ignore loading/errors and duplicate refetches. Verify deterministic RED/GREEN tests through the public UI and transport boundary.
- S3: Make the accepted metrics usable on PostHog project `683273`, dashboard `2250417`, without changing existing charts. Production validation requires the new frontend to be deployed and real events to arrive; do not fabricate ingestion or sales evidence. Publishing/deployment requires separate authorization.

## Tasks
- T1 | S1 | inline (one shared cart/analytics behavior; no writer trigger) | verified locally | Risk: item 2 (analytics allowlist), item 3 (shared cart helper) | commit: `b1c92cc`
- T2 | S2 | inline (shares analytics boundary and catalog page with T1; not independent) | verified locally | Risk: item 2 (search privacy), item 4 (settled asynchronous results) | commit: pending
- T3 | S3 | inline (PostHog configuration after schema availability) | pending deployment/ingestion | commit: N/A

## Log
- L1: User original implementation request: "ok implementa la recomendacion".
- L2: Privacy clarification: "si empeza si tesxto". Interpreted against the offered recommendation as starting without search text; confirmed in the assistant progress update.
- L3: Baseline `d4f371147b64662b889e56a28d0fd1f55d41ca4e`. Preserve and exclude the pre-existing untracked `opencode.json`. No push or deployment authorized for this feature.
- L4: Existing cart additions are centrally captured by CartProvider; direct cards, product modal and drawer increments have the public product name. Add a trailing optional argument to preserve positional callers. Search state is URL-driven and API-paginated; use the successful first-page total, not visible client-filtered results. Search analytics must not change existing requests or UI behavior.
- L5: Explore delegate mapped the callers; parent spot-checked interfaces, capture tests and drawer increment behavior. Both tasks stay inline because they share edit surfaces. One independent verifier will check privacy and async correctness after functional checks.
- L6: Engram mirror maintained at `odd/storefront-search-analytics/tasks` (observation 682). Native review was unavailable earlier in this session; reassess normalized work-unit candidates without changing the user's review mode.
- L7: T1 RED: four assertions failed because cart names were absent (transport, direct card, weight modal, drawer increment). GREEN: four focused files, 35/35 tests passed. Existing no-name caller still emits ID and quantity. No cart reducer or stored format changed; shared helper has one optional trailing parameter.
- L8: T1 native assessment refused runtime eligibility (`unassessable`); risk remains high, no receipt or review-mode change. T2 RED: missing event/filter caused three failures; GREEN: 25/25 focused tests passed before additional consent/private-route assertions. New event `catalog_search_completed` carries only `results_count` plus sanitized standard metadata. The React hook debounces settled successful query totals by 500 ms and deduplicates refetches, without changing requests or collecting terms.
- L9 (2026-11-11): Global worker passed all 8 tasks (5 cached). Independent verifier reproduced a full-suite timeout in the new real-time UI test; one correction batch replaced real waits with fake-clock advancement and added the deterministic debounce/cleanup probe as a regression test. Targeted recheck: 4/4 tests passed; global recheck: 8/8 tasks, 3 cached, web 233 + 6 worker tests, API 192 tests. All web tasks uncached; only the three known unrelated lint warnings remained. Independent S1/S2 privacy, compatibility, state-hash and async probes passed against baseline. Parent reran the affected tests in scratch (4/4 passed) and removed verifier scratch.
- L10: No source deployment or push performed. T3 requires production ingestion before queries can be validated against actual new schema; do not mark dashboard completion or fabricate results. Existing PostHog charts remain unchanged. Authored implementation remains below the ~400-line delivery heuristic.
