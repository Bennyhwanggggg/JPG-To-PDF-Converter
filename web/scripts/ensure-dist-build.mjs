#!/usr/bin/env node
/**
 * Pre-preview build guard (`web/scripts/ensure-dist-build.mjs`).
 *
 * Vite 6's `vite preview` starts an HTTP server on port 4173 even when `dist/`
 * is missing or incomplete, silently serving `HTTP 404 Not Found` (`Content-Length: 0`).
 * This guard verifies `dist/index.html`, `dist/404.html` (emitted by `generate-seo-pages.mjs`),
 * and `dist/sw.js` all exist, automatically running `npm run build` when any is absent.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_WEB_DIR = path.resolve(SCRIPT_DIR, '..');
export const REQUIRED_DIST_ARTIFACTS = ['index.html', '404.html', 'sw.js'];

export function getMissingDistArtifacts(
  distDir = path.join(DEFAULT_WEB_DIR, 'dist'),
  requiredFiles = REQUIRED_DIST_ARTIFACTS,
) {
  return requiredFiles.filter((relPath) => !fs.existsSync(path.join(distDir, relPath)));
}

export function defaultBuildRunner(webDir, env = process.env, platform = process.platform) {
  const npmCmd = platform === 'win32' ? 'npm.cmd' : 'npm';
  return spawnSync(npmCmd, ['run', 'build'], {
    cwd: webDir,
    env,
    stdio: 'inherit',
    shell: platform === 'win32',
  });
}

export function ensureDistBuild({
  webDir = DEFAULT_WEB_DIR,
  distDir = path.join(webDir, 'dist'),
  env = process.env,
  platform = process.platform,
  buildRunner = defaultBuildRunner,
  logger = console,
} = {}) {
  const missing = getMissingDistArtifacts(distDir);
  if (missing.length === 0) {
    return { built: false, missing: [], status: 0 };
  }

  logger.log(
    `[OpenPDF Preview] Missing build artifact(s) in ${distDir} (${missing.join(', ')}) — running \`npm run build\` automatically...`,
  );

  const res = buildRunner(webDir, env, platform);
  if (res?.error) {
    throw res.error;
  }
  const status = typeof res?.status === 'number' ? res.status : 1;
  if (status !== 0) {
    return { built: true, missing, status };
  }

  const stillMissing = getMissingDistArtifacts(distDir);
  if (stillMissing.length > 0) {
    logger.error(
      `[OpenPDF Preview] Build completed, but required dist artifact(s) are still missing: ${stillMissing.join(', ')}`,
    );
    return { built: true, missing: stillMissing, status: 1 };
  }

  return { built: true, missing, status: 0 };
}

const isCliEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntrypoint) {
  const customDist = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  const outcome = ensureDistBuild({
    ...(customDist ? { distDir: customDist } : {}),
  });
  process.exit(outcome.status);
}
