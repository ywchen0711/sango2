// node tools/worldtest.mjs [shot-prefix] — 霸王之路2 in headless Chrome: create a general, the map, attack, capture, march, threats
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('C:/WulinBricks/package.json');
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shot = process.argv[2];
const browser = await puppeteer.launch({ protocolTimeout: 900000, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const page = await browser.newPage(); await page.setViewport({ width: 1400, height: 1000 });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && !/404|hub\.js/.test(m.text()) && errs.push(m.text()));
await page.setRequestInterception(true);
page.on('request', req => { const u = new URL(req.url()); if (u.hostname !== 'local.test') return req.respond({ status: 404, body: '' });
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return req.respond({ status: 404, body: '' });
  req.respond({ status: 200, body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }[path.extname(f)] }); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
await page.goto('http://local.test/index.html'); await wait(800);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('sango2.mapZoom', '1'); }); await page.reload(); await wait(1000);
// a random start puts the player in one ordinary city, and 涿郡 goes to an AI faction
const rs = await page.evaluate(() => { const W = Sango.World, out = []; for (let k = 0; k < 30; k++) { const w = W.create('normal', { start: 'random' }); const mine = w.owner.map((o, i) => o === 'player' ? i : -1).filter(i => i >= 0);
  out.push(mine.length === 1 && mine[0] === w.at && W.NODES[w.at][6] !== 'k' && W.NODES[w.at][6] !== 'p' && w.owner.every(o => W.FACTIONS[o]) && !w.traits[w.at] && W.ADJ[w.at].every(j => !w.traits[j] || w.traits[j] === 'weak')); } return out; });
ok(rs.every(Boolean), 'random starts: one ordinary player city, every owner valid, neighbours never strong');
await page.type('#cr-name', '劉備'); await page.click('#cr-random'); await page.select('#cr-start', 'zhuo'); await page.click('#cr-ok'); await wait(800);
const m0 = await page.evaluate(() => ({ map: !!document.querySelector('#wmap'), side: document.querySelector('#wside')?.textContent.slice(0, 80) }));
ok(m0.map, 'after creating the general the world map shows — ' + m0.side);
if (shot) await page.screenshot({ path: shot + '_map.png', fullPage: false });
const W = () => page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); return p.world; });
// a camp next to 涿郡: odds are estimated, a hunt does not capture anything and the camp rests a few months
const campXY = () => page.evaluate(() => { const W = Sango.World, c = W.CAMPS[0], cv = document.querySelector('#wmap'), r = cv.getBoundingClientRect(); return [r.left + (c[2] - 97) * 34 * r.width / 1000, r.top + ((43 - c[3]) * 33 - 2) * r.height / 800]; });
let cp = await campXY();
await page.mouse.click(cp[0], cp[1]); await wait(300);
let cs = await page.evaluate(() => document.querySelector('#wside').textContent);
ok(/黑山賊寨/.test(cs) && /討伐/.test(cs), 'clicking 黑山賊寨 shows the camp with a hunt button');
await wait(2500);
cs = await page.evaluate(() => document.querySelector('#odds')?.textContent || '');
ok(/勝率約 \d+%/.test(cs), 'the odds are estimated: ' + cs.slice(0, 40));
await page.evaluate(() => document.querySelector('[data-act="hunt"]').click()); await wait(800);
await page.evaluate(() => Sango.game.onOver(0)); await wait(500);
const hr = await page.evaluate(() => document.querySelector('#result').textContent.replace(/\s+/g, ' '));
ok(/討伐了黑山賊寨/.test(hr), 'a won hunt: ' + hr.slice(0, 100));
const wc = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); return { c: p.world.camps[0], owned: Sango.World.owned(p.world), turn: p.world.turn }; });
ok(wc.owned === 1 && wc.c.until <= wc.turn && wc.c.heat > 0, 'no city taken, the camp can be hunted again right away (heat ' + wc.c.heat + ')');
await page.click('#btn-camp'); await wait(500);
// signature gear: a wandering 馬超 in 黑山賊寨 drops 西涼虎頭槍 the first time; the panel lists his gear
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); const c = p.world.camps[0]; c.boss = '馬超'; c.bossUntil = p.world.turn + 5; c.until = 0; localStorage.setItem('sango2-guest-profile', JSON.stringify(p)); });
await page.reload(); await wait(1200);
cp = await campXY(); await page.mouse.click(cp[0], cp[1]); await wait(300);
cs = await page.evaluate(() => document.querySelector('#wside').textContent);
ok(/敗走的名將 馬超/.test(cs) && /西涼虎頭槍/.test(cs), 'the camp shows 馬超 and his signature gear: ' + cs.slice(0, 200));
await page.evaluate(() => document.querySelector('[data-act="hunt"]').click()); await wait(800);
await page.evaluate(() => Sango.game.onOver(0)); await wait(500);
const sr = await page.evaluate(() => document.querySelector('#result').textContent.replace(/\s+/g, ' '));
ok(/招牌裝備/.test(sr) && /西涼虎頭槍/.test(sr), 'beating 馬超 drops 西涼虎頭槍: ' + sr.slice(0, 140));
await page.click('#btn-camp'); await wait(500);
// click 南皮 on the map: the side panel shows it with an attack button
const pt = await page.evaluate(() => { const n = Sango.World.node(Sango.World.BYID.nanpi), c = document.querySelector('#wmap'), r = c.getBoundingClientRect(); return [r.left + n.x * r.width / 1000, r.top + (n.y - 2) * r.height / 800]; });
await page.mouse.click(pt[0], pt[1]); await wait(300);
const side = await page.evaluate(() => document.querySelector('#wside').textContent);
ok(/南皮/.test(side) && /出兵攻打/.test(side), 'clicking 南皮 shows its garrison and an attack button');
await page.evaluate(() => document.querySelector('[data-act="attack"]').click()); await wait(1200);
const inBattle = await page.evaluate(() => !document.querySelector('#field').hidden);
ok(inBattle, 'the battle field opens');
if (shot) await page.screenshot({ path: shot + '_battle.png' });
// the big pause button on the field pauses and resumes
const pz = await page.evaluate(async () => { const b = document.querySelector('#btn-pause'); const vis = !b.hidden; b.click(); await new Promise(r => setTimeout(r, 200)); const t0 = Sango.currentBattle.time; await new Promise(r => setTimeout(r, 400)); const t1 = Sango.currentBattle.time; const label = document.querySelector('#btn-start').textContent; b.click(); return { vis, frozen: t0 === t1, label }; });
ok(pz.vis && pz.frozen && /繼續/.test(pz.label), 'the pause button freezes the battle: ' + JSON.stringify(pz));
if (shot) await page.screenshot({ path: shot + '_pause.png' });
const outerInfo = await page.evaluate(() => ({ explore: !!Sango.currentBattle.explore, title: document.querySelector('#battle-title, .caption') ? 1 : 0 }));
ok(outerInfo.explore, 'attacking starts with the outer barbican on the explore map');
// auto explore: the selector shows on explore maps; with 探索優先 the general walks off by itself without touching the boss
const ae = await page.evaluate(async () => {
  const lbl = document.querySelector('#lbl-autoexp'), sel = document.querySelector('#sel-autoexp'), b = Sango.currentBattle, g = b.generals[0];
  sel.value = 'clear'; sel.dispatchEvent(new Event('change'));
  const x0 = g.x, y0 = g.y;
  for (let i = 0; i < 1500 && b.state === 'fighting'; i++) b.step(Sango.SIM_DT);
  return { shown: !lbl.hidden, mode: b.autoExploreMode[0], moved: Math.abs(g.x - x0) + Math.abs(g.y - y0), boss: !!b.bossAwake, set: Sango.game.getSettings().autoExplore };
});
ok(ae.shown && ae.mode === 'clear' && ae.moved > 5 && !ae.boss && ae.set === 'clear', 'auto explore moves the general and leaves the boss for last: ' + JSON.stringify(ae));
await page.evaluate(() => { const s = document.querySelector('#sel-autoexp'); s.value = 'off'; s.dispatchEvent(new Event('change')); });
await page.evaluate(() => Sango.game.onOver(0)); await wait(600);
const res0 = await page.evaluate(() => document.querySelector('#result').textContent.replace(/\s+/g, ' '));
const w0 = await W();
ok(/攻破了南皮的外圍甕城/.test(res0) && w0.owner[Sango_id('nanpi')] !== 'player' && w0.turn === 2, 'winning outside breaks the barbican without taking the city or a month: ' + res0.slice(0, 120));
await page.click('#btn-inner'); await wait(1200);
const innerInfo = await page.evaluate(() => { const b = Sango.currentBattle; return { explore: !!b.explore, gates: b.gates, towers: b.towers }; });
ok(!innerInfo.explore && innerInfo.gates >= 2, 'the inner siege has a castle gate: ' + JSON.stringify(innerInfo));
await page.evaluate(() => Sango.game.onOver(0)); await wait(600);
const res = await page.evaluate(() => document.querySelector('#result').textContent.replace(/\s+/g, ' '));
ok(/攻下南皮/.test(res), 'a win captures 南皮: ' + res.slice(0, 160));
let w = await W();
ok(w.owner[Sango_id('nanpi')] === 'player' && w.turn === 3, `南皮 is ours, a month passed (turn ${w.turn})`);
function Sango_id(k) { return ['xiangping','beiping','zhuo','nanpi'].indexOf(k); }
await page.click('#btn-camp'); await wait(600);
// march back to 涿郡
await page.evaluate(() => { const i = Sango.World.BYID.zhuo; const n = Sango.World.node(i); }); 
const pt2 = await page.evaluate(() => { const n = Sango.World.node(Sango.World.BYID.zhuo), c = document.querySelector('#wmap'), r = c.getBoundingClientRect(); return [r.left + n.x * r.width / 1000, r.top + (n.y - 2) * r.height / 800]; });
await page.mouse.click(pt2[0], pt2[1]); await wait(200);
await page.evaluate(() => document.querySelector('[data-act="march"]').click()); await wait(1200);
w = await W(); ok(w.at === 2 && w.turn === 4, 'marching to 涿郡 moves the army and takes a month');
// best gear: put a strong ring and a strong armor in the bag, press the button, they get equipped
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); p.items.push({ q: 'unique', id: 'xuanwu' }, { q: 'unique', id: 'yuanyang' }); localStorage.setItem('sango2-guest-profile', JSON.stringify(p)); });
await page.reload(); await wait(1200);
await page.evaluate(() => document.querySelector('[data-tab="general"]').click()); await wait(300);
await page.evaluate(() => document.querySelector('[data-bestgear]').click()); await wait(300);
const bg = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); return { armor: p.equip.armor && p.equip.armor.id, rings: [p.equip.ring1, p.equip.ring2].map(r => r && r.id), msg: [...document.querySelectorAll('.msg')].map(e => e.textContent).join('|') }; });
ok(bg.armor === 'xuanwu' && bg.rings.indexOf('yuanyang') >= 0, 'best gear equips 玄武甲 and 鴛鴦戒: ' + JSON.stringify(bg));
// sell all rare (yellow) items in one click
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); for (let i = 0; i < 3; i++) p.items.push(Sango.makeItem({ ilvl: 5, quality: 'rare' })); p.items.push(Sango.makeItem({ ilvl: 5, quality: 'magic' })); localStorage.setItem('sango2-guest-profile', JSON.stringify(p)); });
await page.reload(); await wait(1200);
page.once('dialog', d => d.accept());
const sr0 = await page.evaluate(() => { document.querySelector('[data-tab="general"]').click(); const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); return { rare: p.items.filter(it => it.q === 'rare').length, gold: p.gold }; });
await wait(300);
await page.evaluate(() => document.querySelector('[data-sellall="rare"]').click()); await wait(400);
const sr1 = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); return { rare: p.items.filter(it => it.q === 'rare').length, magic: p.items.filter(it => it.q === 'magic').length, gold: p.gold }; });
ok(sr0.rare >= 3 && sr1.rare === 0 && sr1.magic >= 1 && sr1.gold > sr0.gold, 'sell all rare sells only the yellow items: ' + JSON.stringify([sr0, sr1]));
// the detail window lists the general and every soldier with skills and gear
await page.evaluate(() => document.querySelector('[data-detail]').click()); await wait(300);
const dt = await page.evaluate(() => { const d = document.querySelector('#detail'); return d ? { cards: d.querySelectorAll('.dcard').length, text: d.textContent.slice(0, 160) } : null; });
const nsol = await page.evaluate(() => JSON.parse(localStorage.getItem('sango2-guest-profile')).soldiers.length);
ok(dt && dt.cards === nsol + 1 && /玄武甲/.test(await page.evaluate(() => document.querySelector('#detail').textContent)), 'the detail window shows the general and ' + nsol + ' soldiers: ' + (dt && dt.text));
if (shot) await page.screenshot({ path: shot + '_detail.png' });
await page.evaluate(() => document.querySelector('[data-closedetail]').click()); await wait(200);
ok(!(await page.evaluate(() => document.querySelector('#detail'))), 'the detail window closes');
// money sinks: enhance the weapon, reroll an affix, build walls in 涿郡
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('sango2-guest-profile')); p.gold = 99999; p.equip.weapon = { q: 'rare', base: 'sword', ilvl: 5, affixes: [{ k: 'war', g: 'prefix', t: 0, v: 2 }], rname: '血月' }; localStorage.setItem('sango2-guest-profile', JSON.stringify(p)); });
await page.reload(); await wait(1200);
await page.evaluate(() => document.querySelector('[data-tab="general"]').click()); await wait(300);
const war0 = await page.evaluate(() => Sango.itemInfo(JSON.parse(localStorage.getItem('sango2-guest-profile')).equip.weapon).stats.war);
await page.evaluate(() => document.querySelector('[data-enh="weapon"]').click()); await wait(300);
const en = await page.evaluate(() => ({ msg: document.querySelector('.msg')?.textContent, it: JSON.parse(localStorage.getItem('sango2-guest-profile')).equip.weapon, war: Sango.itemInfo(JSON.parse(localStorage.getItem('sango2-guest-profile')).equip.weapon).stats.war, gold: JSON.parse(localStorage.getItem('sango2-guest-profile')).gold }));
ok(en.it.plus === 1 && en.gold < 99999 && en.war > war0, 'enhancing to +1 always works and raises war: ' + en.msg);
await page.evaluate(() => document.querySelector('[data-wash="weapon:0"]').click()); await wait(300);
const rr = await page.evaluate(() => [...document.querySelectorAll('.msg')].map(e => e.textContent).join(' | '));
ok(/洗煉：\d+ → \d+/.test(rr), 'rerolling an affix: ' + rr);
await page.evaluate(() => document.querySelector('[data-tab="go"]').click()); await wait(500);
await page.evaluate(() => document.querySelector('[data-fort]').click()); await wait(300);
const ft = await page.evaluate(() => ({ f: JSON.parse(localStorage.getItem('sango2-guest-profile')).world.forts, side: document.querySelector('#wside').textContent }));
ok(Object.values(ft.f || {})[0] === 1 && /城防 1 級/.test(ft.side), 'walls built: ' + JSON.stringify(ft.f));
// conquer a run of cities quickly through the API to check growth, threats, and the end
const g = await page.evaluate(async () => {
  const out = []; const P = () => JSON.parse(localStorage.getItem('sango2-guest-profile'));
  for (let k = 0; k < 60; k++) {
    const w = P().world; if (Sango.World.owned(w) >= Sango.World.NODES.length) break;
    if (w.threat && w.threat.node === w.at) { document.querySelector('[data-act="defend"]').click(); await new Promise(r => setTimeout(r, 50)); Sango.game.onOver(0); await new Promise(r => setTimeout(r, 50)); document.querySelector('#btn-camp').click(); out.push('defend'); continue; }
    const tgt = Sango.World.ADJ[w.at].find(j => w.owner[j] !== 'player');
    if (tgt == null) { // walk toward the nearest enemy city through our own
      const own = Sango.World.ADJ[w.at].filter(j => w.owner[j] === 'player'); const j = own[(Math.random() * own.length) | 0];
      document.querySelector('#wmap'); const btn = () => document.querySelector('[data-act="march"]');
      // select via the side panel: fake a click by setting sel through a synthetic click on the canvas
      const n = Sango.World.node(j), c = document.querySelector('#wmap'), r = c.getBoundingClientRect();
      c.dispatchEvent(new MouseEvent('click', { clientX: r.left + n.x * r.width / 1000, clientY: r.top + (n.y - 2) * r.height / 800, bubbles: true }));
      btn() && btn().click(); await new Promise(r => setTimeout(r, 750)); continue;
    }
    const n = Sango.World.node(tgt), c = document.querySelector('#wmap'), r = c.getBoundingClientRect();
    c.dispatchEvent(new MouseEvent('click', { clientX: r.left + n.x * r.width / 1000, clientY: r.top + (n.y - 2) * r.height / 800, bubbles: true }));
    const b = document.querySelector('[data-act="attack"]'); if (!b) { out.push('nobtn ' + n.name); break; }
    b.click(); await new Promise(r => setTimeout(r, 60)); Sango.game.onOver(0); await new Promise(r => setTimeout(r, 60));
    const inner = document.querySelector('#btn-inner');   // 攻破外圍甕城 → 乘勝進攻內城
    if (inner) { inner.click(); await new Promise(r => setTimeout(r, 60)); Sango.game.onOver(0); await new Promise(r => setTimeout(r, 60)); }
    document.querySelector('#btn-camp').click(); await new Promise(r => setTimeout(r, 60));
  }
  const p = P(); return { owned: Sango.World.owned(p.world), turn: p.world.turn, cap: Sango.CAMPAIGN.MAX_UNITS, soldiers: p.soldiers.length, gold: p.gold, out, log: p.world.log.slice(-6).map(l => l.text), threats: p.world.log.filter(l => /進攻/.test(l.text)).length };
});
console.log('     ', JSON.stringify(g).slice(0, 600));
ok(g.owned > 15, 'conquering on: ' + g.owned + ' cities after ' + g.turn + ' months; unit cap ' + g.cap + ', soldiers ' + g.soldiers);
if (shot) { await page.evaluate(() => window.scrollTo(0, 0)); await wait(300); await page.screenshot({ path: shot + '_late.png' }); }
// exploration sites: every reachable site can be explored once (treasure, gold, exp, stat, recruit, or an ambush battle), then rests
await page.evaluate(() => document.querySelector('[data-tab="go"]').click()); await wait(400);
const ex = await page.evaluate(async () => {
  const W = Sango.World, out = [];
  for (let k = 0; k < W.SITES.length; k++) {
    const P = () => JSON.parse(localStorage.getItem('sango2-guest-profile')), w = P().world;
    if (!W.siteNear(w, k) || !W.siteOpen(w, k)) continue;
    const c = document.querySelector('#wmap'), r = c.getBoundingClientRect(), s = W.SITES[k];
    c.dispatchEvent(new MouseEvent('click', { clientX: r.left + (s[2] - 97) * 34 * r.width / 1000, clientY: r.top + (43 - s[3]) * 33 * r.height / 800, bubbles: true }));
    const b = document.querySelector('[data-act="explore"]'); if (!b) { out.push('nobtn ' + s[1]); continue; }
    const before = P(); b.click(); await new Promise(r => setTimeout(r, 120));
    let kind = 'peace';
    if (document.querySelector('#detail')) document.querySelector('[data-closedetail]').click();
    else { kind = 'ambush'; Sango.game.onOver(0); await new Promise(r => setTimeout(r, 80)); document.querySelector('#btn-camp').click(); await new Promise(r => setTimeout(r, 80)); }
    const after = P();
    out.push({ site: s[1], kind, theme: kind === 'ambush' ? Sango.currentBattle.areas[0].name : '', rested: after.world.sites[k].visits === before.world.sites[k].visits + 1 && after.world.sites[k].until <= after.world.turn, month: after.world.turn > before.world.turn,
      gain: after.items.length > before.items.length || after.gold > before.gold || after.exp > before.exp || after.soldiers.length > before.soldiers.length ||
            Object.keys(after.general).some(q => after.general[q] !== before.general[q]) || /什麼也沒找到/.test(document.body.textContent) });
    if (out.length >= 6) break;
  }
  return out;
});
console.log('     ', JSON.stringify(ex).slice(0, 700));
ok(ex.length > 0 && ex.every(e => typeof e === 'object' && e.kind === 'ambush' && e.rested && e.month && e.gain), 'exploring a site opens its themed explore map; winning gives treasure, passes a month and it can be explored again: ' + ex.length + ' sites');
ok(!errs.length, 'no page errors ' + JSON.stringify(errs));
console.log(fails ? fails + ' failed' : 'all passed');
await browser.close(); process.exit(fails ? 1 : 0);
