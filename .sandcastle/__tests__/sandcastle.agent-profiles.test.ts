import {
  PROFILES,
  agentFor,
  assertEnvOverridesValid,
  effectiveProfile,
} from '../sandcastle-agent-profiles.mts';
import { MODEL_ALIASES, type Role } from '../sandcastle-model-overrides.mts';

const ROLES = Object.keys(PROFILES) as Role[];

// `effectiveProfile` reads the real environment, so a shell that exports one of
// these would otherwise decide the result.
beforeEach(() => {
  for (const role of ROLES) {
    vi.stubEnv(`SC_${role.toUpperCase()}_MODEL`, undefined);
    vi.stubEnv(`SC_${role.toUpperCase()}_EFFORT`, undefined);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/**
 * What is being protected: the allowlist only validates OVERRIDES. A PROFILES
 * default goes to the CLI's `--model` flag unchecked, so a typo there (say
 * `claude-sonnet5-5`) would pass the typecheck and every resolver test, then
 * fail inside the last sandbox of a run — after the earlier roles have spent
 * their tokens. Importing PROFILES is safe here for the same reason as in
 * sandcastle.merge-branch-line.test.ts.
 */

describe('PROFILES', () => {
  it.each(Object.entries(PROFILES))(
    'pins %s to an allowlisted model',
    (_role, profile) => {
      // Arrange
      const allowlisted = Object.values(MODEL_ALIASES);

      // Act
      const isAllowlisted = allowlisted.includes(profile.model);

      // Assert
      expect(isAllowlisted).toBe(true);
    },
  );
});

describe('effectiveProfile', () => {
  it.each(ROLES)('gives %s its pinned profile when nothing overrides it', (role) => {
    // Arrange & Act
    const profile = effectiveProfile(role);

    // Assert
    expect(profile).toEqual(PROFILES[role]);
  });

  it("applies the role's own environment variables, not another role's", () => {
    // Arrange
    vi.stubEnv('SC_MERGER_MODEL', 'sonnet-5');
    vi.stubEnv('SC_REVIEWER_EFFORT', 'high');

    // Act
    const profile = effectiveProfile('merger');

    // Assert
    expect(profile).toEqual({ model: 'claude-sonnet-5', effort: 'low' });
  });

  it('lets an issue label beat the environment', () => {
    // Arrange
    vi.stubEnv('SC_IMPLEMENTER_MODEL', 'sonnet-5-5');
    vi.stubEnv('SC_IMPLEMENTER_EFFORT', 'high');

    // Act
    const profile = effectiveProfile('implementer', { model: 'claude-opus-5' });

    // Assert
    expect(profile).toEqual({ model: 'claude-opus-5', effort: 'high' });
  });

  it('throws, naming the role, when a label and the environment do not combine', () => {
    // Arrange
    vi.stubEnv('SC_IMPLEMENTER_MODEL', 'sonnet-5-5');

    // Act
    const resolve = () => effectiveProfile('implementer', { effort: 'max' });

    // Assert
    expect(resolve).toThrow(
      /^Invalid model override for "implementer": effort "max" is Opus-only/,
    );
  });
});

describe('assertEnvOverridesValid', () => {
  it('accepts an environment that overrides nothing', () => {
    // Arrange & Act
    const validate = () => assertEnvOverridesValid({});

    // Assert
    expect(validate).not.toThrow();
  });

  it('accepts usable overrides', () => {
    // Arrange
    const env = { SC_MERGER_MODEL: 'sonnet-5', SC_IMPLEMENTER_EFFORT: 'max' };

    // Act
    const validate = () => assertEnvOverridesValid(env);

    // Assert
    expect(validate).not.toThrow();
  });

  it('reads the real environment by default', () => {
    // Arrange
    vi.stubEnv('SC_PLANNER_MODEL', 'opus-9');

    // Act
    const validate = () => assertEnvOverridesValid();

    // Assert
    expect(validate).toThrow('SC_PLANNER_MODEL: unknown model "opus-9"');
  });

  it.each(ROLES)('refuses an unusable value for %s', (role) => {
    // Arrange
    const variable = `SC_${role.toUpperCase()}_EFFORT`;

    // Act
    const validate = () => assertEnvOverridesValid({ [variable]: 'hgih' });

    // Assert
    expect(validate).toThrow(`${variable}: unknown effort "hgih"`);
  });

  it('names the variables when usable values do not combine', () => {
    // Arrange
    const env = { SC_IMPLEMENTER_MODEL: 'sonnet-5-5', SC_IMPLEMENTER_EFFORT: 'max' };

    // Act
    const validate = () => assertEnvOverridesValid(env);

    // Assert
    expect(validate).toThrow(
      'SC_IMPLEMENTER_MODEL / SC_IMPLEMENTER_EFFORT: effort "max" is Opus-only',
    );
  });

  it('reports every unusable value in one error, a line each', () => {
    // Arrange
    const env = {
      SC_PLANNER_MODEL: 'opus-9',
      SC_REVIEWER_MODEL: 'gpt',
      SC_REVIEWER_EFFORT: 'hgih',
    };

    // Act
    const validate = () => assertEnvOverridesValid(env);

    // Assert
    expect(validate).toThrow(
      /^Invalid Sandcastle model override environment:\n {2}SC_PLANNER_MODEL: .*\n {2}SC_REVIEWER_MODEL: .*\n {2}SC_REVIEWER_EFFORT: .*$/,
    );
  });
});

describe('agentFor', () => {
  const commandOf = (agent: ReturnType<typeof agentFor>) =>
    agent.buildPrintCommand({ prompt: 'p', dangerouslySkipPermissions: true }).command;

  it('puts the pinned model and effort on the command line', () => {
    // Arrange
    const agent = agentFor('merger');

    // Act
    const command = commandOf(agent);

    // Assert
    expect(command).toContain("--model 'claude-sonnet-5-5' --effort low");
  });

  it("puts an issue label's model and effort on the command line", () => {
    // Arrange
    const agent = agentFor('reviewer', { model: 'claude-sonnet-5', effort: 'xhigh' });

    // Act
    const command = commandOf(agent);

    // Assert
    expect(command).toContain("--model 'claude-sonnet-5' --effort xhigh");
  });
});
