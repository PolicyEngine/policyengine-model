import { readdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import nextConfig from '../../next.config';
import { config, LEGACY_COMPARISON_DESTINATIONS, proxy } from '../../proxy';

const ORIGIN = 'https://model.test';

function runProxy(path: string, headers?: HeadersInit) {
  return proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));
}

function headerUrl(response: Response, header: string) {
  const value = response.headers.get(header);
  expect(value).toBeTruthy();
  return new URL(value!, ORIGIN);
}

const countries = ['us', 'uk'];
const mounts = countries.flatMap((country) =>
  [`/${country}`, `/${country}/model`].map((mount) => ({ country, mount })),
);
const pagePaths = readdirSync(resolve(__dirname, '../../app'), { encoding: 'utf8', recursive: true })
  .map((file) => file.split(sep).join('/'))
  .filter((file) => /(^|\/)page\.[jt]sx?$/.test(file))
  .map((file) => `/${file.replace(/(^|\/)page\.[jt]sx?$/, '')}`)
  .sort();
const queryStrings = [
  '',
  '?embed=true',
  '?tag=one&tag=two&empty=',
  '?q=two%20words&encoded=%2F%2B%26&name=%E2%82%AC',
  '?compare=none&keep=1&compare=us',
];

function underMount(mount: string, path: string) {
  return path === '/' ? mount : `${mount}${path}`;
}

function expectRewrite(response: Response, target: string, country: string) {
  expect(response.status).toBe(200);
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.get('x-middleware-rewrite')).toBe(`${ORIGIN}${target}`);
  expect(response.headers.get('x-middleware-override-headers')?.split(',')).toContain('x-pe-country');
  expect(response.headers.get('x-middleware-request-x-pe-country')).toBe(country);
}

function expectNext(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('x-middleware-next')).toBe('1');
  expect(response.headers.get('location')).toBeNull();
  expect(response.headers.get('x-middleware-rewrite')).toBeNull();
  expect(response.headers.get('x-middleware-request-x-pe-country')).toBeNull();
}

describe('country proxy', () => {
  it.each([
    ['/us/programs-us.json', '/programs-us.json'],
    ['/us/programs-uk.json', '/programs-uk.json'],
    ['/uk/programs-us.json', '/programs-us.json'],
    ['/uk/programs-uk.json', '/programs-uk.json'],
    ['/us/model/programs-us.json', '/programs-us.json'],
    ['/us/model/programs-uk.json', '/programs-uk.json'],
    ['/uk/model/programs-us.json', '/programs-us.json'],
    ['/uk/model/programs-uk.json', '/programs-uk.json'],
    ['/uk/param-tree-uk.json', '/param-tree-uk.json'],
    ['/uk/model/param-tree-uk.json', '/param-tree-uk.json'],
    ['/us/model/param-tree-us.json', '/param-tree-us.json'],
    ['/uk/variable-modules-uk.json', '/variable-modules-uk.json'],
    ['/uk/model/variable-modules-uk.json', '/variable-modules-uk.json'],
  ])('matches and rewrites the registry snapshot at %s', (path, expected) => {
    expect(unstable_doesMiddlewareMatch({ config, url: `${ORIGIN}${path}` })).toBe(true);

    const response = runProxy(path);
    const rewrite = headerUrl(response, 'x-middleware-rewrite');
    expect(rewrite.pathname).toBe(expected);
  });

  it.each([
    '/programs-us.json',
    '/us/model/logo.svg',
    '/us/model/programs-ca.json',
    '/uk/model/param-tree-ca.json',
    '/us/model/variable-modules-us.json',
    '/_next/static/chunks/main.js',
  ])('keeps unrelated static paths outside the proxy: %s', (path) => {
    expect(unstable_doesMiddlewareMatch({ config, url: `${ORIGIN}${path}` })).toBe(false);
  });

  it('rewrites /us/model routes to internal app paths', () => {
    const response = runProxy('/us/model/rules/coverage?compare=all');
    const rewrite = headerUrl(response, 'x-middleware-rewrite');

    expect(rewrite.pathname).toBe('/rules/coverage');
    expect(rewrite.searchParams.get('compare')).toBe('all');
  });

  it('redirects mounted legacy comparison URLs under /us/model', () => {
    const response = runProxy('/us/model/comparison/modeling');
    const location = headerUrl(response, 'location');

    expect(response.status).toBe(308);
    expect(location.pathname).toBe('/us/model');
    expect(location.searchParams.get('compare')).toBe('all');
  });

  it('redirects standalone legacy comparison URLs under the country prefix', () => {
    const response = runProxy('/uk/comparison/coverage');
    const location = headerUrl(response, 'location');

    expect(response.status).toBe(308);
    expect(location.pathname).toBe('/uk/rules/coverage');
    expect(location.searchParams.get('compare')).toBe('all');
  });

  it('keeps the legacy comparison sources and destinations in sync', async () => {
    const redirects = await nextConfig.redirects!();
    const comparisonRedirects = redirects
      .filter(({ source }) => source === '/comparison' || source.startsWith('/comparison/'))
      .map(({ source, destination }) => [source, destination]);
    expect(comparisonRedirects.sort()).toEqual(Object.entries(LEGACY_COMPARISON_DESTINATIONS).sort());
  });

  const internalPaths = [
    ...pagePaths, '/rules/coverage/federal', '/data/pipeline/inputs',
    '/modeling', '/models/x', '/comparisonx', '/caf%C3%A9',
  ];
  it.each(mounts.flatMap(({ country, mount }) => internalPaths.flatMap((path) =>
    queryStrings.map((query) => ({ country, path, query, request: underMount(mount, path) + query })),
  )))('rewrites $request with URL country $country', ({ country, path, query, request }) => {
    const response = runProxy(request, { 'x-pe-country': country === 'us' ? 'uk' : 'us' });
    expectRewrite(response, path + query, country);
  });

  it.each(mounts.flatMap(({ country, mount }) =>
    Object.entries(LEGACY_COMPARISON_DESTINATIONS).flatMap(([source, destination]) =>
      queryStrings.map((query) => ({ country, mount, destination, request: mount + source + query })),
    ),
  ))('redirects $request once under its original mount', ({ country, mount, destination, request }) => {
    const response = runProxy(request);
    expect(response.status).toBe(308);
    expect(response.headers.get('x-middleware-rewrite')).toBeNull();
    const location = headerUrl(response, 'location');
    const destinationPath = new URL(destination, ORIGIN).pathname;
    expect(location.origin).toBe(ORIGIN);
    expect(location.pathname).toBe(underMount(mount, destinationPath));
    expect(location.searchParams.getAll('compare')).toEqual(['all']);
    const otherParams = (url: URL) => [...url.searchParams].filter(([key]) => key !== 'compare');
    expect(otherParams(location)).toEqual(otherParams(new URL(request, ORIGIN)));
    expectRewrite(runProxy(location.pathname + location.search), destinationPath + location.search, country);
  });

  it.each(['/us/comparison/', '/us/model/comparison/coverage/', '/us/model/', '/us/'])(
    'handles the trailing slash on %s like its slashless form', (path) => {
      const withSlash = runProxy(path);
      const withoutSlash = runProxy(path.slice(0, -1));
      expect({ status: withSlash.status, headers: [...withSlash.headers] })
        .toEqual({ status: withoutSlash.status, headers: [...withoutSlash.headers] });
    },
  );

  it.each(['/usa', '/us-states', '/ukraine', '/US/model'])('leaves the country near-miss %s alone', (path) => {
    expectNext(runProxy(path));
  });

  it.each([
    ['/us/modeling', '/modeling'],
    ['/us/models/x', '/models/x'],
    ['/us/model/comparisonx', '/comparisonx'],
  ])('rewrites the real prefix on %s and keeps the near-miss segment', (path, target) => {
    expectRewrite(runProxy(path), target, 'us');
  });

  it.each(['/rules', '/rules?country=us'])('passes the unprefixed request through at %s', (path) => {
    const request = new NextRequest(`${ORIGIN}${path}`, { headers: { 'x-pe-country': 'uk' } });
    const response = proxy(request);
    expectNext(response);
    // Without overrides, the app receives the original, client-supplied country hint.
    expect(response.headers.get('x-middleware-override-headers')).toBeNull();
    expect(request.headers.get('x-pe-country')).toBe('uk');
  });

  it.each(mounts.flatMap(({ mount }) => pagePaths.map((path) => underMount(mount, path))))(
    'matches the App Router page at %s', (url) => {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
    },
  );

  const assets = [
    '/logo.svg', '/nested/chunk.js', '/styles.css', '/robots.txt', '/other.json',
    '/programs-ca.json', '/param-tree-ca.json', '/nested/programs-us.json', '/param-tree-uk.json.bak',
  ];
  it.each(mounts.flatMap(({ mount }) => assets.map((path) => mount + path)))(
    'excludes unrelated assets at %s', (url) => {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false);
    },
  );

  it.each(mounts.flatMap(({ mount }) => countries.flatMap((registry) =>
    ['programs', 'param-tree'].map((kind) => `${mount}/${kind}-${registry}.json`),
  )))('matches the JSON snapshot exception at %s', (url) => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true);
  });
});
