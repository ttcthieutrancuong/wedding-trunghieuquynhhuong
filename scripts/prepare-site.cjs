const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const captureDir = path.join(root, 'original-capture');
const publicDir = path.join(root, 'public');
const publicAssetsDir = path.join(publicDir, 'assets');
const invitation = require('../src/data/invitation.json');
const photoSets = require('../src/data/photo-gallery.json');
const wishes = require('../src/data/wishes.json');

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
  const mainPhotos = photoSets.secondary;
  const photoBindings = [
    ['mo-phong-bi-duoi-', mainPhotos[5]],
    ['mo-phong-bi-tren-', mainPhotos[1]],
    ['duoi-phong-bi-', mainPhotos[2]],
    ['all-of-me-loves-all-of-you-', mainPhotos[3]],
    ['screenshot_1795453488-', mainPhotos[10]], // chú rể: HMC_9466
    ['screenshot_1795453471-', mainPhotos[0]], // cô dâu: HMC_8260
    ['anh-thank-you-cuoi-', mainPhotos[6]],
    ['album-anh-chung-1-', mainPhotos[7]],
    ['album-anh-chung-2-', mainPhotos[8]],
    ['album-anh-chung-3-', mainPhotos[9]],
    ['album-anh-chung-4-', mainPhotos[4]],
    ['album-anh-chung-5-', mainPhotos[1]],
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

  const unresolvedSet = new Set();
  for (const side of ['groom', 'bride']) {
  const own = side === 'groom' ? invitation.events.groomFamily : invitation.events.brideFamily;
  const other = side === 'groom' ? invitation.events.brideFamily : invitation.events.groomFamily;
  const evVenue = event => event.venue || invitation.venue;
  const evAddress = event => event.address || invitation.address;
  const dateParts = event => { const [day, month, year] = event.date.split('/'); return { day, month, year }; };
  const coverDate = own.date.replaceAll('/', '.');
  if (side === 'groom') {
    const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="772" viewBox="0 0 420 772"><image href="${coverImageData}" width="420" height="772"/><svg x="0" y="75" width="420" height="110" viewBox="0 648 420 110" preserveAspectRatio="none"><image href="${coverImageData}" width="420" height="772"/></svg><text x="210" y="103" text-anchor="middle" fill="#66734e" font-family="Georgia,serif" font-size="17" font-weight="600">TRÂN TRỌNG KÍNH MỜI</text><text x="210" y="146" text-anchor="middle" fill="#66734e" font-family="cursive" font-size="29" font-style="italic">Quý khách</text><text x="210" y="180" text-anchor="middle" fill="#66734e" font-family="Georgia,serif" font-size="15" font-weight="600">TỚI DỰ LỄ THÀNH HÔN CỦA CHÚNG TÔI</text><svg x="90" y="530" width="240" height="70" viewBox="90 648 240 70" preserveAspectRatio="none"><image href="${coverImageData}" width="420" height="772"/></svg><text x="210" y="581" text-anchor="middle" fill="#68734d" font-family="Georgia,serif" font-size="30">${coverDate}</text></svg>`;
    await fs.writeFile(path.join(publicAssetsDir, 'invitation-cover-groom.svg'), coverSvg);
  }
  const coverVisual = side === 'groom'
    ? '<img src="/assets/invitation-cover-groom.svg" alt="Thiệp cưới nhà trai, chạm để mở" />'
    : `<img src="${coverImageData}" alt="Thiệp mời, chạm để mở" /><span class="cover-date">${coverDate}</span>`;
  const firstName = side === 'groom' ? invitation.shortGroom : invitation.shortBride;
  const secondName = side === 'groom' ? invitation.shortBride : invitation.shortGroom;
  // Ảnh riêng theo nhà: ghi đè ảnh cố định (xem "bySide" trong src/data/photo-gallery.json).
  const sideUrlMap = new Map(urlMap);
  for (const [sourcePart, file] of Object.entries((photoSets.bySide || {})[side] || {})) {
    await fs.access(path.join(publicAssetsDir, 'wedding-photos', file));
    for (const asset of manifest) if (asset.url.includes(sourcePart)) sideUrlMap.set(asset.url, `/assets/wedding-photos/${file}`);
  }
  let html = page.html;
  html = remapUrls(html, sideUrlMap);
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
    HEADLINE129: `${firstName}<br>`,
    HEADLINE130: secondName,
    HEADLINE132: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}<br>`,
    HEADLINE134: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}<br>`,
    HEADLINE153: evAddress(own),
    HEADLINE155: own.family,
    HEADLINE156: evAddress(own),
    HEADLINE161: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}<br>`,
    HEADLINE163: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}<br>`,
    HEADLINE173: `${other.time}, ${other.weekday}`,
    HEADLINE174: dateParts(other).day,
    HEADLINE175: `tháng ${dateParts(other).month}<br>`,
    HEADLINE176: `năm ${dateParts(other).year}<br>`,
    HEADLINE177: `(Tức ngày ${other.lunar})<br>`,
    HEADLINE178: `${other.title}<br>được tổ chức vào lúc<br>`,
    HEADLINE164: `${own.time}, ${own.weekday}`,
    HEADLINE165: dateParts(own).day,
    HEADLINE166: `tháng ${dateParts(own).month}<br>`,
    HEADLINE167: `năm ${dateParts(own).year}<br>`,
    HEADLINE168: `(Tức ngày ${own.lunar})<br>`,
    HEADLINE152: `${own.title}<br>được tổ chức vào lúc<br>`,
    HEADLINE179: evVenue(own),
    HEADLINE180: evAddress(own),
    HEADLINE169: evVenue(other),
    HEADLINE170: evAddress(other),
    HEADLINE231: `${invitation.shortGroom} & ${invitation.shortBride}<br>Tên bố mẹ chú rể: ${invitation.groomParents.join(' & ')}<br>Tên bố mẹ cô dâu: ${invitation.brideParents.join(' & ')}<br>${invitation.venue}<br>${invitation.address}<br>Nhà trai: ${invitation.events.groomFamily.date}, ${invitation.events.groomFamily.time}<br>Nhà gái: ${invitation.events.brideFamily.date}, ${invitation.events.brideFamily.time}`,
    HEADLINE235: `${firstName} & ${secondName}<br>${evVenue(own)}<br>${evAddress(own)}<br>${own.time}, ${own.weekday}, ngày ${own.date}`,
    HEADLINE183: 'January',
    HEADLINE81: `${invitation.events.timeline[0].time}<br>${invitation.events.timeline[0].label}`,
    HEADLINE82: `${invitation.events.timeline[1].time}<br>${invitation.events.timeline[1].label}`,
    HEADLINE226: 'NHÀ TRAI',
    HEADLINE230: 'NHÀ GÁI',
    HEADLINE39: own.invitationText || invitation.invitationText,
    ...(side === 'groom' ? {
      HEADLINE131: 'NHÀ TRAI', HEADLINE132: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}<br>`,
      HEADLINE133: 'nhà gái', HEADLINE134: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}<br>`,
      HEADLINE162: 'nhà trai', HEADLINE163: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}<br>`,
      HEADLINE160: 'nhà gái', HEADLINE161: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}<br>`,
    } : {}),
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
  // Mỗi nhà chỉ hiện sự kiện của mình: ẩn trái tim ngày kia, ẩn khối sự kiện thứ hai và thu gọn section.
  calendarRules.push(side === 'groom' ? '#IMAGE102{display:none!important;}' : '#IMAGE103{display:none!important;}');
  calendarRules.push('#BOX27,#GROUP130,#HEADLINE178,#GROUP124,#IMAGE83,#IMAGE79{display:none!important;}#SECTION14{height:800px!important;}');
  calendarRules.push('#BOX1 > .ladi-box,#BOX2 > .ladi-box,#BOX4 > .ladi-box,#BOX5 > .ladi-box,#BOX8 > .ladi-box,#BOX9 > .ladi-box,#BOX17 > .ladi-box{background-position:center 20%!important;}#GALLERY2 .ladi-gallery-view-item,#GALLERY2 .ladi-gallery-control-item{background-position:center 20%!important;}');
  if (side === 'groom') {
    calendarRules.push('#GROUP25{top:0px!important;left:0px!important;}#GROUP26{top:194.505px!important;left:150.785px!important;}#GROUP28{top:83.6px!important;left:247px!important;}#GROUP32{top:350px!important;left:15px!important;}');
  }
  html = html.replace('</head>', `<style id="invitation-data-layout">${calendarRules.join('')}${galleryPhotoRules}#HEADLINE105{left:78px!important;width:213px!important}#HEADLINE105>.ladi-headline{text-align:center!important}</style><style id="invitation-stable-viewport">/* === Typography & spacing (đồng bộ với nhà gái) === */#HEADLINE160>.ladi-headline,#HEADLINE162>.ladi-headline{font-size:13px!important;letter-spacing:.14em!important;text-transform:uppercase!important;font-weight:700!important}#HEADLINE161,#HEADLINE163{height:48px!important}#HEADLINE161>.ladi-headline,#HEADLINE163>.ladi-headline{font-size:15px!important;line-height:1.55!important}#HEADLINE153>.ladi-headline,#HEADLINE156>.ladi-headline,#HEADLINE180>.ladi-headline{font-size:14px!important;line-height:1.5!important}#HEADLINE39>.ladi-headline{font-size:15px!important;line-height:1.6!important}#HEADLINE95>.ladi-headline{font-size:15px!important;line-height:1.6!important}#HEADLINE84>.ladi-headline{font-size:16px!important;line-height:1.5!important}#HEADLINE184>.ladi-headline,#HEADLINE185>.ladi-headline,#HEADLINE186>.ladi-headline,#HEADLINE187>.ladi-headline,#HEADLINE188>.ladi-headline,#HEADLINE189>.ladi-headline,#HEADLINE190>.ladi-headline,#HEADLINE191>.ladi-headline,#HEADLINE199>.ladi-headline,#HEADLINE200>.ladi-headline,#HEADLINE201>.ladi-headline,#HEADLINE202>.ladi-headline,#HEADLINE203>.ladi-headline,#HEADLINE204>.ladi-headline,#HEADLINE205>.ladi-headline,#HEADLINE206>.ladi-headline,#HEADLINE207>.ladi-headline,#HEADLINE208>.ladi-headline,#HEADLINE209>.ladi-headline,#HEADLINE210>.ladi-headline,#HEADLINE211>.ladi-headline,#HEADLINE212>.ladi-headline,#HEADLINE213>.ladi-headline,#HEADLINE214>.ladi-headline,#HEADLINE215>.ladi-headline,#HEADLINE216>.ladi-headline,#HEADLINE217>.ladi-headline,#HEADLINE218>.ladi-headline,#HEADLINE219>.ladi-headline,#HEADLINE232>.ladi-headline,#HEADLINE233>.ladi-headline{font-size:15px!important}#HEADLINE192>.ladi-headline,#HEADLINE193>.ladi-headline,#HEADLINE194>.ladi-headline,#HEADLINE195>.ladi-headline,#HEADLINE196>.ladi-headline,#HEADLINE197>.ladi-headline,#HEADLINE198>.ladi-headline{font-size:13px!important;letter-spacing:.08em!important;text-transform:uppercase!important}html,body{max-width:100%;overflow-x:clip!important;overscroll-behavior-x:none}.ladi-wraper{overflow-x:clip!important}</style></head>`);
  html = html
    .replaceAll('Thuỳ Linh', invitation.bride)
    .replaceAll('Đắc Long', invitation.groom)
    .replaceAll('thành đạt', invitation.shortGroom.toLowerCase())
    .replaceAll('minh hạ', invitation.shortBride.toLowerCase())
    .replaceAll('27.12.2026', coverDate)
    .replaceAll('Thuỳ Linh &amp; Đắc Long', `${invitation.bride} &amp; ${invitation.groom}`)
    .replaceAll('Thuỳ Linh và Đắc Long', `${invitation.bride} và ${invitation.groom}`)
    .replaceAll('Nhà hàng Ánh Tuyết', evVenue(own))
    .replaceAll('Số 339, Đường Hai Bà Trưng, Phúc Yên, Phú Thọ', evAddress(own))
    .replaceAll('Địa chỉ: số 339, Đường Hai Bà Trưng, Phúc Yên, Phú Thọ', `Địa chỉ: ${evAddress(own)}`)
    .replaceAll('Nguyễn Hoàng Điệp', invitation.brideParents[0])
    .replaceAll('Nguyễn Thị Hiền', invitation.brideParents[1])
    .replaceAll('Nguyễn Văn Chính', invitation.groomParents[0])
    .replaceAll('Lê Thị Cảnh', invitation.groomParents[1])
    .replaceAll('Lê Thị Hồng Khiên', invitation.groomParents[1])
    .replaceAll('Nguyễn Phương Ngọc', invitation.brideParents[0])
    .replaceAll('Phan Thị Phương Lan', invitation.brideParents[1])
    .replaceAll('December', 'January');
  html = html.replace(/href="https:\/\/(?:www\.google\.com\/maps|maps\.app\.goo\.gl)[^"]*"/g, () => `href="${invitation.mapUrl}"`);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${firstName} &amp; ${secondName} Wedding Day</title>`);
  const rsvpSection = `
<div id="rsvp-section" class="ladi-section">
<style>
  #rsvp-section { box-sizing: border-box; width: 100%; margin-top: -40px; position: relative; z-index: 1; padding: 56px 24px 72px; background: #f8f7f4 url('/assets/original-005.png') center / cover; color: #52613e; text-align: center; font-family: "TESQSSRUdVTEFSLlRURg", Georgia, serif; overflow: hidden; }
  #rsvp-section .rs-inner { max-width: 372px; margin: 0 auto; opacity: 0; transform: translateY(24px); transition: opacity 800ms ease, transform 800ms cubic-bezier(.22, 1, .36, 1); }
  #rsvp-section.in .rs-inner { opacity: 1; transform: none; }
  #rsvp-section .rs-kicker { display: flex; align-items: center; justify-content: center; gap: 12px; margin: 0 0 4px; font-size: 12px; letter-spacing: .28em; text-transform: uppercase; color: #77805f; }
  #rsvp-section h2 { margin: 4px 0 18px; font: 400 46px/1.25 "QkVZTEUEVSRkVDVElPTiSRUdVTEFSLlRURg", "TESQSSRUdVTEFSLlRURg", Georgia, serif; color: #52613e; }
  #rsvp-section .rs-lead { margin: 0 auto 28px; max-width: 310px; font-size: 14px; line-height: 1.75; color: #66704e; }
  #rsvp-section .rs-events { display: flex; justify-content: center; margin: 0 0 32px; }
  #rsvp-section .rs-events .rs-card { max-width: 240px; }
  #rsvp-section .rs-card { flex: 1; padding: 16px 8px 14px; border: 1px solid #c9cfb2; border-radius: 14px; background: rgba(255, 255, 255, .6); }
  #rsvp-section .rs-card.own { border: 2px solid #52613e; background: #fff; box-shadow: 0 6px 16px rgba(82, 97, 62, .14); }
  #rsvp-section .rs-card b { display: block; margin-bottom: 6px; font-size: 11.5px; letter-spacing: .18em; text-transform: uppercase; color: #77805f; font-weight: 400; }
  #rsvp-section .rs-card span { display: block; font-size: 22px; line-height: 1.2; color: #52613e; }
  #rsvp-section .rs-card small { display: block; margin-top: 4px; font-size: 12.5px; color: #66704e; }
  #rsvp-section .rs-kicker::before, #rsvp-section .rs-kicker::after { content: ''; width: 28px; height: 1px; background: #b9c09f; }
  #rsvp-cta { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-width: 240px; min-height: 54px; padding: 0 28px; border: 0; border-radius: 999px; background: linear-gradient(145deg, #7a8c5c, #52613e); color: #fff; font: 700 14px "TESQSSRUdVTEFSLlRURg", Georgia, serif; letter-spacing: .12em; text-transform: uppercase; cursor: pointer; box-shadow: 0 10px 24px rgba(82, 97, 62, .35); transition: transform 180ms ease, box-shadow 180ms ease; -webkit-tap-highlight-color: transparent; }
  #rsvp-cta:active { transform: scale(.97); }
  #rsvp-cta svg { width: 22px; height: 22px; flex: none; }
  #rsvp-status { display: none; margin: 18px auto 0; padding: 8px 16px; width: fit-content; border-radius: 999px; background: #e8eadb; font-size: 13.5px; color: #52613e; }
  #rsvp-status.show { display: block; }
  @media (prefers-reduced-motion: reduce) { #rsvp-section .rs-inner { transition: none; opacity: 1; transform: none; } }
</style>
<div class="rs-inner">
  <p class="rs-kicker">Rsvp</p>
  <h2>Xác nhận<br>tham dự</h2>
  <p class="rs-lead">Sự hiện diện của bạn là niềm vinh hạnh của gia đình ${own.family.toLowerCase()}. Hãy cho chúng tôi biết bạn có thể đến để chuẩn bị chu đáo nhất.</p>
  <div class="rs-events">
    <div class="rs-card own"><b>${own.title}</b><span>${own.date.slice(0, 5)}</span><small>${own.time} · ${own.weekday}</small></div>
  </div>
  <button id="rsvp-cta" type="button" aria-haspopup="dialog"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2.2 2.2L15.5 13"/></svg><span>Xác nhận tham dự</span></button>
  <p id="rsvp-status" role="status"></p>
</div>
</div>`;
  html = html.replace('<div id="SECTION12"', () => `${rsvpSection}<div id="SECTION12"`);
  const [eventDay, eventMonth, eventYear] = own.date.split('/');
  const countdownEnd = new Date(`${eventYear}-${eventMonth}-${eventDay}T${own.time}:00+07:00`).getTime();
  html = html.replaceAll('1798347600000', String(countdownEnd));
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
    ${coverVisual}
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
  #wish-feed { width: min(240px, calc(100% - 180px)); }
  #wish-feed .wish.mine { background: rgba(58, 72, 42, .88); box-shadow: 0 0 0 1.5px rgba(248,247,244,.7); }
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
  .fab { position: fixed; right: 20px; z-index: 2147482100; display: flex; align-items: center; height: 56px; padding: 0 0 0 16px; border: 0; border-radius: 28px; font: 12.5px/1.25 "TESQSSRUdVTEFSLlRURg", Georgia, serif; text-align: right; cursor: pointer; box-shadow: 0 6px 18px rgba(82, 97, 62, .28); transition: transform 200ms ease, background 300ms ease; -webkit-tap-highlight-color: transparent; }
  .fab:active { transform: scale(.95); }
  .fab .lbl { padding-right: 10px; }
  .fab .ic { position: relative; display: flex; align-items: center; justify-content: center; flex: none; width: 56px; height: 56px; border-radius: 50%; }
  .fab .ic svg { width: 26px; height: 26px; }
  #wish-open { bottom: 88px; background: rgba(248, 247, 244, .96); color: #52613e; }
  #wish-open .ic { background: #e8eadb; }
  @keyframes wish-pulse { from { transform: scale(1); opacity: .9; } to { transform: scale(1.55); opacity: 0; } }
  #wish-modal .sheet { max-height: 92vh; max-height: 92dvh; overflow-y: auto; overscroll-behavior: contain; padding-bottom: 46px; }
  #wish-modal .pane { animation: wish-pane 300ms ease both; }
  @keyframes wish-pane { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  #wish-modal .close { width: 36px; height: 36px; top: 10px; right: 12px; }
  #wish-modal .opt, #wish-modal .tab { min-height: 44px; }
  #wish-modal .chip { min-height: 36px; }
  #wish-modal .tabs { display: flex; gap: 4px; margin: 0 0 16px; padding: 4px; border-radius: 14px; background: #e8eadb; }
  #wish-modal .tab { flex: 1; padding: 9px 6px; border: 0; border-radius: 10px; background: transparent; color: #6f7b55; font: 13.5px "TESQSSRUdVTEFSLlRURg", Georgia, serif; cursor: pointer; transition: background 250ms ease, color 250ms ease, box-shadow 250ms ease; }
  #wish-modal .tab[aria-selected="true"] { background: #fff; color: #52613e; font-weight: 700; box-shadow: 0 2px 8px rgba(82, 97, 62, .15); }
  #wish-modal .opts { display: flex; gap: 8px; margin: 0 0 14px; }
  #wish-modal .opt { position: relative; flex: 1; padding: 11px 8px; border: 1.5px solid #d6dac4; border-radius: 12px; background: #fff; color: #52613e; font: 14px/1.35 "TESQSSRUdVTEFSLlRURg", Georgia, serif; text-align: center; cursor: pointer; transition: border-color 200ms ease, background 200ms ease, color 200ms ease, transform 150ms ease; }
  #wish-modal .opt:active { transform: scale(.97); }
  #wish-modal .opt[aria-pressed="true"] { border-color: #52613e; background: #52613e; color: #fff; }
  #wish-modal .opts.invalid { animation: wish-shake 350ms ease; }
  #wish-modal .opts.invalid .opt { border-color: #d0545f; }
  #wish-modal .stepper { display: flex; align-items: center; justify-content: space-between; margin: 0 0 14px; padding: 6px 8px 6px 14px; border: 1.5px solid #d6dac4; border-radius: 12px; background: #fff; font-size: 15px; }
  #wish-modal .stepper .ctl { display: flex; align-items: center; gap: 4px; }
  #wish-modal .stepper button { width: 34px; height: 34px; border: 0; border-radius: 50%; background: #e8eadb; color: #52613e; font-size: 20px; line-height: 1; cursor: pointer; }
  #wish-modal .stepper button:active { background: #d6dac4; }
  #wish-modal .stepper output { min-width: 34px; text-align: center; font-weight: 700; color: #3f4a31; }
  #wish-modal #rsvp-extra { overflow: hidden; max-height: 200px; opacity: 1; transition: max-height 350ms ease, opacity 250ms ease; }
  #wish-modal #rsvp-extra.hidden { max-height: 0; opacity: 0; }
  #wish-modal .err { display: block; min-height: 16px; margin: -6px 0 8px; font-size: 12px; color: #c4414d; }
  #wish-modal .done { display: none; padding: 6px 0 4px; text-align: center; }
  #wish-modal .sheet.sent .pane, #wish-modal .sheet.sent .tabs { display: none; }
  #wish-modal .sheet[data-tab="rsvp"] #wish-form, #wish-modal .sheet[data-tab="wish"] #rsvp-form { display: none; }
  #wish-modal .sheet.sent .done { display: block; }
  #wish-modal .sheet.sent h2, #wish-modal .sheet.sent .sub { display: none; }
  #wish-modal .tick { display: block; width: 76px; height: 76px; margin: 8px auto 14px; }
  #wish-modal .tick circle { fill: #eef0e3; stroke: #52613e; stroke-width: 2.5; stroke-dasharray: 176; stroke-dashoffset: 176; }
  #wish-modal .tick path { fill: none; stroke: #52613e; stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; stroke-dashoffset: 40; }
  #wish-modal .sheet.sent .tick circle { animation: wish-draw 600ms ease-out 100ms forwards; }
  #wish-modal .sheet.sent .tick path { animation: wish-draw 400ms ease-out 600ms forwards; }
  @keyframes wish-draw { to { stroke-dashoffset: 0; } }
  #wish-modal .done h3 { margin: 0 0 6px; font: 400 22px/1.3 "TESQSSRUdVTEFSLlRURg", Georgia, serif; letter-spacing: .06em; text-transform: uppercase; color: #52613e; }
  #wish-modal .done p { margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #6f7b55; }
  #wish-modal .quote { margin: 0 0 18px; padding: 12px 16px; border-left: 3px solid #7a8c5c; border-radius: 4px 12px 12px 4px; background: #eef0e3; color: #3f4a31; font-size: 14px; line-height: 1.5; text-align: left; word-break: break-word; }
  #wish-modal .quote b { display: block; margin-bottom: 2px; font-size: 12px; letter-spacing: .05em; text-transform: uppercase; color: #6f7b55; }
  #wish-modal .again { display: block; width: 100%; margin-top: 10px; padding: 11px; border: 1.5px solid #c9cfb2; border-radius: 14px; background: transparent; color: #52613e; font: 14px "TESQSSRUdVTEFSLlRURg", Georgia, serif; cursor: pointer; }
  #wish-modal .again[hidden] { display: none; }
  #wish-modal .again:active { background: #e8eadb; }
  @media (prefers-reduced-motion: reduce) { #wish-modal .tick circle, #wish-modal .tick path { animation-duration: 0ms !important; animation-delay: 0ms !important; } }
  @media (prefers-reduced-motion: reduce) { .fab .ic::after { animation: none; } #wish-modal .sheet, #wish-modal .backdrop { transition-duration: 0ms; } }
</style>
<div id="wish-feed" aria-live="polite" aria-label="Lời chúc từ khách mời"></div>
<button id="wish-open" class="fab" type="button" aria-haspopup="dialog"><span class="lbl">Gửi lời<br>chúc</span><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg></span></button>
<div id="wish-modal" role="dialog" aria-modal="true" aria-labelledby="wish-title">
  <div class="backdrop" data-close></div>
  <div class="sheet" id="wish-sheet" data-tab="rsvp">
    <div class="grab"></div>
    <button class="close" type="button" aria-label="Đóng" data-close>&times;</button>
    <h2 id="wish-title">Xác nhận tham dự</h2>
    <p class="sub" id="wish-sub">Sự hiện diện của bạn là niềm vinh hạnh của gia đình</p>
    <form class="pane" id="rsvp-form" novalidate autocomplete="off">
      <label for="rsvp-name">Tên của bạn</label>
      <input id="rsvp-name" type="text" maxlength="30" placeholder="Ví dụ: Minh Anh" />
      <label>Bạn sẽ đến chứ?</label>
      <div class="opts" data-group="attend">
        <button class="opt" type="button" data-value="yes" aria-pressed="false">Tôi chắc chắn sẽ đến</button>
        <button class="opt" type="button" data-value="no" aria-pressed="false">Xin lỗi, tôi bận rồi</button>
      </div>
      <div id="rsvp-extra">
        <label>Số lượng tham dự</label>
        <div class="stepper"><span>Tính cả bạn</span><span class="ctl"><button type="button" id="rsvp-minus" aria-label="Giảm">&minus;</button><output id="rsvp-count">1</output><button type="button" id="rsvp-plus" aria-label="Tăng">+</button></span></div>
      </div>
      <span class="err" id="rsvp-error" role="alert"></span>
      <button class="send" type="submit" id="rsvp-submit">Xác nhận tham dự</button>
    </form>
    <form class="pane" id="wish-form" novalidate autocomplete="off">
      <label for="wish-name">Tên của bạn</label>
      <input id="wish-name" name="name" type="text" maxlength="30" placeholder="Ví dụ: Minh Anh" />
      <label for="wish-message">Lời chúc</label>
      <textarea id="wish-message" name="message" maxlength="200" placeholder="Chúc hai bạn trăm năm hạnh phúc..."></textarea>
      <div class="row"><span id="wish-error" role="alert"></span><span id="wish-count">0/200</span></div>
      <div class="chips" id="wish-chips"></div>
      <button class="send" type="submit">Gửi lời chúc</button>
    </form>
    <div class="done" role="status" aria-live="polite">
      <svg class="tick" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28"/><path d="M20 33l8 8 16-17"/></svg>
      <h3 id="done-title">Cảm ơn bạn!</h3>
      <p id="wish-thanks"></p>
      <div class="quote"><b id="wish-quote-name"></b><span id="wish-quote-text"></span></div>
      <button class="send" type="button" data-close>Đóng</button>
      <button class="again" type="button" id="wish-again">Gửi thêm lời chúc</button>
    </div>
  </div>
</div>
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
    const wishesEndpoint = ${JSON.stringify((invitation.submitEndpoints || {})[side] || '')};
    // Có endpoint: lời chúc lấy từ Google Sheet. Không có endpoint (chạy thử): dùng dữ liệu mẫu src/data/wishes.json.
    let wishes = wishesEndpoint ? [] : ${JSON.stringify(wishes)};
    const wishKey = wish => wish.name + '|' + wish.message;
    const loadRemoteWishes = () => {
      if (!wishesEndpoint) return;
      fetch(wishesEndpoint + '?action=wishes')
        .then(response => response.json())
        .then(list => {
          if (!Array.isArray(list)) return;
          const known = new Map(wishes.map(wish => [wishKey(wish), wish]));
          const merged = list.filter(item => item && item.name && item.message).map(item => known.get(wishKey(item)) || { name: String(item.name), message: String(item.message) });
          const mergedKeys = new Set(merged.map(wishKey));
          wishes.filter(wish => wish.mine && !mergedKeys.has(wishKey(wish))).forEach(wish => merged.push(wish));
          wishes = merged;
        })
        .catch(() => {});
    };
    loadRemoteWishes();
    window.setInterval(() => { if (!document.hidden) loadRemoteWishes(); }, 60000);
    const feed = document.getElementById('wish-feed');
    let wishIndex = Math.floor(Math.random() * 12);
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
      let wish = custom;
      for (let tries = 0; !wish && tries < wishes.length; tries++) {
        const next = wishes[wishIndex++ % wishes.length];
        if (!next.shownAt || Date.now() - next.shownAt > 20000) wish = next;
      }
      if (!wish) return;
      wish.shownAt = Date.now();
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
    const rsvpOpen = document.getElementById('rsvp-cta');
    let lastOpener = null;
    const modal = document.getElementById('wish-modal');
    const form = document.getElementById('wish-form');
    const rsvpForm = document.getElementById('rsvp-form');
    const nameInput = document.getElementById('wish-name');
    const messageInput = document.getElementById('wish-message');
    const countEl = document.getElementById('wish-count');
    const errorEl = document.getElementById('wish-error');
    const sheet = document.getElementById('wish-sheet');
    const rsvpKey = ${JSON.stringify('wedding-rsvp-' + side)};
    const inviteSide = ${JSON.stringify(side)};
    const submitEndpoint = ${JSON.stringify((invitation.submitEndpoints || {})[side] || '')};
    const submitToken = ${JSON.stringify((invitation.submitTokens || {})[side] || '')};
    const guestId = (() => {
      try {
        let id = localStorage.getItem('wedding-guest-id');
        if (!id) { id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('wedding-guest-id', id); }
        return id;
      } catch (error) { return ''; }
    })();
    const sendToSheet = payload => {
      if (!submitEndpoint) return;
      try {
        fetch(submitEndpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ time: new Date().toISOString(), guestId, token: submitToken }, payload)), keepalive: true }).catch(() => {});
      } catch (error) {}
    };
    const eventInfo = ${JSON.stringify({ own, venue: evVenue(own), address: evAddress(own) })};
    const thanksEl = document.getElementById('wish-thanks');
    let pendingWish = null;
    const suggestions = ['Trăm năm hạnh phúc', 'Bạc đầu răng long', 'Sớm có tin vui nhé', 'Mãi yêu thương nhau'];
    const mineKey = 'wedding-my-wishes';
    const nameKey = 'wedding-guest-name';
    if (!wishesEndpoint) { try { JSON.parse(localStorage.getItem(mineKey) || '[]').forEach(wish => wishes.push(wish)); } catch (error) {} }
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

    const titles = { rsvp: ['Xác nhận tham dự', 'Sự hiện diện của bạn là niềm vinh hạnh của gia đình'], wish: ['Gửi lời chúc phúc', 'Một lời chúc nhỏ, một niềm vui lớn cho ngày trọng đại'] };
    const rsvpName = document.getElementById('rsvp-name');
    const rsvpExtra = document.getElementById('rsvp-extra');
    const rsvpCount = document.getElementById('rsvp-count');
    const rsvpError = document.getElementById('rsvp-error');
    const rsvpSubmit = document.getElementById('rsvp-submit');
    const doneTitle = document.getElementById('done-title');
    const againBtn = document.getElementById('wish-again');
    const rsvpState = { attend: '', side: inviteSide, count: 1 };
    let doneMode = 'wish';
    const setTab = tab => {
      sheet.dataset.tab = tab;
      document.getElementById('wish-title').textContent = titles[tab][0];
      document.getElementById('wish-sub').textContent = titles[tab][1];
    };
    const renderRsvp = () => {
      rsvpForm.querySelectorAll('.opts').forEach(group => {
        group.querySelectorAll('.opt').forEach(btn => btn.setAttribute('aria-pressed', String(rsvpState[group.dataset.group] === btn.dataset.value)));
      });
      rsvpExtra.classList.toggle('hidden', rsvpState.attend === 'no');
      rsvpCount.textContent = String(rsvpState.count);
    };
    rsvpForm.querySelectorAll('.opt').forEach(btn => btn.addEventListener('click', () => {
      rsvpState[btn.parentElement.dataset.group] = btn.dataset.value;
      btn.parentElement.classList.remove('invalid');
      rsvpError.textContent = '';
      renderRsvp();
    }));
    document.getElementById('rsvp-minus').addEventListener('click', () => { rsvpState.count = Math.max(1, rsvpState.count - 1); renderRsvp(); });
    document.getElementById('rsvp-plus').addEventListener('click', () => { rsvpState.count = Math.min(10, rsvpState.count + 1); renderRsvp(); });
    rsvpName.addEventListener('input', () => { rsvpName.classList.remove('invalid'); rsvpError.textContent = ''; });
    let savedRsvp = null;
    try { savedRsvp = JSON.parse(localStorage.getItem(rsvpKey) || 'null'); } catch (error) {}
    if (savedRsvp) {
      Object.assign(rsvpState, { attend: savedRsvp.attend, count: savedRsvp.count || 1 });
      rsvpName.value = savedRsvp.name || rsvpName.value;
      rsvpSubmit.textContent = 'Cập nhật xác nhận';
    }
    try { if (!rsvpName.value) rsvpName.value = localStorage.getItem(nameKey) || ''; } catch (error) {}
    renderRsvp();
    const rsvpSection = document.getElementById('rsvp-section');
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { rsvpSection.classList.add('in'); io.disconnect(); } }, { threshold: 0.2 });
      io.observe(rsvpSection);
    } else rsvpSection.classList.add('in');
    const markRsvpDone = () => {
      if (!savedRsvp) return;
      const status = document.getElementById('rsvp-status');
      const text = savedRsvp.attend === 'yes' ? 'Bạn đã xác nhận tham dự · ' + savedRsvp.count + ' người' : 'Bạn đã báo không thể tham dự';
      status.textContent = '✓ ' + text;
      status.classList.add('show');
      rsvpOpen.querySelector('span').textContent = 'Chỉnh sửa xác nhận';
    };
    if (savedRsvp) markRsvpDone();
    const openModal = tab => {
      lastOpener = tab === 'wish' ? wishOpen : rsvpOpen;
      setTab(tab);
      sheet.scrollTop = 0;
      modal.classList.add('open');
      document.documentElement.style.overflow = 'hidden';
      window.setTimeout(() => sheet.querySelector('.close').focus({ preventScroll: true }), 50);
    };
    const closeModal = () => {
      modal.classList.remove('open');
      document.documentElement.style.overflow = '';
      if (lastOpener) lastOpener.focus({ preventScroll: true });
      if (pendingWish) {
        const wish = pendingWish;
        pendingWish = null;
        window.setTimeout(() => showWish(wish), 450);
      }
      window.setTimeout(() => { if (!modal.classList.contains('open')) sheet.classList.remove('sent'); }, 450);
    };
    wishOpen.addEventListener('click', () => openModal('wish'));
    rsvpOpen.addEventListener('click', () => openModal('rsvp'));
    againBtn.addEventListener('click', () => {
      if (pendingWish) { const wish = pendingWish; pendingWish = null; showWish(wish); }
      sheet.classList.remove('sent');
      if (doneMode === 'rsvp') { setTab('wish'); if (!nameInput.value) nameInput.value = rsvpName.value; messageInput.focus({ preventScroll: true }); }
    });
    modal.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });
    const invalidate = (input, text) => {
      errorEl.textContent = text;
      errorEl.style.color = '#c4414d';
      input.classList.remove('invalid');
      void input.offsetWidth;
      input.classList.add('invalid');
      input.focus();
    };
    rsvpForm.addEventListener('submit', event => {
      event.preventDefault();
      const name = rsvpName.value.trim();
      const fail = (el, text) => { rsvpError.textContent = text; el.classList.remove('invalid'); void el.offsetWidth; el.classList.add('invalid'); };
      if (!name) { fail(rsvpName, 'Vui lòng nhập tên của bạn'); return rsvpName.focus(); }
      if (!rsvpState.attend) return fail(rsvpForm.querySelector('[data-group="attend"]'), 'Hãy cho chúng tôi biết bạn có đến được không nhé');
      const record = { name, attend: rsvpState.attend, side: inviteSide, count: rsvpState.attend === 'yes' ? rsvpState.count : 0 };
      try { localStorage.setItem(rsvpKey, JSON.stringify(record)); localStorage.setItem(nameKey, name); } catch (error) {}
      savedRsvp = record;
      sendToSheet({ type: 'rsvp', name, attend: record.attend === 'yes' ? 'Có' : 'Không', count: record.count });
      rsvpSubmit.textContent = 'Cập nhật xác nhận';
      markRsvpDone();
      doneMode = 'rsvp';
      document.getElementById('wish-quote-name').textContent = name;
      if (record.attend === 'yes') {
        const ev = eventInfo.own;
        doneTitle.textContent = 'Hẹn gặp bạn!';
        thanksEl.textContent = 'Cảm ơn ' + name + ' đã xác nhận. Chúng tôi rất mong được đón tiếp bạn.';
        document.getElementById('wish-quote-text').textContent = (inviteSide === 'groom' ? 'Khách Chú Rể' : 'Khách Cô Dâu') + ' · ' + record.count + ' người · ' + ev.time + ', ' + ev.weekday + ' ' + ev.date + ' · ' + eventInfo.venue;
      } else {
        doneTitle.textContent = 'Cảm ơn bạn!';
        thanksEl.textContent = 'Rất tiếc bạn không thể đến, cảm ơn ' + name + ' đã báo cho chúng tôi biết.';
        document.getElementById('wish-quote-text').textContent = 'Xin lỗi, tôi bận rồi';
      }
      againBtn.hidden = true;
      sheet.classList.add('sent');
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const message = messageInput.value.trim();
      if (!name) return invalidate(nameInput, 'Vui lòng nhập tên của bạn');
      if (message.length < 3) return invalidate(messageInput, 'Lời chúc hơi ngắn, thêm chút nữa nhé');
      const wish = { name, message, mine: true };
      wishes.push(wish);
      sendToSheet({ type: 'wish', name, message });
      try {
        const saved = JSON.parse(localStorage.getItem(mineKey) || '[]');
        saved.push(wish);
        localStorage.setItem(mineKey, JSON.stringify(saved.slice(-20)));
        localStorage.setItem(nameKey, name);
      } catch (error) {}
      messageInput.value = '';
      countEl.textContent = '0/200';
      startWishes();
      pendingWish = wish;
      doneMode = 'wish';
      againBtn.hidden = false;
      doneTitle.textContent = 'Cảm ơn bạn!';
      againBtn.textContent = 'Gửi thêm lời chúc';
      thanksEl.textContent = 'Lời chúc của ' + name + ' đã được gửi tới cô dâu và chú rể.';
      document.getElementById('wish-quote-name').textContent = name;
      document.getElementById('wish-quote-text').textContent = '“' + message + '”';
      sheet.classList.add('sent');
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

  await fs.writeFile(path.join(publicDir, `invitation-${side}.html`), html);
  for (const match of html.matchAll(/https:\/\/[^"' )]+/g)) unresolvedSet.add(match[0]);
  }

  await fs.rm(path.join(publicDir, 'index.html'), { force: true });
  await fs.rm(path.join(publicDir, 'invitation.html'), { force: true });
  await fs.writeFile(path.join(publicAssetsDir, 'asset-inventory.json'), JSON.stringify(inventory, null, 2));
  await fs.writeFile(path.join(publicAssetsDir, 'image-replacements.json'), JSON.stringify(replacementInventory, null, 2));
  const unresolvedAssets = [...unresolvedSet]
    .filter(url => /ladicdn\.com|fonts\.(?:googleapis|gstatic)\.com/.test(url) && !urlMap.has(url));
  await fs.writeFile(path.join(publicDir, 'unresolved-assets.json'), JSON.stringify(unresolvedAssets, null, 2));
  console.log(JSON.stringify({ pages: ['invitation-groom.html', 'invitation-bride.html'].map(file => path.join(publicDir, file)), localAssets: inventory.length, unresolvedLocalAssetUrls: unresolvedAssets.length }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
