// @ts-expect-error — plain .mjs with JSDoc types, no declaration file.
import * as gitEnv from '../gate/git-env.mjs';

const AMBIENT_GIT_VARIABLES: string[] = gitEnv.AMBIENT_GIT_VARIABLES;
const { dropAmbientGit, withoutAmbientGit } = gitEnv;

describe('the git variables a hook exports', () => {
  beforeEach(() => {
    for (const name of AMBIENT_GIT_VARIABLES) vi.stubEnv(name, '/somewhere/.git');
    vi.stubEnv('GIT_TERMINAL_PROMPT', '0');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('withoutAmbientGit leaves them out of the copy and in this process', () => {
    // Act
    const env = withoutAmbientGit();

    // Assert
    expect(AMBIENT_GIT_VARIABLES.filter((name) => name in env)).toEqual([]);
    expect(env.GIT_TERMINAL_PROMPT).toBe('0');
    expect(process.env.GIT_DIR).toBe('/somewhere/.git');
  });

  it('dropAmbientGit removes them from this process, and only them', () => {
    // Act
    dropAmbientGit();

    // Assert
    expect(AMBIENT_GIT_VARIABLES.filter((name) => name in process.env)).toEqual([]);
    expect(process.env.GIT_TERMINAL_PROMPT).toBe('0');
  });
});
