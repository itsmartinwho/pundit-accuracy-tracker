// Runs after `npm run build` and fails it if the built site contains a key from .env, anything that looks
// like a key, or a call to one of the paid services the pipeline uses. Everything in dist/ is public.
//
// Usage: node scripts/check-bundle.mjs [dir]   (default: dist)

import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'dist');

// Key shapes (sk-..., sk-proj-...) and API hosts.
const KEY = /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/;
const HOST = /api\.(?:exa\.ai|typesafe\.ai|openai\.com)/i;
const SECRETS = (fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '').split('\n')
  .map((line) => line.match(/^\s*[A-Z_]*(?:KEY|TOKEN|SECRET)\s*=\s*["']?([^"'\s#]{12,})/)?.[1]).filter(Boolean);
const TEXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.map', '.txt', '.svg']);

if (!fs.existsSync(dir)) {
  console.error(`check-bundle: ${dir} does not exist. Build first.`);
  process.exit(1);
}

const problems = [];
let checked = 0;

const walk = (current) => {
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const file = path.join(current, entry.name);
    if (entry.isDirectory()) {
      walk(file);
    } else if (TEXT.has(path.extname(entry.name).toLowerCase())) {
      checked += 1;
      const text = fs.readFileSync(file, 'utf8');
      const key = text.match(KEY);
      if (key) {
        // Never print the whole thing: first 8, last 4.
        const masked = `${key[0].slice(0, 8)}…${key[0].slice(-4)}`;
        problems.push(`${path.relative(dir, file)}: looks like an API key (${masked})`);
      }
      if (SECRETS.some((secret) => text.includes(secret))) problems.push(`${path.relative(dir, file)}: contains a key from .env`);
      if (HOST.test(text)) problems.push(`${path.relative(dir, file)}: calls a paid service`);
    }
  }
};

walk(dir);

if (problems.length) {
  console.error('check-bundle: the build is not safe to publish:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`check-bundle: ${checked} files in ${path.relative(process.cwd(), dir) || dir}, no key and no call to a paid service.`);
