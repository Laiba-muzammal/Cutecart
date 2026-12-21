import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { formatPaisa, toPaisa } from '../src/modules/cart/cart.service.js';
import { evaluateCouponRow, normalizeCouponCode, validateCoupon } from '../src/modules/coupons/coupons.service.js';
import { assertOrderTransition, canTransitionOrderStatus } from '../src/modules/orders/orderStateMachine.js';
import { calculateShippingPaisa } from '../src/modules/orders/orders.service.js';
import {
  ABANDONED_CART_QUEUE,
  RESERVATION_EXPIRY_QUEUE,
  registerM5Jobs,
} from '../src/modules/orders/orders.jobs.js';

describe('M5 money & shipping calculations', () => {
  it('converts PKR decimal strings to integer paisa without float drift', () => {
    expect(toPaisa('2500.00')).toBe(250000);
    expect(toPaisa('19.99')).toBe(1999);
    expect(toPaisa('0.10') + toPaisa('0.20')).toBe(30);
    expect(formatPaisa(toPaisa('0.10') + toPaisa('0.20'))).toBe('0.30');
    expect(formatPaisa(250000)).toBe('2500.00');
  });

  it('calculates shipping rules correctly on the server', () => {
    expect(calculateShippingPaisa('pickup', 50000)).toBe(0);
    expect(calculateShippingPaisa('express', 500000)).toBe(50000);
    expect(calculateShippingPaisa('standard', 299999)).toBe(25000);
    expect(calculateShippingPaisa('standard', 300000)).toBe(0);
  });
});

describe('M5 order state machine (T5.3)', () => {
  it('allows valid transitions and blocks invalid transitions', () => {
    expect(canTransitionOrderStatus('pending_payment', 'confirmed')).toBe(true);
    expect(canTransitionOrderStatus('pending_payment', 'cancelled')).toBe(true);
    expect(canTransitionOrderStatus('confirmed', 'processing')).toBe(true);
    expect(canTransitionOrderStatus('processing', 'shipped')).toBe(true);
    expect(canTransitionOrderStatus('shipped', 'delivered')).toBe(true);
    expect(canTransitionOrderStatus('delivered', 'returned')).toBe(true);

    expect(canTransitionOrderStatus('cancelled', 'confirmed')).toBe(false);
    expect(canTransitionOrderStatus('returned', 'shipped')).toBe(false);
    expect(canTransitionOrderStatus('pending_payment', 'delivered')).toBe(false);

    expect(() => assertOrderTransition('cancelled', 'shipped')).toThrow(/cannot transition/i);
  });
});

describe('M5 coupon evaluation (T7.4)', () => {
  const baseCoupon = {
    is_active: true,
    discount_type: 'percent',
    discount_value: '10.00',
    min_spend_pkr: '1000.00',
    max_uses: 5,
    used_count: 1,
    starts_at: '2020-01-01T00:00:00.000Z',
    expires_at: '2099-01-01T00:00:00.000Z',
  };

  it('applies percentage discount correctly', () => {
    const res = evaluateCouponRow(baseCoupon, 200000);
    expect(res.valid).toBe(true);
    expect(res.discountPkr).toBe('200.00');
    expect(res.finalSubtotalPkr).toBe('1800.00');
  });

  it('applies fixed discount and caps at subtotal', () => {
    const fixed = { ...baseCoupon, discount_type: 'fixed', discount_value: '500.00', min_spend_pkr: '0.00' };
    expect(evaluateCouponRow(fixed, 30000).discountPkr).toBe('300.00');
    expect(evaluateCouponRow(fixed, 30000).finalSubtotalPkr).toBe('0.00');
  });

  it('rejects inactive, expired, min-spend unmet, and exhausted coupons', () => {
    expect(evaluateCouponRow({ ...baseCoupon, is_active: false }, 200000).valid).toBe(false);
    expect(evaluateCouponRow({ ...baseCoupon, expires_at: '2020-01-02T00:00:00.000Z' }, 200000).valid).toBe(false);
    expect(evaluateCouponRow(baseCoupon, 50000).valid).toBe(false);
    expect(evaluateCouponRow({ ...baseCoupon, used_count: 5 }, 200000).valid).toBe(false);
  });

  it('normalizes coupon codes with spaces and mixed case (e.g. "save 10" -> "SAVE10")', async () => {
    expect(normalizeCouponCode(' save 10 ')).toBe('SAVE10');
    expect(normalizeCouponCode('SaVe  10')).toBe('SAVE10');

    const pool = {
      query: vi.fn().mockResolvedValue({
        rows: [{ ...baseCoupon, id: 'c1', tenant_id: 't1', store_id: 's1', code: 'SAVE10', min_spend_pkr: '0.00' }],
      }),
    };
    const res = await validateCoupon(pool, {
      storeId: '20000000-0000-4000-8000-000000000001',
      code: 'save 10',
      subtotalPkr: '1000.00',
    });
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('REGEXP_REPLACE'),
      ['20000000-0000-4000-8000-000000000001', 'SAVE10'],
    );
    expect(res.valid).toBe(true);
    expect(res.discountPkr).toBe('100.00');
  });
});

describe('M5 API route guards, validation & analytics (T5.1-T5.4, T7.2, T7.4, T7.10)', () => {
  const mockPool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
  const app = createApp({ appPool: mockPool });

  it('rejects unauthenticated access to protected M5 endpoints with 401', async () => {
    expect((await request(app).post('/api/v1/checkout').send({})).status).toBe(401);
    expect((await request(app).get('/api/v1/orders')).status).toBe(401);
    expect((await request(app).get('/api/v1/account/profile')).status).toBe(401);
    expect((await request(app).get('/api/v1/account/addresses')).status).toBe(401);
    expect((await request(app).post('/api/v1/cart/merge').send({})).status).toBe(401);
    expect((await request(app).get('/api/v1/coupons')).status).toBe(401);
  });

  it('validates cart item payload with Zod', async () => {
    const res = await request(app).post('/api/v1/cart/items').send({ variantId: 'not-a-uuid', quantity: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts valid analytics events and rejects unknown ones', async () => {
    const ok = await request(app)
      .post('/api/v1/analytics/events')
      .send({ event: 'add_to_cart', props: { variantId: 'abc' } });
    expect(ok.status).toBe(202);
    expect(ok.body.data.accepted).toBe(true);

    const bad = await request(app)
      .post('/api/v1/analytics/events')
      .send({ event: 'invalid_event' });
    expect(bad.status).toBe(400);
  });
});

describe('M5 background jobs registration (T5.6)', () => {
  it('registers and schedules reservation-expiry and abandoned-cart jobs', async () => {
    const jobQueue = {
      ensureQueue: vi.fn().mockResolvedValue({}),
      work: vi.fn().mockResolvedValue({}),
      schedule: vi.fn().mockResolvedValue({}),
    };
    const pool = { query: vi.fn() };

    await registerM5Jobs(jobQueue, pool);

    expect(jobQueue.ensureQueue).toHaveBeenCalledWith(RESERVATION_EXPIRY_QUEUE);
    expect(jobQueue.ensureQueue).toHaveBeenCalledWith(ABANDONED_CART_QUEUE);
    expect(jobQueue.work).toHaveBeenCalledWith(RESERVATION_EXPIRY_QUEUE, expect.any(Function));
    expect(jobQueue.work).toHaveBeenCalledWith(ABANDONED_CART_QUEUE, expect.any(Function));
    expect(jobQueue.schedule).toHaveBeenCalledWith(RESERVATION_EXPIRY_QUEUE, '*/5 * * * *', {});
    expect(jobQueue.schedule).toHaveBeenCalledWith(ABANDONED_CART_QUEUE, '0 * * * *', { staleHours: 24 });
  });
});
