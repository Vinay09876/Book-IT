import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Phase 3: enable the R2 incremental cache so ISR pages persist across deploys/instances:
// import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
// export default defineCloudflareConfig({ incrementalCache: r2IncrementalCache });
export default defineCloudflareConfig();
