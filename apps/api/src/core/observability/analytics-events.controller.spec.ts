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
});
