/**
 * Quản lý khách mời cho MỘT thiệp (nhà trai hoặc nhà gái).
 * Dán file này vào Apps Script của Google Sheet riêng của nhà đó (xem docs/luu-excel.md).
 *
 * Tạo 3 tab:
 *  - Tổng quan          : số liệu tự tính (công thức), không nhập tay.
 *  - Xác nhận tham dự   : mỗi khách 1 dòng, gửi lại sẽ CẬP NHẬT dòng cũ (không bị trùng).
 *  - Lời chúc           : mỗi lời chúc 1 dòng. Cột "Hiển thị" = Không thì lời đó bị ẩn khỏi thiệp.
 */
const TAB = { summary: 'Tổng quan', rsvp: 'Xác nhận tham dự', wish: 'Lời chúc' };
const RSVP_HEADERS = ['Gửi lần đầu', 'Cập nhật lần cuối', 'Tên', 'Tham dự', 'Số người', 'Mã khách'];
const WISH_HEADERS = ['Thời gian', 'Tên', 'Lời chúc', 'Hiển thị'];
const TZ = 'Asia/Ho_Chi_Minh';
// scripts/setup-sheets.cjs tự điền token ở dòng dưới. Làm tay thì để trống và dùng Script properties → TOKEN.
const BUILT_IN_TOKEN = '';

function expectedToken() {
  return BUILT_IN_TOKEN || PropertiesService.getScriptProperties().getProperty('TOKEN') || '';
}

/** Chạy hàm này 1 lần sau khi dán code để tạo sẵn các tab (hoặc để sửa lại định dạng). */
function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const rsvp = ensureSheet(book, TAB.rsvp, RSVP_HEADERS, [140, 140, 200, 90, 80, 110]);
  const wish = ensureSheet(book, TAB.wish, WISH_HEADERS, [140, 200, 520, 90]);
  wish.getRange('C:C').setWrap(true);
  // Cột "Hiển thị": chọn Không để ẩn một lời chúc khỏi thiệp
  wish.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Có', 'Không'], true).setAllowInvalid(false).build());
  wish.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Không').setBackground('#f4d9d9').setRanges([wish.getRange('A2:D')]).build()]);

  // Danh sách chọn + tô màu cho cột "Tham dự"
  rsvp.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Có', 'Không'], true).setAllowInvalid(false).build());
  rsvp.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Có').setBackground('#dfe8d0').setRanges([rsvp.getRange('D2:D')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Không').setBackground('#f4d9d9').setRanges([rsvp.getRange('D2:D')]).build(),
  ]);
  rsvp.getRange('F:F').setFontColor('#999999');
  if (!rsvp.getFilter()) rsvp.getRange('A1:F').createFilter();
  if (!wish.getFilter()) wish.getRange('A1:D').createFilter();

  let sum = book.getSheetByName(TAB.summary);
  if (!sum) sum = book.insertSheet(TAB.summary, 0);
  sum.clear();
  const q = TAB.rsvp, w = TAB.wish;
  sum.getRange('A1:B7').setValues([
    ['Tổng quan khách mời', ''],
    ['Số phản hồi', `=COUNTA('${q}'!C2:C)`],
    ['Xác nhận sẽ đến', `=COUNTIF('${q}'!D2:D,"Có")`],
    ['Báo không đến được', `=COUNTIF('${q}'!D2:D,"Không")`],
    ['Tổng số người dự kiến', `=SUMIF('${q}'!D2:D,"Có",'${q}'!E2:E)`],
    ['Số lời chúc', `=COUNTA('${w}'!B2:B)`],
    ['Cập nhật lúc', '=NOW()'],
  ]);
  sum.getRange('A1').setFontWeight('bold').setFontSize(14);
  sum.getRange('A2:A7').setFontWeight('bold');
  sum.getRange('B2:B6').setHorizontalAlignment('left').setFontSize(13);
  sum.getRange('B7').setNumberFormat('dd/MM/yyyy HH:mm');
  sum.setColumnWidths(1, 1, 220);
  sum.setColumnWidths(2, 1, 160);
  const stale = book.getSheetByName('Sheet1') || book.getSheetByName('Trang tính1');
  if (stale && stale.getLastRow() === 0 && book.getSheets().length > 1) book.deleteSheet(stale);
}

function ensureSheet(book, name, headers, widths) {
  let sheet = book.getSheetByName(name);
  if (!sheet) sheet = book.insertSheet(name);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#52613e').setFontColor('#ffffff');
  sheet.setFrozenRows(1);
  widths.forEach((width, index) => sheet.setColumnWidth(index + 1, width));
  return sheet;
}

function getSheet(name) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book.getSheetByName(name)) setup();
  return book.getSheetByName(name);
}

function clean(value) {
  // Chặn công thức (=, +, -, @) và giới hạn độ dài
  return String(value == null ? '' : value).replace(/^[=+\-@]/, "'$&").slice(0, 500);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    // Nếu đã đặt TOKEN trong Project Settings → Script properties thì phải khớp với "submitTokens" ở thiệp.
    const token = expectedToken();
    if (token && data.token !== token) return ContentService.createTextOutput('forbidden');

    const now = Utilities.formatDate(new Date(data.time || Date.now()), TZ, 'dd/MM/yyyy HH:mm:ss');
    if (data.type === 'wish') {
      getSheet(TAB.wish).appendRow([now, clean(data.name), clean(data.message), 'Có']);
      CacheService.getScriptCache().remove('wishes');
    } else if (data.type === 'rsvp') {
      const sheet = getSheet(TAB.rsvp);
      const row = [clean(data.name), clean(data.attend), Number(data.count) || 0];
      const id = clean(data.guestId);
      const ids = sheet.getLastRow() > 1 ? sheet.getRange(2, 6, sheet.getLastRow() - 1, 1).getValues().flat() : [];
      const found = id ? ids.indexOf(id) : -1;
      if (found >= 0) {
        sheet.getRange(found + 2, 2, 1, 4).setValues([[now, row[0], row[1], row[2]]]); // cập nhật dòng cũ
      } else {
        sheet.appendRow([now, now, row[0], row[1], row[2], id]);
      }
    } else {
      return ContentService.createTextOutput('ignored');
    }
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action === 'setup') {
    const token = expectedToken();
    if (token && params.token !== token) return ContentService.createTextOutput('forbidden');
    setup();
    return ContentService.createTextOutput('setup-ok');
  }
  if (params.action === 'wishes') return wishesJson();
  return ContentService.createTextOutput('Wedding form endpoint is running.');
}

/** Lời chúc đang hiển thị (cột "Hiển thị" khác "Không"), tối đa 40 lời mới nhất. Cache 60s. */
function wishesJson() {
  const cache = CacheService.getScriptCache();
  let body = cache.get('wishes');
  if (!body) {
    const sheet = getSheet(TAB.wish);
    const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 2, sheet.getLastRow() - 1, 3).getValues() : [];
    const list = rows
      .filter(row => row[0] && row[1] && String(row[2]).trim() !== 'Không')
      .slice(-40)
      .map(row => ({ name: String(row[0]), message: String(row[1]) }));
    body = JSON.stringify(list);
    cache.put('wishes', body, 60);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}
