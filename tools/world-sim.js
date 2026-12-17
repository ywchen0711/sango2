// 天下模式平衡模擬：電腦扮演玩家，每個月先花錢 (補兵、買裝備、升級、強化)，再選一件事做：
//   相鄰的敵城推演勝率 ≥ 門檻就攻打；不然去附近的討伐點練功；都不行就休整。
// 印出每座城被攻下時，出兵前推演的勝率、之前練了幾場功，用來調整數值 (目標：一般城約 65%，名將據點 35–45%)
// node tools/world-sim.js [玩家數] [月數] [難度]
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = {};
for (const f of ['i18n.js', 'config.js', 'items.js', 'soldiers.js', 'explore.js', 'sprites.js', 'fieldgen.js', 'battle.js', 'tactics.js', 'elites.js', 'skills.js', 'mechs.js', 'perks.js', 'world.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
}
const S = window.Sango, C = S.CAMPAIGN, W = S.World;
if (process.env.BAL) Object.assign(W.BAL, JSON.parse(process.env.BAL));   // 例：BAL='{"own":0.4}'
const P = Number(process.argv[2] || 3), MONTHS = Number(process.argv[3] || 70), diff = process.argv[4] || 'normal';
const D = S.DIFFICULTIES[diff], ODDS_N = 8, GO = 0.5;

const BUY_ORDER = ['spear', 'cavalry', 'archer', 'spear'];
const UP_ORDER = ['spear', 'war', 'archer', 'lead', 'cavalry', 'hp'];
const ilvlOf = st => Math.min(S.MAX_ILVL, st.scale + 1 + D.ilvl);

function newPlayer() {
  const each = C.CREATE.BASE + C.CREATE.POINTS / 4;
  return {
    general: { name: '玩家', hp: each, war: each, int: each, lead: each, beard: null },
    soldiers: ['spear', 'spear', 'archer', 'archer', 'cavalry'].map(c => Object.assign(S.makeSoldier({ cls: c, q: 'normal', ilvl: 1 }), { active: true })),
    levels: { spear: 0, archer: 0, cavalry: 0 }, items: [],
    equip: S.migrateEquip({}).equip, gold: C.START_GOLD, exp: 0, buyIdx: 0, upIdx: 0, shop: S.rollShop(1, 9), pity: 0,
    world: W.create(diff), hunts: 0, fights: 0, log: []
  };
}
function gain(p, item) {
  const key = S.equipTarget(p.equip, item), cur = p.equip[key];
  if (!cur || S.itemValue(item) > S.itemValue(cur)) { if (cur) p.gold += S.itemSellPrice(cur); p.equip[key] = item; }
  else p.gold += S.itemSellPrice(item);
}
const has = p => d => S.EQUIP_SLOT_KEYS.some(k => p.equip[k] && p.equip[k].id === (d.set || d.unique));
function cap(p) { C.MAX_UNITS = Math.min(9, 5 + Math.floor(W.owned(p.world) / 3)); }

function spend(p) {
  cap(p);
  while (p.soldiers.length < C.MAX_UNITS && p.gold >= C.PRICE[BUY_ORDER[p.buyIdx % BUY_ORDER.length]]) {
    const t = BUY_ORDER[p.buyIdx++ % BUY_ORDER.length];
    p.gold -= C.PRICE[t];
    p.soldiers.push(Object.assign(S.makeSoldier({ cls: S.BASE_CLASS[t], q: 'normal', ilvl: 1 }), { active: true }));
  }
  for (;;) {
    let best = -1, bestGain = 0;
    p.shop.forEach((it, i) => {
      const price = S.itemValue(it), cur = p.equip[S.equipTarget(p.equip, it)];
      const g = price - (cur ? S.itemValue(cur) : 0);
      if (price <= p.gold && g > bestGain) { best = i; bestGain = g; }
    });
    if (best < 0) break;
    const it = p.shop.splice(best, 1)[0];
    p.gold -= S.itemValue(it);
    gain(p, it);
  }
  // 剩下的錢拿去強化武器和鎧甲 (留 300 金)
  for (const k of ['weapon', 'armor', 'helm', 'shield']) {
    const it = p.equip[k];
    while (it && (it.plus || 0) < S.MAX_PLUS && p.gold - S.enhanceCost(it) > 300) { p.gold -= S.enhanceCost(it); S.enhance(it); p.spentEnh = (p.spentEnh || 0) + 1; }
  }
  for (let guard = 0; guard < 500; guard++) {
    const k = UP_ORDER[p.upIdx % UP_ORDER.length];
    const isLv = p.levels[k] != null;
    const group = isLv ? p.soldiers.filter(s => S.CLASSES[s.cls].type === k && s.lv < S.LEVEL.MAX) : [];
    const maxed = isLv ? !group.length : p.general[k] >= C.STAT_MAX;
    const cost = isLv ? group.reduce((sum, s) => sum + S.soldierLevelCost(s.lv), 0) : S.statCost(p.general[k]);
    if (!maxed && p.exp < cost) break;
    p.upIdx++;
    if (maxed) continue;
    p.exp -= cost;
    if (isLv) group.forEach(s => { s.lv++; const sk = s.skills[s.lv % 4]; if (sk.lv < S.SKILL_MAX) sk.lv++; else s.sp++; });
    else p.general[k] = Math.min(C.STAT_MAX, p.general[k] + C.STAT_STEP);
  }
}

function battle(p, st) {
  const foe = st.node != null && !process.env.PLAIN ? W.army(st, S.stageLevels(st, diff), ilvlOf(st)) : Object.assign({}, st.general, { units: st.units.slice() });
  const b = new S.Battle([S.playerArmy(p), foe],
    { levels: [S.playerLevels(p), S.stageLevels(st, diff)], control: [false, false], autoTactics: [true, false], eliteChance: D.elite, ilvl: ilvlOf(st), siege: st.siege, field: st.field });
  let guard = 0; while (b.state === 'fighting' && guard++ < 60000) b.step(S.SIM_DT);
  return b;
}
function odds(p, st) { let w = 0; for (let i = 0; i < ODDS_N; i++) if (battle(p, st).winner === 0) w++; return w / ODDS_N; }

function fight(p, st) {
  const b = battle(p, st), win = b.winner === 0, w = p.world;
  p.fights++;
  if (win) {
    p.gold += Math.round(st.gold * D.reward); p.exp += Math.round(st.exp * D.reward);
    const loot = [S.rollLoot(ilvlOf(st))].concat(b.lootFound);
    if (st.node != null && !/保衛戰$/.test(st.title)) (st.drops || []).forEach(dr => loot.push(S.makeItem(Object.assign({ ilvl: ilvlOf(st) }, dr))));
    W.defeated(w, st.boss || st.general.name, has(p)).forEach(dr => { loot.push(S.makeItem(Object.assign({ ilvl: ilvlOf(st) }, dr))); p.sigs = (p.sigs || 0) + 1; });
    const lucky = loot.some(it => it.q === 'set' || it.q === 'unique');
    p.pity = lucky ? 0 : p.pity + 1;
    if (!lucky && p.pity >= 7) { loot.push(S.makeItem({ ilvl: ilvlOf(st), quality: S.random() < 0.5 ? 'set' : 'unique' })); p.pity = 0; }
    loot.forEach(it => gain(p, it));
  } else p.exp += Math.round(st.exp * C.LOSS_EXP_RATE * D.reward);
  p.shop = S.rollShop(Math.min(S.MAX_ILVL, ilvlOf(st) + 1), 9);
  return win;
}

// 往最近的敵城走一步 (沿著自己的城)
function stepToward(w) {
  const prev = {}, q = [w.at]; prev[w.at] = -1;
  while (q.length) {
    const i = q.shift();
    for (const j of W.ADJ[i]) {
      if (prev[j] != null) continue; prev[j] = i;
      if (w.owner[j] !== 'player') { let k = i; while (prev[k] !== w.at && prev[k] !== -1) k = prev[k]; return k === w.at ? null : k; }
      q.push(j);
    }
  }
  return null;
}

function month(p) {
  const w = p.world;
  spend(p);
  let did = 'rest';
  if (w.threat && w.threat.node === w.at) {
    const st = W.stage(w, w.at, w.threat.f, true);
    if (fight(p, st)) w.threat = null;
    did = 'defend';
  } else {
    const cands = W.ADJ[w.at].filter(j => w.owner[j] !== 'player').map(j => { const st = W.stage(w, j); return { j, st, o: odds(p, st) }; }).sort((a, b) => b.o - a.o);
    cands.forEach(x => { p.first = p.first || {}; if (p.first[x.j] == null) p.first[x.j] = { o: x.o, h: p.hunts }; });
    const c = cands[0];
    if (c && c.o >= GO) {
      const named = c.st.named;
      const rec = { m: w.turn, name: W.NODES[c.j][1], tier: W.NODES[c.j][4], named, gen: c.st.general.name, o: c.o, o0: p.first[c.j].o, trained: p.hunts - p.first[c.j].h };
      if (fight(p, c.st)) {
        const o = W.defender(w, c.j);
        W.capture(w, c.j); rec.won = true;
      }
      p.log.push(rec); did = 'attack';
    } else {
      const camps = W.CAMPS.map((x, k) => k).filter(k => W.campOpen(w, k) && W.campNear(w, k)).map(k => ({ k, st: W.campStage(w, k) }));
      let hunted = false;
      for (const cp of camps) {
        if (odds(p, cp.st) >= 0.5) { if (fight(p, cp.st)) W.campCleared(w, cp.k); p.hunts++; hunted = true; break; }
      }
      if (hunted) did = 'hunt';
      else if (!c) { const nx = stepToward(w); if (nx != null) { w.at = w.from = nx; did = 'march'; } }
      else if (c) { p.waits = (p.waits || 0) + 1; }
    }
  }
  const r = W.tick(w);
  p.gold = Math.max(0, p.gold + r.gold);
  if (r.lost != null && w.at === r.lost) { const back = W.ADJ[r.lost].filter(j => w.owner[j] === 'player')[0]; if (back != null) w.at = w.from = back; }
  return did;
}

const all = [];
for (let pi = 0; pi < P; pi++) {
  const p = newPlayer(), acts = {};
  for (let m = 0; m < MONTHS && W.owned(p.world) < W.NODES.length; m++) { const a = month(p); acts[a] = (acts[a] || 0) + 1; }
  const a = S.playerArmy(p);
  console.log(`玩家${pi + 1}：${p.world.turn} 個月 領地 ${W.owned(p.world)}/46 ` + JSON.stringify(acts) +
    ` | 兵${p.soldiers.length} Lv${(p.soldiers.reduce((s, x) => s + x.lv, 0) / p.soldiers.length).toFixed(1)} 體${a.hp} 武${a.war} 智${a.int} 統${a.lead} 剩金${p.gold} 招牌${p.sigs || 0} 強化次數${p.spentEnh || 0}`);
  all.push(...p.log);
  // 依等級分組：初次接觸的勝率
  console.log('  ' + [1, 2, 3, 4, 5].map(t => { const L = p.log.filter(r => r.tier === t && r.won); return L.length ? `★${t} 初見${Math.round(L.reduce((s, r) => s + r.o0, 0) / L.length * 100)}% 練${(L.reduce((s, r) => s + r.trained, 0) / L.length).toFixed(1)}` : ''; }).filter(Boolean).join('，'));
}
const tag = r => r.named ? '名將' : '一般';
for (const t of ['一般', '名將']) {
  const L = all.filter(r => tag(r) === t);
  if (!L.length) continue;
  const win = L.filter(r => r.won).length;
  console.log(`${t}城：出兵 ${L.length} 次，實際勝 ${(win / L.length * 100).toFixed(0)}%，初次接觸時推演平均 ${(L.reduce((s, r) => s + r.o0, 0) / L.length * 100).toFixed(0)}%，出兵前推演平均 ${(L.reduce((s, r) => s + r.o, 0) / L.length * 100).toFixed(0)}%，接觸後平均練功 ${(L.reduce((s, r) => s + r.trained, 0) / L.length).toFixed(1)} 場`);
}
console.log('名將據點：' + all.filter(r => r.named).map(r => `${r.name}(${r.gen}) 第${r.m}月 初見${Math.round(r.o0 * 100)}% 推演${Math.round(r.o * 100)}% 練功${r.trained}${r.won ? '' : ' ✗'}`).join('；'));
