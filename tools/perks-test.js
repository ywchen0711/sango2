// 武將個人特性的測試。node tools/perks-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
global.window = {};
for (const f of ['i18n.js', 'config.js', 'items.js', 'soldiers.js', 'explore.js', 'sprites.js', 'battle.js', 'tactics.js', 'elites.js', 'skills.js', 'mechs.js', 'perks.js'])
  vm.runInThisContext(fs.readFileSync(path.join(path.join(__dirname, '..', 'js'), f), 'utf8'), { filename: f });
const S = window.Sango;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const sols = []; for (let i = 0; i < 300; i++) sols.push(S.makeSoldier({ ilvl: 10 }));
ok(sols.every(s => s.perks.length === 2 && s.perks[0] !== s.perks[1]), 'every new officer has two distinct perks');
ok(sols.every(s => s.perks.every(k => !S.PERKS[k].only || S.CLASSES[s.cls].type === S.PERKS[k].only)), 'class-limited perks only on matching classes');
const marks = sols.filter(s => s.perks.includes('marksman')); ok(marks.every(s => S.soldierStats(s).ranged), 'marksman only on ranged (' + marks.length + ')');
const old = JSON.parse(JSON.stringify(sols[0])); delete old.perks; S.normalizeSoldier(old); ok(old.perks.length === 2, 'old saves get two perks');
const u = S.makeSoldier({ unique: 'dianwei', ilvl: 10 }); ok(u.perks.length === 2, 'legendary officers too');
const a = S.makeSoldier({ cls: 'spear', ilvl: 5 }); a.perks = ['brave', 'sturdy']; const b2 = JSON.parse(JSON.stringify(a)); b2.perks = ['calm', 'veteran'];
const sa = S.soldierStats(a), sb = S.soldierStats(b2); ok(sa.atk > sb.atk && sa.hp > sb.hp, 'stat perks raise stats ' + sa.atk + '/' + sb.atk);
// battle: undying, selfheal, auras
const mk = perks => { const s = S.makeSoldier({ cls: 'spear', ilvl: 5 }); s.perks = perks; return S.soldierStats(s); };
const armyA = { name: 'A', units: [mk(['undying', 'inspire']), mk(['selfheal', 'escort'])] }, armyB = { name: 'B', units: ['spear', 'spear'] };
const bt = new S.Battle([Object.assign({ war: 50, int: 50, lead: 50, hp: 50 }, armyA), Object.assign({ war: 50, int: 50, lead: 50, hp: 50 }, armyB)], { seed: 3 });
const [p1, p2] = bt.units.filter(x => x.side === 0 && !x.isGeneral);
ok(p1.pk.undying && p2.pk.selfheal, 'perks reach battle units');
bt.applyDamage(p1, p1.hp + 100); ok(!p1.dead && Math.abs(p1.hp - Math.round(p1.maxHp * 0.25)) <= 1, 'undying survives the first fatal blow');
bt.applyDamage(p1, p1.hp + 100); ok(p1.dead, 'but only once');
p2.hp = p2.maxHp * 0.5; const h0 = p2.hp; for (let i = 0; i < 60; i++) bt.updateBuffs(p2, 1 / 60); ok(p2.hp > h0, 'selfheal regenerates');
const g = bt.generals[0]; g.x = p2.x + 1; g.y = p2.y; const a0 = g.stat('def'); bt.updateBuffs(p2, 1.1); ok(g.stat('def') > a0 && g.findBuff('aura', 'def'), 'escort aura buffs nearby allies');
