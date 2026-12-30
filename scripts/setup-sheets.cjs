#!/usr/bin/env node
/**
 * Tạo Google Sheet + Apps Script + Web app cho từng thiệp bằng clasp, rồi tự điền URL/token vào invitation.json.
 *
 *   npx @google/clasp login            (1 lần, mở trình duyệt để cấp quyền)
 *   node scripts/setup-sheets.cjs all  (hoặc: groom | bride)
 *   node scripts/setup-sheets.cjs init all   (sau khi đã mở URL web app 1 lần để cấp quyền, tạo sẵn các tab)
 *
 * Chạy lại an toàn: nếu đã có project thì chỉ push code mới và cập nhật deployment (URL giữ nguyên).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dataFile = path.join(root, 'src/data/invitation.json');
const sides = {
  groom: { title: 'Khách mời – Nhà trai' },
  bride: { title: 'Khách mời – Nhà gái' },
};

function clasp(args, cwd) {
  const result = spawnSync('npx', ['--yes', '@google/clasp', ...args], { cwd, encoding: 'utf8' });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  if (result.status !== 0) throw new Error(`clasp ${args.join(' ')} thất bại:\n${output}`);
  return output;
}

const readData = () => JSON.parse(fs.readFileSync(dataFile, 'utf8'));
const writeData = data => fs.writeFileSync(dataFile, `${JSON.stringify(data, null, 2)}\n`);

function setupSide(side) {
  const dir = path.join(root, '.apps-script', side);
  fs.mkdirSync(dir, { recursive: true });
  const statePath = path.join(dir, 'state.json');
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {};
  state.token = state.token || crypto.randomBytes(12).toString('hex');

  const source = fs.readFileSync(path.join(root, 'docs/google-apps-script.gs'), 'utf8');
  if (!source.includes("const BUILT_IN_TOKEN = '';")) throw new Error('docs/google-apps-script.gs thiếu dòng BUILT_IN_TOKEN.');
  fs.writeFileSync(path.join(dir, 'Code.js'), source.replace("const BUILT_IN_TOKEN = '';", `const BUILT_IN_TOKEN = '${state.token}';`));
  fs.writeFileSync(path.join(dir, 'appsscript.json'), JSON.stringify({
    timeZone: 'Asia/Ho_Chi_Minh',
    exceptionLogging: 'STACKDRIVER',
    runtimeVersion: 'V8',
    webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
  }, null, 2));

  if (!fs.existsSync(path.join(dir, '.clasp.json'))) {
    console.log(`[${side}] Tạo Google Sheet "${sides[side].title}" + Apps Script...`);
    clasp(['create-script', '--type', 'sheets', '--title', sides[side].title, '--rootDir', '.'], dir);
  }
  const claspConfig = JSON.parse(fs.readFileSync(path.join(dir, '.clasp.json'), 'utf8'));
  state.scriptId = claspConfig.scriptId;
  state.sheetId = [].concat(claspConfig.parentId || [])[0] || state.sheetId;

  console.log(`[${side}] Đẩy code lên Apps Script...`);
  clasp(['push', '--force'], dir);

  console.log(`[${side}] Deploy Web app...`);
  const deployOutput = clasp(state.deploymentId ? ['deploy', '-i', state.deploymentId, '-d', 'update'] : ['deploy', '-d', 'wedding'], dir);
  if (!state.deploymentId) {
    const match = deployOutput.match(/(AKfy[\w-]+)/) || clasp(['deployments'], dir).match(/(AKfy[\w-]+)/);
    if (!match) throw new Error(`Không đọc được deployment id:\n${deployOutput}`);
    state.deploymentId = match[1];
  }
  state.url = `https://script.google.com/macros/s/${state.deploymentId}/exec`;
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));

  const data = readData();
  data.submitEndpoints = { ...(data.submitEndpoints || {}), [side]: state.url };
  data.submitTokens = { ...(data.submitTokens || {}), [side]: state.token };
  writeData(data);
  console.log(`[${side}] Xong.\n  Sheet:   https://docs.google.com/spreadsheets/d/${state.sheetId}\n  Web app: ${state.url}\n`);
}

async function initSide(side) {
  const statePath = path.join(root, '.apps-script', side, 'state.json');
  if (!fs.existsSync(statePath)) throw new Error(`[${side}] Chưa setup. Chạy: node scripts/setup-sheets.cjs ${side}`);
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  const response = await fetch(`${state.url}?action=setup&token=${encodeURIComponent(state.token)}`, { redirect: 'follow' });
  const text = (await response.text()).trim();
  if (text === 'setup-ok') console.log(`[${side}] Đã tạo các tab Tổng quan / Xác nhận tham dự / Lời chúc.`);
  else console.log(`[${side}] Chưa được. Hãy mở ${state.url} trong trình duyệt (đăng nhập đúng tài khoản Google), cấp quyền, rồi chạy lại.\n  Phản hồi: ${text.slice(0, 120)}`);
}

(async () => {
  const [first, second] = process.argv.slice(2);
  const init = first === 'init';
  const target = init ? second : first;
  const list = target === 'all' ? Object.keys(sides) : [target];
  if (!list.every(side => sides[side])) {
    console.error('Dùng: node scripts/setup-sheets.cjs [init] <groom|bride|all>');
    process.exit(1);
  }
  for (const side of list) await (init ? initSide(side) : Promise.resolve(setupSide(side)));
})().catch(error => { console.error(error.message); process.exit(1); });
