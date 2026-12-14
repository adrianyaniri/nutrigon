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
    ]),
    branchSlug: z
      .string()
      .trim()
      .max(64)
      .regex(/^[a-z0-9-]+$/i)
      .optional(),
    path: z.string().trim().max(120).optional(),
    productName: z.string().trim().max(120).optional(),
    quantity: z.number().int().positive().max(1000).optional(),
    cartItemsCount: z.number().int().nonnegative().max(500).optional(),
    resultsCount: z.number().int().nonnegative().max(10000).optional(),
  })
  .strict();

function createDefaultStorefrontSinks(): StorefrontAnalyticsSinks {
  const meter = metrics.getMeter('nutrigon-storefront');
  return {
    eventCounter: meter.createCounter('storefront_events_total', {
      description: 'Storefront business events (views, cart, WhatsApp clicks)',
    }),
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

    const attributes: Record<string, string | number> = {
      event: data.event,
      branch_slug: branchSlug,
    };
    if (data.path) attributes.path = data.path.split(/[?#]/, 1)[0] ?? data.path;
    if (data.productName) attributes.product_name = data.productName;
    if (data.quantity !== undefined) attributes.quantity = data.quantity;
    if (data.cartItemsCount !== undefined) {
      attributes.cart_items_count = data.cartItemsCount;
    }
    if (data.resultsCount !== undefined) {
      attributes.results_count = data.resultsCount;
    }

    this.sinks.logger.emit({
      severityNumber: SeverityNumber.INFO,
      severityText: 'INFO',
      body: data.event,
      attributes,
    });
  }
}
