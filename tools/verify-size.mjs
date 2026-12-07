import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const totalTarget = 90_000;
const htmlTarget = 32_000;
const hardMaximum = 102_400;

async function verify() {
  const flags = new Set(process.argv.slice(2));
  for (const flag of flags) {
    if (!['--release', '--strict-targets'].includes(flag)) {
      throw new Error(`Unknown option ${flag}`);
    }
  }

  let files = 0;
  let total = 0;
  let htmlSize;

  async function count(directory, atRoot) {
    for (const name of await readdir(directory)) {
      const path = join(directory, name);
      const stat = await lstat(path);
      if (atRoot && name === '.git' && stat.isDirectory()) continue;
      if (stat.isDirectory()) {
        await count(path, false);
      } else if (stat.isFile()) {
        files += 1;
        total += stat.size;
        if (atRoot && name === 'index.html') htmlSize = stat.size;
      } else {
        throw new Error(`Cannot certify a tree containing a link or special entry: ${path}`);
      }
    }
  }

  await count(root, true);
  console.log(`Project: ${total} bytes in ${files} files (target < ${totalTarget}, maximum ${hardMaximum})`);
  if (htmlSize !== undefined) {
    console.log(`index.html: ${htmlSize} bytes (target < ${htmlTarget})`);
  } else {
    console.log('index.html: absent');
  }

  if (total > hardMaximum) throw new Error(`Project exceeds maximum by ${total - hardMaximum} bytes`);
  if (flags.has('--release')) {
    if (!htmlSize) throw new Error('Release requires a nonempty index.html');
    const html = await readFile(join(root, 'index.html'));
    if (html.length !== htmlSize) throw new Error('index.html changed during verification');
    console.log(`index.html SHA-256: ${createHash('sha256').update(html).digest('hex')}`);
  }
  if (total >= totalTarget || (htmlSize !== undefined && htmlSize >= htmlTarget)) {
    console.warn('Planning target reached or exceeded');
    if (flags.has('--strict-targets')) process.exitCode = 1;
  }
}

verify().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
