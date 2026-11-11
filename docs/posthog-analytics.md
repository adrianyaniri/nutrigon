# PostHog analytics for the storefront

PostHog records consented public-catalog usage and session replays. It does not record confirmed sales: the WhatsApp handoff only indicates checkout intent.

## Configure

Set these **build-time** variables for the web service in Railway, then rebuild the frontend:

| Variable | Value |
| --- | --- |
| `VITE_POSTHOG_KEY` | The public PostHog project token, not a personal or private API key. |
| `VITE_POSTHOG_HOST` | The ingestion host for the project's region, for example `https://us.i.posthog.com` or `https://eu.i.posthog.com`. |

The frontend must be a production build (`VITE_APP_ENV=production` or Vite's production-mode default). Missing PostHog variables, non-production builds, local domains, and IP-literal hosts disable collection. Use a separate PostHog test project if ingestion testing is needed.

## Verify in PostHog

1. On the deployed public catalog, open the **Privacy** control and accept analytics. Before acceptance, confirm in browser DevTools that no requests go to the PostHog host.
2. Visit `/catalogo` and a branch catalog, then change a search or category filter. In PostHog **Activity → Live events**, confirm one `$pageview` per pathname, with no query string; filter-only changes should not create another pageview.
3. Open a product, add it, open the cart, and click the WhatsApp checkout button. Confirm `product_viewed`, `add_to_cart`, `checkout_started`, and `whatsapp_checkout_clicked` respectively. The last event is **not** a sale.
4. In **Session Replay**, inspect a recording: all text and inputs should be masked, URLs should omit query strings, and network bodies and headers should be absent. Check the recording itself before relying on this configuration.
5. Reject or revoke consent with **Privacy**, reload, and confirm no events or replay are sent. Repeat with the PostHog variables omitted to confirm the catalog and WhatsApp flow still work.

## Event contract

| Event | Trigger | Properties |
| --- | --- | --- |
| `$pageview` | Initial public route and pathname changes after consent | Sanitized `$current_url` |
| `product_viewed` | Product detail modal opens from a customer action | `product_id`, `product_name` (public catalog name), `product_category` (existing category ID) |
| `add_to_cart` | Cart add action is dispatched (card, modal, or drawer increment) | `product_id`, `product_name` (public catalog name), `quantity` |
| `checkout_started` | A non-empty cart drawer opens | `cart_items_count` |
| `whatsapp_checkout_clicked` | Valid checkout opens WhatsApp | `cart_items_count` |
| `catalog_search_completed` | Nonempty catalog search with successful settled results after 500 ms | `results_count` (nonnegative integer API total for the active filters) |

No customer names, phone numbers, addresses, notes, cart message, or WhatsApp URL are event properties. Only the public product name is allowed on `product_viewed` and `add_to_cart`. Auto-captured clicks and automatic pageviews are disabled. The opt-in banner covers analytics **and** replay; admin routes are not instrumented. Replays use mask-all text and input settings, exclude body and header capture, and redact URL queries. Keep those defaults when changing the catalog.

## Product names in dashboards

After deploying the frontend, open a product with analytics consent and confirm that its `product_viewed` event includes `product_name` in Live events. Edit the dashboard's most-viewed-products Trends insight, keep the `product_viewed` event count, and replace the `product_id` breakdown with the event property `product_name`. Save the insight.

Names are captured at viewing time; historical events without `product_name` are not backfilled. Filter for events where `product_name` is set to exclude those older events. The ID remains available for distinguishing products that share a name; a name-only breakdown merges them, and renaming a product creates a separate name group.

See [PostHog breakdowns](https://posthog.com/docs/product-analytics/trends/breakdowns).

For most-added products, use the total count of `add_to_cart`, broken down by `product_name`. This counts add actions (including drawer increments), not unique carts, units sold, or completed orders. Legacy callers without a product name retain ID-only events; historical events are not backfilled.

## Searches without recording text

`catalog_search_completed` records only the result count and sanitized standard event metadata. It never includes the search text, a hash, customer data, or product properties. No search text is added to analytics storage. Existing catalog URL/query handling is unchanged; analytics URLs still strip query strings.

The event waits for a successful first-page response and 500 ms without a changed search or unsettled query. Empty searches, loading states and errors are not counted. The total reflects active category/offer filters, not just the loaded page. Refetches, pagination and sorting do not count the same search again; changing or clearing the search and returning to it counts a new search. Searches in the initial URL count once when settled. Consent and public-route restrictions remain in force.

After deployment and real ingestion, add total searches and searches with `results_count = 0` to the dashboard. Their ratio is the no-results rate; use a denominator-zero guard. This measures search attempts, not unique visitors, and deliberately cannot show which terms visitors searched. Verify in Live events that only `results_count` and sanitized standard metadata survive.

## Operational limits

- Consent is stored per browser origin; visitors may reject and later change it through **Privacy**.
- Ad blockers, browser restrictions, or PostHog outages may prevent delivery. Checkout does not wait for analytics.
- Sessions and new/recurrent visitors are PostHog's anonymous browser-level metrics, not confirmed human identities or completed orders.
- Configure any dashboards and replay retention in the PostHog UI; this integration creates none.
