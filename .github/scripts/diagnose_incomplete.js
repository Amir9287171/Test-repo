// فقط می‌خواند: برای هر خط incomplete_files.flag علت ناخوانا بودن هر فایل را می‌شمارد
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process'), os = require('os');
const root = process.argv[2];
const key = crypto.scryptSync(process.env.RESULTS_PASSWORD, 'salt', 32);
const lines = fs.readFileSync(path.join(root, 'single_coin_aggregated/incomplete_files.flag'), 'utf8')
  .split(/\r?\n/).filter(Boolean);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-'));

function check(dir, name) {
  const enc = path.join(dir, name, 'results.enc');
  if (!fs.existsSync(enc)) return ['results.enc نیست', 'محتوا: ' + fs.readdirSync(path.join(dir, name)).join(', ')];
  const data = fs.readFileSync(enc);
  let plain;
  try {
    const d = crypto.createDecipheriv('aes-256-cbc', key, data.subarray(0, 16));
    plain = Buffer.concat([d.update(data.subarray(16)), d.final()]);
  } catch (e) { return ['رمزگشایی نشد', `${data.length} بایت`]; }
  const tar = path.join(tmp, 't.tar.gz'), out = path.join(tmp, 'x');
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  fs.writeFileSync(tar, plain);
  if (cp.spawnSync('tar', ['-xzf', tar, '-C', out]).status !== 0) return ['آرشیو خراب', `${plain.length} بایت`];
  const summary = path.join(out, name, 'trades_summary.json');
  if (!fs.existsSync(summary)) {
    const inside = cp.spawnSync('tar', ['-tzf', tar], { encoding: 'utf8' }).stdout.trim().split('\n');
    return ['trades_summary.json نیست', 'داخل آرشیو: ' + inside.slice(0, 8).join(', ')];
  }
  try { JSON.parse(fs.readFileSync(summary, 'utf8')); } catch (e) { return ['JSON خراب', e.message.slice(0, 80)]; }
  return null;
}

for (const line of lines) {
  const dir = path.join(root, 'single_coin_backtest_results', line);
  if (!fs.existsSync(dir)) { console.log(`\n== ${line}: پوشه‌ی نتیجه‌ی خام وجود ندارد`); continue; }
  const folders = fs.readdirSync(dir).filter(n => fs.statSync(path.join(dir, n)).isDirectory()).sort();
  const reasons = {};
  for (const name of folders) {
    const r = check(dir, name);
    if (r) (reasons[r[0]] ||= []).push([name, r[1]]);
  }
  console.log(`\n== ${line}: ${folders.length} فایل`);
  if (!Object.keys(reasons).length) console.log('   همه خوانا هستند.');
  for (const [reason, items] of Object.entries(reasons)) {
    console.log(`   ${reason}: ${items.length} | از ${items[0][0]} تا ${items[items.length - 1][0]}`);
    for (const [n, info] of items.slice(0, 3)) console.log(`     ${n} — ${info}`);
  }
}
