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
  // These optimized copies are tracked in wedding-photos; Vercel excludes img-primary.
  await Promise.all(['bride-polaroid.jpg', 'groom-polaroid.jpg'].map(file =>
    fs.access(path.join(publicDir, 'assets', 'wedding-photos', file))));
  const fixedPhotos = {
    '017.jpg': 'HMC_9130.jpg',
    '022.jpg': 'HMC_6976.jpg',
    '036.jpg': 'HMC_7587.jpg',
    '042.jpg': 'groom-polaroid.jpg',
    '043.jpg': 'bride-polaroid.jpg',
    '045.jpg': 'HMC_8873.jpg',
    '049.jpg': 'HMC_9325.jpg',
  };
  // Ảnh cố định và ảnh ngẫu nhiên của mẫu nhà gái chỉ lấy từ img-secondary.
  const weddingPhotos = photos.secondary;
  // Ảnh ngẫu nhiên trên thiệp nhà gái: trộn cả img-primary và img-secondary.
  const randomPhotos = [...new Set([...photos.primary, ...photos.secondary])];
  const allPhotos = (await fs.readdir(path.join(publicDir, 'assets', 'img-all'))).filter(file => /\.jpe?g$/i.test(file));
  for (const file of randomPhotos) await fs.access(path.join(publicDir, 'assets', 'wedding-photos', file));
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
  // The copied Ladi form-data client throws on the adapted form. RSVP and wishes
  // are handled by our own flow below, so prevent that client from loading.
  html = html.replace(/<script[^>]+src="[^"]*ladipage\.formdata\.min\.js[^"]*"[^>]*><\/script>/gi, '');
  html = html.replace('window.LadiPageScript.runtime.formdata = true', 'window.LadiPageScript.runtime.formdata = false');
  // Dọn rác của bản chụp: các nốt nhạc tĩnh còn sót lại trong DOM.
  html = html.replace(/<div class="music-note"[^>]*>[^<]*<\/div>/g, '');
  // Nút xác nhận tự mở khung riêng: gỡ hành động mở popup "Gửi mừng cưới" của mẫu (popup này để lại lớp phủ làm mờ và khoá cuộn trang sau khi đóng).
  html = html.replace(/(<div id="BUTTON3"[^>]*?)\s+data-action="true"/, '$1');
  html = html.replace('{"dr":"action","dw":"POPUP1","a":"popup"}', '');
  // Nút "click music" của mẫu nằm ngoài màn hình nhưng kéo theo ảnh GIF 3.5MB: thay bằng ảnh trong suốt 1px.
  for (const [remote, local] of urlMap) if (local.endsWith('.gif')) html = html.split(local).join('data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==');
  html = html.replace('https://media.vocaroo.com/mp3/19FcBxOdcoX1', '/assets/music/wedding-music.mp3');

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
    HEADLINE3: `${invitation.shortBride.trim().split(' ').pop()} & ${invitation.shortGroom.trim().split(' ').pop()}`,
    HEADLINE5: own.date.replaceAll('/', '.'),
    HEADLINE6: invitation.shortBride,
    HEADLINE10: invitation.shortGroom,
    HEADLINE25: `Bố: ${invitation.groomParents[0]}<br>Mẹ: ${invitation.groomParents[1]}`, 
    HEADLINE26: `Bố: ${invitation.brideParents[0]}<br>Mẹ: ${invitation.brideParents[1]}`, 
    HEADLINE27: '',
    HEADLINE29: 'Nhà gái',
    HEADLINE30: 'Nhà trai',
    HEADLINE28: address,
    HEADLINE31: invitation.shortBride,
    HEADLINE32: invitation.shortGroom,
    HEADLINE43: `Trân trọng kính mời Quý khách<br>${own.invitationText || invitation.invitationText}`,
    HEADLINE59: `TẠI: ${venue}`,
    HEADLINE62: `(Tức ngày ${own.lunar})`,
    HEADLINE64: mainDate.day,
    HEADLINE65: `NĂM ${mainDate.year}`,
    HEADLINE66: `${own.time}, ${own.weekday}`,
    HEADLINE67: `THÁNG ${mainDate.month}`,
    HEADLINE75: `${invitation.eventTitle.toLocaleUpperCase('vi')} TỔ CHỨC VÀO LÚC`,
    HEADLINE165: `TẠI: ${other.venue || invitation.venue}`,
    HEADLINE166: `(Tức ngày ${other.lunar})`,
    HEADLINE167: otherDate.day,
    HEADLINE168: `NĂM ${otherDate.year}`,
    HEADLINE169: `${other.time}, ${other.weekday}`,
    HEADLINE170: `THÁNG ${otherDate.month}`,
    // Mốc giờ của nhà gái: đón khách rồi đến lễ thành hôn đúng giờ của sự kiện.
    HEADLINE77: `${invitation.events.timeline[1].time}<br>${invitation.events.timeline[1].label}`,
    HEADLINE78: `${invitation.events.timeline[2].time}<br>${invitation.events.timeline[2].label}`,
    HEADLINE79: '',
    HEADLINE158: 'January',
    // Nhà gái: cô dâu ở trên, chú rể ở dưới.
    HEADLINE92: 'Cô dâu',
    HEADLINE93: invitation.shortBride.toLocaleUpperCase('vi'),
    HEADLINE94: 'Chú rể',
    HEADLINE95: invitation.shortGroom.toLocaleUpperCase('vi'),
    // Logo chữ lồng theo invitation.logoInitials (HH): chữ thứ nhất viết tay, chữ thứ hai in đứng.
    HEADLINE103: (invitation.logoInitials || 'HH').slice(1, 2),
    HEADLINE102: (invitation.logoInitials || 'HH').slice(0, 1),
    HEADLINE97: '“Hôn nhân là hành trình cùng nhau vun đắp mỗi ngày.”',
    HEADLINE104: '“Cảm ơn vì đã cùng nhau viết nên câu chuyện này.”',
    HEADLINE159: '“Mỗi bức ảnh lưu giữ một khoảnh khắc yêu thương.”',
    HEADLINE160: `Hãy xác nhận sự có mặt của bạn để chúng mình<br>chuẩn bị đón tiếp thật chu đáo.<br>Trân trọng!`,
    HEADLINE161: 'Thiệp cưới trực tuyến',
    HEADLINE163: invitation.brideFamilyNote,
    BUTTON4: 'BẬT NHẠC',
    BUTTON_TEXT4: 'BẬT NHẠC',
    BUTTON_TEXT3: 'Xác nhận & gửi lời chúc',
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
  const injected = `<script>(()=>{const text=${JSON.stringify(headlineMap)};for(const [id,value] of Object.entries(text)){const node=document.getElementById(id);if(node){const target=node.querySelector('.ladi-headline')||node;target.innerHTML=value}}document.title=${JSON.stringify(`${invitation.shortBride} & ${invitation.shortGroom} Wedding Day`)};const venueAddress=${JSON.stringify(own.address||invitation.address)};const venueLine=document.getElementById('HEADLINE59');if(venueLine){const addressNode=document.createElement('div');addressNode.id='bride-venue-address';addressNode.textContent=venueAddress;const section=document.getElementById('SECTION6');const container=section?.querySelector('.ladi-container');if(container){const sectionRect=container.getBoundingClientRect();const directions=document.getElementById('GROUP8');const anchorRect=(directions||venueLine).getBoundingClientRect();addressNode.style.cssText='position:absolute;top:'+(anchorRect.bottom-sectionRect.top+12)+'px;left:20px;width:380px;text-align:center;font-family:inherit;font-size:14px;line-height:1.5;color:#907053;z-index:4';container.appendChild(addressNode)}}const eventAt=${countdownTarget};const updateCountdown=()=>{let remaining=Math.max(0,eventAt-Date.now());const values=[Math.floor(remaining/86400000),Math.floor(remaining/3600000)%24,Math.floor(remaining/60000)%60,Math.floor(remaining/1000)%60];values.forEach((value,index)=>{const span=document.querySelector('#COUNTDOWN_ITEM'+(index+1)+' .ladi-countdown-text span');if(span)span.textContent=index===0?String(value):String(value).padStart(2,'0')})};updateCountdown();setInterval(updateCountdown,1000);const firstImage=document.querySelector('#IMAGE12 .ladi-image-background');if(firstImage)firstImage.style.setProperty('background-position','center 22%','important');const secondaryFiles=${JSON.stringify(weddingPhotos)};const galleryFiles=${JSON.stringify(allPhotos.map(file=>`/assets/img-all/${file}`))};const shuffle=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};const fixedPhotos={IMAGE1:'HMC_9130.jpg',IMAGE8:'HMC_6976.jpg',IMAGE12:'HMC_7587.jpg',IMAGE18:'HMC_8543.jpg',IMAGE26:'groom-polaroid.jpg',IMAGE27:'bride-polaroid.jpg',BOX26:'HMC_8873.jpg',IMAGE37:'HMC_9325.jpg'};const assign=()=>{/* Chỉ slider ảnh dưới câu "Mỗi bức ảnh lưu giữ..." (#GALLERY1) ngẫu nhiên từ img-all; mọi chỗ khác giữ ảnh cố định hoặc img-secondary. */const gallery=shuffle(galleryFiles);let gi=0;let fi=0;const next=node=>{if(node.closest('#GALLERY1'))return gallery[(gi++)%gallery.length];for(const id of Object.keys(fixedPhotos))if(node.closest('#'+id))return '/assets/wedding-photos/'+fixedPhotos[id];return '/assets/wedding-photos/'+secondaryFiles[(fi++)%secondaryFiles.length]};for(const image of document.querySelectorAll('img'))if(image.src.includes('/assets/wedding-photos/'))image.src=next(image);for(const node of document.querySelectorAll('*')){const bg=getComputedStyle(node).backgroundImage;if(bg.includes('/assets/wedding-photos/'))node.style.setProperty('background-image','url(\"'+next(node)+'\")','important')}};assign();setTimeout(assign,800);const audio=new Audio('/assets/music/wedding-music.mp3');audio.loop=true;const button=document.getElementById('BUTTON4');if(button){button.style.cursor='pointer';button.addEventListener('click',async e=>{e.stopPropagation();try{if(audio.paused){await audio.play();button.setAttribute('aria-label','Tắt nhạc')}else{audio.pause();button.setAttribute('aria-label','Bật nhạc')}}catch{}})}document.querySelectorAll('a[href*="facebook.com"],a[href*="instagram.com"],a[href*="tiktok.com"],a[href*="zalo.me"]').forEach(a=>a.style.display='none')})();</script>`;
  const unifiedMusicScript = injected
    .replace("const audio=new Audio('/assets/music/wedding-music.mp3');audio.loop=true;", "const musicToggle=document.getElementById('toggle-music');")
    .replace("try{if(audio.paused){await audio.play();button.setAttribute('aria-label','Tắt nhạc')}else{audio.pause();button.setAttribute('aria-label','Bật nhạc')}}catch{}", "musicToggle?.click()");

  const [calYear, calMonth] = [Number(mainDate.year), Number(mainDate.month)];
  const calendarCss = `<style id="bride-fixes">#SECTION7,#HEADLINE28,#HEADLINE79,#SHAPE5,#IMAGE21,#wish-open,#POPUP1,#POPUP1 *,.ladi-popup,.ladi-popup-background{display:none!important}/* Một nút duy nhất mở khung xác nhận + lời chúc: bỏ form trùng lặp trên trang */#GROUP43,#BUTTON4,#IMAGE39{display:none!important}/* Logo HH: tách hai chữ ra để không chồng lên nhau */#HEADLINE102{left:-2px!important}#HEADLINE103{left:78px!important}/* Bỏ phần Dress code (chưa có thông tin) và chấm timeline thừa */#GROUP53,#HEADLINE80,#LINE22,#BOX15,#BOX16,#BOX17,#BOX18,#BOX7{display:none!important}#SECTION5{height:420px!important;overflow:hidden!important}#HEADLINE43>.ladi-headline,#HEADLINE163>.ladi-headline{padding:0 26px!important;box-sizing:border-box}#HEADLINE104{left:0!important;width:420px!important;height:86px!important}#HEADLINE104>.ladi-headline{font-size:25px!important;line-height:1.45!important;white-space:normal!important;padding:0 52px!important;box-sizing:border-box;text-align:center!important;animation:none!important;transform:none!important}#HEADLINE159>.ladi-headline{font-size:30px!important;line-height:1.35!important;padding:0 22px!important;box-sizing:border-box}#BUTTON3{display:none!important}html.wish-lock .ladi-animation,html.wish-lock .ladi-transition,html.wish-lock #toggle-music,html.wish-lock .music-note{animation-play-state:paused!important}html.wish-lock #wish-feed{visibility:hidden}#wish-modal .sheet{contain:layout paint;will-change:transform;transform:translate3d(0,105%,0)}#wish-modal.open .sheet{transform:translate3d(0,0,0)}#wish-sheet.sent .close{display:none!important}#HEADLINE3>.ladi-headline{font-size:62px!important;line-height:1.2!important;white-space:nowrap!important}#HEADLINE6>.ladi-headline,#HEADLINE10>.ladi-headline{font-size:32px!important;line-height:1.25!important;white-space:normal!important}#HEADLINE31>.ladi-headline,#HEADLINE32>.ladi-headline{font-size:66px!important;line-height:126px!important;white-space:nowrap!important}#HEADLINE93>.ladi-headline,#HEADLINE95>.ladi-headline{font-size:27px!important;line-height:1.35!important;white-space:normal!important}#wish-open.name-covered{opacity:0!important;pointer-events:none!important;transform:translateY(10px)!important}#bride-calendar{isolation:isolate}/* === Typography & spacing (đồng bộ với nhà trai) === */#HEADLINE29,#HEADLINE30{left:auto!important}#HEADLINE30{left:37px!important;width:165px!important}#HEADLINE29{left:226px!important}#HEADLINE29>.ladi-headline,#HEADLINE30>.ladi-headline{font-size:13px!important;letter-spacing:.14em!important;text-transform:uppercase!important;font-weight:700!important;text-align:center!important}#HEADLINE25>.ladi-headline,#HEADLINE26>.ladi-headline{font-size:15px!important;line-height:1.55!important;text-align:center!important}#HEADLINE27>.ladi-headline{font-size:14px!important;line-height:1.5!important;text-align:center!important;opacity:.85}#HEADLINE31{top:84px!important}#HEADLINE33{top:152px!important}#HEADLINE32{top:200px!important}#GROUP18{top:333px!important}#HEADLINE97>.ladi-headline{font-size:16px!important;line-height:1.5!important}</style>`;
  const calendarScript = `<script>(()=>{const year=${calYear},month=${calMonth},hit=${Number(mainDate.day)};const section=document.getElementById('SECTION8');if(!section)return;
const label=e=>e.querySelector('.ladi-headline');
const items=[...section.querySelectorAll('.ladi-element')].filter(e=>/^HEADLINE\\d+$/.test(e.id)&&label(e));
const isDay=e=>/^(mon|tue|wed|thu|thur|fri|sat|sun|\\d{1,2})$/i.test(label(e).textContent.trim());
const dayItems=items.filter(isDay);if(dayItems.length<31)return;
const topOf=e=>e.getBoundingClientRect().top;const headTop=Math.min(...dayItems.map(topOf));const base=section.getBoundingClientRect();
const heart=[...section.querySelectorAll('.ladi-element')].find(e=>/^IMAGE/.test(e.id)&&e.id!=='IMAGE29'&&e.getBoundingClientRect().width<90);
dayItems.forEach(e=>e.style.setProperty('display','none','important'));if(heart)heart.style.setProperty('display','none','important');
const first=(new Date(year,month-1,1).getDay()+6)%7;const total=new Date(year,month,0).getDate();
const names=['MON','TUE','WED','THUR','FRI','SAT','SUN'];
let html=names.map(n=>'<span class="h">'+n+'</span>').join('');
for(let i=0;i<first;i++)html+='<span></span>';
for(let d=1;d<=total;d++)html+='<span class="d'+(d===hit?' hit':'')+'">'+d+'</span>';
const grid=document.createElement('div');grid.id='bride-calendar';grid.innerHTML=html;
grid.style.cssText='position:absolute;left:14px;width:392px;top:'+Math.round(headTop-base.top-2)+'px;display:grid;grid-template-columns:repeat(7,1fr);row-gap:10px;text-align:center;font:400 14px/22px Roboto,Arial,sans-serif;color:#907053;z-index:3';
const st=document.createElement('style');st.textContent='#bride-calendar .h{margin-bottom:6px}#bride-calendar .d{position:relative;height:22px}#bride-calendar .hit{color:#fff;font-weight:700}#bride-calendar .hit::before{content:"";position:absolute;left:50%;top:50%;width:45px;height:40px;transform:translate(-50%,-50%);clip-path:path("M 22.5 39 C 17 35 1 23 1 13 C 1 2 14 -2 22.5 8 C 31 -2 44 2 44 13 C 44 23 28 35 22.5 39 Z");background:#a10e12;z-index:-1}';
document.head.appendChild(st);(section.querySelector('.ladi-container')||section).appendChild(grid);
})();</script>`;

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
  wishFlow = wishFlow.replace("      modal.classList.add('open');\n", "      modal.classList.add('open');\n      document.documentElement.classList.add('wish-lock');\n");
  wishFlow = wishFlow.replace("      modal.classList.remove('open');\n", "      modal.classList.remove('open');\n      document.documentElement.classList.remove('wish-lock');\n");
  wishFlow = wishFlow.replace('if (!document.hidden) showWish();', "if (!document.hidden && !document.documentElement.classList.contains('wish-lock')) showWish();");
  // Luồng hợp nhất: một khung "Xác nhận tham dự" nhận cả lời chúc (không bắt buộc). Hai dòng gửi Sheet vẫn riêng (type rsvp, type wish) như cũ.
  wishFlow = wishFlow.replace("    const record = { name, attend: rsvpState.attend,", `    const rsvpMessage = document.getElementById('rsvp-message');
    const wishText = rsvpMessage.value.trim();
    if (wishText && wishText.length < 3) return fail(rsvpMessage, 'Lời chúc hơi ngắn, thêm chút nữa nhé');
    const record = { name, attend: rsvpState.attend,`);
  wishFlow = wishFlow.replace("      rsvpSubmit.textContent = 'Cập nhật xác nhận';\n      markRsvpDone();", `      if (wishText) {
        const wish = { name, message: wishText, mine: true };
        wishes.push(wish);
        window.setTimeout(() => sendToSheet({ type: 'wish', name, message: wishText }), 700);
        try {
          const saved = JSON.parse(localStorage.getItem(mineKey) || '[]');
          saved.push(wish);
          localStorage.setItem(mineKey, JSON.stringify(saved.slice(-20)));
        } catch (error) {}
        rsvpMessage.value = '';
        document.getElementById('rsvp-msg-count').textContent = '0/200';
        startWishes();
      }
      rsvpSubmit.textContent = 'Cập nhật xác nhận';
      markRsvpDone();`);
  wishFlow = wishFlow.replace("      againBtn.hidden = true;\n      sheet.classList.add('sent');", `      if (wishText) {
        thanksEl.textContent += ' Lời chúc của bạn cũng đã được gửi tới cô dâu và chú rể.';
        document.getElementById('wish-quote-text').textContent += ' · “' + wishText + '”';
      }
      againBtn.hidden = true;
      sheet.classList.add('sent');`);
  // Trang nhà gái không có khối #rsvp-status của bản cũ: nếu không bỏ qua thì lần mở sau khi đã xác nhận sẽ lỗi và làm hỏng các nút.
  wishFlow = wishFlow.replace(/      status\.textContent = '✓ ' \+ text;\n      status\.classList\.add\('show'\);/, "      if (status) { status.textContent = '✓ ' + text; status.classList.add('show'); }");
  wishFlow = wishFlow.replace("rsvpOpen.querySelector('span').textContent = 'Chỉnh sửa xác nhận';", "document.querySelector('#BUTTON_TEXT3 .ladi-headline').textContent = 'Chỉnh sửa xác nhận';");
  wishFlow = wishFlow.replace(/    const rsvpSection = document\.getElementById\('rsvp-section'\);[\s\S]*?    } else rsvpSection\.classList\.add\('in'\);\n/, '');
  let wishMarkup = `<style>${functionalPage.slice(modalCssStart, modalStyleEnd)}</style>\n${functionalPage.slice(wishStart, oldScriptStart)}`;
  const envelopeMarkup = `<style id="opening-envelope-style">
@font-face{font-family:VobeDrayton;src:url('/assets/vobe2/002.otf') format('opentype');font-display:swap}
@font-face{font-family:VobeTimes;src:url('/assets/vobe2/003.ttf') format('truetype');font-display:swap}
@font-face{font-family:VobeNanum;src:url('/assets/vobe2/004.ttf') format('truetype');font-display:swap}
#opening-envelope{position:fixed;inset:0;z-index:2147483500;overflow:hidden;background:#f8f7f4 url('/assets/vobe2/005.png') center top/cover repeat;text-align:center;color:#907053;transition:opacity .62s ease,visibility .62s ease}
#opening-envelope.opening{opacity:0;visibility:hidden;pointer-events:none}
#opening-envelope .vobe-stage{position:relative;width:420px;height:100%;min-height:822.7px;margin:auto}
#opening-envelope .vobe-kicker{position:absolute;top:76px;left:0;width:100%;margin:0;font:16px/1.7 VobeTimes,Georgia,serif;text-transform:uppercase}
#opening-envelope-button{position:absolute;top:261.525px;left:33.9845px;width:352.031px;height:409.709px;padding:0;border:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
#opening-envelope-button img{position:absolute;display:block;object-fit:fill;max-width:none;pointer-events:none}
#opening-envelope-button .vobe-envelope{top:27.8943px;left:33.8259px;width:288.569px;height:203.218px}
#opening-envelope-button .vobe-seal{top:130.889px;left:143.156px;width:69.9089px;height:70.3226px}
#opening-envelope-button .vobe-hand{top:144.335px;left:160.53px;width:68.6224px;height:69.3723px;animation:vobe-tap 1.6s ease-in-out infinite}
#opening-envelope-button .vobe-orchid-right{top:130.889px;left:232.469px;width:119.562px;height:278.82px}
#opening-envelope-button .vobe-pearls{top:223.56px;left:124.323px;width:139.315px;height:130.445px}
#opening-envelope-button .vobe-orchid-left{top:0;left:0;width:84.2002px;height:318.95px}
#opening-envelope-button:focus-visible{outline:2px solid #907053;outline-offset:5px}
#opening-envelope .vobe-date{position:absolute;top:692.475px;left:0;width:100%;margin:0;font:28px/1.7 VobeNanum,Georgia,serif}
@keyframes vobe-tap{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@media(prefers-reduced-motion:reduce){#opening-envelope,#opening-envelope *{animation:none!important;transition-duration:0ms!important}}
</style><section id="opening-envelope" aria-label="Mở thiệp cưới"><div class="vobe-stage"><p class="vobe-kicker">Trân trọng kính mời<br>Quý khách!</p><button id="opening-envelope-button" type="button" aria-label="Chạm vào phong bì để mở thiệp"><img class="vobe-envelope" src="/assets/vobe2/007.png" alt=""><img class="vobe-seal" src="/assets/vobe2/008.png" alt=""><img class="vobe-pearls" src="/assets/vobe2/006.png" alt=""><img class="vobe-orchid-left" src="/assets/vobe2/011.png" alt=""><img class="vobe-orchid-right" src="/assets/vobe2/009.png" alt=""><img class="vobe-hand" src="/assets/vobe2/010.png" alt=""></button><p class="vobe-date">${own.date.replaceAll('/', '.')}</p></div></section>`;
  const flowScript = `<script>(()=>{${wishFlow}const invitationForm=document.querySelector('form.ladi-form');const openWish=()=>{const name=invitationForm?.elements.namedItem('name')?.value||'';const message=invitationForm?.elements.namedItem('message')?.value||'';const picked=invitationForm?.querySelector('input[type=radio]:checked')?.value||'';const rsvpNameInput=document.getElementById('rsvp-name');if(name)rsvpNameInput.value=name;const box=document.getElementById('rsvp-message');box.value=message;box.dispatchEvent(new Event('input',{bubbles:true}));const wanted=/tham dự/i.test(picked)?'yes':/bận/i.test(picked)?'no':'';if(wanted){const current=document.querySelector('#rsvp-form [data-group=attend] .opt[aria-pressed=true]');if(!current||current.dataset.value!==wanted)document.querySelector('#rsvp-form [data-group=attend] [data-value='+wanted+']').click()}document.getElementById('BUTTON3').click()};const msgBox=document.getElementById('rsvp-message');msgBox?.addEventListener('input',()=>{document.getElementById('rsvp-msg-count').textContent=msgBox.value.length+'/200'});const wishButton=document.getElementById('BUTTON2');wishButton?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openWish()});invitationForm?.addEventListener('submit',event=>{event.preventDefault();event.stopImmediatePropagation();openWish()},true);document.getElementById('BUTTON3')?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation()});const opening=document.getElementById('opening-envelope');document.documentElement.style.overflow='hidden';document.getElementById('opening-envelope-button')?.addEventListener('click',()=>{opening.classList.add('opening');const bgm=document.getElementById('background-music');if(bgm&&bgm.paused){bgm.play().catch(()=>{})};window.setTimeout(()=>{opening.remove();document.documentElement.style.overflow=''},620)});})();</script>`;
  const nameVisibilityScript = `<script>(()=>{const floating=document.getElementById('wish-open');if(!floating||!('IntersectionObserver'in window))return;const names=['HEADLINE31','HEADLINE32','HEADLINE93','HEADLINE95'].map(id=>document.getElementById(id)).filter(Boolean);const visible=new Set();const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting&&entry.intersectionRatio>.08)visible.add(entry.target);else visible.delete(entry.target)});floating.classList.toggle('name-covered',visible.size>0)},{threshold:[0,.08,.2]});names.forEach(node=>observer.observe(node))})();</script>`;
  // Khung lời chúc / xác nhận lấy từ bản nhà trai (xanh olive) -> đổi sang tông nâu của thiệp nhà gái.
  const brownTheme = [
    ['#52613e', '#907053'], ['#3f4a31', '#6f5640'], ['#6f7b55', '#9b8671'], ['#7a8c5c', '#a88a6c'], ['#e8eadb', '#efe6da'], ['#d6dac4', '#e2d3c0'],
    ['#eef0e3', '#f4ece2'], ['#77805f', '#9b8671'], ['#8f977a', '#b39d86'], ['#c9cfb2', '#dccdbb'], ['#d9d9c9', '#e6dccd'], ['#66704e', '#8a7461'], ['#9aa57c', '#b39578'],
    ['rgba(34, 42, 26,', 'rgba(52, 40, 30,'], ['rgba(122, 140, 92,', 'rgba(168, 138, 108,'], ['rgba(82, 97, 62,', 'rgba(144, 112, 83,'], ['rgb(82, 97, 62)', 'rgb(144, 112, 83)'], ['#f8f7f4', '#f6f4ef'],
  ];
  const messageField = `<div id="rsvp-msg"><label for="rsvp-message">Lời chúc gửi cô dâu, chú rể <span style="text-transform:none;font-weight:400">(không bắt buộc)</span></label><textarea id="rsvp-message" maxlength="200" placeholder="Chúc hai bạn trăm năm hạnh phúc..."></textarea><div class="row"><span></span><span id="rsvp-msg-count">0/200</span></div></div>
      <span class="err" id="rsvp-error" role="alert"></span>`;
  wishMarkup = wishMarkup.replace('<span class="err" id="rsvp-error" role="alert"></span>', () => messageField);
  const toBrown = text => brownTheme.reduce((out, [from, to]) => out.split(from).join(to), text);
  // Huy hiệu "Powered by Ladipage" do runtime Ladi chèn vào <body> với class ngẫu nhiên: gỡ đi.
  const badgeScript = `<script>(()=>{const clean=()=>document.querySelectorAll('body>div[class]:not([id])').forEach(el=>{const r=el.getBoundingClientRect();if(!el.classList.contains('music-note')&&getComputedStyle(el).position==='fixed'&&r.width>90&&r.width<240&&r.height<80&&r.bottom>window.innerHeight-90&&(el.shadowRoot||!el.textContent.trim()))el.style.setProperty('display','none','important')});clean();new MutationObserver(clean).observe(document.body,{childList:true});window.setTimeout(clean,4000)})();</script>`;
  // Giữ hai mốc giờ ở phần tường bên trái ảnh timeline, tránh che mặt cô dâu chú rể.
  const timelineCss = `<style id="bride-timeline-face-clear">#SECTION9 #GROUP28,#SECTION9 #GROUP29{transform:translateY(-18px)!important}#HEADLINE6{top:76px!important}#SECTION5 #BOX5{top:275px!important}#SECTION5 #BOX6{top:355px!important}#SECTION5 #IMAGE20{top:295px!important;left:270px!important}#SECTION5 #IMAGE19{top:380px!important;left:270px!important}#SECTION5 #HEADLINE77{top:292px!important}#SECTION5 #HEADLINE78{top:365px!important}#SECTION5 #HEADLINE77,#SECTION5 #HEADLINE78{left:12px!important;width:210px!important;text-align:right!important}#SECTION5 #HEADLINE77>.ladi-headline,#SECTION5 #HEADLINE78>.ladi-headline{font-size:15px!important;line-height:1.4!important;text-align:right!important;overflow-wrap:normal}</style>`;
  html = html.replace('</body>', `${envelopeMarkup}${toBrown(wishMarkup)}${calendarCss}${timelineCss}${toBrown(unifiedMusicScript)}${toBrown(flowScript)}${nameVisibilityScript}${calendarScript}${badgeScript}</body>`);

  const outputFile = path.join(publicDir, 'invitation-bride.html');
  await fs.writeFile(outputFile, html);
  await fs.writeFile(path.join(publicDir, 'assets', 'ziu-beige', 'asset-inventory.json'), JSON.stringify(inventory, null, 2));
  console.log(JSON.stringify({ output: outputFile, downloadedReferenceAssets: inventory.length, userPhotoChoices: weddingPhotos.length, replacedTemplatePortraitAssets: couplePortraits.size }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
