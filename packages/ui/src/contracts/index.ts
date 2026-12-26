/**
 * The rules a package of components keeps, each run by a test of the package itself:
 * this one and `ui-extend` keep the first three over their own files. `tokenContract` is
 * `ui-extend`'s alone, over the tokens it declares and the shared components that read them.
 */
export { captureContract } from './capture';
export { stylesheetContract } from './stylesheets';
export { tokenContract } from './tokens';
export { viewportContract } from './viewport';
