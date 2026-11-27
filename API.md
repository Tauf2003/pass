# Paas REST API

The API returns JSON in `{ "data": ... }` envelopes. Errors return `{ "error": "..." }`. Protected routes use `Authorization: Bearer <token>`.

## Public routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | API status |
| GET | `/api/deals?city=Indore&category=chai` | Active deals by city/category |
| GET | `/api/deals?latitude=22.685&longitude=75.864&radiusKm=15` | Nearby deals, nearest first |
| GET | `/api/deals/:id` | One active deal |
| POST | `/api/auth/register` | Create a customer account |
| POST | `/api/auth/register/merchant` | Create a restaurant account and profile |
| POST | `/api/auth/login` | Sign in and receive a bearer token |
| GET | `/api/auth/me` | Read the signed-in account |

## Customer routes

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/claims` | Claim a deal (`{ "dealId": 1 }`) and receive its one-use code |
| GET | `/api/claims/mine` | List the signed-in customer’s codes and statuses |

## Restaurant routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/merchant/dashboard` | Restaurant profile, offer counts, and offers |
| POST | `/api/merchant/deals` | Publish an offer |
| PATCH | `/api/merchant/deals/:id` | Pause or resume an offer (`{ "active": false }`) |
| POST | `/api/merchant/redemptions` | Verify and redeem a code (`{ "code": "PAAS-..." }`) |

Offer categories are `chai`, `breakfast`, and `meals`. Prices use whole rupees. Nearby search only includes restaurants with coordinates; the merchant signup accepts coordinates when known. A future map picker/geocoding service can fill these automatically.
