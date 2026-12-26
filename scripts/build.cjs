const fs = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
const distDir = path.join(root, 'dist');

async function main() {
  const prepared = spawnSync(process.execPath, [path.join(__dirname, 'prepare-site.cjs')], { cwd: root, stdio: 'inherit' });
  if (prepared.status !== 0) process.exit(prepared.status || 1);
  await fs.rm(distDir, { recursive: true, force: true });
  await fs.cp(publicDir, distDir, { recursive: true });
  console.log(`Built static invitation to ${distDir}`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
