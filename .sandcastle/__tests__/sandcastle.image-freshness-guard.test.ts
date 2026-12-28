import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ROOT, SANDCASTLE, read } from './helpers';
import {
  readPinnedPnpmVersion,
  readMaxAgeDays,
  parseClaudeVersion,
  composedDockerfile,
  ensureImageFreshness,
} from '../sandcastle-image-freshness.mts';
import { MIN_CLAUDE_CODE_VERSION } from '../sandcastle-model-overrides.mts';
import { CLAUDE_CODE_VERSION } from '../project.mts';

// A production incident: a bump moved pnpm 11.15.1 -> 11.17.0 in package.json and the
// Dockerfile, but the `sandcastle:<checkout-dirname>` image was never rebuilt,
// so the whole 2026-07-25 batch ran the stale global pnpm 11.15.1 and every
// container hard-failed its own pnpm version check. The guard verifies the
// running image's toolchain matches the repo pin BEFORE any agent starts and
// rebuilds (or refuses to start) on drift.
describe('sandcastle image-freshness guard', () => {
  describe('readPinnedPnpmVersion — package.json is the single source of truth', () => {
    it('extracts the semver from a pnpm@X.Y.Z+sha512… packageManager pin', () => {
      // Arrange & Act & Assert
      const pkg = path.join(ROOT, 'package.json');
      const pinned = readPinnedPnpmVersion(pkg);
      // Must match what the Dockerfile installs.
      expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
      const spec = JSON.parse(fs.readFileSync(pkg, 'utf8')).packageManager as string;
      expect(spec.startsWith(`pnpm@${pinned}`)).toBe(true);
    });

    it('throws loudly when the packageManager pin is missing or malformed', () => {
      // Arrange & Act & Assert
      const tmp = path.join(SANDCASTLE, '__tmp-bad-pkg.json');
      fs.writeFileSync(tmp, JSON.stringify({ name: 'x' }), 'utf8');
      try {
        expect(() => readPinnedPnpmVersion(tmp)).toThrow(/pnpm/i);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    });
  });

  describe('ensureImageFreshness — verify, rebuild on drift, fail loudly', () => {
    const base = {
      packageJsonPath: path.join(ROOT, 'package.json'),
      dockerfilePath: path.join(SANDCASTLE, 'Dockerfile'),
      imageName: 'sandcastle:test',
      // A fresh image with a working CLI and no tool of a repository's own, so these
      // cases isolate the pnpm check.
      tools: [],
      probeClaude: () => '2.1.280',
      probeCreated: () => new Date('2026-11-10T00:00:00Z'),
      now: new Date('2026-11-11T00:00:00Z'),
      maxAgeDays: 14,
      minClaude: '2.1.280',
      logger: { log: () => {}, warn: () => {} },
    };

    it("does NOT rebuild when the image's pnpm already matches the pin", () => {
      // Arrange & Act & Assert
      const pinned = readPinnedPnpmVersion(base.packageJsonPath);
      let rebuilt = false;
      ensureImageFreshness({
        ...base,
        probe: () => pinned,
        rebuild: () => {
          rebuilt = true;
        },
      });
      expect(rebuilt).toBe(false);
    });

    it('rebuilds when the image is missing (probe returns null)', () => {
      // Arrange & Act & Assert
      const pinned = readPinnedPnpmVersion(base.packageJsonPath);
      let rebuilt = false;
      let calls = 0;
      ensureImageFreshness({
        ...base,
        probe: () => (calls++ === 0 ? null : pinned),
        rebuild: () => {
          rebuilt = true;
        },
      });
      expect(rebuilt).toBe(true);
    });

    it("rebuilds when the image's pnpm drifts from the pin", () => {
      // Arrange & Act & Assert
      const pinned = readPinnedPnpmVersion(base.packageJsonPath);
      let rebuilt = false;
      let calls = 0;
      ensureImageFreshness({
        ...base,
        // First probe: stale version. After rebuild: the pinned version.
        probe: () => (calls++ === 0 ? '11.15.1' : pinned),
        rebuild: () => {
          rebuilt = true;
        },
      });
      expect(rebuilt).toBe(true);
    });

    it('throws (refuses to start) when the image STILL mismatches after a rebuild', () => {
      // Arrange & Act & Assert
      // Mirrors the verification case: Dockerfile pins an old pnpm that
      // disagrees with package.json — rebuilding can never reconcile it.
      expect(() =>
        ensureImageFreshness({
          ...base,
          probe: () => '11.15.1', // never reaches the pin, even post-rebuild
          rebuild: () => {},
        }),
      ).toThrow();
    });
  });

  // On 2026-10-14 the API began refusing the image's Claude Code CLI 2.1.233
  // ("version 2.1.280 or newer is required"): the CLI is installed unpinned and
  // was never checked, so a matching pnpm let a months-old image through and
  // every planner iteration failed with a 400 before any work.
  describe('ensureImageFreshness — the Claude Code CLI and the image age', () => {
    const base = {
      packageJsonPath: path.join(ROOT, 'package.json'),
      dockerfilePath: path.join(SANDCASTLE, 'Dockerfile'),
      imageName: 'sandcastle:test',
      tools: [],
      now: new Date('2026-11-11T00:00:00Z'),
      maxAgeDays: 14,
      minClaude: '2.1.280',
    };
    const pinned = () => readPinnedPnpmVersion(base.packageJsonPath);

    function recorder() {
      const lines: string[] = [];
      const rebuilds: { noCache: boolean }[] = [];
      return {
        lines,
        rebuilds,
        logger: { log: (l: string) => lines.push(l), warn: (l: string) => lines.push(l) },
        rebuild: (_image: string, _dockerfile: string, opts: { noCache: boolean }) => {
          rebuilds.push(opts);
        },
      };
    }

    it('a fresh image with a matching pnpm does not rebuild and logs the CLI version', () => {
      // Arrange
      const rec = recorder();

      // Act
      ensureImageFreshness({
        ...base,
        probe: pinned,
        probeClaude: () => '2.1.280',
        probeCreated: () => new Date('2026-11-01T00:00:00Z'),
        rebuild: rec.rebuild,
        logger: rec.logger,
      });

      // Assert
      expect(rec.rebuilds).toEqual([]);
      expect(rec.lines.join('\n')).toMatch(/Claude Code 2\.1\.280/);
    });

    it('an image older than the limit is rebuilt with no cache', () => {
      // Arrange
      const rec = recorder();
      let created = new Date('2026-10-01T00:00:00Z');

      // Act
      ensureImageFreshness({
        ...base,
        probe: pinned,
        probeClaude: () => '2.1.300',
        probeCreated: () => created,
        rebuild: (image, dockerfile, opts) => {
          rec.rebuild(image, dockerfile, opts);
          created = base.now;
        },
        logger: rec.logger,
      });

      // Assert
      expect(rec.rebuilds).toEqual([{ noCache: true }]);
      expect(rec.lines.join('\n')).toMatch(/41 days old/);
      expect(rec.lines.join('\n')).toMatch(/Claude Code 2\.1\.300/);
    });

    it('an image within the limit is not rebuilt for its age', () => {
      // Arrange
      const rec = recorder();

      // Act
      ensureImageFreshness({
        ...base,
        maxAgeDays: 30,
        probe: pinned,
        probeClaude: () => '2.1.280',
        probeCreated: () => new Date('2026-10-14T00:00:00Z'),
        rebuild: rec.rebuild,
        logger: rec.logger,
      });

      // Assert
      expect(rec.rebuilds).toEqual([]);
    });

    it('a CLI probe that fails is rebuilt with no cache', () => {
      // Arrange
      const rec = recorder();
      let claude: string | null = null;

      // Act
      ensureImageFreshness({
        ...base,
        probe: pinned,
        probeClaude: () => claude,
        probeCreated: () => new Date('2026-11-10T00:00:00Z'),
        rebuild: (image, dockerfile, opts) => {
          rec.rebuild(image, dockerfile, opts);
          claude = '2.1.300';
        },
        logger: rec.logger,
      });

      // Assert
      expect(rec.rebuilds).toEqual([{ noCache: true }]);
      expect(rec.lines.join('\n')).toMatch(/Claude Code 2\.1\.300/);
    });

    it('a CLI probe that fails again after the rebuild throws', () => {
      // Arrange
      const rec = recorder();

      // Act
      const start = () =>
        ensureImageFreshness({
          ...base,
          probe: pinned,
          probeClaude: () => null,
          probeCreated: () => new Date('2026-11-10T00:00:00Z'),
          rebuild: rec.rebuild,
          logger: rec.logger,
        });

      // Assert
      expect(start).toThrow(/claude/i);
      expect(rec.rebuilds).toEqual([{ noCache: true }]);
    });

    it.each(['2.1.279', '2.0.999', '1.9.400'])(
      'a fresh image whose CLI %s is below the minimum is rebuilt with no cache',
      (old) => {
        // Arrange
        const rec = recorder();
        let claude = old;

        // Act
        ensureImageFreshness({
          ...base,
          probe: pinned,
          probeClaude: () => claude,
          probeCreated: () => new Date('2026-11-10T00:00:00Z'),
          rebuild: (image, dockerfile, opts) => {
            rec.rebuild(image, dockerfile, opts);
            claude = '2.1.300';
          },
          logger: rec.logger,
        });

        // Assert
        expect(rec.rebuilds).toEqual([{ noCache: true }]);
        expect(rec.lines.join('\n')).toContain(
          `runs Claude Code ${old}, below the 2.1.280 its models need`,
        );
      },
    );

    it.each(['2.1.280', '2.1.1000', '2.2.0', '3.0.0'])(
      'a CLI %s at or above the minimum is not rebuilt',
      (claude) => {
        // Arrange
        const rec = recorder();

        // Act
        ensureImageFreshness({
          ...base,
          probe: pinned,
          probeClaude: () => claude,
          probeCreated: () => new Date('2026-11-10T00:00:00Z'),
          rebuild: rec.rebuild,
          logger: rec.logger,
        });

        // Assert
        expect(rec.rebuilds).toEqual([]);
      },
    );

    it('a CLI still below the minimum after the rebuild throws', () => {
      // Arrange
      const rec = recorder();

      // Act
      const start = () =>
        ensureImageFreshness({
          ...base,
          probe: pinned,
          probeClaude: () => '2.1.279',
          probeCreated: () => new Date('2026-11-10T00:00:00Z'),
          rebuild: rec.rebuild,
          logger: rec.logger,
        });

      // Assert
      expect(start).toThrow(/2\.1\.279.*2\.1\.280/);
      expect(rec.rebuilds).toEqual([{ noCache: true }]);
    });

    it('holds the image to the version the allowed models need by default', () => {
      // Arrange
      const rec = recorder();
      const { minClaude: _injected, ...defaults } = base;

      // Act
      const start = () =>
        ensureImageFreshness({
          ...defaults,
          probe: pinned,
          probeClaude: () => '2.1.353',
          probeCreated: () => new Date('2026-11-10T00:00:00Z'),
          rebuild: rec.rebuild,
          logger: rec.logger,
        });

      // Assert
      expect(start).toThrow(MIN_CLAUDE_CODE_VERSION);
    });

    it('a pnpm drift alone rebuilds with the cache, as before', () => {
      // Arrange
      const rec = recorder();
      let pnpm = '11.15.1';

      // Act
      ensureImageFreshness({
        ...base,
        probe: () => pnpm,
        probeClaude: () => '2.1.280',
        probeCreated: () => new Date('2026-11-10T00:00:00Z'),
        rebuild: (image, dockerfile, opts) => {
          rec.rebuild(image, dockerfile, opts);
          pnpm = pinned();
        },
        logger: rec.logger,
      });

      // Assert
      expect(rec.rebuilds).toEqual([{ noCache: false }]);
    });
  });

  describe('parseClaudeVersion — the CLI prints more than its version', () => {
    it('takes X.Y.Z out of `claude --version`', () => {
      // Act & Assert
      expect(parseClaudeVersion('2.1.233 (Claude Code)\n')).toBe('2.1.233');
    });

    it('answers null for output that carries no version', () => {
      // Act & Assert
      expect(parseClaudeVersion('command not found')).toBeNull();
    });
  });

  describe('readMaxAgeDays — SANDCASTLE_IMAGE_MAX_AGE_DAYS', () => {
    it('defaults to 14 days', () => {
      // Act & Assert
      expect(readMaxAgeDays({})).toBe(14);
    });

    it('reads a positive number of days', () => {
      // Act & Assert
      expect(readMaxAgeDays({ SANDCASTLE_IMAGE_MAX_AGE_DAYS: '3' })).toBe(3);
    });

    it('throws on a value that is not a positive number', () => {
      // Act & Assert
      expect(() =>
        readMaxAgeDays({ SANDCASTLE_IMAGE_MAX_AGE_DAYS: 'two weeks' }),
      ).toThrow(/SANDCASTLE_IMAGE_MAX_AGE_DAYS/);
    });
  });

  describe('wiring — the guard runs at startup before any agent', () => {
    const main = read('sandcastle-orchestrator-loop.mts');

    it('the orchestrator loop imports and calls the freshness guard', () => {
      // Arrange & Act & Assert
      expect(main).toMatch(/ensureImageFreshness/);
      expect(main).toMatch(/sandcastle-image-freshness/);
    });

    it('the guard is invoked before the plan→execute→merge loop', () => {
      // Arrange & Act & Assert
      const guardIdx = main.indexOf('ensureImageFreshness(');
      const loopIdx = main.search(/for\s*\(\s*let\s+iteration/);
      expect(guardIdx).toBeGreaterThan(-1);
      expect(loopIdx).toBeGreaterThan(-1);
      expect(guardIdx).toBeLessThan(loopIdx);
    });
  });

  describe('ensureImageFreshness — the tools a repository adds', () => {
    const tool = { name: 'uv', probe: ['uv', '--version'] } as const;
    const pinned = readPinnedPnpmVersion(path.join(ROOT, 'package.json'));

    function guard(holds: () => boolean) {
      const rebuilds: { noCache: boolean }[] = [];
      const run = () =>
        ensureImageFreshness({
          packageJsonPath: path.join(ROOT, 'package.json'),
          dockerfilePath: '.sandcastle/Dockerfile',
          imageName: 'sandcastle:test',
          probe: () => pinned,
          probeClaude: () => '2.1.400',
          probeCreated: () => new Date('2026-11-10T00:00:00Z'),
          now: new Date('2026-11-11T00:00:00Z'),
          maxAgeDays: 14,
          minClaude: '2.1.354',
          tools: [tool],
          probeTool: holds,
          rebuild: (_image, _dockerfile, opts) => {
            rebuilds.push(opts);
          },
          logger: { log: () => {}, warn: () => {} },
        });
      return { rebuilds, run };
    }

    it('leaves an image that holds them alone', () => {
      // Arrange
      const { rebuilds, run } = guard(() => true);

      // Act
      run();

      // Assert
      expect(rebuilds).toEqual([]);
    });

    it('rebuilds an image that lacks one', () => {
      // Arrange
      let calls = 0;
      const { rebuilds, run } = guard(() => calls++ > 0);

      // Act
      run();

      // Assert
      expect(rebuilds).toHaveLength(1);
    });

    it('refuses to start when the rebuilt image still lacks one', () => {
      // Arrange
      const { run } = guard(() => false);

      // Act & Assert
      expect(run).toThrow(/still has no uv[\s\S]*Dockerfile\.project/);
    });
  });

  describe('composedDockerfile — the shared image, then what a repository adds', () => {
    const withDockerfile = (own: string | null, check: (dockerfile: string) => void) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockerfile-'));
      const dockerfile = path.join(dir, 'Dockerfile');
      fs.writeFileSync(dockerfile, 'FROM shared\n');
      if (own !== null) fs.writeFileSync(`${dockerfile}.project`, own);
      try {
        check(dockerfile);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    };

    it.each([
      ['its own steps last', 'RUN own\n', 'FROM shared\n\nRUN own\n'],
      ['the shared one alone where it adds none', null, 'FROM shared\n'],
    ])('gives %s', (_label, own, expected) => {
      withDockerfile(own, (dockerfile) => {
        // Act
        const composed = composedDockerfile(dockerfile);

        // Assert
        expect(composed).toBe(expected);
      });
    });

    it('ends as the agent user and copies nothing, so no build context is needed', () => {
      // Act
      const composed = composedDockerfile(path.join(SANDCASTLE, 'Dockerfile'));

      // Assert
      expect(composed.match(/^USER .*$/gm)?.at(-1)).toBe('USER agent');
      expect(composed).not.toMatch(/^(COPY|ADD) /m);
    });
  });

  describe('rebuild avoids the whole-monorepo build-context stall', () => {
    const mod = read('sandcastle-image-freshness.mts');

    it('feeds the Dockerfile via stdin (docker build … -) not a context dir', () => {
      // Arrange & Act & Assert
      // `docker build -f .sandcastle/Dockerfile .` uploads the entire monorepo
      // (no .dockerignore) and stalls forever; the Dockerfile has zero COPY
      // lines so it needs no context. The stdin form `docker build -t … -` is
      // exact. Guard that the build passes "-" as the context.
      expect(mod).toMatch(/["']build["'][\s\S]*?["']-["']/);
      // And must NOT pass "." as the build context (the stall trap).
      expect(mod).not.toMatch(/["']build["'][\s\S]*?["']\.["']\s*\]/);
    });

    it('can pass --no-cache, so a cached install.sh layer does not reinstall the old CLI', () => {
      // Act & Assert
      expect(mod).toMatch(/['"]--no-cache['"]/);
    });
  });
});

// The probes the guard asks by default, reached through a `docker` of the test's own:
// a script first on PATH that records every call and answers from files beside it. A
// `build` records its stdin, clears `fail` and moves each `<answer>.after` over
// `<answer>`, so the image it "built" answers as a new one would.
describe('ensureImageFreshness — the docker it asks when nothing is injected', () => {
  const FAKE_DOCKER = `#!/bin/sh
dir="$(dirname "$0")"
printf '%s\\n' "$*" >> "$dir/calls"
if [ "$1" = build ]; then
  cat > "$dir/stdin"
  rm -f "$dir/fail"
  for answer in pnpm claude created; do
    if [ -f "$dir/$answer.after" ]; then mv "$dir/$answer.after" "$dir/$answer"; fi
  done
  exit 0
fi
if [ -f "$dir/fail" ]; then echo "Error: No such image" >&2; exit 1; fi
case "$*" in
  *"--entrypoint pnpm"*) cat "$dir/pnpm" ;;
  *"--entrypoint claude"*) cat "$dir/claude" ;;
  "image inspect"*) cat "$dir/created" ;;
esac
`;
  const pinned = readPinnedPnpmVersion(path.join(ROOT, 'package.json'));
  const originalPath = process.env.PATH;
  let bin: string;
  let dockerfile: string;

  beforeEach(() => {
    bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-docker-'));
    fs.writeFileSync(path.join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 });
    dockerfile = path.join(bin, 'Dockerfile');
    fs.writeFileSync(dockerfile, 'FROM shared\n');
    fs.writeFileSync(`${dockerfile}.project`, 'RUN own\n');
    process.env.PATH = `${bin}${path.delimiter}${originalPath}`;
  });

  afterEach(() => {
    process.env.PATH = originalPath;
    fs.rmSync(bin, { recursive: true, force: true });
  });

  /** What the image answers: each value is written as the file the fake reads. */
  const image = (answers: Record<string, string>) => {
    for (const [file, value] of Object.entries(answers)) {
      fs.writeFileSync(path.join(bin, file), value);
    }
  };
  const calls = () => {
    const file = path.join(bin, 'calls');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : [];
  };
  const builds = () => calls().filter((call) => call.startsWith('build '));
  const fresh = {
    pnpm: `${pinned}\n`,
    claude: '2.1.400 (Claude Code)\n',
    created: '2026-11-10T00:00:00.000000000Z\n',
  };

  const guard = () =>
    ensureImageFreshness({
      packageJsonPath: path.join(ROOT, 'package.json'),
      dockerfilePath: dockerfile,
      imageName: 'sandcastle:test',
      tools: [{ name: 'uv', probe: ['uv', '--version'] }],
      now: new Date('2026-11-11T00:00:00Z'),
      maxAgeDays: 14,
      minClaude: '2.1.354',
      logger: { log: () => {}, warn: () => {} },
    });

  it('leaves an image whose pnpm, CLI, tools and age are right alone', () => {
    // Arrange
    image(fresh);

    // Act
    guard();

    // Assert
    expect(builds()).toEqual([]);
    expect(calls()).toEqual([
      'run --rm --entrypoint pnpm sandcastle:test --version',
      'run --rm --entrypoint uv sandcastle:test --version',
      'run --rm --entrypoint claude sandcastle:test --version',
      'image inspect -f {{.Created}} sandcastle:test',
    ]);
  });

  it('reads a docker that exits non-zero as an image to rebuild, not as a crash', () => {
    // Arrange
    image({ ...fresh, fail: '' });

    // Act
    guard();

    // Assert
    expect(builds()).toHaveLength(1);
    expect(builds()[0]).toMatch(/^build --no-cache /);
  });

  it('leaves the age undecided for a creation date that is no date, and rebuilds nothing for it', () => {
    // Arrange
    image({ ...fresh, created: '<no value>\n' });

    // Act
    guard();

    // Assert
    expect(builds()).toEqual([]);
  });

  it('sends the composed Dockerfile on stdin, with no context and the CLI build argument', () => {
    // Arrange
    image({ ...fresh, pnpm: '11.15.1\n', 'pnpm.after': `${pinned}\n` });

    // Act
    guard();

    // Assert
    expect(builds()).toEqual([
      `build --build-arg CLAUDE_CODE_VERSION=${CLAUDE_CODE_VERSION} -t sandcastle:test -`,
    ]);
    expect(fs.readFileSync(path.join(bin, 'stdin'), 'utf8')).toBe(
      'FROM shared\n\nRUN own\n',
    );
  });

  it.each([
    ['a CLI below the minimum', { claude: '2.1.300\n', 'claude.after': fresh.claude }],
    [
      'an image past the age limit',
      { created: '2026-10-01T00:00:00Z\n', 'created.after': fresh.created },
    ],
  ])('rebuilds with --no-cache for %s', (_reason, answers) => {
    // Arrange
    image({ ...fresh, ...answers });

    // Act
    guard();

    // Assert
    expect(builds()).toEqual([
      `build --no-cache --build-arg CLAUDE_CODE_VERSION=${CLAUDE_CODE_VERSION} -t sandcastle:test -`,
    ]);
  });
});
