const { spawn } = require('node:child_process');
const path = require('node:path');

async function main() {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5175, strictPort: true, watch: { ignored: ['**/local-bride-capture/**'] } } });
  try {
    await server.listen();
    const capture = spawn(process.execPath, [path.join(__dirname, 'capture-reference.cjs')], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'inherit',
      env: {
        ...process.env,
        REFERENCE_URL: 'http://127.0.0.1:5175/invitation-bride.html',
        REFERENCE_CAPTURE_DIR: './local-bride-capture',
        CAPTURE_SKIP_ASSETS: '1',
      },
    });
    const code = await new Promise((resolve, reject) => {
      capture.once('error', reject);
      capture.once('exit', resolve);
    });
    if (code !== 0) process.exitCode = code || 1;
  } finally {
    await server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
