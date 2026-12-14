# Fase 1 — Estado manual "Sin stock" por sucursal
Objetivo: que un producto publicado pueda marcarse "Sin stock" en su sucursal y el catálogo público lo muestre con cartel en vez de ocultarlo.
Rama: `feat/out-of-stock` (desde `main`; el trabajo de Faro sin commitear queda fuera de estos commits). Delivery: ask-on-risk. Runners: `pnpm --filter @nutrigon/api test`, `pnpm --filter @nutrigon/web test`, gate `pnpm turbo run lint typecheck test`.

## Specs
- S1 — Estados: "Solo dos: 'Con stock' / 'Sin stock' (toggle simple para el encargado)". Se modela como `branch_products.is_out_of_stock boolean NOT NULL DEFAULT false` (migración aditiva; filas existentes quedan "Con stock").
- S2 — Catálogo público: "Se muestra con cartel 'Sin stock', al final de la lista, y NO se puede agregar al carrito". Solo aplica a productos publicados (`isAvailable = true`); los pausados siguen ocultos.
- S3 — Panel "Productos de mi sucursal": el administrador de sucursal alterna "Con stock" / "Sin stock" en productos de su sucursal. El administrador general sigue en solo lectura. Asunción: el toggle solo se habilita para productos con precio configurado.
- S4 — Compatibilidad: `PUT /branches/:branchId/products/:productId` sin `isOutOfStock` conserva el valor guardado (igual que `isFeatured`). Guardar precio, pausar/activar o destacar no deben resetear el estado de stock.
- Fuera de alcance (Fase 2): cantidades, `branch_inventory`, `inventory_movements`, combos, y productos ya agregados al carrito antes de quedar sin stock.

## Tasks
- T1 [S1,S2,S4] API: migración, schema Drizzle, contratos Zod, repositorio (orden al final), service. Route: inline. Risk: item 1 (migración). Status: done (`32/32` suites, `194` tests + `branch-products.repository.spec.ts` 3/3).
- T2 [S3,S4] Web admin: toggle "Sin stock" en `branch-product-row` y página admin. Route: inline. Status: done (`branch-product-row.test.tsx` + `admin-products-page.test.tsx` 20/20).
- T3 [S2] Web catálogo: cartel "Sin stock" y bloqueo de "Agregar" en card y modal. Route: inline. Status: done (`product-card.test.tsx` + `product-modal.test.tsx` 21/21).
- T4 [S1-S3] Docs: contexto MVP. Route: inline. Status: done (`pnpm turbo run lint typecheck test`: 8/8 tasks).

## Log
- L1 (2026-12-14) Pedido original: "Que paso con los productos que no hay stock? Podemos de alguna formar indicar que no hay con algun cartel, para que los clientes puedan visualizarlos?" → luego "vamos con la fase 1 primero".
- L2 (2026-12-14) Decisiones del usuario: "(Recommended) Solo dos: 'Con stock' / 'Sin stock' (toggle simple para el encargado)"; "(Recommended) Se muestra con cartel 'Sin stock', al final de la lista, y NO se puede agregar al carrito"; "desde la rama main directamente".
- L3 Evidencia previa: `findPublished` y `findPublishedCategories` filtran `isAvailable = true`, por eso un producto pausado por falta de stock desaparece del catálogo. Engram no disponible en esta sesión: mirror `odd/out-of-stock-badge/tasks` pendiente.
- L4 (2026-12-14) Verificación final: `pnpm.cmd turbo run lint typecheck test` (8/8 tasks OK; `@nutrigon/web:test` 39/39 files, 233 tests; `@nutrigon/api:test` 32/32 files, 194+1 repo test). Pendiente: ejecutar `pnpm --filter @nutrigon/api db:migrate` en producción/entorno con Postgres activo.
