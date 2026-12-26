const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');
const projectRequire = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = projectRequire('playwright');

const target = 'https://invitations.jmiiwedding.com/thuylinhdaclongweddinggday';
const out = path.resolve(process.env.CAPTURE_DIR || './original-capture');
const viewports = [
  ['desktop-1920x1080', 1920, 1080],
  ['desktop-1440x900', 1440, 900],
  ['desktop-1366x768', 1366, 768],
  ['mobile-390x844', 390, 844],
  ['mobile-375x812', 375, 812],
  ['mobile-430x932', 430, 932],
  ['tablet-768x1024', 768, 1024],
];

async function main() {
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const requests = [];
  const pageErrors = [];
  page.on('request', request => requests.push({ url: request.url(), resourceType: request.resourceType(), method: request.method() }));
  page.on('pageerror', error => pageErrors.push(error.message));

  try {
    const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(out, 'initial-1440x900.png'), fullPage: true });

    const before = await page.locator('body').innerText().catch(() => '');
    const envelopeSeal = page.locator('#IMAGE7');
    if (await envelopeSeal.count()) {
      try {
        const navigation = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => null);
        await envelopeSeal.click({ force: true, timeout: 5000 });
        await Promise.race([navigation, page.waitForTimeout(3000)]);
        await page.waitForTimeout(1800);
      } catch (error) { console.log('Envelope open:', error.message); }
    } else {
      const openControl = page.getByText(/open invitation|view invitation|mở thiệp|xem thiệp|mở lời mời/i).first();
      if (await openControl.count()) {
        try { await openControl.click({ timeout: 3000 }); await page.waitForTimeout(2500); } catch {}
      }
    }
    const opened = await page.locator('body').innerText().catch(() => '');

    const sectionPositions = await page.locator('.ladi-section').evaluateAll(elements => elements.map((el, index) => {
      const box = el.getBoundingClientRect();
      return { index: index + 1, id: el.id || `section-${index + 1}`, top: Math.round(box.top + window.scrollY), height: Math.round(box.height) };
    }));
    const sectionText = [];
    for (const section of sectionPositions) {
      await page.evaluate(y => window.scrollTo(0, y), section.top);
      await page.waitForTimeout(900);
      const content = await page.locator(`#${section.id}`).innerText().catch(() => '');
      sectionText.push({ ...section, text: content });
      await page.screenshot({ path: path.join(out, `section-${String(section.index).padStart(2, '0')}-${section.id}.png`) });
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, 'opened-1440x900.png'), fullPage: true });

    const pageData = await page.evaluate(() => {
      const clean = value => (value || '').trim();
      const rect = el => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), width: Math.round(r.width), height: Math.round(r.height) };
      };
      const styles = el => {
        const s = getComputedStyle(el);
        return { fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight, lineHeight: s.lineHeight, letterSpacing: s.letterSpacing, color: s.color, backgroundColor: s.backgroundColor };
      };
      const images = [...document.images].map((img, i) => ({ index: i, src: img.currentSrc || img.src, alt: img.alt, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, rect: rect(img) }));
      const sections = [...document.querySelectorAll('.ladi-section, .ladi-section-background, .ladi-element[id]')]
        .filter(el => el.getBoundingClientRect().height > 60)
        .map((el, i) => ({ index: i, tag: el.tagName, id: el.id, className: typeof el.className === 'string' ? el.className : '', text: clean(el.innerText).slice(0, 1800), rawText: clean(el.textContent).slice(0, 1800), rect: rect(el), styles: styles(el), backgroundImage: getComputedStyle(el).backgroundImage }));
      const links = [...document.querySelectorAll('a[href]')].map(a => ({ text: clean(a.innerText), href: a.href }));
      const media = [...document.querySelectorAll('audio, video, source')].map(el => ({ tag: el.tagName, src: el.currentSrc || el.src || el.getAttribute('src'), type: el.type || '' }));
      const fonts = [...document.fonts].map(f => ({ family: f.family, style: f.style, weight: f.weight, status: f.status }));
      return { title: document.title, url: location.href, text: clean(document.body.innerText), images, sections, links, media, fonts, html: document.documentElement.outerHTML };
    });

    await fs.writeFile(path.join(out, 'page.json'), JSON.stringify({ status: response?.status(), beforeOpenText: before, afterOpenText: opened, sectionText, ...pageData }, null, 2));
    await fs.writeFile(path.join(out, 'requests.json'), JSON.stringify({ requests, pageErrors }, null, 2));

    const assets = [...new Set(requests.filter(r => ['image', 'font', 'stylesheet', 'script'].includes(r.resourceType) && /(^https:\/\/w\.ladicdn\.com\/|^https:\/\/fonts\.(googleapis|gstatic)\.com\/)/.test(r.url)).map(r => r.url))];
    const assetDir = path.join(out, 'assets');
    await fs.mkdir(assetDir, { recursive: true });
    const manifest = [];
    for (let i = 0; i < assets.length; i++) {
      const url = assets[i];
      try {
        const response = await context.request.get(url, { timeout: 20000 });
        if (!response.ok()) { manifest.push({ url, status: response.status() }); continue; }
        const bytes = await response.body();
        const type = response.headers()['content-type'] || '';
        const pathExt = new URL(url).pathname.match(/\.(svg|png|webp|woff2?|otf|ttf|css|m?js|gif|jpe?g)$/i)?.[0]?.toLowerCase();
        const ext = type.includes('svg') ? '.svg' : type.includes('png') ? '.png' : type.includes('webp') ? '.webp' : type.includes('font/woff2') ? '.woff2' : type.includes('font/woff') ? '.woff' : type.includes('font/otf') ? '.otf' : type.includes('font/ttf') ? '.ttf' : type.includes('css') ? '.css' : type.includes('javascript') ? '.js' : type.includes('gif') ? '.gif' : type.includes('jpeg') ? '.jpg' : pathExt || '.bin';
        const filename = `${String(i + 1).padStart(3, '0')}${ext}`;
        await fs.writeFile(path.join(assetDir, filename), bytes);
        manifest.push({ url, file: `assets/${filename}`, contentType: type, bytes: bytes.length });
      } catch (error) { manifest.push({ url, error: error.message }); }
    }
    await fs.writeFile(path.join(out, 'asset-manifest.json'), JSON.stringify(manifest, null, 2));

    for (const [name, width, height] of viewports) {
      await page.setViewportSize({ width, height });
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1800);
      const sealAtSize = page.locator('#IMAGE7');
      if (await sealAtSize.count()) {
        try {
          const navigation = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => null);
          await sealAtSize.click({ force: true, timeout: 5000 });
          await Promise.race([navigation, page.waitForTimeout(3000)]);
          await page.waitForTimeout(1500);
        } catch {}
      }
      await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: false });
    }
    console.log(JSON.stringify({ output: out, status: response?.status(), title: pageData.title, sections: pageData.sections.length, images: pageData.images.length, downloadedAssets: manifest.filter(x => x.file).length, pageErrors }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
