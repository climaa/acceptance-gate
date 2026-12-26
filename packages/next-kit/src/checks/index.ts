/**
 * The cases every app holds its own wiring to: each app's suite calls these with its own
 * modules, so what is checked is the app and not the kit.
 */
export { checkInstrumentation } from './instrumentation';
export { BEACON_MARK, checkPageViews } from './page-views';
export { checkReleaseTags } from './release-tags';
