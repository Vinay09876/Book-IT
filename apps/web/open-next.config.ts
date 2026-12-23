import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Cached pages and "use cache" data live in R2 (bucket "bookit-web-cache"; free: 1M writes and
// 10M reads a month, objects expire after 30 days). It replaced Workers KV, whose free plan allows
// only 1,000 writes a day. The regional cache keeps hot entries in each data centre's Cache API
// (free, fast), so most visits don't read R2 at all.
// Needed on Workers: without a real cache, Cache Components renders hang.
// The memory queue refreshes stale pages in their own sub-request (via WORKER_SELF_REFERENCE),
// not inside a visitor's request; the default "dummy" queue doesn't refresh them properly.
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: "long-lived" }),
  queue: memoryQueue,
});
