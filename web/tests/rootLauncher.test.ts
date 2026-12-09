import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const WEB_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WEB_DIR, '..');

interface RunWebModule {
  DEFAULT_REPO_ROOT: string;
  resolveNpmCommand: (platform?: string) => string;
  hasViteBinary: (webDir: string, platform?: string) => boolean;
  parseRunnerCliArgs: (rawArgs?: string[]) => { scriptName: string; forwardedArgs: string[] };
  ensureWebDependencies: (opts?: {
    repoRoot?: string;
    webDir?: string;
    platform?: string;
    env?: NodeJS.ProcessEnv;
    runner?: (cmd: string, args: string[], opts: Record<string, unknown>) => { status: number };
    logger?: { log: (...a: unknown[]) => void; error: (...a: unknown[]) => void };
  }) => { installed: boolean; command: string[] | null; status: number };
  runWebScript: (
    rawArgs?: string[],
    opts?: {
      repoRoot?: string;
      webDir?: string;
      platform?: string;
      env?: NodeJS.ProcessEnv;
      runner?: (cmd: string, args: string[], opts: Record<string, unknown>) => { status: number };
      logger?: { log: (...a: unknown[]) => void; error: (...a: unknown[]) => void };
    },
  ) => { status: number; bootstrapped: boolean; runArgs: string[] };
}

interface EnsureDistModule {
  REQUIRED_DIST_ARTIFACTS: string[];
  getMissingDistArtifacts: (distDir?: string, requiredFiles?: string[]) => string[];
  ensureDistBuild: (opts?: {
    webDir?: string;
    distDir?: string;
    env?: NodeJS.ProcessEnv;
    platform?: string;
    buildRunner?: (
      webDir: string,
      env?: NodeJS.ProcessEnv,
      platform?: string,
    ) => { status: number };
    logger?: { log: (...a: unknown[]) => void; error: (...a: unknown[]) => void };
  }) => { built: boolean; missing: string[]; status: number };
}

async function loadEnsureDistModule(): Promise<EnsureDistModule> {
  const specifier = '../scripts/ensure-dist-build.mjs';
  return (await import(/* @vite-ignore */ specifier)) as EnsureDistModule;
}

const silentLogger = {
  log: () => {},
  error: () => {},
};

describe('Root One-Command Launcher, POSIX start.sh, Makefile, Runtime Pins & prepreview Guard', () => {
  const tmpDirs: string[] = [];

  function makeTmpDir(prefix = 'openpdf-launcher-'): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tmpDirs.push(dir);
    return dir;
  }

  async function loadRunWebModule(): Promise<RunWebModule> {
    const cacheBase = path.join(WEB_DIR, 'node_modules', '.cache');
    fs.mkdirSync(cacheBase, { recursive: true });
    const stageDir = fs.mkdtempSync(path.join(cacheBase, 'run-web-test-'));
    tmpDirs.push(stageDir);
    const stagedScript = path.join(stageDir, 'run-web.mjs');
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts', 'run-web.mjs'), stagedScript);
    const relFromTest = path.relative(__dirname, stagedScript).split(path.sep).join('/');
    return (await import(/* @vite-ignore */ relFromTest)) as RunWebModule;
  }

  afterEach(() => {
    while (tmpDirs.length > 0) {
      fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
    }
  });

  it('defines a zero-dependency root package.json with all required web scripts wired through scripts/run-web.mjs', () => {
    const rootPkgPath = path.join(REPO_ROOT, 'package.json');
    expect(fs.existsSync(rootPkgPath)).toBe(true);

    const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
    expect(rootPkg.private).toBe(true);
    expect(rootPkg.workspaces).toBeUndefined();
    expect(rootPkg.dependencies).toBeUndefined();
    expect(rootPkg.devDependencies).toBeUndefined();

    const expectedScripts: Record<string, string> = {
      start: 'node scripts/run-web.mjs dev',
      dev: 'node scripts/run-web.mjs dev',
      build: 'node scripts/run-web.mjs build',
      preview: 'node scripts/run-web.mjs preview',
      lint: 'node scripts/run-web.mjs lint',
      typecheck: 'node scripts/run-web.mjs typecheck',
      test: 'node scripts/run-web.mjs test',
      'test:fuzz': 'node scripts/run-web.mjs test:fuzz',
      'test:e2e': 'node scripts/run-web.mjs test:e2e',
      'test:mobile': 'node scripts/run-web.mjs test:mobile',
      'test:journeys': 'node scripts/run-web.mjs test:journeys',
      'test:chaos': 'node scripts/run-web.mjs test:chaos',
    };

    for (const [name, cmd] of Object.entries(expectedScripts)) {
      expect(rootPkg.scripts?.[name]).toBe(cmd);
    }
  });

  it('pins Node 22 (.nvmrc, .node-version) and Python 3.12 (.python-version) at the repository root', () => {
    expect(fs.readFileSync(path.join(REPO_ROOT, '.nvmrc'), 'utf8').trim()).toBe('22');
    expect(fs.readFileSync(path.join(REPO_ROOT, '.node-version'), 'utf8').trim()).toBe('22');
    expect(fs.readFileSync(path.join(REPO_ROOT, '.python-version'), 'utf8').trim()).toBe('3.12');
  });

  it('auto-bootstraps web/node_modules via `npm --prefix web ci` (or `install` fallback) and forwards extra CLI flags', async () => {
    const runWeb = await loadRunWebModule();
    const fakeRepo = makeTmpDir('openpdf-run-web-');
    const fakeWeb = path.join(fakeRepo, 'web');
    fs.mkdirSync(fakeWeb, { recursive: true });
    fs.writeFileSync(
      path.join(fakeWeb, 'package.json'),
      JSON.stringify({
        name: 'web-stub',
        scripts: { dev: 'vite', preview: 'vite preview', lint: 'tsc --noEmit' },
      }),
    );
    fs.writeFileSync(path.join(fakeWeb, 'package-lock.json'), '{}');

    const invocations: Array<{ cmd: string; args: string[] }> = [];
    const mockRunner = (cmd: string, args: string[]) => {
      invocations.push({ cmd, args });
      if (args.includes('ci') || args.includes('install')) {
        const binDir = path.join(fakeWeb, 'node_modules', '.bin');
        fs.mkdirSync(binDir, { recursive: true });
        fs.writeFileSync(path.join(binDir, 'vite'), '#!/bin/sh\n');
      }
      return { status: 0 };
    };

    // 1. Cold start without node_modules -> runs `npm --prefix <web> ci` then `npm --prefix <web> run dev -- ...`
    const first = runWeb.runWebScript(['dev', '--host', '127.0.0.1', '--port', '5173'], {
      repoRoot: fakeRepo,
      webDir: fakeWeb,
      platform: 'linux',
      runner: mockRunner,
      logger: silentLogger,
    });
    expect(first.status).toBe(0);
    expect(first.bootstrapped).toBe(true);
    expect(invocations).toEqual([
      { cmd: 'npm', args: ['--prefix', fakeWeb, 'ci'] },
      {
        cmd: 'npm',
        args: ['--prefix', fakeWeb, 'run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173'],
      },
    ]);

    // 2. Warm start with node_modules/.bin/vite present -> skips install completely
    invocations.length = 0;
    const second = runWeb.runWebScript(['lint'], {
      repoRoot: fakeRepo,
      webDir: fakeWeb,
      platform: 'linux',
      runner: mockRunner,
      logger: silentLogger,
    });
    expect(second.status).toBe(0);
    expect(second.bootstrapped).toBe(false);
    expect(invocations).toEqual([{ cmd: 'npm', args: ['--prefix', fakeWeb, 'run', 'lint'] }]);

    // 3. Fallback to `npm install` when package-lock.json is absent
    fs.rmSync(path.join(fakeWeb, 'node_modules'), { recursive: true, force: true });
    fs.rmSync(path.join(fakeWeb, 'package-lock.json'));
    invocations.length = 0;
    const fallback = runWeb.runWebScript(['--', '--port', '4000'], {
      repoRoot: fakeRepo,
      webDir: fakeWeb,
      platform: 'win32',
      runner: mockRunner,
      logger: silentLogger,
    });
    expect(fallback.status).toBe(0);
    expect(fallback.bootstrapped).toBe(true);
    expect(invocations[0]).toEqual({ cmd: 'npm.cmd', args: ['--prefix', fakeWeb, 'install'] });
    expect(invocations[1]).toEqual({
      cmd: 'npm.cmd',
      args: ['--prefix', fakeWeb, 'run', 'dev', '--', '--port', '4000'],
    });

    // 4. Rejects unknown script names cleanly with exit status 1
    const unknown = runWeb.runWebScript(['not-a-real-script'], {
      repoRoot: fakeRepo,
      webDir: fakeWeb,
      platform: 'linux',
      runner: mockRunner,
      logger: silentLogger,
    });
    expect(unknown.status).toBe(1);
  });

  it('guards `npm run preview` via `prepreview` (`ensure-dist-build.mjs`) when dist/index.html, dist/404.html, or dist/sw.js is missing', async () => {
    const webPkg = JSON.parse(fs.readFileSync(path.join(WEB_DIR, 'package.json'), 'utf8'));
    expect(webPkg.scripts?.prepreview).toBe('node scripts/ensure-dist-build.mjs');

    const ensureDist = await loadEnsureDistModule();
    const fakeWeb = makeTmpDir('openpdf-prepreview-');
    const fakeDist = path.join(fakeWeb, 'dist');

    // Missing dist directory -> reports all 3 required artifacts
    expect(ensureDist.getMissingDistArtifacts(fakeDist)).toEqual([
      'index.html',
      '404.html',
      'sw.js',
    ]);

    // Partial bare `vite build` (has index.html + sw.js, missing pre-rendered 404.html) -> triggers full build
    fs.mkdirSync(fakeDist, { recursive: true });
    fs.writeFileSync(path.join(fakeDist, 'index.html'), '<!doctype html>');
    fs.writeFileSync(path.join(fakeDist, 'sw.js'), '/* dev sw */');
    expect(ensureDist.getMissingDistArtifacts(fakeDist)).toEqual(['404.html']);

    let buildCalls = 0;
    const resultBuilt = ensureDist.ensureDistBuild({
      webDir: fakeWeb,
      distDir: fakeDist,
      logger: silentLogger,
      buildRunner: () => {
        buildCalls += 1;
        fs.writeFileSync(path.join(fakeDist, '404.html'), '<!doctype html>');
        return { status: 0 };
      },
    });
    expect(resultBuilt).toEqual({ built: true, missing: ['404.html'], status: 0 });
    expect(buildCalls).toBe(1);

    // Complete dist -> skips rebuild
    const resultWarm = ensureDist.ensureDistBuild({
      webDir: fakeWeb,
      distDir: fakeDist,
      logger: silentLogger,
      buildRunner: () => {
        buildCalls += 1;
        return { status: 0 };
      },
    });
    expect(resultWarm).toEqual({ built: false, missing: [], status: 0 });
    expect(buildCalls).toBe(1);
  });

  it('ships an executable POSIX `./start.sh` and `Makefile` supporting Web & CLI one-command workflows', () => {
    const startShPath = path.join(REPO_ROOT, 'start.sh');
    const stat = fs.statSync(startShPath);
    expect((stat.mode & 0o111) !== 0).toBe(true);

    // `./start.sh --help` exits 0 with concise usage covering dev, preview, and cli
    const helpRes = spawnSync(startShPath, ['--help'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(helpRes.status).toBe(0);
    expect(helpRes.stdout).toContain('./start.sh');
    expect(helpRes.stdout).toContain('./start.sh preview');
    expect(helpRes.stdout).toContain('./start.sh cli');

    // Verify `./start.sh cli` delegates to `.venv/bin/imgpdf` when present and `uv run main.py` when `.venv` is absent
    const sandboxRepo = makeTmpDir('openpdf-start-sh-');
    const sandboxStartSh = path.join(sandboxRepo, 'start.sh');
    fs.copyFileSync(startShPath, sandboxStartSh);
    fs.chmodSync(sandboxStartSh, 0o755);

    const fakeBin = path.join(sandboxRepo, 'fake-bin');
    fs.mkdirSync(fakeBin, { recursive: true });
    const fakeUv = path.join(fakeBin, 'uv');
    fs.writeFileSync(
      fakeUv,
      '#!/bin/sh\necho "UV_INVOKED:$*"\n',
      { mode: 0o755 },
    );

    const uvRes = spawnSync(sandboxStartSh, ['cli', '--version'], {
      cwd: sandboxRepo,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH ?? ''}` },
    });
    expect(uvRes.status).toBe(0);
    expect(uvRes.stdout.trim()).toBe('UV_INVOKED:run main.py --version');

    const venvBin = path.join(sandboxRepo, '.venv', 'bin');
    fs.mkdirSync(venvBin, { recursive: true });
    fs.writeFileSync(
      path.join(venvBin, 'imgpdf'),
      '#!/bin/sh\necho "VENV_IMGPDF:$*"\n',
      { mode: 0o755 },
    );
    const venvRes = spawnSync(sandboxStartSh, ['cli', 'info', 'doc.pdf', '--json'], {
      cwd: sandboxRepo,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH ?? ''}` },
    });
    expect(venvRes.status).toBe(0);
    expect(venvRes.stdout.trim()).toBe('VENV_IMGPDF:info doc.pdf --json');

    // Verify Makefile dry-run targets (`dev` default, `start`, `preview`, `build`, `cli`, `test`, `lint`)
    for (const makeArgs of [
      ['-n'],
      ['-n', 'dev'],
      ['-n', 'start'],
      ['-n', 'preview'],
      ['-n', 'build'],
      ['-n', 'cli', 'ARGS=--help'],
      ['-n', 'test'],
      ['-n', 'test-mobile'],
      ['-n', 'lint'],
    ]) {
      const makeRes = spawnSync('make', makeArgs, {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      });
      expect(makeRes.status).toBe(0);
    }
  });

  it('ships a complete component-by-component docs/LOCAL_DEVELOPMENT.md linked from README.md, AGENTS.md, and docs/', () => {
    const localDevPath = path.join(REPO_ROOT, 'docs', 'LOCAL_DEVELOPMENT.md');
    expect(fs.existsSync(localDevPath)).toBe(true);

    const content = fs.readFileSync(localDevPath, 'utf8');
    for (const headingOrToken of [
      '## 1. Architecture & Frontend / Backend Topology (Read First)',
      '## 2. Frontend Web Studio (`web/` — Dev Mode & HMR)',
      '## 3. Full Production Parity Locally (Offline PWA, `sw.js`, Prerendered SEO Routes & Subpath)',
      '## 4. Python CLI & Batch Engine (`imgpdf` / `jpg2pdf` / `main.py`)',
      '## 5. All Local Test, Fuzz & Validation Suites',
      '## 6. Prerequisites, Runtime Pins & Troubleshooting',
      'ZERO backend server',
      'http://localhost:5173/',
      'http://127.0.0.1:4173/',
      'window.openpdf',
      'unregisterDevServiceWorkers',
      'VITE_BASE_PATH=/JPG-To-PDF-Converter/',
      './start.sh cli',
      'npm run test:e2e',
      'npm run test:mobile',
      'npm run test:journeys',
      'npm run test:chaos',
      'scripts/validate_ci_and_docs.py -v',
    ]) {
      expect(content).toContain(headingOrToken);
    }

    for (const relDoc of [
      'README.md',
      'AGENTS.md',
      'docs/WEB_STUDIO.md',
      'docs/TESTING.md',
      'docs/ARCHITECTURE.md',
    ]) {
      expect(fs.readFileSync(path.join(REPO_ROOT, relDoc), 'utf8')).toContain(
        'LOCAL_DEVELOPMENT.md',
      );
    }
  });
});
