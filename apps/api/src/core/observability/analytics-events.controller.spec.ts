import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AnalyticsEventsController } from './analytics-events.controller.js';

describe('AnalyticsEventsController', () => {
  it('records allowed storefront business events in OTel metrics and logs', () => {
    const addEvent = vi.fn();
    const emitLog = vi.fn();
    const controller = new AnalyticsEventsController({
      eventCounter: { add: addEvent },
      logger: { emit: emitLog },
    });

    controller.recordEvent({
      event: 'whatsapp_checkout_clicked',
      branchSlug: 'centro',
      path: '/catalogo/centro',
      cartItemsCount: 3,
    });

    expect(addEvent).toHaveBeenCalledWith(1, {
      event: 'whatsapp_checkout_clicked',
      branch_slug: 'centro',
    });
    expect(emitLog).toHaveBeenCalledWith(
      expect.objectContaining({
        body: 'whatsapp_checkout_clicked',
        attributes: expect.objectContaining({
          event: 'whatsapp_checkout_clicked',
          branch_slug: 'centro',
          path: '/catalogo/centro',
          cart_items_count: 3,
        }),
      }),
    );
  });

  it('rejects unknown event names or unexpected fields', () => {
    const controller = new AnalyticsEventsController({
      eventCounter: { add: vi.fn() },
      logger: { emit: vi.fn() },
    });

    expect(() =>
      controller.recordEvent({
        event: 'unknown_event',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      controller.recordEvent({
        event: 'whatsapp_checkout_clicked',
        customerPhone: '12345',
      }),
    ).toThrow(BadRequestException);
  });

  it('records estimated WhatsApp revenue, fulfillment, out-of-stock views, and cart block metrics', () => {
    const addEvent = vi.fn();
    const addRevenue = vi.fn();
    const addBlocked = vi.fn();
    const addOutOfStock = vi.fn();
    const emitLog = vi.fn();

    const controller = new AnalyticsEventsController({
      eventCounter: { add: addEvent },
      estimatedRevenueCounter: { add: addRevenue },
      checkoutBlockedCounter: { add: addBlocked },
      outOfStockViewCounter: { add: addOutOfStock },
      logger: { emit: emitLog },
    });

    controller.recordEvent({
      event: 'whatsapp_checkout_clicked',
      branchSlug: 'vergara',
      path: '/catalogo/vergara',
      cartItemsCount: 3,
      estimatedTotal: 15499.6,
      fulfillment: 'delivery',
    });

    expect(addRevenue).toHaveBeenCalledWith(15500, {
      branch_slug: 'vergara',
      fulfillment: 'delivery',
    });

    controller.recordEvent({
      event: 'product_viewed',
      branchSlug: 'origone',
      path: '/catalogo/origone',
      productName: 'Almendras',
      categoryName: 'Frutos Secos',
      isOnSale: true,
      isOutOfStock: true,
    });

    expect(addOutOfStock).toHaveBeenCalledWith(1, {
      branch_slug: 'origone',
    });

    controller.recordEvent({
      event: 'add_to_cart',
      branchSlug: 'origone',
      path: '/catalogo/origone',
      productName: 'Almendras',
      categoryName: 'Frutos Secos',
      portion: '250g',
      quantity: 2,
      isOnSale: true,
    });

    controller.recordEvent({
      event: 'cart_checkout_blocked',
      branchSlug: 'vergara',
      path: '/catalogo/vergara',
      cartItemsCount: 2,
      blockReason: 'out_of_stock',
    });

    expect(addBlocked).toHaveBeenCalledWith(1, {
      branch_slug: 'vergara',
      reason: 'out_of_stock',
    });
    expect(emitLog).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: 'cart_checkout_blocked',
        attributes: expect.objectContaining({
          event: 'cart_checkout_blocked',
          branch_slug: 'vergara',
          cart_items_count: 2,
          block_reason: 'out_of_stock',
        }),
      }),
    );
  });
});
