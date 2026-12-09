#!/usr/bin/env node
/**
 * Root one-command OpenPDF Web Studio launcher (`scripts/run-web.mjs`).
 *
 * Ensures `web/node_modules/.bin/vite` is present (automatically running
 * `npm --prefix web ci`, or `npm --prefix web install` if `web/package-lock.json`
 * is absent) before delegating `npm --prefix web run <script> [-- ...extraArgs]`.
 *
 * Requires zero root `node_modules` and zero `.env` configuration.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
export const ALLOWED_WEB_SCRIPTS = new Set([
  'dev',
  'build',
  'preview',
  'lint',
  'typecheck',
  'test',
  'test:watch',
  'test:fuzz',
  'test:e2e',
  'test:mobile',
  'test:journeys',
  'test:chaos',
]);

export function resolveNpmCommand(platform = process.platform) {
  return platform === 'win32' ? 'npm.cmd' : 'npm';
}

export function hasViteBinary(webDir, platform = process.platform) {
  const binDir = path.join(webDir, 'node_modules', '.bin');
  const candidates = platform === 'win32' ? ['vite.cmd', 'vite'] : ['vite'];
  return candidates.some((bin) => fs.existsSync(path.join(binDir, bin)));
}

export function parseRunnerCliArgs(rawArgs = []) {
  const args = Array.isArray(rawArgs) ? [...rawArgs] : [];
  const scriptName = args[0] && !args[0].startsWith('-') ? args.shift() : 'dev';
  const forwardedArgs = args[0] === '--' ? args.slice(1) : args;
  return { scriptName, forwardedArgs };
}

export function defaultSpawnRunner(command, args, options) {
  return spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...options,
  });
}

export function ensureWebDependencies({
  repoRoot = DEFAULT_REPO_ROOT,
  webDir = path.join(repoRoot, 'web'),
  platform = process.platform,
  env = process.env,
  runner = defaultSpawnRunner,
  logger = console,
} = {}) {
  const webPkgPath = path.join(webDir, 'package.json');
  if (!fs.existsSync(webPkgPath)) {
    throw new Error(`Missing OpenPDF web/package.json at ${webPkgPath}`);
  }

  if (hasViteBinary(webDir, platform)) {
    return { installed: false, command: null, status: 0 };
  }

  const npmCmd = resolveNpmCommand(platform);
  const hasLockfile = fs.existsSync(path.join(webDir, 'package-lock.json'));
  const installSubcommand = hasLockfile ? 'ci' : 'install';
  const installArgs = ['--prefix', webDir, installSubcommand];

  logger.log(
    `[OpenPDF] web/node_modules not found — bootstrapping web dependencies via \`npm --prefix web ${installSubcommand}\`...`,
  );

  const res = runner(npmCmd, installArgs, { cwd: repoRoot, env });
  const status = typeof res?.status === 'number' ? res.status : 1;
  if (res?.error) {
    throw res.error;
  }
  return {
    installed: true,
    command: [npmCmd, ...installArgs],
    status,
  };
}

export function runWebScript(
  rawArgs = process.argv.slice(2),
  {
    repoRoot = DEFAULT_REPO_ROOT,
    webDir = path.join(repoRoot, 'web'),
    platform = process.platform,
    env = process.env,
    runner = defaultSpawnRunner,
    logger = console,
  } = {},
) {
  if (rawArgs.includes('--help') || rawArgs.includes('-h')) {
    logger.log(
      [
        'Usage: node scripts/run-web.mjs [script] [-- ...extraArgs]',
        '',
        'Scripts: dev (default), build, preview, lint, typecheck, test, test:fuzz, test:e2e, test:mobile, test:journeys, test:chaos',
      ].join('\n'),
    );
    return { status: 0, bootstrapped: false, runArgs: [] };
  }

  const { scriptName, forwardedArgs } = parseRunnerCliArgs(rawArgs);
  const webPkgPath = path.join(webDir, 'package.json');
  if (!fs.existsSync(webPkgPath)) {
    logger.error(`[OpenPDF] Error: Missing ${webPkgPath}`);
    return { status: 1, bootstrapped: false, runArgs: [] };
  }

  const webPkg = JSON.parse(fs.readFileSync(webPkgPath, 'utf8'));
  const definedScripts = webPkg?.scripts ?? {};
  if (!Object.prototype.hasOwnProperty.call(definedScripts, scriptName)) {
    logger.error(
      `[OpenPDF] Unknown web script "${scriptName}". Available scripts: ${Object.keys(definedScripts).join(', ')}`,
    );
    return { status: 1, bootstrapped: false, runArgs: [] };
  }

  const bootstrap = ensureWebDependencies({
    repoRoot,
    webDir,
    platform,
    env,
    runner,
    logger,
  });
  if (bootstrap.status !== 0) {
    return { status: bootstrap.status, bootstrapped: bootstrap.installed, runArgs: [] };
  }

  const npmCmd = resolveNpmCommand(platform);
  const runArgs = [
    '--prefix',
    webDir,
    'run',
    scriptName,
    ...(forwardedArgs.length > 0 ? ['--', ...forwardedArgs] : []),
  ];

  const execRes = runner(npmCmd, runArgs, { cwd: repoRoot, env });
  if (execRes?.error) {
    throw execRes.error;
  }
  const status = typeof execRes?.status === 'number' ? execRes.status : 0;
  return {
    status,
    bootstrapped: bootstrap.installed,
    runArgs: [npmCmd, ...runArgs],
  };
}

const isCliEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntrypoint) {
  const outcome = runWebScript(process.argv.slice(2));
  process.exit(outcome.status);
}
