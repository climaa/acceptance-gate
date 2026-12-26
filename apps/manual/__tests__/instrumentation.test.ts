import { resolve } from 'node:path';

import { checkInstrumentation } from '@gate/next-kit/checks';
import { vi } from 'vitest';

// Mocked here because this app is what resolves them. This suite is about which branch
// the wiring took, and a real `@sentry/node` would start OpenTelemetry inside a unit test.
const sdks = vi.hoisted(() => ({ node: {}, browser: {} }));
vi.mock('@sentry/node', () => sdks.node);
vi.mock('@sentry/browser', () => sdks.browser);

checkInstrumentation({
  root: resolve(import.meta.dirname, '..'),
  sdks,
  server: () => import('../instrumentation'),
  browser: () => import('../instrumentation-client'),
});
