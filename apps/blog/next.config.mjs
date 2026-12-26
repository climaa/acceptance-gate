/** @type {import('next').NextConfig} */
const nextConfig = {
  // Every route here is built before a request exists, so the whole site is
  // prerenderable and nothing reads request data. The flag makes that a checked
  // property rather than a description: a route that starts reading cookies or
  // headers fails the build instead of quietly becoming dynamic.
  //
  // "Built from the filesystem" was true of every route until /changelog, which
  // is built from a GitHub fetch. That does not weaken the claim, it is held to
  // it: under this flag an uncached fetch during a prerender is a build error,
  // so the fetch had to go inside a `'use cache'` scope to exist at all, and the
  // route prerenders as static like the rest. See lib/releases.ts.
  cacheComponents: true,
  // A link warms the shared App Shell rather than its whole destination, so the
  // index stops prefetching a full payload per post and per tag chip. Adopted
  // with no per-link exceptions: nothing here passes `prefetch`, so no link was
  // relying on the old behaviour of fetching everything ahead of the click.
  partialPrefetching: true,
  // Every `href` in this app is a literal, and the design system forwards its
  // `as` target's own props (packages/ui/src/atoms/Link/Link.tsx), so
  // `<Link as={NextLink} href="/blog">` is checked against the route tree even
  // though `@gate/ui` never imports next. Free here: the flag costs this app no
  // casts at all. apps/visual-diff-ui declines it, and says there why.
  typedRoutes: true,
  // The design system ships as uncompiled TypeScript (source-direct).
  transpilePackages: ['@gate/logger', '@gate/next-kit', '@gate/ui', '@gate/ui-extend'],
  // Defined so it can be ELIMINATED. Next inlines a `NEXT_PUBLIC_*` read only
  // when the variable exists; an absent one is left as a live `process.env`
  // lookup, so `instrumentation-client.ts`'s DSN guard stays a runtime branch
  // and the `@sentry/browser` chunk behind its dynamic import is loaded on
  // every page — 438 KB, measured, to decide not to report. Normalising unset
  // to `''` makes the guard `if ('')`, which the bundler drops along with the
  // import, the chunk, and the instrumentation entry itself.
  env: {
    NEXT_PUBLIC_BUGSINK_DSN: process.env.NEXT_PUBLIC_BUGSINK_DSN ?? '',
    // The commit the root layout states (`app-commit`), fixed when the build runs: a
    // page rendered again later would otherwise read it off the server's environment,
    // and name whatever that holds. Unset is `''`, which prints no tag.
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
  },
  experimental: {
    // Posts are read from the filesystem at build time.
    optimizePackageImports: ['@gate/ui', '@gate/ui-extend'],
  },
  // Every card for a known slug is prerendered, but /og/blog/<unknown>.png stays
  // reachable and renders on demand — and it reads the display face with
  // `readFile` off a path no bundler can follow statically. Name the file so the
  // deployed function ships the bytes instead of 500ing on the first such request.
  outputFileTracingIncludes: {
    '/og/blog/[card]': ['../../packages/ui-extend/src/fonts/og/Fraunces9pt-SemiBold.ttf'],
  },
  // /sobre-mi was a published, nav-linked URL before the route segment was
  // translated. Renaming the directory alone would start 404ing it.
  async redirects() {
    return [
      { source: '/sobre-mi', destination: '/about', permanent: true },
      // Page 1 of the index is /blog. One page, one address: the control never
      // links here, and a reader who edits the number down lands on the index
      // rather than on a second copy of it.
      { source: '/blog/page/1', destination: '/blog', permanent: true },
    ];
  },
};

export default nextConfig;
