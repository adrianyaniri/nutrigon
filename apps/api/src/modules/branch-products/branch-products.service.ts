import {
  Injectable,
  Inject,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import {
  BranchProductStatus,
  SaleUnit,
  type BranchProduct,
  type BranchProductAdminItem,
  type BranchCatalogItem,
  type BranchProductCounts,
  type BranchPublicCatalogResponse,
  type BranchPublicCatalogItemsResponse,
  type BranchPublicOffersResponse,
} from '@nutrigon/contracts';
import {
  BRANCH_PRODUCTS_REPOSITORY,
  type IBranchProductsRepository,
} from './branch-products.repository.interface.js';
import {
  BRANCHES_REPOSITORY,
  type IBranchesRepository,
} from '../branches/branches.repository.interface.js';
import {
  PRODUCTS_REPOSITORY,
  type IProductsRepository,
  type PaginatedResult,
} from '../products/products.repository.interface.js';
import { CombosService } from '../combos/combos.service.js';
import type {
  UpsertBranchProductDto,
  UpdateBranchProductOfferDto,
  BranchProductQueryDto,
} from './dto/branch-product.dto.js';

@Injectable()
export class BranchProductsService {
  constructor(
    @Inject(BRANCH_PRODUCTS_REPOSITORY)
    private readonly branchProductsRepository: IBranchProductsRepository,
    @Inject(BRANCHES_REPOSITORY)
    private readonly branchesRepository: IBranchesRepository,
    @Inject(PRODUCTS_REPOSITORY)
    private readonly productsRepository: IProductsRepository,
    @Optional()
    private readonly combosService?: CombosService,
  ) {}

  async listForBranch(
    branchId: string,
    query: BranchProductQueryDto,
  ): Promise<PaginatedResult<BranchProductAdminItem>> {
    const branch = await this.branchesRepository.findById(branchId);
    if (!branch) {
      throw new NotFoundException(`Branch with ID "${branchId}" was not found`);
    }

    const result = await this.branchProductsRepository.findAdminList(
      branchId,
      query,
    );

    const items: BranchProductAdminItem[] = result.items.map((row) => {
      const status =
        row.branchProductId === null
          ? BranchProductStatus.UNCONFIGURED
          : row.isAvailable
            ? BranchProductStatus.ACTIVE
            : BranchProductStatus.INACTIVE;

      return {
        productId: row.productId,
        name: row.name,
        description: row.description,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        saleUnit: row.saleUnit as SaleUnit,
        weightOptionsGrams: row.weightOptionsGrams ?? [100, 250, 500, 1000],
        defaultWeightGrams: row.defaultWeightGrams ?? 250,
        priceReferenceGrams: row.priceReferenceGrams === 100 ? 100 : 1000,
        barcode: row.barcode,
        imageUrls: row.imageUrls ?? [],
        status,
        price: row.price !== null ? Number(row.price) : null,
        promotionalPrice:
          row.promotionalPrice !== null ? Number(row.promotionalPrice) : null,
        weightOffers: (row.weightOffers ?? []).map((offer) => ({
          weightGrams: offer.weightGrams,
          promotionalPrice: Number(offer.promotionalPrice),
        })),
        isOnSale: row.isOnSale ?? false,
        isAvailable: row.isAvailable ?? false,
        isFeatured: row.isFeatured ?? false,
        isOutOfStock: row.isOutOfStock ?? false,
      };
    });

    return {
      ...result,
      items,
    };
  }

  async countByStatus(branchId: string): Promise<BranchProductCounts> {
    const branch = await this.branchesRepository.findById(branchId);
    if (!branch) {
      throw new NotFoundException(`Branch with ID "${branchId}" was not found`);
    }

    return this.branchProductsRepository.countByStatus(branchId);
  }

  private mapEntityToBranchProduct(entity: {
    id: string;
    branchId: string;
    productId: string;
    price: string;
    promotionalPrice: string | null;
    isOnSale: boolean;
    isAvailable: boolean;
    isFeatured: boolean;
    isOutOfStock?: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): BranchProduct {
    return {
      id: entity.id,
      branchId: entity.branchId,
      productId: entity.productId,
      price: Number(entity.price),
      promotionalPrice:
        entity.promotionalPrice !== null
          ? Number(entity.promotionalPrice)
          : null,
      isOnSale: entity.isOnSale,
      isAvailable: entity.isAvailable,
      isFeatured: entity.isFeatured,
      isOutOfStock: entity.isOutOfStock ?? false,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  private mapRowToCatalogItem(row: {
    weightOptionsGrams?: number[];
    defaultWeightGrams?: number;
    priceReferenceGrams?: number;
    id: string;
    name: string;
    description: string | null;
    categoryId: string;
    categoryName: string;
    saleUnit: string;
    price: string;
    promotionalPrice: string | null;
    weightOffers?: { weightGrams: number; promotionalPrice: string }[];
    isOnSale: boolean;
    isFeatured: boolean;
    isOutOfStock?: boolean;
    imageUrls: string[] | null;
  }): BranchCatalogItem {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      saleUnit: row.saleUnit as SaleUnit,
      weightOptionsGrams: row.weightOptionsGrams ?? [100, 250, 500, 1000],
      defaultWeightGrams: row.defaultWeightGrams ?? 250,
      priceReferenceGrams: row.priceReferenceGrams === 100 ? 100 : 1000,
      price: Number(row.price),
      promotionalPrice:
        row.promotionalPrice !== null ? Number(row.promotionalPrice) : null,
      weightOffers: (row.weightOffers ?? []).map((offer) => ({
        weightGrams: offer.weightGrams,
        promotionalPrice: Number(offer.promotionalPrice),
      })),
      isOnSale: row.isOnSale,
      isFeatured: row.isFeatured,
      isOutOfStock: row.isOutOfStock ?? false,
      priceUnitLabel: row.saleUnit === SaleUnit.WEIGHT ? 'kg' : 'unidad',
      imageUrls: row.imageUrls ?? [],
    };
  }

  private validateOfferPrice(
    isOnSale: boolean,
    promotionalPrice: number | null | undefined,
    regularPrice: number,
  ): void {
    if (!isOnSale) {
      return;
    }

    const isValidPromo =
      promotionalPrice !== null &&
      promotionalPrice !== undefined &&
      promotionalPrice > 0 &&
      promotionalPrice < regularPrice;

    if (!isValidPromo) {
      throw new BadRequestException(
        `Promotional price must be greater than 0 and strictly less than the regular price (${regularPrice})`,
      );
    }
  }

  private calculateRegularPortionPrice(pricePerKg: number, weightGrams: number): number {
    const priceCents = Math.round(pricePerKg * 100);
    return Math.round((priceCents * weightGrams) / 1000) / 100;
  }

  async upsert(
    branchId: string,
    productId: string,
    dto: UpsertBranchProductDto,
  ): Promise<BranchProduct> {
    const branch = await this.branchesRepository.findById(branchId);
    if (!branch || !branch.isActive) {
      throw new NotFoundException(
        `Branch with ID "${branchId}" was not found or is inactive`,
      );
    }

    const product = await this.productsRepository.findById(productId);
    if (!product) {
      throw new NotFoundException(
        `Product with ID "${productId}" was not found`,
      );
    }

    if (!product.isActive) {
      throw new BadRequestException(
        `Product with ID "${productId}" is deactivated in the master catalog`,
      );
    }

    const isOnSale = Boolean(dto.isOnSale);
    const promotionalPrice =
      isOnSale &&
      dto.promotionalPrice !== null &&
      dto.promotionalPrice !== undefined
        ? dto.promotionalPrice.toFixed(2)
        : null;

    const entity = await this.branchProductsRepository.upsert(
      branchId,
      productId,
      {
        price: dto.price.toFixed(2),
        promotionalPrice,
        isOnSale,
        isAvailable: dto.isAvailable ?? false,
        ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
        ...(dto.isOutOfStock !== undefined
          ? { isOutOfStock: dto.isOutOfStock }
          : {}),
      },
    );

    return this.mapEntityToBranchProduct(entity);
  }

  async updateOffer(
    branchId: string,
    productId: string,
    dto: UpdateBranchProductOfferDto,
  ): Promise<BranchProduct> {
    const branch = await this.branchesRepository.findById(branchId);
    if (!branch || !branch.isActive) {
      throw new NotFoundException(
        `Branch with ID "${branchId}" was not found or is inactive`,
      );
    }

    const existing = await this.branchProductsRepository.findByBranchAndProduct(
      branchId,
      productId,
    );
    if (!existing) {
      throw new BadRequestException(
        `Product "${productId}" must have a configured regular price in branch "${branchId}" before setting an offer`,
      );
    }

    const weightOffers = dto.weightOffers ?? [];
    if (weightOffers.length > 0) {
      const product = await this.productsRepository.findById(productId);
      if (!product || product.saleUnit !== SaleUnit.WEIGHT) {
        throw new BadRequestException('Weight offers are only valid for weight products');
      }

      const configuredWeights = product.weightOptionsGrams ?? [100, 250, 500, 1000];
      for (const offer of weightOffers) {
        if (!configuredWeights.includes(offer.weightGrams)) {
          throw new BadRequestException(
            `Weight ${offer.weightGrams} g is not configured for this product`,
          );
        }
        const regularPortionPrice = this.calculateRegularPortionPrice(
          Number(existing.price),
          offer.weightGrams,
        );
        if (offer.promotionalPrice >= regularPortionPrice) {
          throw new BadRequestException(
            `Promotional price for ${offer.weightGrams} g must be strictly less than the regular portion price (${regularPortionPrice})`,
          );
        }
      }
    } else {
      this.validateOfferPrice(
        dto.isOnSale,
        dto.promotionalPrice,
        Number(existing.price),
      );
    }

    const entity = await this.branchProductsRepository.updateOffer(
      existing.id,
      {
        promotionalPrice:
          dto.isOnSale && dto.promotionalPrice
            ? dto.promotionalPrice.toFixed(2)
            : null,
        isOnSale: dto.isOnSale,
      },
      dto.isOnSale
        ? weightOffers.map((offer) => ({
            weightGrams: offer.weightGrams,
            promotionalPrice: offer.promotionalPrice.toFixed(2),
          }))
        : [],
    );

    return this.mapEntityToBranchProduct(entity);
  }

  async getPublicCatalog(
    slug: string,
    query: BranchProductQueryDto,
  ): Promise<BranchPublicCatalogResponse> {
    const branch = await this.branchesRepository.findBySlug(slug);
    if (!branch || !branch.isActive) {
      throw new NotFoundException(
        `Branch "${slug}" was not found or is inactive`,
      );
    }

    const { status: _ignoredStatus, ...sanitizedQuery } = query;
    const [result, categories] = await Promise.all([
      this.branchProductsRepository.findPublished(branch.id, sanitizedQuery),
      this.branchProductsRepository.findPublishedCategories(branch.id),
    ]);

    return {
      branch: {
        id: branch.id,
        name: branch.name,
        slug: branch.slug,
        address: branch.address,
        phone: branch.phone,
        whatsappNumber: branch.whatsappNumber,
      },
      categories,
      items: result.items.map((row) => this.mapRowToCatalogItem(row)),
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
    };
  }

  async getPublicCatalogItems(
    slug: string,
    productIds: readonly string[],
  ): Promise<BranchPublicCatalogItemsResponse> {
    const branch = await this.branchesRepository.findBySlug(slug);
    if (!branch || !branch.isActive) {
      throw new NotFoundException(
        `Branch "${slug}" was not found or is inactive`,
      );
    }

    const uniqueIds = Array.from(new Set(productIds));
    if (uniqueIds.length === 0) {
      return { items: [] };
    }

    const rows = await this.branchProductsRepository.findPublishedByProductIds(
      branch.id,
      uniqueIds,
    );

    return {
      items: rows.map((row) => this.mapRowToCatalogItem(row)),
    };
  }

  async getPublicOffers(slug: string): Promise<BranchPublicOffersResponse> {
    const branch = await this.branchesRepository.findBySlug(slug);
    if (!branch || !branch.isActive) {
      throw new NotFoundException(
        `Branch "${slug}" was not found or is inactive`,
      );
    }

    const [onSaleProducts, combos] = await Promise.all([
      this.branchProductsRepository.findPublished(branch.id, {
        isOnSale: true,
        limit: 200,
      }),
      this.combosService
        ? this.combosService.listPublicForBranch(slug)
        : Promise.resolve([]),
    ]);

    return {
      branch: {
        id: branch.id,
        name: branch.name,
        slug: branch.slug,
        address: branch.address,
        phone: branch.phone,
        whatsappNumber: branch.whatsappNumber,
      },
      products: onSaleProducts.items.map((row) =>
        this.mapRowToCatalogItem(row),
      ),
      combos,
    };
  }
}
