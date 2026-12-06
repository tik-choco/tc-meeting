// Fails when dist/version.json is missing the commit or engine versions.
import { readFileSync } from 'node:fs';

const v = JSON.parse(readFileSync(new URL('../dist/version.json', import.meta.url), 'utf8'));
const problems = [];
if (!/^[0-9a-f]{40}$/.test(v.commit ?? '')) problems.push('commit');
if (!v.mistlib) problems.push('mistlib');
if (!v['mistlib-web']) problems.push('mistlib-web');
if (problems.length) {
  console.error(`dist/version.json is incomplete: ${problems.join(', ')}`);
  process.exit(1);
}
