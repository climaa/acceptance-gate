// Runs before every suite of vitest.sandcastle.config.mts: the fixtures there
// create, commit to and delete scratch repositories, and must never inherit one.

// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import { dropAmbientGit } from '../gate/git-env.mjs';

dropAmbientGit();
