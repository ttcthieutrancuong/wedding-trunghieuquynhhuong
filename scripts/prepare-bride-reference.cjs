const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
const sourceCapture = path.join(root, 'reference-capture');
const invitation = require('../src/data/invitation.json');
const photos = require('../src/data/photo-gallery.json');

function extension(asset) {
  const type = asset.contentType || '';
  if (type.includes('svg')) return '.svg';
  if (type.includes('png')) return '.png';
  if (type.includes('gif')) return '.gif';
  if (type.includes('webp')) return '.webp';
  if (type.includes('jpeg')) return '.jpg';
  if (type.includes('woff2')) return '.woff2';
  if (type.includes('woff')) return '.woff';
  if (type.includes('otf')) return '.otf';
  if (type.includes('ttf')) return '.ttf';
  if (type.includes('css')) return '.css';
  return path.extname(new URL(asset.url).pathname) || '.bin';
}

function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function replaceHeadline(html, id, text) {
  const escaped = String(text).split(/(<br\s*\/?\s*>)/i).map(part => /^<br\s*\/?\s*>$/i.test(part) ? '<br>' : escapeHtml(part)).join('');
  const pattern = new RegExp(`(<div id="${id}"[^>]*>[\\s\\S]*?<(p|h[1-6])\\b[^>]*class="[^"]*ladi-headline[^"]*"[^>]*>)[\\s\\S]*?(<\\/\\2>)`);
  return html.replace(pattern, (_, before, _tagName, after) => `${before}${escaped}${after}`);
}

async function main() {
  const capture = JSON.parse(await fs.readFile(path.join(sourceCapture, 'capture.json'), 'utf8'));
  const manifest = JSON.parse(await fs.readFile(path.join(sourceCapture, 'asset-manifest.json'), 'utf8'));
  // prepare-site runs immediately before this generator and contains the working RSVP/wish flow.
  const functionalPage = await fs.readFile(path.join(publicDir, 'invitation-bride.html'), 'utf8');
  if (!capture.layout?.html || capture.status !== 200 || !manifest.length) {
    throw new Error('The Ziu Wedding reference capture is incomplete. Run npm run capture:reference first.');
  }

  const assetDir = path.join(publicDir, 'assets', 'ziu-beige');
  await fs.mkdir(assetDir, { recursive: true });
  const urlMap = new Map();
  const inventory = [];
  for (let index = 0; index < manifest.length; index++) {
    const asset = manifest[index];
    if (!asset.file) continue;
    const name = `${String(index + 1).padStart(3, '0')}${extension(asset)}`;
    await fs.copyFile(path.join(sourceCapture, asset.file), path.join(assetDir, name));
    urlMap.set(asset.url, `/assets/ziu-beige/${name}`);
    inventory.push({ file: name, type: asset.contentType || 'unknown', bytes: asset.bytes || 0 });
  }

  // All portrait assets in the public template are replaced with the user's own photos.
  const couplePortraits = new Set(['017.jpg', '022.jpg', '036.jpg', '037.jpg', '042.jpg', '043.jpg', '045.jpg', '047.jpg', '049.jpg', '052.jpg', '053.jpg', '054.jpg', '055.jpg']);
  const fixedPhotos = { '017.jpg': 'HMC_9130.jpg', '036.jpg': 'HMC_8873.jpg' };
  // Ảnh cố định và ảnh ngẫu nhiên của mẫu nhà gái chỉ lấy từ img-secondary.
  const weddingPhotos = photos.secondary;
  for (const file of weddingPhotos) await fs.access(path.join(publicDir, 'assets', 'wedding-photos', file));
  let html = capture.layout.html;
  for (const asset of manifest) {
    if (!asset.file) continue;
    const name = path.basename(asset.file);
    if (couplePortraits.has(name)) {
      const file = fixedPhotos[name] || weddingPhotos[0];
      urlMap.set(asset.url, `/assets/wedding-photos/${file}`);
    }
  }
  for (let index = 0; index < manifest.length; index++) {
    const asset = manifest[index];
    if (!asset.file || !(asset.contentType || '').includes('css')) continue;
    const cssPath = path.join(assetDir, `${String(index + 1).padStart(3, '0')}${extension(asset)}`);
    let css = await fs.readFile(cssPath, 'utf8');
    for (const [remote, local] of urlMap) css = css.split(remote).join(local);
    await fs.writeFile(cssPath, css);
  }
  for (const [remote, local] of urlMap) html = html.split(remote).join(local);
  html = html.replaceAll('&amp;amp;', '&amp;');

  const own = invitation.events.brideFamily;
  const other = invitation.events.groomFamily;
  const eventDate = event => {
    const [day, month, year] = event.date.split('/');
    return { day, month, year };
  };
  const mainDate = eventDate(own);
  const otherDate = eventDate(other);
  const [eventHour, eventMinute] = own.time.split(':');
  const countdownTarget = Date.parse(`${mainDate.year}-${mainDate.month}-${mainDate.day}T${eventHour}:${eventMinute}:00+07:00`);
  if (!Number.isFinite(countdownTarget)) throw new Error(`Invalid bride event date/time: ${own.date} ${own.time}`);
  const address = own.address || invitation.address;
  const venue = own.venue || invitation.venue;
  const headlineMap = {
    HEADLINE3: `${invitation.shortBride} & ${invitation.shortGroom}`,
    HEADLINE5: own.date.replaceAll('/', '.'),
    HEADLINE6: invitation.shortGroom,
    HEADLINE10: invitation.shortBride,
    HEADLINE25: `Ông: ${invitation.groomParents[0]}<br>Bà: ${invitation.groomParents[1]}`,
    HEADLINE26: `Ông: ${invitation.brideParents[0]}<br>Bà: ${invitation.brideParents[1]}`,
    HEADLINE27: address,
    HEADLINE28: address,
    HEADLINE31: invitation.shortGroom,
    HEADLINE32: invitation.shortBride,
    HEADLINE43: `Trân trọng kính mời Quý khách<br>${invitation.invitationText}`,
    HEADLINE59: `TẠI: ${venue}`,
    HEADLINE62: `(Tức ngày ${own.lunar})`,
    HEADLINE64: mainDate.day,
    HEADLINE65: `NĂM ${mainDate.year}`,
    HEADLINE66: `${own.time}, ${own.weekday}`,
    HEADLINE67: `THÁNG ${mainDate.month}`,
    HEADLINE75: `${other.title.toLocaleUpperCase('vi')}<br>ĐƯỢC TỔ CHỨC VÀO LÚC`,
    HEADLINE165: `TẠI: ${other.venue || invitation.venue}`,
    HEADLINE166: `(Tức ngày ${other.lunar})`,
    HEADLINE167: otherDate.day,
    HEADLINE168: `NĂM ${otherDate.year}`,
    HEADLINE169: `${other.time}, ${other.weekday}`,
    HEADLINE170: `THÁNG ${otherDate.month}`,
    HEADLINE77: `${invitation.events.timeline[0].time}<br>${invitation.events.timeline[0].label}`,
    HEADLINE78: `${invitation.events.timeline[1].time}<br>${invitation.events.timeline[1].label}`,
    HEADLINE79: `${invitation.events.timeline[2].time}<br>${invitation.events.timeline[2].label}`,
    HEADLINE158: 'January',
    HEADLINE92: 'Chú rể',
    HEADLINE93: invitation.groom.toLocaleUpperCase('vi'),
    HEADLINE94: 'Cô dâu',
    HEADLINE95: invitation.bride.toLocaleUpperCase('vi'),
    HEADLINE103: invitation.groom.slice(0, 1),
    HEADLINE102: invitation.bride.slice(0, 1),
    HEADLINE97: '“Hôn nhân là hành trình cùng nhau vun đắp mỗi ngày.”',
    HEADLINE104: '“Cảm ơn vì đã cùng nhau viết nên câu chuyện này.”',
    HEADLINE159: '“Mỗi bức ảnh lưu giữ một khoảnh khắc yêu thương.”',
    HEADLINE160: `Hãy xác nhận sự có mặt của bạn để chúng mình<br>chuẩn bị đón tiếp thật chu đáo.<br>Trân trọng!`,
    HEADLINE161: 'Thiệp cưới trực tuyến',
    HEADLINE163: invitation.brideFamilyNote,
    BUTTON4: 'BẬT NHẠC',
    BUTTON_TEXT4: 'BẬT NHẠC',
  };
  for (const [id, value] of Object.entries(headlineMap)) html = replaceHeadline(html, id, value);
  html = html.replace(/(<div id="COUNTDOWN1"[^>]*data-endtime=")\d+("[^>]*data-date-end=")\d+("[^>]*>)/, `$1${countdownTarget}$2${countdownTarget}$3`);
  for (const name of couplePortraits) html = html.replaceAll(`/assets/ziu-beige/${name}`, `/assets/wedding-photos/${fixedPhotos[name] || weddingPhotos[0]}`);
  // Lazy-loaded portrait URLs can be present in the HTML without a corresponding network request.
  html = html.replace(/https?:[^\s"'<>\\]+\.(?:jpe?g)(?:\?[^\s"'<>\\]*)?/gi, `/assets/wedding-photos/${weddingPhotos[0]}`);
  html = html.replaceAll('Duy Nam', invitation.groom).replaceAll('Vân Anh', invitation.bride)
    .replaceAll('DUY NAM', invitation.groom.toLocaleUpperCase('vi')).replaceAll('VÂN ANH', invitation.bride.toLocaleUpperCase('vi'))
    .replaceAll('Thiệp cưới Online Duy Linh', 'Thiệp cưới trực tuyến');
  html = html.replace(/href="https:\/\/maps\.app\.goo\.gl\/[^"]+"/g, `href="${invitation.mapUrl}"`);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(`${invitation.shortBride} & ${invitation.shortGroom} Wedding Day`)}</title>`);
  const injected = `<script>(()=>{const text=${JSON.stringify(headlineMap)};for(const [id,value] of Object.entries(text)){const node=document.getElementById(id);if(node){const target=node.querySelector('.ladi-headline')||node;target.innerHTML=value}}document.title=${JSON.stringify(`${invitation.shortBride} & ${invitation.shortGroom} Wedding Day`)};const eventAt=${countdownTarget};const updateCountdown=()=>{let remaining=Math.max(0,eventAt-Date.now());const values=[Math.floor(remaining/86400000),Math.floor(remaining/3600000)%24,Math.floor(remaining/60000)%60,Math.floor(remaining/1000)%60];values.forEach((value,index)=>{const span=document.querySelector('#COUNTDOWN_ITEM'+(index+1)+' .ladi-countdown-text span');if(span)span.textContent=index===0?String(value):String(value).padStart(2,'0')})};updateCountdown();setInterval(updateCountdown,1000);const firstImage=document.querySelector('#IMAGE12 .ladi-image-background');if(firstImage)firstImage.style.setProperty('background-position','center 22%','important');const photoFiles=${JSON.stringify(weddingPhotos)};const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};const assign=()=>{const ordered=shuffle(photoFiles);let i=0;const next=()=>ordered[(i++)%ordered.length];for(const image of document.querySelectorAll('img'))if(image.src.includes('/assets/wedding-photos/')&&!image.closest('#IMAGE1,#IMAGE12'))image.src='/assets/wedding-photos/'+next();for(const node of document.querySelectorAll('*')){const bg=getComputedStyle(node).backgroundImage;if(bg.includes('/assets/wedding-photos/')&&!node.closest('#IMAGE1,#IMAGE12'))node.style.backgroundImage='url("/assets/wedding-photos/'+next()+'")'}};assign();setTimeout(assign,800);const audio=new Audio('/assets/music/wedding-music.mp3');audio.loop=true;const button=document.getElementById('BUTTON4');if(button){button.style.cursor='pointer';button.addEventListener('click',async e=>{e.stopPropagation();try{if(audio.paused){await audio.play();button.setAttribute('aria-label','Tắt nhạc')}else{audio.pause();button.setAttribute('aria-label','Bật nhạc')}}catch{}})}document.querySelectorAll('a[href*="facebook.com"],a[href*="instagram.com"],a[href*="tiktok.com"],a[href*="zalo.me"]').forEach(a=>a.style.display='none')})();</script>`;

  const wishStart = functionalPage.indexOf('<div id="wish-feed"');
  const flowStart = functionalPage.indexOf('    const wishesEndpoint =');
  const flowEnd = functionalPage.indexOf('    const open = () =>', flowStart);
  const oldScriptStart = functionalPage.lastIndexOf('<script>', flowStart);
  const modalCssStart = functionalPage.lastIndexOf('  #wish-modal {', wishStart);
  const modalStyleEnd = functionalPage.indexOf('</style>', modalCssStart);
  if ([wishStart, flowStart, flowEnd, oldScriptStart, modalCssStart, modalStyleEnd].some(value => value < 0)) {
    throw new Error('Could not recover the existing RSVP and wish submission flow from prepare-site output.');
  }
  let wishFlow = functionalPage.slice(flowStart, flowEnd);
  wishFlow = wishFlow.replace("document.getElementById('rsvp-cta')", "document.getElementById('BUTTON3')");
  wishFlow = wishFlow.replace("rsvpOpen.querySelector('span').textContent = 'Chỉnh sửa xác nhận';", "document.querySelector('#BUTTON_TEXT3 .ladi-headline').textContent = 'Chỉnh sửa xác nhận';");
  wishFlow = wishFlow.replace(/    const rsvpSection = document\.getElementById\('rsvp-section'\);[\s\S]*?    } else rsvpSection\.classList\.add\('in'\);\n/, '');
  const wishMarkup = `<style>${functionalPage.slice(modalCssStart, modalStyleEnd)}</style>\n${functionalPage.slice(wishStart, oldScriptStart)}`;
  const flowScript = `<script>(()=>{${wishFlow}const invitationForm=document.querySelector('form.ladi-form');const openWish=()=>{const name=invitationForm?.elements.namedItem('name')?.value||'';const message=invitationForm?.elements.namedItem('message')?.value||'';document.getElementById('wish-name').value=name;document.getElementById('wish-message').value=message;document.getElementById('wish-open').click()};const wishButton=document.getElementById('BUTTON2');wishButton?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openWish()});invitationForm?.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();openWish()},true);document.getElementById('BUTTON3')?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation()});})();</script>`;
  html = html.replace('</body>', `${wishMarkup}${injected}${flowScript}</body>`);

  const outputFile = path.join(publicDir, 'invitation-bride.html');
  await fs.writeFile(outputFile, html);
  await fs.writeFile(path.join(publicDir, 'assets', 'ziu-beige', 'asset-inventory.json'), JSON.stringify(inventory, null, 2));
  console.log(JSON.stringify({ output: outputFile, downloadedReferenceAssets: inventory.length, userPhotoChoices: weddingPhotos.length, replacedTemplatePortraitAssets: couplePortraits.size }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
