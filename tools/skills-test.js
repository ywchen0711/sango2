// 新特技 / 法術 / 被動 / 詞綴的測試。node tools/skills-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = {};
for (const f of ['i18n.js', 'config.js', 'items.js', 'soldiers.js', 'explore.js', 'sprites.js', 'battle.js', 'tactics.js', 'elites.js', 'skills.js', 'mechs.js', 'perks.js', 'i18n-en.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const S = window.Sango;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
// 資料完整
const pools = new Set(); S.CLASS_KEYS.forEach(c => S.CLASSES[c].pool.forEach(id => pools.add(id)));
ok([...pools].every(id => S.SKILLS[id] || S.PASSIVES[id]), 'every pool skill exists');
ok(S.PHYSICAL_SKILLS.concat(S.MAGIC_SKILLS).every(id => pools.has(id)), 'every active skill is learnable by some class');
ok(Object.keys(S.PASSIVES).every(id => pools.has(id) && S.PASSIVE_FX[id]), 'every passive is learnable and has an effect');
const names = {}; let dupName = null; S.PHYSICAL_SKILLS.concat(S.MAGIC_SKILLS, Object.keys(S.PASSIVES)).forEach(id => { const n = S.skillName(id); if (names[n]) dupName = n; names[n] = 1; });
ok(!dupName, 'skill names unique ' + (dupName || ''));
const missing = []; S.PHYSICAL_SKILLS.concat(S.MAGIC_SKILLS).forEach(id => { const k = S.SKILLS[id]; [k.name, k.desc].forEach(t => { if (!S.EN[t]) missing.push(t); }); });
Object.values(S.SOLDIER_AFFIXES).forEach(g => Object.values(g).forEach(a => { [a.label].concat(a.tiers.map(t => t[0])).forEach(t => { if (t !== 'MP' && !S.EN[t]) missing.push(t); }); }));
ok(!missing.length, 'english strings ' + missing.slice(0, 8).join(','));
// 詞綴：所有種類都會出現，能力都算得出來
const seen = {}; const sols = []; for (let i = 0; i < 1500; i++) sols.push(S.makeSoldier({ q: 'rare', ilvl: 20 }));
sols.forEach(s => s.affixes.forEach(a => seen[a.g + '.' + a.k] = 1));
const all = []; Object.keys(S.SOLDIER_AFFIXES).forEach(g => Object.keys(S.SOLDIER_AFFIXES[g]).forEach(k => all.push(g + '.' + k)));
ok(all.every(k => seen[k]), 'all ' + all.length + ' affixes roll: missing ' + all.filter(k => !seen[k]).join(','));
ok(sols.every(s => { const st = S.soldierStats(s); return ['hp', 'mp', 'atk', 'def', 'int', 'spr'].every(k => Number.isFinite(st[k]) && st[k] > 0) && Number.isFinite(st.moveMul); }), 'stats finite');
const mkAff = (g, k, v) => { const s = S.makeSoldier({ cls: 'spear', q: 'normal', ilvl: 1 }); s.perks = []; s.skills = [{ id: 'charge', lv: 1 }]; s.affixes = g ? [{ g, k, t: 0, v }] : []; return S.soldierStats(s); };
const b0 = mkAff();
ok(mkAff('prefix', 'allPct', 10).atk > b0.atk && mkAff('prefix', 'allPct', 10).spr > b0.spr, 'allPct raises all');
ok(mkAff('prefix', 'mpPct', 30).mp > b0.mp && mkAff('suffix', 'mp', 20).mp === b0.mp + 20, 'mp affixes');
ok(mkAff('suffix', 'move', 10).moveMul < b0.moveMul, 'move affix');
ok(mkAff('infix', 'skill', 20).procs.skill === 20, 'skill chance affix');
const ps = S.makeSoldier({ cls: 'strategist', ilvl: 5 }); ps.perks = []; ps.affixes = []; ps.skills = [{ id: 'meditate', lv: 5 }, { id: 'insight', lv: 5 }];
const pst = S.soldierStats(ps); ok(pst.procs.skill === 15 && pst.bonus.skill.mp > 0, 'passives meditate/insight');
// 戰鬥中的新效果
const mk = (cls, skills) => { const s = S.makeSoldier({ cls, ilvl: 8 }); s.perks = []; s.skills = skills.map(id => ({ id, lv: 1 })); return S.soldierStats(s); };
function duel(cls, sk) {
  const A = Object.assign({ war: 50, int: 50, lead: 50, hp: 50, name: 'A' }, { units: [mk(cls, [sk]), mk('spear', ['vigor']), mk('spear', ['vigor'])] });
  const B = Object.assign({ war: 50, int: 50, lead: 50, hp: 50, name: 'B' }, { units: ['spear', 'spear', 'spear'] });
  const bt = new S.Battle([A, B], { seed: 7 });
  return { bt, u: bt.units.filter(x => x.side === 0 && !x.isGeneral)[0], es: bt.units.filter(x => x.side === 1) };
}
{
  const { bt, u, es } = duel('cavalry', 'reap'); const e = es[1]; e.x = u.x + 1; e.y = u.y;
  e.hp = e.maxHp; let full = 0; for (let i = 0; i < 20; i++) full += bt.calcDamage(u, e, false, 1.2, 0);
  e.hp = Math.round(e.maxHp * 0.3); const h0 = e.hp; bt.resolveHit(u, e, { skill: S.SKILLS.reap, mul: 1, magic: false });
  ok(h0 - e.hp > full / 20 * 1.5 || e.dead, 'reap executes low targets');
}
{
  const { bt, u, es } = duel('strategist', 'seal'); const e = es[1];
  bt.resolveHit(u, e, { skill: S.SKILLS.seal, mul: 1, magic: true }); ok(e.findBuff('silence'), 'seal silences');
  e.mp = 999; e.physSkills = ['charge']; e.magicSkills = ['thunder']; const m0 = e.mp; for (let i = 0; i < 40; i++) bt.attack(e, u); ok(e.mp === m0, 'silenced units cast nothing');
}
{
  const { bt, u, es } = duel('strategist', 'weaken'); const e = es[1]; const d0 = e.stat('def'), s0 = e.stat('spr');
  bt.resolveHit(u, e, { skill: S.SKILLS.weaken, mul: 1, magic: true }); ok(e.stat('def') < d0 && e.stat('spr') < s0, 'weaken lowers def and spr');
}
{
  const { bt, u, es } = duel('strategist', 'manaBurn'); const e = es[1]; e.mp = 50;
  bt.resolveHit(u, e, { skill: S.SKILLS.manaBurn, mul: 1, magic: true }); ok(e.mp === 30, 'mana burn');
}
{
  const { bt, u, es } = duel('spear', 'rend'); const e = es[1];
  bt.resolveHit(u, e, { skill: S.SKILLS.rend, mul: 1, magic: false }); ok(e.findBuff('bleed'), 'rend bleeds');
}
{
  const { bt, u, es } = duel('spear', 'warcry'); const a0 = u.stat('atk');
  bt.resolveHit(u, es[1], { skill: S.SKILLS.warcry, mul: 1, magic: false }); ok(u.stat('atk') > a0, 'war cry buffs self');
}
{
  const { bt, u, es } = duel('archer', 'venomShot'); const e = es[1];
  bt.resolveHit(u, e, { skill: S.SKILLS.venomShot, mul: 1, magic: false, ranged: true }); ok(e.findBuff('burn'), 'venom shot poisons');
}
{
  const { bt, u } = duel('strategist', 'spring'); const al = bt.units.filter(x => x.side === 0 && x !== u && !x.isGeneral);
  al.forEach((a, i) => { a.x = u.x + 1; a.y = u.y + i; a.hp = a.maxHp * 0.5; }); u.hp = u.maxHp * 0.5;
  ok(bt.castSupport(u, S.SKILLS.spring), 'spring cast'); const h0 = al[0].hp; for (let i = 0; i < 120; i++) bt.updateBuffs(al[0], 1 / 60);
  ok(al[0].hp > h0, 'spring regenerates ' + Math.round(al[0].hp - h0));
}
{
  const { bt, u } = duel('strategist', 'gale'); const al = bt.units.filter(x => x.side === 0 && x !== u && !x.isGeneral);
  al.forEach((a, i) => { a.x = u.x + 1; a.y = u.y + i; });
  ok(bt.castSupport(u, S.SKILLS.gale) && al[0].findBuff('haste'), 'gale hastes allies');
}
// 全部新技能打完整場不出錯
let wins = 0;
['whirl', 'reap', 'warcry', 'snipe', 'rend', 'breakArmy', 'stomp', 'venomShot', 'dragonFire', 'judgment', 'seal', 'weaken', 'manaBurn', 'spring', 'gale', 'calmMind'].forEach((sk, i) => {
  const cls = S.SKILLS[sk].kind === 'magic' ? 'strategist' : 'halberd';
  const units = [0, 1, 2, 3].map(() => mk(cls, [sk]));
  const bt = new S.Battle([{ war: 60, int: 60, lead: 60, hp: 60, name: 'A', units }, { war: 60, int: 60, lead: 60, hp: 60, name: 'B', units: ['spear', 'archer', 'cavalry', 'spear'] }], { seed: 11 + i });
  let n = 0; while (bt.state !== 'over' && n++ < 60 * 240) bt.step(1 / 60);
  if (bt.winner === 0) wins++;
});
ok(true, 'full battles with every new skill ran (' + wins + '/16 won)');
