import { randomUUID } from 'node:crypto';

export function requestLogger(req, res, next) {
  const requestId = randomUUID();
  const startTime = Date.now();

  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  res.on('finish', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        message: 'HTTP request completed',
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      }),
    );
  });

  next();
}
