// 探索地圖機關的測試：寶庫拉桿、火藥桶、傳送陣、瞭望台。node tools/mechs-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = {};
for (const f of ['i18n.js', 'config.js', 'items.js', 'soldiers.js', 'explore.js', 'sprites.js', 'battle.js', 'tactics.js', 'elites.js', 'skills.js', 'mechs.js'])
  vm.runInThisContext(fs.readFileSync(path.join(path.join(__dirname, '..', 'js'), f), 'utf8'), { filename: f });
const S = window.Sango, C = S.CAMPAIGN;
const src = fs.readFileSync(path.join(__dirname, 'explore-sim.js'), 'utf8');
eval(src.slice(src.indexOf('function playerAt'), src.indexOf('function bot')));
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
for (const th of Object.keys(S.EXPLORE_THEMES)) {
  const ex = S.makeExplore(3, null, null, null, { theme: th });
  const m = ex.areas[0].mechs, cnt = {}; m.forEach(x => cnt[x.type] = (cnt[x.type] || 0) + 1);
  console.log(th.padEnd(9), JSON.stringify(cnt));
}
const st = S.STAGES[3], p = playerAt(6);
const ex = S.makeExplore(3, null, null, null, { theme: 'fortress' });
const b = new S.Battle([S.playerArmy(p), Object.assign({}, st.general, { units: st.units.slice() })], { explore: ex, control: [true, false], autoTactics: [true, false], levels: [S.playerLevels(p), S.stageLevels(st)] });
const gate = b.mechs.find(m => m.type === 'gate'), lever = b.mechs.find(m => m.type === 'lever' && m.vault === gate.vault);
const vc = b.chests.filter(c => Math.max(Math.abs(c.x - gate.x), Math.abs(c.y - gate.y)) <= 5 && c.loot);
const g = b.generals[0];
let f = b.distanceField(g.x, g.y);
ok(gate && lever && vc.length >= 2 && vc.every(c => f[b.idx(c.x, c.y)] < 0), 'vault chests are sealed before the lever (' + vc.length + ')');
// put the general next to the lever and step on it
b.occ[b.idx(g.x, g.y)] = null; const lx = lever.x, ly = lever.y;
g.x = g.fromX = lx - 1; g.y = g.fromY = ly; if (b.isWall(g.x, g.y) || b.occ[b.idx(g.x, g.y)]) { g.x = g.fromX = lx; g.y = g.fromY = ly - 1; }
b.occ[b.idx(g.x, g.y)] = g;
b.moveTo(g, lx, ly); for (let i = 0; i < 60; i++) b.step(S.SIM_DT);
f = b.distanceField(g.x, g.y);
ok(lever.used && gate.open && !b.isWall(gate.x, gate.y) && vc.every(c => f[b.idx(c.x, c.y)] >= 0), 'pulling the lever opens the vault');
// barrel: put an enemy next to it, ignite from nearby
const bar = b.mechs.find(m => m.type === 'barrel');
const e = b.units.find(u => u.side === 1 && !u.isGeneral && !u.dead && !u.brute);
b.occ[b.idx(e.x, e.y)] = null;
const spot = [[1,0],[-1,0],[0,1],[0,-1],[1,1]].map(d => [bar.x + d[0], bar.y + d[1]]).find(([x, y]) => !b.isWall(x, y) && !b.occ[b.idx(x, y)]);
e.x = e.fromX = spot[0]; e.y = e.fromY = spot[1]; b.occ[b.idx(e.x, e.y)] = e; e.area = 0;
b.reveal(bar.x, bar.y, 3); const far = b.lightBarrel(0, bar);
b.occ[b.idx(g.x, g.y)] = null; g.x = g.fromX = bar.x + 4; g.y = g.fromY = bar.y; while (b.isWall(g.x, g.y) || b.occ[b.idx(g.x, g.y)]) g.y++; b.occ[b.idx(g.x, g.y)] = g;
b.addBuff(e, { kind: 'stun', t: 5 }); const lit = b.lightBarrel(0, bar), hp0 = e.hp;
let minHp = e.hp; for (let i = 0; i < 200; i++) { b.step(S.SIM_DT); minHp = Math.min(minHp, e.hp); }
ok(!far && lit && bar.gone && (e.dead || minHp <= hp0 - e.maxHp * 0.4) && !b.isWall(bar.x, bar.y), 'barrel: too far refused, lit nearby, explodes and hurts the enemy (' + hp0 + '→' + minHp + ')');
// teleport
const pad = b.mechs.find(m => m.type === 'tele');
b.occ[b.idx(g.x, g.y)] = null; g.x = g.fromX = pad.x - 1; g.y = g.fromY = pad.y; if (b.isWall(g.x, g.y) || b.occ[b.idx(g.x, g.y)]) { g.x = pad.x + 1; g.fromX = g.x; } b.occ[b.idx(g.x, g.y)] = g;
b.travelReady = 0; b.state = 'fighting';
b.occ[b.idx(g.x, g.y)] = null; g.x = g.fromX = pad.x; g.y = g.fromY = pad.y; b.occ[b.idx(g.x, g.y)] = g; b.stepMech(g, { kind: 'walk' });
ok(Math.max(Math.abs(g.x - pad.to.x), Math.abs(g.y - pad.to.y)) <= 3, 'teleport circle moves the general to its pair');
const tw = b.mechs.find(m => m.type === 'tower');
const seen0 = b.seen.reduce((a, v) => a + v, 0);
b.occ[b.idx(g.x, g.y)] = null; g.x = g.fromX = tw.x; g.y = g.fromY = tw.y - 1; if (b.isWall(g.x, g.y)) g.y = g.fromY = tw.y + 1; b.occ[b.idx(g.x, g.y)] = g;
b.moveTo(g, tw.x, tw.y); for (let i = 0; i < 60; i++) b.step(S.SIM_DT);
ok(tw.used && b.seen.reduce((a, v) => a + v, 0) > seen0 + 500, 'watchtower reveals the fog');
