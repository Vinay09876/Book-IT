import type { Instrumentation } from "next";

/**
 * Website errors (a page or server action that failed to render) as one JSON line in Cloudflare's
 * Workers logs: dashboard → Workers → bookit-web → Logs, search "web_error".
 * API failures: see request-log.ts and `npm run logs:failures`.
 */
export const onRequestError: Instrumentation.onRequestError = (err, request, context) => {
  const e = err as Error & { digest?: string };
  console.error(
    JSON.stringify({
      ev: "web_error",
      path: request.path,
      method: request.method,
      route: context.routePath,
      type: context.routeType,
      // Next shows this digest on its error page; search it here to find the cause.
      digest: e.digest ?? null,
      message: e.message?.slice(0, 500),
      stack: e.stack?.slice(0, 2000),
    }),
  );
};
