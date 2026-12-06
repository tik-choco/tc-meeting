// Records what a build is made of in dist/version.json so a published
// artifact can be traced back to a commit and to the exact engine versions.
// No timestamp on purpose: rebuilding the same commit with the same lockfile
// should produce the same file.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = new URL('../dist/', import.meta.url);

function commit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return process.env.GITHUB_SHA || 'unknown';
  }
}

function installedVersion(name) {
  const file = new URL(`../node_modules/${name}/package.json`, import.meta.url);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8')).version ?? null;
}

if (!existsSync(dist)) throw new Error('dist/ not found: run vite build first');

const version = {
  commit: commit(),
  mistlib: installedVersion('@tik-choco/mistlib'),
  'mistlib-web': installedVersion('@tik-choco/mistlib-web'),
  mistai: installedVersion('@tik-choco/mistai'),
};
writeFileSync(new URL('version.json', dist), JSON.stringify(version, null, 2) + '\n');
console.log(`wrote dist/version.json ${JSON.stringify(version)}`);
