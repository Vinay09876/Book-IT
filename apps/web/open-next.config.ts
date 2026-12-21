import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";

// Cached pages and "use cache" data live in Workers KV (free: 100k reads, 1k writes per day).
// Needed on Workers: without a real cache, Cache Components renders hang.
export default defineCloudflareConfig({ incrementalCache: kvIncrementalCache });
