import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

const config = [
  // `eslint .` lints everything not ignored. These are build output, never linted.
  { ignores: ['.next/**', '.next-*/**', '.turbo/**', 'next-env.d.ts'] },
  ...nextCoreWebVitals,
  {
    files: [
      'lib/**/*.{ts,tsx}',
      // Root-level, and shipped: Next loads both before any app code runs.
      'instrumentation.ts',
      'instrumentation-client.ts',
    ],
    rules: { 'no-console': 'error' },
  },
];

export default config;
