const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

async function main() {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/local-bride-capture/**'] } } });
  let browser;
  try {
    await server.listen();
    const port = server.httpServer.address().port;
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack || error.message));
    await page.goto(`http://127.0.0.1:${port}/invitation-bride.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#opening-envelope-button').waitFor({ state: 'visible' });
    const coverVisible = await page.locator('#opening-envelope').isVisible();
    await page.locator('#opening-envelope-button').click();
    await page.locator('#opening-envelope').waitFor({ state: 'detached', timeout: 5000 });
    const form = page.locator('#FORM2');
    await form.scrollIntoViewIfNeeded();
    const formVisible = await form.isVisible();
    const mapHref = await page.locator('#GROUP8').getAttribute('href');
    await form.locator('[name="name"]').fill('Kiểm tra giao diện');
    const message = form.locator('[name="message"]');
    if (await message.count()) await message.fill('Chúc mừng hai bạn!');
    await page.locator('#BUTTON2').click();
    const modalOpened = await page.locator('#wish-modal.open').isVisible();
    const result = { coverVisible, coverOpened: true, formVisible, mapHref, modalOpened, errors };
    await fs.mkdir(path.join(__dirname, '..', 'local-bride-capture'), { recursive: true });
    await fs.writeFile(path.join(__dirname, '..', 'local-bride-capture', 'interaction-check.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    if (!coverVisible || !formVisible || !modalOpened || !mapHref) process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
