// node tools/advisortest.mjs [shot-prefix] [llm] — 軍師: every quick question answers with simulations, and the actions change the save
// with "llm" the page may reach esm.run / Hugging Face and loads the 0.5B model through WebGPU (needs a GPU)
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.argv[4] || 'Qwen2.5-0.5B-Instruct';
const shot = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : null, LLM = process.argv[3] === 'llm';
const browser = await puppeteer.launch({ protocolTimeout: 0, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
  args: LLM ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'] : [] });
const page = await browser.newPage(); await page.setViewport({ width: 1400, height: 1000 });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && !/404|hub\.js/.test(m.text()) && errs.push(m.text()));
await page.setRequestInterception(true);
page.on('request', req => { const u = new URL(req.url()); if (u.host !== 'localhost:5555') return LLM ? req.continue() : req.respond({ status: 404, body: '' });
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }[path.extname(f)] }); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
await page.goto('http://localhost:5555/index.html'); await wait(800);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('sango2.mapZoom', '1'); }); await page.reload(); await wait(1000);
await page.type('#cr-name', '劉備'); await page.click('#cr-random'); await page.select('#cr-start', 'zhuo'); await page.click('#cr-ok'); await wait(800);
// rich test save: lots of gold, a few skill points, a full tavern
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); p.gold = 5000; p.exp = 3000; p.soldiers.forEach(s => s.sp = 2);
  p.recruits = Sango.rollRecruits(8, 6, {}); localStorage.setItem('sango2-guest-profile', JSON.stringify(p)); });
await page.reload(); await wait(1200);
ok(await page.evaluate(() => !document.querySelector('#adv-fab').hidden), 'the 軍師 button shows in the camp');
await page.click('#adv-fab'); await wait(300);
const lastCard = () => page.evaluate(() => { const m = [...document.querySelectorAll('.adv-msg.from-adv')].pop(); return m ? m.innerText.replace(/\s+/g, ' ') : ''; });
async function ask(i, label) {
  const t0 = Date.now();
  await page.evaluate(i => document.querySelector('[data-quick="' + i + '"]').click(), i);
  for (let k = 0; k < 600; k++) { await wait(100); if (await page.evaluate(() => !document.querySelector('#adv-send').disabled)) break; }
  const txt = await lastCard(); console.log('   ' + label + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + 's): ' + txt.slice(0, 300));
  return txt;
}
let t = await ask(0, '排兵布陣');
ok(/勝率/.test(t) && /鋒矢|方陣|散開|自由/.test(t) && /勝算也很低/.test(t), 'battle plan vs a too-strong city: stance table and a warning');
if (shot) await page.screenshot({ path: shot + '_plan.png' });
t = await ask(1, '酒館');
ok(/候選人/.test(t) && /[SABC]/.test(t), 'tavern: every recruit rated');
if (shot) await page.screenshot({ path: shot + '_tavern.png' });
const before = await page.evaluate(() => JSON.parse(localStorage.getItem('sango2-guest-profile')).soldiers.length);
const hasHire = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act]')].filter(b => /招募/.test(b.textContent)).pop(); if (b) b.click(); return !!b; });
await wait(400);
if (hasHire) { const after = await page.evaluate(() => JSON.parse(localStorage.getItem('sango2-guest-profile')).soldiers.length); ok(after === before + 1, 'hire button hires the recommended recruit'); }
else console.log('   (no recruit beat the team, no hire button)');
t = await ask(2, '陣型');
ok(/陣型/.test(t) && (t.match(/%/g) || []).length >= 16, 'stances: 8 rows with win rate and troops');
const stBtn = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act]')].filter(b => /採用/.test(b.textContent) && !b.disabled).pop(); if (b) { b.click(); return b.textContent; } return ''; });
if (stBtn) { await wait(200); const s = await page.evaluate(() => Sango.game.getSettings().stance); ok(!!s, 'stance applied: ' + stBtn + ' → ' + s); }
t = await ask(3, '先打哪裡');
ok(/討伐點/.test(t) && /\d+%/.test(t), 'where-first ranks the cities and camps in reach');
const sel = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act]')].filter(b => /選/.test(b.textContent)).pop(); if (b) b.click(); return b && b.textContent; });
await wait(400);
ok(sel && await page.evaluate(n => document.querySelector('#wside').textContent.indexOf(n) >= 0, sel.replace(/^在地圖上選 /, '')), 'select button picks it on the map: ' + sel);
t = await ask(0, '排兵布陣（選取的目標）');
ok(/\d+%/.test(t) && !/^排兵布陣：北平/.test(t), 'the plan now uses the selected target');
t = await ask(1, '酒館（對討伐點）');
ok(/\d+% → \d+%/.test(t), 'tavern vs a winnable camp shows win rates with each recruit');
if (shot) await page.screenshot({ path: shot + '_tavern2.png' });
const before2 = await page.evaluate(() => JSON.parse(localStorage.getItem('sango2-guest-profile')).soldiers.length);
const hire2 = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act]')].filter(b => /招募/.test(b.textContent) && !b.disabled).pop(); if (b) { b.click(); return b.textContent; } return ''; });
await wait(400);
if (hire2) ok(await page.evaluate(() => JSON.parse(localStorage.getItem('sango2-guest-profile')).soldiers.length) === before2 + 1, 'hire: ' + hire2);
else console.log('   (no recruit beat the team vs the camp)');
t = await ask(4, '技能點');
ok(/\+\d/.test(t), 'skill points: a plan per soldier');
await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act]')].filter(b => /加點/.test(b.textContent)).pop(); b && b.click(); }); await wait(400);
const sp = await page.evaluate(() => JSON.parse(localStorage.getItem('sango2-guest-profile')).soldiers.reduce((a, s) => a + s.sp, 0));
ok(sp === 0, 'spend-all uses every skill point (left ' + sp + ')');
t = await ask(5, '隊伍');
ok(/出戰/.test(t), 'team review');
// free text: a named skill
await page.evaluate(() => Sango.Advisor.askQ('鶴翼跟八卦有什麼不同？')); await wait(600);
t = await lastCard(); console.log('   free: ' + t.slice(0, 200));
ok(LLM || /鶴翼/.test(t) && /八卦/.test(t), 'without AI, a question naming stances gets their rules');
// a big late army: 20 officers, 9 fielded (cap from 27 cities) — the plan must still finish quickly
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); p.soldiers = Sango.rollRecruits(15, 20, {}).map((s, i) => Object.assign(s, { active: i < 9, lv: 12 }));
  p.world.owner = p.world.owner.map((o, i) => i < 27 && o !== 'player' && i !== p.world.at ? o : o); localStorage.setItem('sango2-guest-profile', JSON.stringify(p)); });
await page.reload(); await wait(1200); await page.click('#adv-fab'); await wait(300);
t = await ask(0, '排兵布陣（大軍）');
ok(/勝率/.test(t), 'plan with 20 officers');
t = await ask(3, '先打哪裡（大軍）');
ok(/\d+%/.test(t), 'where with 20 officers');
if (LLM) {
  const gpu = await page.evaluate(() => Sango.Advisor.webgpu());
  console.log('   webgpu: ' + JSON.stringify(gpu));
  if (gpu) {
    const t0 = Date.now();
    await page.evaluate(m => Sango.Advisor.loadModel(m).catch(e => console.log('load fail ' + e.message)), MODEL);
    console.log('   model state ' + await page.evaluate(() => Sango.Advisor.llm.state) + ' in ' + ((Date.now() - t0) / 1000).toFixed(0) + 's');
    await page.evaluate(() => Sango.Advisor.askQ('酒館裡哪個武將最值得招募？'));
    for (let k = 0; k < 1200; k++) { await wait(200); if (await page.evaluate(() => !document.querySelector('#adv-send').disabled)) break; }
    console.log('   AI: ' + (await lastCard()).slice(0, 500));
    await page.evaluate(() => Sango.Advisor.askQ('火計對藤甲兵有用嗎？'));
    for (let k = 0; k < 1200; k++) { await wait(200); if (await page.evaluate(() => !document.querySelector('#adv-send').disabled)) break; }
    console.log('   AI free: ' + (await lastCard()).slice(0, 400));
    if (shot) await page.screenshot({ path: shot + '_ai.png' });
  }
}
if (shot) await page.screenshot({ path: shot + '_end.png' });
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all ok'); process.exit(fails ? 1 : 0);
