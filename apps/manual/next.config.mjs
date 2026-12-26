/** @type {import('next').NextConfig} */
const nextConfig = {
  // Load-bearing here rather than merely tidy. Every page is built by reading
  // `.feature` files that live outside this workspace, in `apps/e2e`. That is
  // safe only while every route prerenders: the read happens on the builder,
  // where the whole monorepo is checked out, and nothing has to ship in a
  // function bundle. A route that started reading request data would go dynamic
  // and then 500 in production on a path no bundler can trace. This flag turns
  // "everything prerenders" from an assumption into a build-time check.
  cacheComponents: true,
  partialPrefetching: true,
  // Deliberately NOT `typedRoutes`, for the reason apps/visual-diff-ui records
  // at length: the design system's `Link` forwards `ComponentPropsWithoutRef<E>`,
  // which collapses next/link's route type parameter to `unknown`, so the
  // checked type is `RouteImpl<unknown>` — satisfiable by a literal href and by
  // no template literal at all. Every link in this app is `` `/${slug}` `` into
  // the one dynamic segment, so the flag rejects all three and the only way to
  // pass is a cast at every call site. A cast is not a check.
  //
  // The slugs are guarded anyway, and better: they come from one array that
  // `generateStaticParams` and `findManualPage` both read, and `sync.test.ts`
  // asserts each one resolves to a feature that parses.
  // The design system and the manual's kit ship as uncompiled TypeScript
  // (source-direct).
  transpilePackages: [
    '@gate/logger',
    '@gate/manual-kit',
    '@gate/next-kit',
    '@gate/ui',
    '@gate/ui-extend',
  ],
  env: {
    // Defined even when unset, so a build with no DSN drops the browser's SDK
    // instead of shipping it to every reader: apps/blog/next.config.mjs has why.
    NEXT_PUBLIC_BUGSINK_DSN: process.env.NEXT_PUBLIC_BUGSINK_DSN ?? '',
    // The commit the root layout states (`app-commit`), fixed when the build runs: a
    // page rendered again later would otherwise read it off the server's environment,
    // and name whatever that holds. Unset is `''`, which prints no tag.
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? '',
  },
  experimental: {
    optimizePackageImports: ['@gate/ui', '@gate/ui-extend'],
  },
  // The site card reads the display face with `readFile` off a path no bundler
  // can follow statically. Name the file so the function ships the bytes if the
  // card ever renders on demand, instead of 500ing — apps/blog learnt it (#495).
  outputFileTracingIncludes: {
    '/og/site.png': ['../../packages/ui-extend/src/fonts/og/Fraunces9pt-SemiBold.ttf'],
  },
};

export default nextConfig;
