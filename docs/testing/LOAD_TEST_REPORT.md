

\# CuteCart Load Testing Report



\## 1. Overview



This report documents the smoke and load testing performed on the CuteCart backend using Grafana k6.



The purpose was to verify that critical read-only API endpoints remain responsive and reliable under a controlled load.



\## 2. Testing Environment



| Item | Details |

|---|---|

| Load testing tool | Grafana k6 v2.4.0 |

| Execution environment | Docker |

| Application environment | Local Docker Compose |

| Backend base URL | http://host.docker.internal:5000 |

| Maximum virtual users | 10 |

| Test duration | 3 minutes |

| Test type | Read-only API testing |



\## 3. Tested Endpoints



| Endpoint | Method | Purpose |

|---|---|---|

| `/api/health` | GET | Verify application and database health |

| `/api/version` | GET | Verify version endpoint (smoke test) |

| `/api/v1/products/search?q=notebook\&page=1\&pageSize=20` | GET | Verify product search |



All requests were read-only and did not modify application data.



\## 4. Smoke Test



The smoke test used one virtual user for 10 seconds to verify that the critical endpoints were accessible and returned expected responses.



| Metric | Result |

|---|---:|

| Virtual users | 1 |

| Duration | 10 seconds |

| Completed iterations | 10 |

| HTTP requests | 30 |

| Checks passed | 40/40 (100%) |

| Failed HTTP requests | 0% |

| p95 response time | 30.94 ms |



\*\*Result:\*\* Passed.



\## 5. Load Test Configuration



The load test gradually increased traffic and then reduced it:



| Stage | Duration | Target virtual users |

|---|---:|---:|

| Ramp up | 30 seconds | 1 |

| Increased load | 1 minute | 5 |

| Peak load | 1 minute | 10 |

| Ramp down | 30 seconds | 0 |



\### Thresholds



| Metric | Threshold |

|---|---|

| HTTP request failure rate | Below 1% |

| 95th percentile response time | Below 2000 ms |



\## 6. Load Test Results



| Metric | Actual Result |

|---|---:|

| Test duration | 3 minutes |

| Maximum virtual users | 10 |

| Completed iterations | 748 |

| HTTP requests | 1,496 |

| Checks passed | 2,244/2,244 (100%) |

| Failed HTTP requests | 0% |

| Average response time | 13.82 ms |

| Median response time | 20.21 ms |

| Minimum response time | 3.21 ms |

| Maximum response time | 71.73 ms |

| p90 response time | 23.56 ms |

| p95 response time | 26.15 ms |

| Request rate | 8.31 requests/second |



\### Threshold Evaluation



| Threshold | Required | Actual | Status |

|---|---|---|---|

| HTTP request failure rate | Below 1% | 0% | PASS |

| p95 response time | Below 2000 ms | 26.15 ms | PASS |



\*\*Result:\*\* Passed. Both configured thresholds were satisfied.



\## 7. Conclusion



The CuteCart backend successfully passed the smoke and load tests in the local Docker environment.



All tested requests completed without HTTP failures, all checks passed, and the measured p95 response time remained well below the configured 2000 ms threshold.



These results demonstrate that the tested endpoints performed reliably under the configured workload of up to 10 virtual users.



\## 8. Limitations



\- Testing was performed in a local Docker environment, not under production infrastructure.

\- The maximum tested load was 10 virtual users.

\- Only selected read-only endpoints were tested.

\- Results do not establish production capacity or performance under larger concurrent workloads.



\## 9. Reproduction



Run the following commands from the project root while the backend is running:



\### Smoke test



```powershell

docker run --rm -i -v "${PWD}/tests/load:/scripts" grafana/k6 run /scripts/smoke.js
