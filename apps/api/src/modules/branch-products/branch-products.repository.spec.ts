import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import {
  branchCatalogCategorySchema,
  branchCatalogItemsQuerySchema,
} from '@nutrigon/contracts';
import * as schema from '../../core/database/schema/index.js';
import { BranchProductsRepository } from './branch-products.repository.js';

describe('published category counts', () => {
  it('accepts nonnegative category totals while preserving legacy categories', () => {
    const category = {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Frutos secos',
      slug: 'frutos-secos',
    };
    expect(branchCatalogCategorySchema.safeParse(category).success).toBe(true);
    expect(
      branchCatalogCategorySchema.safeParse({
        ...category,
        count: 40,
        offersCount: 2,
      }).success,
    ).toBe(true);
    expect(
      branchCatalogCategorySchema.safeParse({ ...category, count: -1 }).success,
    ).toBe(false);
  });

  it('aggregates published products per category in the requested branch without pagination', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [['category-1', 'Frutos secos', 'frutos-secos', '40', '2']],
    });
    const db = drizzle({ client: { query } as never, schema });
    const repository = new BranchProductsRepository(db);

    const result = await repository.findPublishedCategories('branch-1');

    expect(result).toEqual([
      {
        id: 'category-1',
        name: 'Frutos secos',
        slug: 'frutos-secos',
        count: 40,
        offersCount: 2,
      },
    ]);
    expect(query).toHaveBeenCalledTimes(1);
    const [statement, params] = query.mock.calls[0]!;
    expect(statement.text).toContain('group by');
    expect(statement.text).toContain('count(*)');
    expect(statement.text).toContain('"branch_products"."branch_id" = $1');
    expect(statement.text).toContain('"branch_products"."is_available" = $2');
    expect(statement.text).toContain('"products"."is_active" = $3');
    expect(statement.text).toContain('"categories"."is_active" = $4');
    expect(statement.text).not.toMatch(/\blimit\b|\boffset\b|\bilike\b/i);
    expect(params).toEqual(['branch-1', true, true, true]);
  });

  it('orders published catalog with out-of-stock products at the end', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [['0']] })
      .mockResolvedValueOnce({ rows: [] });
    const db = drizzle({ client: { query } as never, schema });
    const repository = new BranchProductsRepository(db);

    await repository.findPublished('branch-1', {});

    const [itemsStatement] = query.mock.calls[1]!;
    expect(itemsStatement.text).toContain(
      'order by "branch_products"."is_out_of_stock" asc',
    );
  });

  it('validates branchCatalogItemsQuerySchema for comma-separated and array UUIDs', () => {
    const idA = '11111111-1111-4111-8111-111111111111';
    const idB = '22222222-2222-4222-8222-222222222222';

    expect(
      branchCatalogItemsQuerySchema.parse({ ids: ` ${idA} , ${idB} , ` }),
    ).toEqual({ ids: [idA, idB] });
    expect(
      branchCatalogItemsQuerySchema.parse({ ids: [idA, `${idB}`] }),
    ).toEqual({ ids: [idA, idB] });
    expect(branchCatalogItemsQuerySchema.safeParse({ ids: '' }).success).toBe(
      false,
    );
    expect(
      branchCatalogItemsQuerySchema.safeParse({ ids: 'not-a-uuid' }).success,
    ).toBe(false);
    expect(
      branchCatalogItemsQuerySchema.safeParse({
        ids: Array.from({ length: 101 }, () => idA),
      }).success,
    ).toBe(false);
    expect(
      branchCatalogItemsQuerySchema.safeParse({ ids: idA, extra: 'nope' })
        .success,
    ).toBe(false);
  });

  it('queries published products by IDs without pagination or search filters', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const db = drizzle({ client: { query } as never, schema });
    const repository = new BranchProductsRepository(db);

    expect(await repository.findPublishedByProductIds('branch-1', [])).toEqual(
      [],
    );
    expect(query).not.toHaveBeenCalled();

    const idA = '11111111-1111-4111-8111-111111111111';
    const idB = '22222222-2222-4222-8222-222222222222';
    await repository.findPublishedByProductIds('branch-1', [idA, idB]);

    expect(query).toHaveBeenCalledTimes(1);
    const [statement, params] = query.mock.calls[0]!;
    expect(statement.text).toContain('"branch_products"."branch_id" = $1');
    expect(statement.text).toContain('"branch_products"."is_available" = $2');
    expect(statement.text).toContain('"products"."is_active" = $3');
    expect(statement.text).toContain('"categories"."is_active" = $4');
    expect(statement.text).toMatch(/"products"\."id"\s+in\s*\(/i);
    expect(statement.text).not.toMatch(/\blimit\b|\boffset\b|\bilike\b/i);
    expect(params).toEqual(['branch-1', true, true, true, idA, idB]);
  });
});
