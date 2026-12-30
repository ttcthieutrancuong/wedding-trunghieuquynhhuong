// Dán toàn bộ file này vào Google Apps Script của Google Sheet (xem docs/luu-excel.md).
const SHEETS = {
  rsvp: { name: 'Xác nhận tham dự', headers: ['Thời gian', 'Tên', 'Tham dự', 'Khách của', 'Số người'] },
  wish: { name: 'Lời chúc', headers: ['Thời gian', 'Tên', 'Lời chúc'] },
};

function getSheet(type) {
  const cfg = SHEETS[type];
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(cfg.name);
  if (!sheet) {
    sheet = book.insertSheet(cfg.name);
    sheet.appendRow(cfg.headers);
    sheet.getRange(1, 1, 1, cfg.headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    if (!SHEETS[data.type]) return ContentService.createTextOutput('ignored');
    const time = Utilities.formatDate(new Date(data.time || Date.now()), 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy HH:mm:ss');
    const clean = v => String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").slice(0, 500);
    if (data.type === 'rsvp') getSheet('rsvp').appendRow([time, clean(data.name), clean(data.attend), clean(data.side), Number(data.count) || 0]);
    else getSheet('wish').appendRow([time, clean(data.name), clean(data.message)]);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput('Wedding form endpoint is running.');
}
