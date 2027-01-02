const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');

const projectRequire = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = projectRequire('playwright');
const target = process.env.REFERENCE_URL || 'https://www.ziuwedding.site/phongbibe2';
const output = path.resolve(process.env.REFERENCE_CAPTURE_DIR || './reference-capture');

async function clickInvitationCover(page) {
  const candidates = [
    '#invitation-cover',
    '#opening-envelope-button',
    'a[href*="phongbi"]',
    'a:has-text("Xem thiệp")',
    '#IMAGE7',
    '[aria-label*="mở thiệp" i]',
    '[aria-label*="open invitation" i]',
    'button:has-text("Mở thiệp")',
    'button:has-text("Xem thiệp")',
    'button:has-text("Open invitation")',
  ];
  for (const selector of candidates) {
    const element = page.locator(selector).first();
    if (!(await element.count())) continue;
    try {
      if (!(await element.isVisible())) continue;
      await element.click({ force: true, timeout: 2500 });
      await page.waitForTimeout(1600);
      return selector;
    } catch {}
  }
  return null;
}

async function revealPageSections(page, prefix) {
  const sections = await page.locator('.ladi-section').evaluateAll(elements => elements.map((element, index) => ({
    id: element.id || `section-${index + 1}`,
    top: Math.round(element.getBoundingClientRect().top + window.scrollY),
  })));
  for (const section of sections) {
    await page.evaluate(y => window.scrollTo(0, y), section.top);
    await page.waitForTimeout(850);
    try {
      await page.locator(`#${section.id}`).screenshot({ path: path.join(output, `${prefix}-${section.id}.png`) });
    } catch {}
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
  await page.evaluate(() => document.fonts.ready);
  return sections;
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const requests = [];
  const failedRequests = [];
  const pageErrors = [];
  page.on('request', request => requests.push({ url: request.url(), type: request.resourceType() }));
  page.on('requestfailed', request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
  page.on('pageerror', error => pageErrors.push(error.stack || error.message));

  try {
    const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(output, 'desktop-initial.png'), fullPage: false });
    await fs.writeFile(path.join(output, 'desktop-initial.html'), await page.content());
    const mobileInitial = await context.newPage();
    await mobileInitial.setViewportSize({ width: 390, height: 844 });
    await mobileInitial.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await mobileInitial.waitForTimeout(1800);
    await mobileInitial.screenshot({ path: path.join(output, 'mobile-initial.png'), fullPage: false });
    await fs.writeFile(path.join(output, 'mobile-initial.html'), await mobileInitial.content());
    await mobileInitial.close();
    const openingControl = await clickInvitationCover(page);
    const desktopSections = await revealPageSections(page, 'desktop-section');
    await page.screenshot({ path: path.join(output, 'desktop-opened.png'), fullPage: true });

    const layout = await page.evaluate(() => {
      const clean = value => (value || '').trim();
      const describe = element => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          id: element.id || '',
          tag: element.tagName,
          className: typeof element.className === 'string' ? element.className : '',
          text: clean(element.innerText).slice(0, 1000),
          x: Math.round(rect.x + scrollX),
          y: Math.round(rect.y + scrollY),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          color: style.color,
          backgroundColor: style.backgroundColor,
          backgroundImage: style.backgroundImage,
        };
      };
      return {
        title: document.title,
        url: location.href,
        text: clean(document.body.innerText),
        viewport: { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight },
        sections: [...document.querySelectorAll('.ladi-section, main, section')].map(describe),
        elements: [...document.querySelectorAll('.ladi-element[id], [id*="cover" i], [class*="envelope" i]')].map(describe),
        images: [...document.images].map(image => ({ src: image.currentSrc || image.src, alt: image.alt, width: image.naturalWidth, height: image.naturalHeight })),
        media: [...document.querySelectorAll('audio,video,source')].map(item => ({ tag: item.tagName, src: item.currentSrc || item.src || item.getAttribute('src') })),
        fonts: [...document.fonts].map(font => ({ family: font.family, status: font.status })),
        html: document.documentElement.outerHTML,
      };
    });

    const viewportScreenshots = [];
    for (const [name, width, height] of [['mobile-390x844', 390, 844], ['tablet-768x1024', 768, 1024]]) {
      await page.setViewportSize({ width, height });
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1800);
      const clicked = await clickInvitationCover(page);
      await revealPageSections(page, name);
      await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
      viewportScreenshots.push({ name, clicked });
    }

    const assets = process.env.CAPTURE_SKIP_ASSETS === '1' ? [] : [...new Set(requests
      .filter(request => ['image', 'font', 'stylesheet'].includes(request.type) && /^https?:\/\//.test(request.url))
      .map(request => request.url))];
    const assetDirectory = path.join(output, 'assets');
    await fs.mkdir(assetDirectory, { recursive: true });
    const assetManifest = [];
    for (let index = 0; index < assets.length; index++) {
      const url = assets[index];
      try {
        const assetResponse = await context.request.get(url, { timeout: 25000 });
        const body = await assetResponse.body();
        const contentType = assetResponse.headers()['content-type'] || '';
        const extension = contentType.includes('svg') ? '.svg'
          : contentType.includes('png') ? '.png'
            : contentType.includes('webp') ? '.webp'
              : contentType.includes('jpeg') ? '.jpg'
                : contentType.includes('woff2') ? '.woff2'
                  : contentType.includes('woff') ? '.woff'
                    : contentType.includes('font/otf') ? '.otf'
                      : contentType.includes('font/ttf') ? '.ttf'
                        : contentType.includes('css') ? '.css'
                          : path.extname(new URL(url).pathname) || '.bin';
        const file = `${String(index + 1).padStart(3, '0')}${extension}`;
        if (assetResponse.ok()) await fs.writeFile(path.join(assetDirectory, file), body);
        assetManifest.push({ url, status: assetResponse.status(), contentType, bytes: body.length, file: assetResponse.ok() ? `assets/${file}` : null });
      } catch (error) {
        assetManifest.push({ url, error: error.message });
      }
    }
    await fs.writeFile(path.join(output, 'asset-manifest.json'), JSON.stringify(assetManifest, null, 2));

    await fs.writeFile(path.join(output, 'capture.json'), JSON.stringify({
      status: response?.status(),
      target,
      openingControl,
      layout,
      desktopSections,
      viewportScreenshots,
      requests,
      failedRequests,
      pageErrors,
    }, null, 2));
    console.log(JSON.stringify({ output, status: response?.status(), title: layout.title, openingControl, sections: layout.sections.length, requests: requests.length, failedRequests: failedRequests.length, pageErrors }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
