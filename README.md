# Concert Ticket Booking

React + TypeScript frontend, Node.js + TypeScript (Express) backend, Postgres.

| Tier | Price |
|---|---|
| VIP | $100 |
| Front Row | $50 |
| General Admission | $10 |

## Run

Requires Node 24.24.0 (`nvm install && nvm use` reads `.nvmrc`) and Docker.

```bash
# Database: `ticket_booking` on the existing local Postgres container (port 5434).
# Set DB_HOST, DB_PORT, DB_NAME, DB_USER and DB_PASSWORD in backend/.env (see backend/.env.example).
# No local Postgres? `docker compose up -d` starts one on 5433; point DB_PORT at it.
cd backend && npm install && npm run migrate && npm run dev     # API on :4000
cd frontend && npm install && npm run dev                       # UI on :5173
```

Tests (concurrency test needs the DB running and migrated):
`cd backend && PAYMENT_FAILURE_RATE=0 npm test`

## Layout

```
backend/src
  domain/tiers.ts            tier catalog + prices (integer cents)
  db/                        pool, transaction helper, schema.sql, migrate+seed
  modules/catalog/           GET  /api/tickets
  modules/booking/           POST /api/bookings (service = concurrency logic), simulated payment
  middleware/                mock user (X-User-Id), error handling
frontend/src
  api/client.ts              typed API client
  components/TicketList.tsx  tiers, availability, quantity inputs
  App.tsx                    booking flow, idempotency key handling
```

## API

- `GET /api/tickets` -> `{ currency: "USD", tiers: [{ code, name, priceCents, available }] }`
- `POST /api/bookings` with header `Idempotency-Key` and body `{ items: [{ tier, quantity }] }`
  - `201` booked, `200` replay of an earlier identical request, `409` insufficient inventory, `402` simulated payment failure.

## Preventing double-booking

Each physical ticket is a row in `tickets` (`booking_id IS NULL` = available). A booking is one DB transaction:

1. **Idempotency**: insert into `bookings` with `UNIQUE (user_id, idempotency_key)`; on conflict return the original booking. Double-clicks and client/network retries never book twice.
2. **Row locks**: `SELECT ... WHERE booking_id IS NULL ... FOR UPDATE SKIP LOCKED`. Two transactions can never lock the same ticket, so they can never claim it. Losers skip to other rows or get `409`.
3. **Deterministic tier order** avoids deadlocks on multi-tier orders.
4. **Atomic**: all tiers claimed or none; payment failure rolls everything back.

`backend/src/modules/booking/booking.concurrency.test.ts` fires more concurrent requests than there are VIP tickets and asserts no oversell.

## Trade-offs and decisions

- **Postgres row-per-ticket vs counters**: row locking makes "same ticket" literal and is simple to reason about. Counters (`UPDATE ... SET available = available - n WHERE available >= n`) are cheaper for pure GA at huge scale; hot-row contention is the cost.
- **`SKIP LOCKED`**: high throughput, no lock queueing. Downside: under heavy contention a request can see "not enough" while others hold locks that might roll back, so `409` is retryable.
- **Payment inside the transaction** (simulated, ~50ms): simplest and correct, but holds locks during the call. With a real provider use a *reserve -> pay -> confirm* flow: `reserved_until` TTL on tickets, a sweeper releases expired holds, and payment webhooks confirm.
- **Money as integer cents**, single USD display via `Intl.NumberFormat`.
- **Auth mocked** via `X-User-Id` header (default `guest`).
- Availability polled every 5s; SSE/WebSocket would be the upgrade.

## Scaling and availability (design discussion, not implemented)

**99.99% (~52 min downtime/year)**
- Stateless API behind a load balancer, multiple instances across 3 AZs, autoscaled; `/health` for checks.
- Postgres primary with synchronous standby in another AZ and automatic failover (RDS Multi-AZ / Patroni). Point-in-time recovery backups.
- Multi-region: active-passive for writes (inventory has one authority to keep correctness), with cross-region replicas, DNS/anycast failover and tested runbooks. Active-active writes would require partitioning inventory by event/region.
- Timeouts, retries with backoff and jitter (safe thanks to idempotency keys), circuit breakers, graceful degradation (catalog still served from cache if writes are down), canary/rolling deploys, SLO alerting.

**1M DAU, 50k concurrent**
- Peak writes are far lower than 50k concurrent users: most only browse. Reads go through CDN + short TTL cache (1-5s) + read replicas; availability is allowed to be slightly stale since the booking transaction is the source of truth.
- Static frontend on a CDN. Edge termination near global users (GeoDNS/anycast) cuts latency.
- PgBouncer for connection pooling. Partition inventory by event so hot events do not contend with others.
- Flash-sale spikes: virtual waiting room / rate limiting at the edge, and optionally a queue (SQS/Kafka) in front of bookings, with the client polling for result.

**Booking p95 < 500ms**
- One short transaction on indexed rows (partial index `tickets_available_idx`), no cross-service calls inside the lock except payment (see above), pooled connections, API deployed near the DB primary, `SKIP LOCKED` to avoid lock waits.
- Global users pay network latency to the primary region; mitigated by edge TLS termination and keeping the write path to a single round trip.
