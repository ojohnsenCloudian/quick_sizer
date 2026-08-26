/**
 * Returns the public-facing base URL of this server.
 *
 * Priority:
 *  1. BASE_URL env var  — set in docker-compose for production
 *  2. X-Forwarded-Host  — set by reverse proxies (nginx, Caddy, etc.)
 *  3. request.url       — correct in local dev, wrong behind a proxy
 */
export function getBaseUrl(request: Request): string {
  if (process.env.BASE_URL) {
    return process.env.BASE_URL.replace(/\/$/, "");
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = (request.headers.get("x-forwarded-proto") ?? "https").split(",")[0].trim();
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost.split(",")[0].trim()}`;
  }

  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}
