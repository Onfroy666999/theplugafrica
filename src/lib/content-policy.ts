// The Content-Security-Policy every page is sent (issues #191, #201). Edge-safe: the middleware builds it per request.
//
// Scripts run only when they come from this site, carry this request's nonce (Next.js adds it to its own inline
// scripts), or are Cloudflare Turnstile's. A script planted in the page by an attacker has no nonce, so the browser
// refuses it. Also: nobody may frame the site, plugins are off, and a planted <base> can't redirect links.

export const NONCE_HEADER = "x-nonce";

export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export function contentPolicy(nonce: string) {
  // The development server evaluates code for hot reloading; production never does.
  const dev = process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : "";
  return [`script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com${dev}`, "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'"].join("; ");
}
