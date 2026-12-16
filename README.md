

## Run 

Requires Node 24.24.0 (`nvm install && nvm use` reads `.nvmrc`) and Docker.

```bash
# 1. Database: Postgres 16 in Docker, database `ticket_booking`, host port 5434
#    (port busy? DB_PORT=5435 docker compose up -d, and set DB_PORT=5435 in backend/.env)
docker compose up -d

# 2. Backend (terminal 1) -> http://localhost:4000
cd backend
cp .env.example .env          # defaults already match docker-compose
npm install
npm run migrate               # creates tables and seeds 50 VIP / 100 Front Row / 500 GA
npm run dev

# 3. Frontend (terminal 2) -> http://localhost:5173
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, pick quantities, click **Book tickets**.

Use a different Postgres by editing the `DB_*` variables in `backend/.env`.
`npm run migrate` is idempotent and safe to re-run.

Tests (concurrency test needs the DB running and migrated):
`cd backend && npm test`


## Layout

```
backend/src
  domain/tiers.ts            tier catalog + prices (integer cents)
  db/                        pool, transaction helper, schema.sql, migrate+seed
  modules/catalog/           GET  /api/tickets
  modules/booking/           POST /api/bookings (service = concurrency logic)
  middleware/                mock user (X-User-Id), error handling
frontend/src
  api/client.ts              typed API client
  components/TicketList.tsx  tiers, availability, quantity inputs
  App.tsx                    booking flow, idempotency key handling
```

## Preventing double-booking

Each physical ticket is a row in `tickets` (`booking_id IS NULL` = available). A booking is one DB transaction:

1. **Idempotency**: insert into `bookings` with `UNIQUE (user_id, idempotency_key)`; on conflict return the original booking. Double-clicks and client/network retries never book twice.
2. **Row locks**: `SELECT ... WHERE booking_id IS NULL ... FOR UPDATE SKIP LOCKED`. Two transactions can never lock the same ticket, so they can never claim it. Losers skip to other rows or get `409`.
3. **Deterministic tier order** avoids deadlocks on multi-tier orders.
4. **Atomic**: all tiers claimed or none; any failure rolls everything back.

`backend/src/modules/booking/booking.concurrency.test.ts` fires more concurrent requests than there are VIP tickets and asserts no oversell.

### Race condition walkthrough (one ticket left, two buyers)

Naive approach (check-then-act), which is what we avoid:

```
A: SELECT free ticket  -> #50          B: SELECT free ticket -> #50   (both see it free)
A: UPDATE #50 -> A                     B: UPDATE #50 -> B             (B overwrites A: double-booked)
```

This code:

```
A: BEGIN; SELECT ... FOR UPDATE SKIP LOCKED  -> locks #50, returns [#50]
B: BEGIN; SELECT ... FOR UPDATE SKIP LOCKED  -> #50 is locked, skipped, returns []
B: plain count shows 1 free -> contention -> rolls back, retries shortly
A: UPDATE #50 SET booking_id=A; COMMIT       -> lock released
B (retry): count is 0 -> 409 INSUFFICIENT_INVENTORY (a correct "sold out")
```

Layers of protection, each independent:

1. **Row lock** (`FOR UPDATE SKIP LOCKED`) makes claiming a ticket mutually exclusive.
2. **Guarded update** (`WHERE booking_id IS NULL`, row count checked) aborts the booking if a ticket was somehow already taken.
3. **Transaction**: partial claims are rolled back, so no half-filled orders.
4. **Idempotency**: a DB `UNIQUE` constraint stops duplicate bookings from retries or double-clicks.

Try it: `cd backend && npm test` (more concurrent buyers than VIP tickets; asserts sold == tickets removed from stock), or `npm run loadtest -- 300 100 http://localhost:4000` against 100 GA tickets: exactly 100 succeed.

## Trade-offs and decisions

- **Postgres row-per-ticket vs counters**: row locking makes "same ticket" literal and is simple to reason about. Counters (`UPDATE ... SET available = available - n WHERE available >= n`) are cheaper for pure GA at huge scale; hot-row contention is the cost.
- **`SKIP LOCKED` and false "sold out"**: it gives high throughput with no lock queueing, but a request can find too few *unlocked* tickets while other in-flight transactions hold free ones that might still roll back. On a shortage the service does a plain count: if enough tickets are free-but-locked it is contention, not sold out, so it retries the transaction (up to 4 attempts, jittered backoff, safe because each attempt is a fresh transaction and the idempotency key still applies). Only a genuine shortage returns `409`; persistent contention returns a retryable `503`.
- **No payment step**: out of scope here. With a real provider use a *reserve -> pay -> confirm* flow: `reserved_until` TTL on tickets, a sweeper releases expired holds, and payment webhooks confirm. Keeping payment out of the DB transaction avoids holding row locks during a network call.
- **Money as integer cents**, single USD display via `Intl.NumberFormat`.
- **Auth mocked** via `X-User-Id` header (default `guest`).
- Availability polled every 5s; SSE/WebSocket would be the upgrade.

## What is implemented 

| Topic | In the code | Only described below |
|---|---|---|
| No double-booking | Row locks (`FOR UPDATE SKIP LOCKED`), one transaction, deterministic lock order, concurrency test | |
| Retry safety | `Idempotency-Key` + `UNIQUE (user_id, idempotency_key)` | |
| Contention handling | Bounded retry on false shortages, `503 BUSY_RETRY` | |
| Load balancer integration | Stateless API, `/health` liveness, `/ready` readiness (checks DB) | LB, autoscaling |
| p95 < 500ms | Single short transaction, partial index, pooled connections (20/instance), `npm run loadtest` | Edge termination, regional deploys |
| Multi-AZ, failover, multi-region, CDN, read replicas, PgBouncer, partitioning, rate limiting / waiting room, circuit breakers, alerting | | Everything below |

### Measured locally

Single API instance, Postgres in Docker on one machine, so treat these as indicative only (not 50k-user numbers).

| Scenario | Requests | Concurrency | p50 | p95 | p99 | Result |
|---|---|---|---|---|---|---|
| Normal load (enough stock) | 400 | 50 | 71 ms | 197 ms | 225 ms | 400 booked (`201`) |
| Contention (more requests than tickets) | 300 for 100 GA tickets | 100 | 95 ms | 210 ms | 217 ms | exactly 100 booked (`201`), 200 sold out (`409`), no oversell |

Both runs are under the 500 ms p95 target. Reproduce with `cd backend && npm run loadtest -- <requests> <concurrency> <baseUrl>`.

## Scaling and availability (design discussion, not implemented)

**99.99% (~52 min downtime/year)**
- Stateless API behind a load balancer, multiple instances across 3 AZs, autoscaled; `/health` (liveness) and `/ready` (readiness, verifies DB connectivity) for checks, both implemented.
- Postgres primary with synchronous standby in another AZ and automatic failover (RDS Multi-AZ / Patroni). Point-in-time recovery backups.
- Multi-region: active-passive for writes (inventory has one authority to keep correctness), with cross-region replicas, DNS/anycast failover and tested runbooks. Active-active writes would require partitioning inventory by event/region.
- Timeouts, retries with backoff and jitter (safe thanks to idempotency keys), circuit breakers, graceful degradation (catalog still served from cache if writes are down), canary/rolling deploys, SLO alerting.

**1M DAU, 50k concurrent**
- Peak writes are far lower than 50k concurrent users: most only browse. Reads go through CDN + short TTL cache (1-5s) + read replicas; availability is allowed to be slightly stale since the booking transaction is the source of truth.
- Static frontend on a CDN. Edge termination near global users (GeoDNS/anycast) cuts latency.
- PgBouncer for connection pooling. Partition inventory by event so hot events do not contend with others.
- Flash-sale spikes: virtual waiting room / rate limiting at the edge, and optionally a queue (SQS/Kafka) in front of bookings, with the client polling for result.

**Booking p95 < 500ms**
- One short transaction on indexed rows (partial index `tickets_available_idx`), no cross-service calls inside the lock, pooled connections, API deployed near the DB primary, `SKIP LOCKED` to avoid lock waits.
- Global users pay network latency to the primary region; mitigated by edge TLS termination and keeping the write path to a single round trip.
