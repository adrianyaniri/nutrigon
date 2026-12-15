import { z } from "zod";
import { BranchProductStatus } from "../enums/branch-product-status.enum.js";
import { SaleUnit } from "../enums/sale-unit.enum.js";
import { branchComboCatalogItemSchema } from "./combo.schema.js";
import { productWeightFields } from "./product.schema.js";

export const branchProductSchema = z
  .object({
    id: z.string().uuid(),
    branchId: z.string().uuid(),
    productId: z.string().uuid(),
    price: z.number().nonnegative(),
    promotionalPrice: z.number().nonnegative().nullable(),
    isOnSale: z.boolean(),
    isAvailable: z.boolean(),
    isFeatured: z.boolean().default(false),
    isOutOfStock: z.boolean().default(false),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .strict();

export type BranchProduct = z.infer<typeof branchProductSchema>;

export const upsertBranchProductSchema = z
  .object({
    price: z.number().nonnegative("Price must be greater than or equal to 0"),
    promotionalPrice: z
      .number()
      .nonnegative("Promotional price must be non-negative")
      .nullable()
      .optional(),
    isOnSale: z.boolean().default(false).optional(),
    isAvailable: z.boolean().default(false),
    isFeatured: z.boolean().default(false).optional(),
    isOutOfStock: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => {
      if (data.isAvailable && data.price <= 0) {
        return false;
      }
      return true;
    },
    {
      message: "Active products must have a valid price greater than 0",
      path: ["price"],
    }
  )
  .refine(
    (data) => {
      if (
        data.isOnSale &&
        (!data.promotionalPrice || data.promotionalPrice >= data.price)
      ) {
        return false;
      }
      return true;
    },
    {
      message: "Promotional price must be less than regular price when on sale",
      path: ["promotionalPrice"],
    }
  );

export type UpsertBranchProductDto = z.infer<typeof upsertBranchProductSchema>;

export const branchWeightOfferSchema = z
  .object({
    weightGrams: z.number().int().positive(),
    promotionalPrice: z.number().positive(),
  })
  .strict();

export type BranchWeightOffer = z.infer<typeof branchWeightOfferSchema>;

export const updateBranchProductOfferSchema = z
  .object({
    isOnSale: z.boolean(),
    promotionalPrice: z
      .number()
      .positive("Promotional price must be greater than 0")
      .nullable()
      .optional(),
    weightOffers: z.array(branchWeightOfferSchema).default([]).optional(),
  })
  .strict()
  .superRefine((data, context) => {
    const hasWholeProductOffer =
      data.promotionalPrice !== null && data.promotionalPrice !== undefined;
    const weightOffers = data.weightOffers ?? [];
    const hasWeightOffers = weightOffers.length > 0;

    if (data.isOnSale && hasWholeProductOffer === hasWeightOffers) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose either a whole-product offer or one or more weight offers",
        path: [hasWholeProductOffer ? "weightOffers" : "promotionalPrice"],
      });
    }

    if (!data.isOnSale && (hasWholeProductOffer || hasWeightOffers)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Disabled offers cannot include promotional prices",
        path: hasWeightOffers ? ["weightOffers"] : ["promotionalPrice"],
      });
    }

    if (
      new Set(weightOffers.map((offer) => offer.weightGrams)).size !== weightOffers.length
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Weight offers must use unique weights",
        path: ["weightOffers"],
      });
    }
  });

export type UpdateBranchProductOfferDto = z.infer<typeof updateBranchProductOfferSchema>;

export const branchProductQuerySchema = z
  .object({
    status: z.nativeEnum(BranchProductStatus).optional(),
    search: z.string().trim().optional(),
    categoryId: z.string().uuid().optional(),
    categorySlug: z.string().trim().optional(),
    barcode: z.string().trim().optional(),
    isOnSale: z.preprocess((val) => {
      if (val === "true" || val === true) return true;
      if (val === "false" || val === false) return false;
      return undefined;
    }, z.boolean().optional()),
    isFeatured: z.preprocess((val) => {
      if (val === "true" || val === true) return true;
      if (val === "false" || val === false) return false;
      return undefined;
    }, z.boolean().optional()),
    page: z.coerce.number().int().min(1).default(1).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(50).optional(),
  })
  .strict();

export type BranchProductQueryDto = z.infer<typeof branchProductQuerySchema>;

export const branchProductCountsSchema = z
  .object({
    [BranchProductStatus.ACTIVE]: z.number().int().nonnegative(),
    [BranchProductStatus.INACTIVE]: z.number().int().nonnegative(),
    [BranchProductStatus.UNCONFIGURED]: z.number().int().nonnegative(),
    ON_SALE: z.number().int().nonnegative(),
  })
  .strict();

export type BranchProductCounts = z.infer<typeof branchProductCountsSchema>;

export const branchProductAdminItemSchema = z
  .object({
    ...productWeightFields,
    productId: z.string().uuid(),
    name: z.string(),
    description: z.string().nullable(),
    categoryId: z.string().uuid(),
    categoryName: z.string(),
    saleUnit: z.nativeEnum(SaleUnit),
    barcode: z.string().nullable().optional(),
    imageUrls: z.array(z.string()),
    status: z.nativeEnum(BranchProductStatus),
    price: z.number().nullable(),
    promotionalPrice: z.number().nullable(),
    weightOffers: z.array(branchWeightOfferSchema).default([]),
    isOnSale: z.boolean(),
    isAvailable: z.boolean(),
    isFeatured: z.boolean().default(false),
    isOutOfStock: z.boolean().default(false),
  })
  .strict();

export type BranchProductAdminItem = z.infer<typeof branchProductAdminItemSchema>;

export const branchCatalogItemSchema = z
  .object({
    ...productWeightFields,
    id: z.string().uuid(),
    name: z.string(),
    description: z.string().nullable(),
    categoryId: z.string().uuid(),
    categoryName: z.string(),
    saleUnit: z.nativeEnum(SaleUnit),
    price: z.number(),
    promotionalPrice: z.number().nullable(),
    weightOffers: z.array(branchWeightOfferSchema).default([]),
    isOnSale: z.boolean(),
    isFeatured: z.boolean().default(false),
    isOutOfStock: z.boolean().default(false),
    priceUnitLabel: z.string(),
    imageUrls: z.array(z.string()),
  })
  .strict();

export type BranchCatalogItem = z.infer<typeof branchCatalogItemSchema>;

export const branchCatalogCategorySchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    count: z.number().int().nonnegative().optional(),
    offersCount: z.number().int().nonnegative().optional(),
  })
  .strict();

export type BranchCatalogCategory = z.infer<typeof branchCatalogCategorySchema>;

export const branchCatalogBranchSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    whatsappNumber: z.string().nullable(),
  })
  .strict();

export type BranchCatalogBranch = z.infer<typeof branchCatalogBranchSchema>;

export const branchPublicCatalogResponseSchema = z
  .object({
    branch: branchCatalogBranchSchema,
    categories: z.array(branchCatalogCategorySchema),
    items: z.array(branchCatalogItemSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    totalPages: z.number().int().min(1),
  })
  .strict();

export type BranchPublicCatalogResponse = z.infer<
  typeof branchPublicCatalogResponseSchema
>;

export const branchPublicOffersResponseSchema = z
  .object({
    branch: branchCatalogBranchSchema,
    products: z.array(branchCatalogItemSchema),
    combos: z.array(branchComboCatalogItemSchema),
  })
  .strict();

export type BranchPublicOffersResponse = z.infer<typeof branchPublicOffersResponseSchema>;

export const branchCatalogItemsQuerySchema = z
  .object({
    ids: z.preprocess((val) => {
      if (typeof val === "string") {
        return val
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean);
      }
      if (Array.isArray(val)) {
        return val.flatMap((entry) =>
          typeof entry === "string"
            ? entry
                .split(",")
                .map((id) => id.trim())
                .filter(Boolean)
            : [entry]
        );
      }
      return val;
    }, z.array(z.string().uuid()).min(1).max(100)),
  })
  .strict();

export type BranchCatalogItemsQueryDto = z.infer<typeof branchCatalogItemsQuerySchema>;

export const branchPublicCatalogItemsResponseSchema = z
  .object({
    items: z.array(branchCatalogItemSchema),
  })
  .strict();

export type BranchPublicCatalogItemsResponse = z.infer<
  typeof branchPublicCatalogItemsResponseSchema
>;
