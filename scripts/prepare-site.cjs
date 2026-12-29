const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const captureDir = path.join(root, 'original-capture');
const publicDir = path.join(root, 'public');
const publicAssetsDir = path.join(publicDir, 'assets');
const invitation = require('../src/data/invitation.json');
const photoSets = require('../src/data/photo-gallery.json');
const wishes = require('../src/data/wishes.json');
const coverDate = invitation.events.brideFamily.date.replaceAll('/', '.');

function replaceHeadline(html, id, text) {
  const escaped = text.split(/(<br\s*\/?\s*>)/i).map(part => {
    if (/^<br\s*\/?\s*>$/i.test(part)) return '<br>';
    return part.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }).join('');
  const pattern = new RegExp(`(<div id="${id}"[^>]*>[\\s\\S]*?<(p|h[1-6])\\b[^>]*class="[^"]*ladi-headline[^"]*"[^>]*>)[\\s\\S]*?(<\\/\\2>)`);
  return html.replace(pattern, (_, before, tagName, after) => `${before}${escaped}${after}`);
}

function fileExtension(asset) {
  const type = asset.contentType || '';
  if (type.includes('svg')) return '.svg';
  if (type.includes('png')) return '.png';
  if (type.includes('webp')) return '.webp';
  if (type.includes('jpeg')) return '.jpg';
  if (type.includes('font/woff2')) return '.woff2';
  if (type.includes('font/woff')) return '.woff';
  if (type.includes('font/otf')) return '.otf';
  if (type.includes('font/ttf')) return '.ttf';
  if (type.includes('css')) return '.css';
  if (type.includes('javascript')) return '.js';
  return path.extname(new URL(asset.url).pathname) || '.bin';
}

function remapUrls(source, urlMap) {
  let output = source.replaceAll('&amp;', '&');
  for (const [remoteUrl, localUrl] of urlMap) output = output.split(remoteUrl).join(localUrl);
  return output;
}

async function main() {
  const pagePath = path.join(captureDir, 'page.json');
  const manifestPath = path.join(captureDir, 'asset-manifest.json');
  const page = JSON.parse(await fs.readFile(pagePath, 'utf8'));
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  await fs.mkdir(publicAssetsDir, { recursive: true });
  const musicPath = path.join(publicAssetsDir, 'music', 'wedding-music.mp3');
  await fs.access(musicPath);
  const coverImageData = `data:image/png;base64,${(await fs.readFile(path.join(publicAssetsDir, 'invitation-cover.png'))).toString('base64')}`;

  const urlMap = new Map();
  const inventory = [];
  for (let index = 0; index < manifest.length; index++) {
    const asset = manifest[index];
    if (!asset.file) continue;
    const sourceFile = path.join(captureDir, asset.file);
    const extension = fileExtension(asset);
    const targetName = `original-${String(index + 1).padStart(3, '0')}${extension}`;
    const targetFile = path.join(publicAssetsDir, targetName);
    await fs.copyFile(sourceFile, targetFile);
    const localUrl = `/assets/${targetName}`;
    urlMap.set(asset.url, localUrl);
    inventory.push({ file: targetName, source: asset.url, type: asset.contentType || 'unknown', bytes: asset.bytes || 0 });
  }

  const loraRegular = manifest.find(asset => asset.url.includes('/lora-regular-'));
  if (loraRegular) {
    const regularIndex = manifest.indexOf(loraRegular) + 1;
    urlMap.set(
      'https://w.ladicdn.com/6322a62f2dad980013bb5005/lora-semibold-20250421105928-zwl-g.ttf',
      `/assets/original-${String(regularIndex).padStart(3, '0')}.ttf`,
    );
  }

  const primaryPhotos = photoSets.primary;
  const allWeddingPhotos = [...photoSets.primary, ...photoSets.secondary];
  if (primaryPhotos.length !== 14 || photoSets.secondary.length !== 11) {
    throw new Error('Expected 14 img-primary photos and 11 img-secondary photos.');
  }
  for (const file of allWeddingPhotos) {
    await fs.access(path.join(publicAssetsDir, 'wedding-photos', file));
  }
  const photoBindings = [
    ['mo-phong-bi-duoi-', primaryPhotos[0]],
    ['mo-phong-bi-tren-', primaryPhotos[4]],
    ['duoi-phong-bi-', primaryPhotos[8]],
    ['all-of-me-loves-all-of-you-', primaryPhotos[9]],
    ['screenshot_1795453488-', primaryPhotos[10]],
    ['screenshot_1795453471-', primaryPhotos[11]],
    ['anh-thank-you-cuoi-', primaryPhotos[12]],
    ['album-anh-chung-1-', primaryPhotos[0]],
    ['album-anh-chung-2-', primaryPhotos[1]],
    ['album-anh-chung-3-', primaryPhotos[2]],
    ['album-anh-chung-4-', primaryPhotos[3]],
    ['album-anh-chung-5-', primaryPhotos[4]],
  ];
  const replacementInventory = [];
  for (const asset of manifest) {
    const binding = photoBindings.find(([sourcePart]) => asset.url.includes(sourcePart));
    if (!binding) continue;
    const localUrl = `/assets/wedding-photos/${binding[1]}`;
    urlMap.set(asset.url, localUrl);
    replacementInventory.push({ source: asset.url, replacement: localUrl });
  }

  for (const [index, file] of allWeddingPhotos.entries()) {
    replacementInventory.push({ source: `${index < primaryPhotos.length ? 'img-primary' : 'img-secondary'}/${file}`, replacement: `/assets/wedding-photos/${file}` });
  }

  for (const asset of manifest.filter(item => (item.contentType || '').includes('css') && item.file)) {
    const extension = fileExtension(asset);
    const targetName = `original-${String(manifest.indexOf(asset) + 1).padStart(3, '0')}${extension}`;
    const targetFile = path.join(publicAssetsDir, targetName);
    const css = await fs.readFile(targetFile, 'utf8');
    await fs.writeFile(targetFile, remapUrls(css, urlMap));
  }

  let html = page.html;
  html = remapUrls(html, urlMap);
  const galleryStart = html.lastIndexOf('<div', html.indexOf('id="GALLERY2"'));
  const galleryEnd = html.indexOf('<div id="HEADLINE231"', galleryStart);
  if (galleryStart < 0 || galleryEnd < 0) throw new Error('Could not find the original photo gallery in the captured page.');
  let gallery = html.slice(galleryStart, galleryEnd);
  gallery = gallery.replace('data-max-item="5"', `data-max-item="${allWeddingPhotos.length}"`);
  gallery = gallery.replace('data-current="4"', 'data-current="0"');
  gallery = gallery.replace('class="ladi-gallery-view-item" data-index="0"', 'class="ladi-gallery-view-item selected" data-index="0"');
  gallery = gallery.replace('class="ladi-gallery-view-item selected" data-index="4"', 'class="ladi-gallery-view-item" data-index="4"');
  const extraViewItems = allWeddingPhotos.slice(5).map((_, index) => `<div class="ladi-gallery-view-item" data-index="${index + 5}"></div>`).join('');
  gallery = gallery.replace('</div><div class="ladi-gallery-control">', `${extraViewItems}</div><div class="ladi-gallery-control">`);
  const extraControlItems = allWeddingPhotos.slice(5).map((_, index) => `<div class="ladi-gallery-control-item" data-index="${index + 5}"></div>`).join('');
  gallery = gallery.replace('</div><div class="ladi-gallery-control-arrow ladi-gallery-control-arrow-left">', `${extraControlItems}</div><div class="ladi-gallery-control-arrow ladi-gallery-control-arrow-left">`);
  html = `${html.slice(0, galleryStart)}${gallery}${html.slice(galleryEnd)}`;
  const galleryPhotoRules = allWeddingPhotos.map((file, index) => `#GALLERY2 .ladi-gallery-view-item[data-index="${index}"],#GALLERY2 .ladi-gallery-control-item[data-index="${index}"]{background-image:url("/assets/wedding-photos/${file}")!important;}`).join('');
  const headlineText = {
    HEADLINE105: 'Trân trọng cảm ơn',
    HEADLINE4: coverDate,
    HEADLINE129: `${invitation.shortBride}<br>`,
    HEADLINE130: invitation.shortGroom,
    HEADLINE132: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}<br>`,
    HEADLINE134: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}<br>`,
    HEADLINE153: invitation.address,
    HEADLINE155: invitation.events.brideFamily.family,
    HEADLINE156: invitation.address,
    HEADLINE161: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}<br>`,
    HEADLINE163: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}<br>`,
    HEADLINE173: `${invitation.events.brideFamily.time}, ${invitation.events.brideFamily.weekday}`,
    HEADLINE174: '23',
    HEADLINE175: 'tháng 01<br>',
    HEADLINE176: 'năm 2027<br>',
    HEADLINE177: `(Tức ngày ${invitation.events.brideFamily.lunar})<br>`,
    HEADLINE178: `Lễ thành hôn ${invitation.events.brideFamily.family.toLowerCase()}<br>được tổ chức vào lúc<br>`,
    HEADLINE164: `${invitation.events.groomFamily.time}, ${invitation.events.groomFamily.weekday}`,
    HEADLINE165: '22',
    HEADLINE166: 'tháng 01<br>',
    HEADLINE167: 'năm 2027<br>',
    HEADLINE168: `(Tức ngày ${invitation.events.groomFamily.lunar})<br>`,
    HEADLINE152: `Tiệc cưới ${invitation.events.groomFamily.family.toLowerCase()}<br>được tổ chức vào lúc<br>`,
    HEADLINE169: invitation.venue,
    HEADLINE170: invitation.address,
    HEADLINE179: invitation.venue,
    HEADLINE180: invitation.address,
    HEADLINE231: `${invitation.shortGroom} & ${invitation.shortBride}<br>Tên bố mẹ chú rể: ${invitation.groomParents.join(' & ')}<br>Tên bố mẹ cô dâu: ${invitation.brideParents.join(' & ')}<br>${invitation.venue}<br>${invitation.address}<br>Nhà trai: ${invitation.events.groomFamily.date}, ${invitation.events.groomFamily.time}<br>Nhà gái: ${invitation.events.brideFamily.date}, ${invitation.events.brideFamily.time}`,
    HEADLINE235: `${invitation.shortBride} & ${invitation.shortGroom}<br>${invitation.venue}<br>${invitation.address}<br>${invitation.events.brideFamily.time}, Thứ Bảy, ngày ${invitation.events.brideFamily.date}`,
    HEADLINE183: 'January',
    HEADLINE81: `${invitation.events.timeline[0].time}<br>${invitation.events.timeline[0].label}`,
    HEADLINE82: `${invitation.events.timeline[1].time}<br>${invitation.events.timeline[1].label}`,
    HEADLINE226: 'NHÀ TRAI',
    HEADLINE230: 'NHÀ GÁI',
    HEADLINE39: invitation.invitationText,
    HEADLINE95: `${invitation.brideFamilyNote}<br>${invitation.closingText}`,
    HEADLINE228: `${invitation.events.timeline[2].time}<br>${invitation.events.timeline[2].label}`,
    HEADLINE229: '',
    HEADLINE35: invitation.shortGroom.toLowerCase(),
    HEADLINE79: invitation.shortBride.toLowerCase(),
  };
  for (const [id, text] of Object.entries(headlineText)) html = replaceHeadline(html, id, text);
  html = html.replace(/<a\b[^>]*id="IMAGE(?:67|68|69)"[^>]*>[\s\S]*?<\/a>/g, '');

  const calendarIds = [185, 186, 187, 188, 189, 190, 191, 199, 200, 201, 202, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 218, 219, 232, 233, 184, 217, 203, 204, 205]
    .map(number => `HEADLINE${number}`)
    .map(id => {
      const match = page.html.match(new RegExp(`<div id="${id}"[^>]*>[\\s\\S]*?<p class="ladi-headline[^>]*>(\\d+)<br`));
      return { id, oldDay: Number(match?.[1]) };
    })
    .filter(item => Number.isFinite(item.oldDay))
    .sort((a, b) => a.oldDay - b.oldDay);
  const calendarRows = [157.634, 192.63, 231.63, 267.634, 308.63];
  const calendarCols = [37.9163, 90.4723, 143.027, 196.056, 248.612, 301.166, 353.722];
  const calendarRules = ['#GROUP148{top:0px!important;left:0px!important;}'];
  for (let day = 1; day <= calendarIds.length; day++) {
    const date = new Date(2027, 0, day);
    const column = (date.getDay() + 6) % 7;
    const row = Math.floor((4 + day - 1) / 7);
    const { id } = calendarIds[day - 1];
    html = replaceHeadline(html, id, `${day}<br>`);
    calendarRules.push(`#${id}{top:${calendarRows[row]}px!important;left:${calendarCols[column]}px!important;}`);
  }
  calendarRules.push('#IMAGE102{top:256.7px!important;left:293.768px!important;}#IMAGE103{top:256.7px!important;left:241.214px!important;}#GROUP146{display:none!important;}');
  calendarRules.push('#BOX1 > .ladi-box,#BOX2 > .ladi-box,#BOX4 > .ladi-box,#BOX5 > .ladi-box,#BOX8 > .ladi-box,#BOX9 > .ladi-box,#BOX17 > .ladi-box{background-position:center 20%!important;}#GALLERY2 .ladi-gallery-view-item,#GALLERY2 .ladi-gallery-control-item{background-position:center 20%!important;}');
  html = html.replace('</head>', `<style id="invitation-data-layout">${calendarRules.join('')}${galleryPhotoRules}#HEADLINE105{left:78px!important;width:213px!important}#HEADLINE105>.ladi-headline{text-align:center!important}</style><style id="invitation-stable-viewport">html,body{max-width:100%;overflow-x:clip!important;overscroll-behavior-x:none}.ladi-wraper{overflow-x:clip!important}</style></head>`);
  html = html
    .replaceAll('Thuỳ Linh', invitation.bride)
    .replaceAll('Đắc Long', invitation.groom)
    .replaceAll('thành đạt', invitation.shortGroom.toLowerCase())
    .replaceAll('minh hạ', invitation.shortBride.toLowerCase())
    .replaceAll('27.12.2026', coverDate)
    .replaceAll('Thuỳ Linh &amp; Đắc Long', `${invitation.bride} &amp; ${invitation.groom}`)
    .replaceAll('Thuỳ Linh và Đắc Long', `${invitation.bride} và ${invitation.groom}`)
    .replaceAll('Nhà hàng Ánh Tuyết', invitation.venue)
    .replaceAll('Số 339, Đường Hai Bà Trưng, Phúc Yên, Phú Thọ', invitation.address)
    .replaceAll('Địa chỉ: số 339, Đường Hai Bà Trưng, Phúc Yên, Phú Thọ', `Địa chỉ: ${invitation.address}`)
    .replaceAll('Nguyễn Hoàng Điệp', invitation.brideParents[0])
    .replaceAll('Nguyễn Thị Hiền', invitation.brideParents[1])
    .replaceAll('Nguyễn Văn Chính', invitation.groomParents[0])
    .replaceAll('Lê Thị Cảnh', invitation.groomParents[1])
    .replaceAll('Lê Thị Hồng Khiên', invitation.groomParents[1])
    .replaceAll('Nguyễn Phương Ngọc', invitation.brideParents[0])
    .replaceAll('Phan Thị Phương Lan', invitation.brideParents[1])
    .replaceAll('December', 'January');
  const mapSearch = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${invitation.venue}, ${invitation.address}`)}`;
  html = html.replace(/href="https:\/\/www\.google\.com\/maps\/[^\"]*"/g, `href="${mapSearch}"`);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${invitation.shortBride} &amp; ${invitation.shortGroom} Wedding Day</title>`);
  const runtimeAsset = manifest.find(asset => asset.url.includes('/ladipagev3.min.js') && asset.url.includes('1796007275600'));
  const runtimeLocal = runtimeAsset ? urlMap.get(runtimeAsset.url) : '';
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attributes, body) => {
    const attrs = attributes.toLowerCase();
    const scriptBody = body.trim();
    if (attrs.includes('script_event_data') || attrs.includes('script_lazyload') || attrs.includes('script_ladipage_run')) return tag;
    if (attrs.includes('application/json')) return tag;
    if (attrs.includes('src=')) {
      if (runtimeLocal && attrs.includes(runtimeLocal)) return tag;
      return '';
    }
    if (scriptBody.includes('window.ladi_viewport')) return tag;
    if (scriptBody.includes('musicList') || scriptBody.includes('new Audio(')) return '';
    if (scriptBody.includes('WEDDING_ID') || scriptBody.includes('jmii-wishes')) return '';
    if (scriptBody.includes('oncontextmenu') || scriptBody.includes('document.onkeydown')) return '';
    return tag;
  });
  html = html.replace(/<link\b[^>]*rel=["']preload["'][^>]*as=["']script["'][^>]*>/gi, '');
  html = html.replace(/<div id="music-toggle"([^>]*)>/, (_, attributes) => {
    const safeAttributes = attributes
      .replace(/\s+title="[^"]*"/i, '')
      .replace(/\s+aria-disabled="[^"]*"/i, '');
    return `<div id="music-toggle"${safeAttributes} title="Bật/tắt nhạc nền" aria-disabled="false" tabindex="0">`;
  });
  html = html.replace('</body>', `
<button id="invitation-cover" type="button" aria-label="Mở thiệp cưới ${invitation.shortBride} và ${invitation.shortGroom}">
  <span class="cover-frame">
    <img src="${coverImageData}" alt="Thiệp mời, chạm để mở" />
    <span class="cover-date">${coverDate}</span>
  </span>
</button>
<style>
  #invitation-cover { box-sizing: border-box; position: fixed; inset: 0; z-index: 2147483000; display: flex; justify-content: center; align-items: center; width: 100%; height: 100vh; height: 100dvh; padding: 0; border: 0; background: #f8f7f4; cursor: pointer; transition: opacity 700ms ease, visibility 700ms ease; }
  #invitation-cover .cover-frame { position: relative; display: block; width: min(420px, 100vw, 54.4041dvh); aspect-ratio: 420 / 772; background: #f8f7f4 url('${coverImageData}') center / 100% 100% no-repeat; }
  #invitation-cover img { display: block; width: 100%; height: 100%; object-fit: cover; }
  #invitation-cover .cover-date { position: absolute; top: 73.8%; left: 50%; transform: translate(-50%, -50%); min-width: 160px; padding: 4px 5px; background: #f7f6f2; color: #68734d; font: 28px/1.2 Georgia, serif; letter-spacing: .01em; white-space: nowrap; }
  #invitation-cover.is-opening { opacity: 0; visibility: hidden; }
  @media (prefers-reduced-motion: reduce) { #invitation-cover { transition-duration: 0ms; } }
  #wish-feed { position: fixed; left: 10px; bottom: 46px; z-index: 2147482000; width: min(300px, calc(100% - 70px)); max-height: 240px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; gap: 8px; pointer-events: none; -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 45%); mask-image: linear-gradient(to bottom, transparent 0, #000 45%); font-family: "TESQSSRUdVTEFSLlRURg", Georgia, serif; }
  #wish-feed .wish { align-self: flex-start; max-width: 100%; box-sizing: border-box; padding: 7px 12px; border-radius: 14px; background: rgba(82, 97, 62, .72); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); color: #fff; font-size: 13px; line-height: 1.4; text-shadow: 0 1px 2px rgba(0,0,0,.18); word-break: break-word; will-change: transform, opacity; }
  #wish-feed .wish b { font-weight: 700; }
  #wish-feed { width: min(280px, calc(100% - 90px)); }
  #wish-feed .wish.mine { background: rgba(58, 72, 42, .88); box-shadow: 0 0 0 1.5px rgba(248,247,244,.7); }
  #wish-open { position: fixed; right: 12px; bottom: 92px; z-index: 2147482100; display: flex; align-items: center; justify-content: center; width: 52px; height: 52px; padding: 0; border: 0; border-radius: 50%; background: linear-gradient(145deg, #7a8c5c, #52613e); color: #fff; box-shadow: 0 6px 18px rgba(82, 97, 62, .45); cursor: pointer; transition: transform 200ms ease, box-shadow 200ms ease; -webkit-tap-highlight-color: transparent; }
  #wish-open:active { transform: scale(.92); }
  #wish-open svg { width: 24px; height: 24px; }
  #wish-open::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(122, 140, 92, .7); animation: wish-pulse 2.4s ease-out infinite; }
  @keyframes wish-pulse { from { transform: scale(1); opacity: .9; } to { transform: scale(1.6); opacity: 0; } }
  #wish-modal { position: fixed; inset: 0; z-index: 2147482500; display: flex; align-items: flex-end; justify-content: center; visibility: hidden; pointer-events: none; font-family: "TESQSSRUdVTEFSLlRURg", Georgia, serif; transition: visibility 0s linear 350ms; }
  #wish-modal.open { visibility: visible; pointer-events: auto; transition-delay: 0s; }
  #wish-modal .backdrop { position: absolute; inset: 0; background: rgba(34, 42, 26, .5); opacity: 0; transition: opacity 350ms ease; }
  #wish-modal.open .backdrop { opacity: 1; }
  #wish-modal .sheet { position: relative; box-sizing: border-box; width: 100%; max-width: 420px; padding: 10px 20px 22px; border-radius: 22px 22px 0 0; background: #f8f7f4; color: #3f4a31; box-shadow: 0 -10px 40px rgba(0,0,0,.18); transform: translateY(105%); transition: transform 400ms cubic-bezier(.22, 1, .36, 1); }
  #wish-modal.open .sheet { transform: translateY(0); }
  #wish-modal .grab { width: 40px; height: 4px; margin: 0 auto 12px; border-radius: 4px; background: #d9d9c9; }
  #wish-modal h2 { margin: 0 0 2px; font: 400 22px/1.3 "TESQSSRUdVTEFSLlRURg", Georgia, serif; letter-spacing: .06em; text-transform: uppercase; color: #52613e; text-align: center; }
  #wish-modal .sub { margin: 0 0 14px; font-size: 13px; color: #77805f; text-align: center; }
  #wish-modal .close { position: absolute; top: 12px; right: 14px; width: 30px; height: 30px; border: 0; border-radius: 50%; background: #e8eadb; color: #52613e; font-size: 18px; line-height: 1; cursor: pointer; }
  #wish-modal label { display: block; margin: 0 0 6px; font-size: 12px; font-weight: 700; letter-spacing: .03em; text-transform: uppercase; color: #6f7b55; }
  #wish-modal input, #wish-modal textarea { display: block; box-sizing: border-box; width: 100%; margin: 0 0 12px; padding: 11px 14px; border: 1.5px solid #d6dac4; border-radius: 12px; background: #fff; color: #3f4a31; font: 16px/1.4 "TESQSSRUdVTEFSLlRURg", Georgia, serif; outline: none; transition: border-color 200ms ease, box-shadow 200ms ease; }
  #wish-modal textarea { min-height: 92px; resize: none; }
  #wish-modal input:focus, #wish-modal textarea:focus { border-color: #7a8c5c; box-shadow: 0 0 0 3px rgba(122, 140, 92, .22); }
  #wish-modal .invalid { border-color: #d0545f !important; animation: wish-shake 350ms ease; }
  @keyframes wish-shake { 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
  #wish-modal .row { display: flex; justify-content: space-between; align-items: center; margin: -6px 0 10px; font-size: 12px; color: #8f977a; }
  #wish-modal .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; }
  #wish-modal .chip { padding: 6px 11px; border: 1px solid #d6dac4; border-radius: 999px; background: #fff; color: #52613e; font: 12.5px "TESQSSRUdVTEFSLlRURg", Georgia, serif; cursor: pointer; }
  #wish-modal .chip:active { background: #e8eadb; }
  #wish-modal .send { display: block; width: 100%; padding: 13px; border: 0; border-radius: 14px; background: linear-gradient(145deg, #7a8c5c, #52613e); color: #fff; font: 700 15px "TESQSSRUdVTEFSLlRURg", Georgia, serif; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; box-shadow: 0 6px 16px rgba(82, 97, 62, .35); transition: transform 150ms ease, opacity 150ms ease; }
  #wish-modal .send:active { transform: scale(.98); }
  #wish-modal .send:disabled { opacity: .6; }
  #wish-toast { white-space: nowrap; position: fixed; left: 50%; top: 22px; z-index: 2147482600; padding: 10px 18px; border-radius: 999px; background: rgba(58, 72, 42, .94); color: #fff; font: 14px "TESQSSRUdVTEFSLlRURg", Georgia, serif; opacity: 0; transform: translate(-50%, -16px); pointer-events: none; transition: opacity 300ms ease, transform 300ms ease; }
  #wish-toast.show { opacity: 1; transform: translate(-50%, 0); }
  @media (prefers-reduced-motion: reduce) { #wish-open::after { animation: none; } #wish-modal .sheet, #wish-modal .backdrop { transition-duration: 0ms; } }
</style>
<div id="wish-feed" aria-live="polite" aria-label="Lời chúc từ khách mời"></div>
<button id="wish-open" type="button" aria-label="Gửi lời chúc"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg></button>
<div id="wish-modal" role="dialog" aria-modal="true" aria-labelledby="wish-title">
  <div class="backdrop" data-close></div>
  <form class="sheet" id="wish-form" novalidate autocomplete="off">
    <div class="grab"></div>
    <button class="close" type="button" aria-label="Đóng" data-close>&times;</button>
    <h2 id="wish-title">Gửi lời chúc phúc</h2>
    <p class="sub">Một lời chúc nhỏ, một niềm vui lớn cho ngày trọng đại</p>
    <label for="wish-name">Tên của bạn</label>
    <input id="wish-name" name="name" type="text" maxlength="30" placeholder="Ví dụ: Minh Anh" />
    <label for="wish-message">Lời chúc</label>
    <textarea id="wish-message" name="message" maxlength="200" placeholder="Chúc hai bạn trăm năm hạnh phúc..."></textarea>
    <div class="row"><span id="wish-error" role="alert"></span><span id="wish-count">0/200</span></div>
    <div class="chips" id="wish-chips"></div>
    <button class="send" type="submit">Gửi lời chúc</button>
  </form>
</div>
<div id="wish-toast" role="status"></div>
<script>
  (() => {
    const cover = document.getElementById('invitation-cover');
    const galleryPhotos = ${JSON.stringify(allWeddingPhotos.map(file => `/assets/wedding-photos/${file}`))};
    for (let index = galleryPhotos.length - 1; index > 0; index--) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [galleryPhotos[index], galleryPhotos[randomIndex]] = [galleryPhotos[randomIndex], galleryPhotos[index]];
    }
    galleryPhotos.forEach((src, index) => {
      for (const selector of [
        '#GALLERY2 .ladi-gallery-view-item[data-index="' + index + '"]',
        '#GALLERY2 .ladi-gallery-control-item[data-index="' + index + '"]',
      ]) {
        document.querySelector(selector)?.style.setProperty('background-image', 'url("' + src + '")', 'important');
      }
    });
    const musicToggle = document.getElementById('music-toggle');
    const music = new Audio('/assets/music/wedding-music.mp3');
    music.loop = true;
    music.preload = 'auto';
    const setMusicState = playing => {
      musicToggle.classList.toggle('playing', playing);
      musicToggle.setAttribute('aria-pressed', String(playing));
      musicToggle.setAttribute('aria-label', playing ? 'Tắt nhạc' : 'Bật nhạc');
      document.getElementById('icon-on').style.display = playing ? 'block' : 'none';
      document.getElementById('icon-off').style.display = playing ? 'none' : 'block';
    };
    const playMusic = () => music.play().then(() => setMusicState(true)).catch(() => setMusicState(false));
    const toggleMusic = () => {
      if (music.paused) playMusic();
      else { music.pause(); setMusicState(false); }
    };
    musicToggle.addEventListener('click', toggleMusic);
    musicToggle.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleMusic(); }
    });
    const wishes = ${JSON.stringify(wishes)};
    const feed = document.getElementById('wish-feed');
    let wishIndex = Math.floor(Math.random() * wishes.length);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ease = 'cubic-bezier(.22, 1, .36, 1)';
    const flip = mutate => {
      const before = new Map([...feed.children].map(el => [el, el.getBoundingClientRect().top]));
      mutate();
      if (reduceMotion) return;
      for (const [el, top] of before) {
        if (!el.isConnected) continue;
        const delta = top - el.getBoundingClientRect().top;
        if (Math.abs(delta) > 0.5) el.animate([{ transform: 'translateY(' + delta + 'px)' }, { transform: 'translateY(0)' }], { duration: 600, easing: ease });
      }
    };
    const leave = item => {
      if (item.dataset.leaving) return;
      item.dataset.leaving = '1';
      const done = () => flip(() => item.remove());
      if (reduceMotion) return done();
      const fade = item.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 500, easing: 'ease-in', fill: 'forwards' });
      fade.onfinish = done;
    };
    const showWish = custom => {
      const wish = custom || wishes[wishIndex++ % wishes.length];
      const item = document.createElement('div');
      item.className = wish.mine ? 'wish mine' : 'wish';
      const name = document.createElement('b');
      name.textContent = wish.name;
      item.append(name, ': ' + wish.message);
      flip(() => feed.appendChild(item));
      if (!reduceMotion) item.animate([{ opacity: 0, transform: 'translateY(24px) scale(.96)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 600, easing: ease });
      [...feed.children].filter(el => !el.dataset.leaving).slice(0, -4).forEach(leave);
      window.setTimeout(() => leave(item), 12000);
    };
    let wishTimer = 0;
    const startWishes = () => {
      if (wishTimer) return;
      showWish();
      wishTimer = window.setInterval(() => { if (!document.hidden) showWish(); }, 3500);
    };
    const wishOpen = document.getElementById('wish-open');
    const modal = document.getElementById('wish-modal');
    const form = document.getElementById('wish-form');
    const nameInput = document.getElementById('wish-name');
    const messageInput = document.getElementById('wish-message');
    const countEl = document.getElementById('wish-count');
    const errorEl = document.getElementById('wish-error');
    const toast = document.getElementById('wish-toast');
    const suggestions = ['Trăm năm hạnh phúc', 'Bạc đầu răng long', 'Sớm có tin vui nhé', 'Mãi yêu thương nhau'];
    const mineKey = 'wedding-my-wishes';
    const nameKey = 'wedding-guest-name';
    try { JSON.parse(localStorage.getItem(mineKey) || '[]').forEach(wish => wishes.push(wish)); } catch (error) {}
    try { nameInput.value = localStorage.getItem(nameKey) || ''; } catch (error) {}
    const chips = document.getElementById('wish-chips');
    suggestions.forEach(text => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = text;
      chip.addEventListener('click', () => {
        messageInput.value = text;
        messageInput.dispatchEvent(new Event('input'));
        messageInput.focus();
      });
      chips.appendChild(chip);
    });
    messageInput.addEventListener('input', () => {
      countEl.textContent = messageInput.value.length + '/200';
      messageInput.classList.remove('invalid');
      errorEl.textContent = '';
    });
    nameInput.addEventListener('input', () => { nameInput.classList.remove('invalid'); errorEl.textContent = ''; });
    const openModal = () => { modal.classList.add('open'); window.setTimeout(() => (nameInput.value ? messageInput : nameInput).focus({ preventScroll: true }), 400); };
    const closeModal = () => modal.classList.remove('open');
    wishOpen.addEventListener('click', openModal);
    modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });
    let toastTimer = 0;
    const showToast = text => {
      toast.textContent = text;
      toast.classList.add('show');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2600);
    };
    const invalidate = (input, text) => {
      errorEl.textContent = text;
      errorEl.style.color = '#c4414d';
      input.classList.remove('invalid');
      void input.offsetWidth;
      input.classList.add('invalid');
      input.focus();
    };
    form.addEventListener('submit', event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const message = messageInput.value.trim();
      if (!name) return invalidate(nameInput, 'Vui lòng nhập tên của bạn');
      if (message.length < 3) return invalidate(messageInput, 'Lời chúc hơi ngắn, thêm chút nữa nhé');
      const wish = { name, message, mine: true };
      wishes.push(wish);
      try {
        const saved = JSON.parse(localStorage.getItem(mineKey) || '[]');
        saved.push(wish);
        localStorage.setItem(mineKey, JSON.stringify(saved.slice(-20)));
        localStorage.setItem(nameKey, name);
      } catch (error) {}
      closeModal();
      messageInput.value = '';
      countEl.textContent = '0/200';
      startWishes();
      window.setTimeout(() => showWish(wish), 450);
      showToast('Cảm ơn ' + name + ' đã gửi lời chúc');
    });
    const open = () => {
      startWishes();
      playMusic();
      cover.classList.add('is-opening');
      window.setTimeout(() => cover.remove(), 750);
    };
    cover.addEventListener('click', open, { once: true });
    cover.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); }
    });
    document.addEventListener('submit', event => {
      if (!event.target.matches('.ladi-form')) return;
      event.preventDefault();
      const notice = document.createElement('p');
      notice.className = 'ladi-form-local-notice';
      notice.textContent = 'Cảm ơn bạn đã xác nhận. Biểu mẫu này chưa kết nối dịch vụ gửi phản hồi.';
      event.target.appendChild(notice);
    });
  })();
</script>
</body>`);

  await fs.rm(path.join(publicDir, 'index.html'), { force: true });
  await fs.writeFile(path.join(publicDir, 'invitation.html'), html);
  await fs.writeFile(path.join(publicAssetsDir, 'asset-inventory.json'), JSON.stringify(inventory, null, 2));
  await fs.writeFile(path.join(publicAssetsDir, 'image-replacements.json'), JSON.stringify(replacementInventory, null, 2));
  const unresolvedAssets = [...new Set([...html.matchAll(/https:\/\/[^"' )]+/g)].map(match => match[0]))]
    .filter(url => /ladicdn\.com|fonts\.(?:googleapis|gstatic)\.com/.test(url) && !urlMap.has(url));
  await fs.writeFile(path.join(publicDir, 'unresolved-assets.json'), JSON.stringify(unresolvedAssets, null, 2));
  console.log(JSON.stringify({ page: path.join(publicDir, 'invitation.html'), localAssets: inventory.length, unresolvedLocalAssetUrls: unresolvedAssets.length }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
