import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = 'http://host.docker.internal:5000';

export const options = {
  stages: [
    { duration: '30s', target: 1 },
    { duration: '1m', target: 5 },
    { duration: '1m', target: 10 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
  },
};

export default function () {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    'health returns 200': (r) => r.status === 200,
    'database is healthy': (r) => r.json('data.status') === 'ok',
  });

  const search = http.get(`${BASE_URL}/api/v1/products/search?q=notebook&page=1&pageSize=20`);
  check(search, {
    'search returns 200': (r) => r.status === 200,
  });

  sleep(1);
}
