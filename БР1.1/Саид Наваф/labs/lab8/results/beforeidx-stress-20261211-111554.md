Scenario: mix, profile: stress, target RPS: 50, duration: 997 s

| Endpoint | Requests | RPS | avg, ms | p95, ms | p99, ms | max, ms | Error rate, % |
|---|---|---|---|---|---|---|---|
| GET /api/v1/categories | 10803 | 10.8 | 127.2 | 606.0 | 3505.8 | 9651.5 | 0.00 |
| GET /api/v1/vacancies | 26951 | 27.0 | 144.3 | 676.4 | 3866.4 | 11687.4 | 0.00 |
| GET /api/v1/vacancies/{id} | 17978 | 18.0 | 146.5 | 714.1 | 4036.2 | 13891.1 | 0.00 |
| POST /api/v1/vacancies | 2649 | 2.7 | 245.9 | 1389.2 | 5782.0 | 11398.5 | 0.00 |
| GET /api/v1/resumes | 6305 | 6.3 | 155.1 | 731.2 | 4131.7 | 12731.4 | 0.00 |
| GET /api/v1/resumes/{id} | 4489 | 4.5 | 145.4 | 684.7 | 3802.4 | 11345.0 | 0.00 |
| POST /api/v1/resumes | 2670 | 2.7 | 246.3 | 1335.6 | 6252.5 | 11479.1 | 0.00 |
| GET /api/v1/profile | 4485 | 4.5 | 133.0 | 593.3 | 3606.6 | 11504.0 | 0.00 |
| POST /api/v1/applications | 7301 | 7.3 | 252.6 | 1415.9 | 5868.8 | 11340.6 | 0.00 |
| POST /api/v1/auth/login | 4447 | 4.5 | 293.3 | 1092.2 | 4891.4 | 11514.7 | 0.00 |
| POST /api/v1/auth/register | 1883 | 1.9 | 471.4 | 2108.8 | 8083.5 | 12761.4 | 0.00 |

| Service | Requests | Error rate, % |
|---|---|---|
| job | 58381 | 0.00 |
| candidate | 17949 | 0.00 |
| interaction | 7301 | 0.00 |
| auth | 6330 | 0.00 |

Total: 89961 requests, 90.3 RPS, p95 831.2 ms, p99 4290.2 ms, error rate 0.00 %
Dropped iterations: 3413 (3.66 % of planned), max VUs: 300
