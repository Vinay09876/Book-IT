import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Cached pages and "use cache" data live in Workers KV (free: 100k reads, 1k writes per day).
// Needed on Workers: without a real cache, Cache Components renders hang.
// The memory queue refreshes stale pages in their own sub-request (via WORKER_SELF_REFERENCE),
// not inside a visitor's request; the default "dummy" queue doesn't refresh them properly.
export default defineCloudflareConfig({ incrementalCache: kvIncrementalCache, queue: memoryQueue });
