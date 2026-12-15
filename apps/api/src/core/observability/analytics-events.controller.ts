import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Optional,
  Post,
} from '@nestjs/common';
import { metrics, type Counter } from '@opentelemetry/api';
import { logs, SeverityNumber, type Logger } from '@opentelemetry/api-logs';
import { z } from 'zod';
import { Public } from '../../common/decorators/public.decorator.js';

export const STOREFRONT_ANALYTICS_SINKS = Symbol('STOREFRONT_ANALYTICS_SINKS');

export interface StorefrontAnalyticsSinks {
  eventCounter: Pick<Counter, 'add'>;
  estimatedRevenueCounter?: Pick<Counter, 'add'>;
  checkoutBlockedCounter?: Pick<Counter, 'add'>;
  outOfStockViewCounter?: Pick<Counter, 'add'>;
  logger: Pick<Logger, 'emit'>;
}

const storefrontEventSchema = z
  .object({
    event: z.enum([
      'page_view',
      'product_viewed',
      'add_to_cart',
      'checkout_started',
      'whatsapp_checkout_clicked',
      'catalog_search_completed',
      'cart_checkout_blocked',
    ]),
    branchSlug: z
      .string()
      .trim()
      .max(64)
      .regex(/^[a-z0-9-]+$/i)
      .optional(),
    path: z.string().trim().max(120).optional(),
    productName: z.string().trim().max(120).optional(),
    categoryName: z.string().trim().max(80).optional(),
    portion: z
      .string()
      .trim()
      .max(16)
      .regex(/^(?:\d+g|1kg|unit|combo)$/i)
      .optional(),
    quantity: z.number().int().positive().max(1000).optional(),
    cartItemsCount: z.number().int().nonnegative().max(500).optional(),
    resultsCount: z.number().int().nonnegative().max(10000).optional(),
    isOnSale: z.boolean().optional(),
    isOutOfStock: z.boolean().optional(),
    estimatedTotal: z.number().nonnegative().max(10_000_000).optional(),
    fulfillment: z.enum(['pickup', 'delivery']).optional(),
    blockReason: z
      .enum(['out_of_stock', 'unavailable', 'invalid_portion', 'mixed'])
      .optional(),
  })
  .strict();

function createDefaultStorefrontSinks(): StorefrontAnalyticsSinks {
  const meter = metrics.getMeter('nutrigon-storefront');
  return {
    eventCounter: meter.createCounter('storefront_events_total', {
      description: 'Storefront business events (views, cart, WhatsApp clicks)',
    }),
    estimatedRevenueCounter: meter.createCounter(
      'storefront_whatsapp_estimated_revenue_ars_total',
      {
        description:
          'Estimated order value in ARS for WhatsApp checkout clicks',
      },
    ),
    checkoutBlockedCounter: meter.createCounter(
      'storefront_cart_blocked_total',
      {
        description: 'Cart checkout blocks grouped by branch and reason',
      },
    ),
    outOfStockViewCounter: meter.createCounter(
      'storefront_out_of_stock_views_total',
      {
        description: 'Product detail views on out-of-stock products by branch',
      },
    ),
    logger: logs.getLogger('nutrigon-storefront'),
  };
}

@Controller('analytics')
export class AnalyticsEventsController {
  private readonly sinks: StorefrontAnalyticsSinks;

  constructor(
    @Optional()
    @Inject(STOREFRONT_ANALYTICS_SINKS)
    sinks?: StorefrontAnalyticsSinks,
  ) {
    this.sinks = sinks ?? createDefaultStorefrontSinks();
  }

  @Public()
  @Post('events')
  @HttpCode(HttpStatus.NO_CONTENT)
  recordEvent(@Body() rawBody: unknown): void {
    const parsed = storefrontEventSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException('Invalid storefront analytics event');
    }

    const data = parsed.data;
    const branchSlug = data.branchSlug ?? 'general';

    this.sinks.eventCounter.add(1, {
      event: data.event,
      branch_slug: branchSlug,
    });

    if (
      data.event === 'whatsapp_checkout_clicked' &&
      data.estimatedTotal !== undefined &&
      data.estimatedTotal > 0
    ) {
      this.sinks.estimatedRevenueCounter?.add(Math.round(data.estimatedTotal), {
        branch_slug: branchSlug,
        fulfillment: data.fulfillment ?? 'unknown',
      });
    }

    if (data.event === 'cart_checkout_blocked') {
      this.sinks.checkoutBlockedCounter?.add(1, {
        branch_slug: branchSlug,
        reason: data.blockReason ?? 'unknown',
      });
    }

    if (data.event === 'product_viewed' && data.isOutOfStock === true) {
      this.sinks.outOfStockViewCounter?.add(1, {
        branch_slug: branchSlug,
      });
    }

    const attributes: Record<string, string | number> = {
      event: data.event,
      branch_slug: branchSlug,
    };
    if (data.path) attributes.path = data.path.split(/[?#]/, 1)[0] ?? data.path;
    if (data.productName) attributes.product_name = data.productName;
    if (data.categoryName) attributes.category_name = data.categoryName;
    if (data.portion) attributes.portion = data.portion.toLowerCase();
    if (data.quantity !== undefined) attributes.quantity = data.quantity;
    if (data.cartItemsCount !== undefined) {
      attributes.cart_items_count = data.cartItemsCount;
    }
    if (data.resultsCount !== undefined) {
      attributes.results_count = data.resultsCount;
    }
    if (data.isOnSale !== undefined) {
      attributes.is_on_sale = data.isOnSale ? 'true' : 'false';
    }
    if (data.isOutOfStock !== undefined) {
      attributes.is_out_of_stock = data.isOutOfStock ? 'true' : 'false';
    }
    if (data.estimatedTotal !== undefined) {
      attributes.estimated_total = Math.round(data.estimatedTotal);
    }
    if (data.fulfillment) attributes.fulfillment = data.fulfillment;
    if (data.blockReason) attributes.block_reason = data.blockReason;

    this.sinks.logger.emit({
      severityNumber: SeverityNumber.INFO,
      severityText: 'INFO',
      body: data.event,
      attributes,
    });
  }
}
