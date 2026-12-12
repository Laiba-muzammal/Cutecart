import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

describe('T1.6 observability', () => {
  it('assigns a unique request ID and returns it in the response header', async () => {
    const app = createApp({ appPool: {} });

    const first = await request(app).get('/api/version').expect(200);
    const second = await request(app).get('/api/version').expect(200);

    expect(first.headers['x-request-id']).toBeTruthy();
    expect(second.headers['x-request-id']).toBeTruthy();
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
  });

  it('returns the backend package version', async () => {
    const app = createApp({ appPool: {} });

    const response = await request(app).get('/api/version').expect(200);

    expect(response.body.data.name).toBe('cutecart-server');
    expect(response.body.data.version).toBe('1.0.0');
    expect(response.body.meta.timestamp).toBeTruthy();
  });

  it('logs request details after a response completes', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = createApp({ appPool: {} });

    try {
      await request(app).get('/api/version').expect(200);

      expect(logSpy).toHaveBeenCalled();
      const logEntry = JSON.parse(logSpy.mock.calls[0][0]);

      expect(logEntry.level).toBe('info');
      expect(logEntry.message).toBe('HTTP request completed');
      expect(logEntry.method).toBe('GET');
      expect(logEntry.path).toBe('/api/version');
      expect(logEntry.statusCode).toBe(200);
      expect(logEntry.requestId).toBeTruthy();
      expect(logEntry.durationMs).toBeGreaterThanOrEqual(0);
    } finally {
      logSpy.mockRestore();
    }
  });
});
