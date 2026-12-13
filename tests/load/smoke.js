import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = 'http://host.docker.internal:5000';

export const options = {
  vus: 1,
  duration: '10s',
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

  const version = http.get(`${BASE_URL}/api/version`);
  check(version, {
    'version returns 200': (r) => r.status === 200,
  });

  const search = http.get(`${BASE_URL}/api/v1/products/search?q=notebook&page=1&pageSize=20`);
  check(search, {
    'product search returns 200': (r) => r.status === 200,
  });

  sleep(1);
}
