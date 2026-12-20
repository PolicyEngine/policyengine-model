import { NextRequest, NextResponse } from 'next/server';

/**
 * Country routing for the model app.
 *
 * Two integration paths:
 *
 *   1. Embedded in policyengine-app-v2 at `/{countryId}/model/...`:
 *      v2's rewrite strips the prefix, so this app sees plain
 *      `/{path}`. v2 forwards `?country=us|uk` so client components
 *      (and `useCountry`) can read it. Server components also accept
 *      the `x-pe-country` header set below.
 *
 *   2. Standalone preview at `/us/{path}` or `/uk/{path}`: this proxy
 *      rewrites to `/{path}` and injects `x-pe-country` so the same
 *      server code path works. It also accepts the production public
 *      mount shape `/us/model/{path}` so shareable URLs work when this
 *      app is run outside policyengine-app-v2.
 *
 * Country is never "all" — every comparison page is scoped to one
 * country, matching the rules-coverage tab. Default is `us` when no
 * signal is present.
 *
 * Legacy `/comparison/*` URLs (from before the comparison was unified
 * into the model page via `?compare=`) are redirected to their new
 * model-section homes here for country-prefixed URLs. The unprefixed
 * URLs are handled by next.config redirects.
 */

/**
 * Old /comparison/* path → new model-section path with `?compare=all`.
 * Keep in sync with the `redirects()` block in `next.config.ts`, which
 * handles the same paths when no country prefix is present.
 */
export const LEGACY_COMPARISON_DESTINATIONS: Record<string, string> = {
  '/comparison': '/?compare=all',
  '/comparison/coverage': '/rules/coverage?compare=all',
  '/comparison/modeling': '/?compare=all',
  '/comparison/methods': '/data/calibration?compare=all',
  '/comparison/transparency': '/?compare=all',
  '/comparison/freshness': '/?compare=all',
  '/comparison/artifacts': '/?compare=all',
  '/comparison/usage': '/?compare=all',
};

export function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const match = pathname.match(/^\/(us|uk)(\/.*)?$/);

  // 1. Unprefixed requests fall through with their original headers.
  if (!match) return NextResponse.next();

  const country = match[1];
  const rawRest = match[2] ?? '/';
  const hasModelMount =
    rawRest === '/model' || rawRest.startsWith('/model/');
  const rest = hasModelMount
    ? rawRest.slice('/model'.length) || '/'
    : rawRest;
  const publicBase = hasModelMount ? `/${country}/model` : `/${country}`;

  // 2. Legacy comparison links redirect within their original mount.
  const dest = LEGACY_COMPARISON_DESTINATIONS[rest.replace(/\/$/, '')];
  if (dest) {
    const url = new URL(req.url);
    const [path, query] = dest.split('?');
    url.pathname = `${publicBase}${path}`.replace(/\/$/, '');
    // Merge the legacy `?compare=all` into existing search params.
    if (query) {
      for (const [k, v] of new URLSearchParams(query)) {
        url.searchParams.set(k, v);
      }
    }
    return NextResponse.redirect(url, 308);
  }

  // 3. Default: rewrite /us/foo/bar or /us/model/foo/bar -> /foo/bar
  //    (preserving search params) and inject the country header. The
  //    browser URL still shows the public prefix, which client-side
  //    routing preserves after hydration.
  const url = req.nextUrl.clone();
  url.pathname = rest;

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-pe-country', country);

  return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
}

export const config = {
  // Registry snapshots, their parameter trees and the UK variable module map
  // need country-prefix rewrites even though they are assets.
  matcher: [
    '/((?!_next|.*\\..*).*)',
    '/:country(us|uk)/programs-:registry(us|uk).json',
    '/:country(us|uk)/model/programs-:registry(us|uk).json',
    '/:country(us|uk)/param-tree-:registry(us|uk).json',
    '/:country(us|uk)/model/param-tree-:registry(us|uk).json',
    '/:country(us|uk)/variable-modules-:registry(uk).json',
    '/:country(us|uk)/model/variable-modules-:registry(uk).json',
  ],
};
