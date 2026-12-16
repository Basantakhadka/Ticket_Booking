# Concert Ticket Booking

A small web app for booking concert tickets. People can see what is still available, pick how many tickets they want in each tier, enter their details and book. The most important rule: **the same ticket can never be sold to two people**, even if they click "Book" at the exact same moment.

**Tech:** React + TypeScript (frontend), Node.js + TypeScript with Express (backend), PostgreSQL (database).

| Tier | Price |
|---|---|
| VIP | $100 |
| Front Row | $50 |
| General Admission (GA) | $10 |

All prices are shown in US dollars, whatever country the visitor is in. Users are mocked and there is no login.

---

## How to run it

You need **Node 24.24.0** (run `nvm install && nvm use`, it reads the `.nvmrc` file) and **Docker**.

**1. Start the database**

```bash
docker compose up -d
```

This starts PostgreSQL with a database called `ticket_booking` on port 5434. If that port is already taken, use another one: `DB_PORT=5435 docker compose up -d`, then put the same `DB_PORT=5435` in `backend/.env`.

**2. Start the backend** (in a terminal)

```bash
cd backend
cp .env.example .env     # the defaults already match the Docker database
npm install
npm run migrate          # creates the tables and adds 50 VIP, 100 Front Row and 500 GA tickets
npm run dev
```

**3. Start the frontend** (in a second terminal)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**, choose your tickets and book them.

Good to know:
- `npm run migrate` is safe to run again, it will not duplicate tickets.
- To use a different PostgreSQL server, change the `DB_*` values in `backend/.env`.
- Frontend requests to `/api` are forwarded to the backend automatically, so there is nothing to configure there.

### Tests and load test

```bash
cd backend
npm test                                          # needs the database running
npm run loadtest -- 400 50 http://localhost:4000  # 400 requests, 50 at a time
```

- The **test** sends more booking requests at the same time than there are VIP tickets, then checks that no ticket was sold twice.
- The **load test** books tickets many times in a row and prints how fast it was (p50, p95, p99) and which status codes came back. The booking API is checked against the goal of p95 under 500ms.

The load test uses up tickets. To put everything back in stock and delete all bookings, run this on the database:

```sql
UPDATE tickets SET booking_id = NULL;
DELETE FROM bookings;
```

---

## What the app does

1. **Tickets page:** shows each tier with its price and how many are left (refreshed every 5 seconds). Choose a quantity for one or more tiers.
2. **Confirm page:** enter name, email, phone and country, check the total, and book.
3. **Confirmation page:** shows the booking details and lets you download them as a PDF.

### API

| Endpoint | What it does |
|---|---|
| `GET /api/tickets` | Lists the tiers with price and tickets still available |
| `POST /api/bookings` | Books tickets. Needs an `Idempotency-Key` header (explained below) |
| `GET /api/bookings/:id` | Returns the details of one booking |
| `GET /health` | "Is the server running?" |
| `GET /ready` | "Can the server reach the database?" (answers `503` if not) |

Answers to a booking request: `201` booked, `200` the same request was already done earlier (you get the original booking back), `409` sold out, `503` too busy right now, please try again.

### Project layout

```
backend/src
  domain/tiers.ts          the three tiers and their prices (stored in cents)
  db/                      database connection, table definitions, setup script
  modules/catalog/         GET /api/tickets
  modules/booking/         booking API and the main booking logic
  middleware/              mock user, error handling, request logging
backend/scripts/           load test
frontend/src
  pages/                   tickets, confirm and confirmation pages
  components/              ticket list with quantity inputs
  api/client.ts            all calls to the backend
```

---

## How double-booking is prevented

Every single ticket is its own row in the `tickets` table. A ticket with no `booking_id` is still available. Booking tickets happens inside **one database transaction**, which means it either fully succeeds or leaves no trace.

1. **Safe retries (idempotency).** The frontend creates a random key for each booking attempt and sends it with the request. The database allows each key only once (`UNIQUE (user_id, idempotency_key)`). If someone double-clicks or the network retries the request, they get the original booking back instead of a second one.
2. **Locking the tickets.** The backend picks the free tickets with `SELECT ... FOR UPDATE SKIP LOCKED`. While one booking holds a ticket, the database makes every other booking skip it and pick different tickets. So two people can never grab the same ticket. If there are not enough tickets left, the booking fails with "sold out".
3. **Same lock order every time.** When a booking includes several tiers, they are always processed in the same order. This stops two bookings from waiting on each other forever (a deadlock).
4. **All or nothing.** If anything fails halfway, the whole booking is rolled back and no ticket stays reserved.

The main code is in `backend/src/modules/booking/booking.service.ts`, with comments explaining each step. The test in `booking.concurrency.test.ts` proves it by firing many requests at once.

---

## Decisions and trade-offs

- **One row per ticket instead of a counter.** It is easy to understand and "the same ticket" is literal. A counter (`available = available - 1`) is faster for huge general-admission sales, but every buyer fights over a single row. For this app clarity wins.
- **`SKIP LOCKED` can cause a false "sold out".** If many people book at once, a request may see "not enough tickets" only because other bookings are holding them for a moment, and those might still be cancelled. To avoid wrongly telling someone "sold out", the backend counts the free tickets again. If enough exist but are temporarily locked, it simply retries the booking (up to 4 times, with a short random wait). Only a real shortage returns `409`. If it is still too busy, the user gets a friendly "try again" (`503`).
- **No payment.** It was out of scope. In a real system I would reserve tickets for a few minutes first, take the payment, and then confirm, instead of holding database locks while waiting for a payment provider.
- **Money is stored in cents** (whole numbers) to avoid rounding errors, and shown in USD.
- **No login.** The user is a mock value taken from an optional `X-User-Id` header (default `guest`).
- **Availability uses polling** (every 5 seconds). WebSockets or server-sent events would update instantly, but polling is simpler.

---

## What is built and what is only a plan

| Topic | Built in the code | Only described below |
|---|---|---|
| No double-booking | Row locks, one transaction, fixed lock order, concurrency test | |
| Safe retries | Idempotency key, unique in the database | |
| Busy periods | Automatic retry, `503` "try again" answer | |
| Health checks | Stateless server, `/health` and `/ready` | Load balancer, autoscaling |
| Fast bookings (p95 < 500ms) | One short transaction, index on free tickets, connection pool, load test | CDN and servers close to users |
| Measured on my laptop | 400 bookings, 50 at a time: p50 71ms, p95 197ms, p99 225ms. 300 requests for 100 tickets: exactly 100 sold, 200 told "sold out", nothing oversold | Real numbers at 50,000 users |
| Multiple data centres, failover, CDN, read replicas, connection pooler, waiting room, alerts | | Everything in the next section |

The measurements come from one server and a database in Docker on one machine, so treat them as a rough indication, not a guarantee.

---

## How this would scale (plan, not built)

The assignment asks us to describe this, not to build it.

### 99.99% availability (about 52 minutes of downtime per year)

- Run **several copies of the API** across 3 data centres (availability zones) behind a load balancer, with autoscaling. The load balancer uses `/health` and `/ready` to stop sending traffic to a broken copy. This works because the API keeps nothing in memory.
- Run **PostgreSQL with a standby copy** in another zone that takes over automatically if the main one fails (for example AWS RDS Multi-AZ or Patroni), plus regular backups with point-in-time restore.
- For **several regions**, keep one main region for writes so there is one source of truth for tickets, with copies in other regions and automatic DNS failover. Practice the failover regularly. Writing in several regions at once would mean splitting tickets by event or region.
- Use **timeouts, retries with waiting, and circuit breakers**. Retries are safe because of idempotency keys. If bookings are down, the ticket list can still be served from a cache. Deploy gradually (canary or rolling) and set up alerts on error rate and speed.

### 1 million users a day, 50,000 at the same time

- Most visitors only browse, so **writes are much smaller than 50,000 at once**. Browsing goes through a CDN, a short cache (1 to 5 seconds) and read replicas. Slightly outdated counts are fine, because the booking transaction always has the final say.
- Serve the **frontend from a CDN** so it loads fast anywhere in the world.
- Put **PgBouncer** in front of the database so thousands of requests share a small number of connections, and split tickets by event so one popular event does not slow down the others.
- For a **flash sale**, add a virtual waiting room and rate limits at the edge, and optionally a queue in front of bookings where the page checks for the result.

### Booking in under 500ms (p95)

- The booking is **one short transaction** on an indexed set of free tickets, with no calls to other services while tickets are locked. Connections are pooled, the API runs close to the database, and `SKIP LOCKED` avoids waiting in line.
- Users far from the main region add some network delay. Terminating the connection close to them and keeping booking to a single round trip keeps that small.
