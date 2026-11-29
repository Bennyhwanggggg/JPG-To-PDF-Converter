import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { chromium, webkit } from '@playwright/test';

const missing = [];

try {
  if (!fs.existsSync(chromium.executablePath())) {
    missing.push('chromium');
  }
} catch {
  missing.push('chromium');
}

try {
  if (!fs.existsSync(webkit.executablePath())) {
    missing.push('webkit');
  }
} catch {
  missing.push('webkit');
}

if (missing.length > 0) {
  const withDeps = process.platform === 'linux' ? '--with-deps ' : '';
  const cmd = `npx playwright install ${withDeps}${missing.join(' ')}`;
  console.log(`[playwright] Installing missing browser engines: ${missing.join(', ')}...`);
  execSync(cmd, { stdio: 'inherit' });
}
