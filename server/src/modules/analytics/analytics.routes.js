import express from 'express';
import { z } from 'zod';

const analyticsEventSchema = z.object({
  event: z.enum(['browse', 'add_to_cart', 'begin_checkout', 'purchase']),
  props: z.record(z.unknown()).optional().default({}),
});

/**
 * Analytics Events Express router (T7.10).
 * Mount at `/api/v1/analytics`.
 */
export function createAnalyticsRouter() {
  const router = express.Router();

  router.post('/events', (req, res) => {
    const parsed = analyticsEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid analytics event',
        },
      });
    }

    console.info(
      JSON.stringify({
        level: 'info',
        type: 'analytics_event',
        event: parsed.data.event,
        props: parsed.data.props,
        userId: req.user?.id || null,
        requestId: req.requestId || null,
        timestamp: new Date().toISOString(),
      }),
    );

    return res.status(202).json({
      data: { accepted: true, event: parsed.data.event },
      meta: { timestamp: new Date().toISOString() },
    });
  });

  return router;
}
