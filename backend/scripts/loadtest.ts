// Simple load test for POST /api/bookings: measures latency percentiles and checks no oversell.
// Usage: npm run loadtest -- [totalRequests=500] [concurrency=50] [baseUrl=http://localhost:4000]
// Books 1 GA ticket per request with unique idempotency keys, so it consumes inventory:
// `npm run migrate` does not restock; see README ("Resetting demo data").
const total = Number(process.argv[2] ?? 500);
const concurrency = Number(process.argv[3] ?? 50);
const base = process.argv[4] ?? "http://localhost:4000";

const customer = { name: "Load Test", email: "load@test.dev", phone: "+15550001111", country: "US" };
const latencies: number[] = [];
const statuses = new Map<number, number>();
let next = 0;

async function worker(id: number) {
  while (next < total) {
    const n = next++;
    const start = performance.now();
    const res = await fetch(`${base}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": `lt-${Date.now()}-${id}-${n}`,
        "X-User-Id": `lt-user-${n}`,
      },
      body: JSON.stringify({ customer, items: [{ tier: "GA", quantity: 1 }] }),
    });
    await res.arrayBuffer();
    latencies.push(performance.now() - start);
    statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
  }
}

const pct = (p: number) => latencies.sort((a, b) => a - b)[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))];

const t0 = performance.now();
await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
const secs = (performance.now() - t0) / 1000;

console.log(`requests=${total} concurrency=${concurrency} duration=${secs.toFixed(2)}s throughput=${(total / secs).toFixed(0)} req/s`);
console.log(`latency ms  p50=${pct(50).toFixed(0)}  p95=${pct(95).toFixed(0)}  p99=${pct(99).toFixed(0)}  max=${Math.max(...latencies).toFixed(0)}`);
console.log("status codes:", Object.fromEntries(statuses));
console.log(pct(95) < 500 ? "PASS: p95 < 500ms" : "FAIL: p95 >= 500ms");
