/*
 * 士兵 (仿暗黑破壞神 2 的傭兵，再加上品質與詞綴)：
 *   每個士兵有名字、職業、品質 (普通 / 魔法 / 稀有 / 傳說)、前綴 / 中綴 / 後綴、四個技能、等級、自己的裝備 (武器 / 頭盔 / 鎧甲)
 *   戰鬥時轉成 battle.js 的 preset (能力值都先算好)
 *
 * 士兵物件 (存在進度裡)：
 *   { id, name, cls, q, title?, uid?, affixes: [{ k, g, t, v }], lv, sp, skills: [{ id, lv }] ×4,
 *     equip: { weapon, helm, armor }, active }
 */
(function (S) {
  'use strict';

  // ---- 職業：三個兵種各三種 (沿用兵種的外觀與相剋)；mul 為能力倍率，pool 為技能池 ----
  S.CLASSES = {
    spear:       { name: S.t('長槍兵'), type: 'spear',   price: 100, mul: {},
                   pool: ['charge', 'pierce', 'sweep', 'double', 'rally', 'ironwall', 'vigor', 'triple', 'knockStrike', 'whirl', 'warcry', 'rend', 'tenacity'] },
    shield:      { name: S.t('盾兵'),   type: 'spear',   price: 120, mul: { hp: 1.2, atk: 0.75, def: 1.5, spr: 1.2 },
                   pool: ['sweep', 'ironwall', 'vigor', 'rally', 'heal', 'pierce', 'shieldBash', 'guardian', 'cleanse', 'stomp', 'calmMind', 'tenacity', 'spring'] },
    halberd:     { name: S.t('戟兵'),   type: 'spear',   price: 130, mul: { atk: 1.25, def: 0.85, hp: 1.05 },
                   pool: ['sweep', 'double', 'charge', 'pierce', 'swift', 'vigor', 'triple', 'execute', 'knockStrike', 'whirl', 'reap', 'rend', 'breakArmy', 'precise'] },
    archer:      { name: S.t('弓手'),   type: 'archer',  price: 120, mul: {}, range: 5,
                   pool: ['double', 'pierce', 'sharpshoot', 'swift', 'fire', 'thunder', 'arrowRain', 'ice', 'chainBolt', 'snipe', 'venomShot', 'precise', 'gale'] },
    crossbow:    { name: S.t('弩兵'),   type: 'archer',  price: 140, mul: { atk: 1.35, hp: 0.95 }, attackMul: 1.25,
                   pool: ['pierce', 'sharpshoot', 'double', 'vigor', 'confuse', 'ironwall', 'arrowRain', 'execute', 'curse', 'snipe', 'venomShot', 'reap', 'seal'] },
    strategist:  { name: S.t('謀士'),   type: 'archer',  price: 160, mul: { atk: 0.6, int: 1.8, spr: 1.4, mp: 1.6, hp: 0.85 },
                   pool: ['fire', 'thunder', 'confuse', 'heal', 'rally', 'sharpshoot', 'ice', 'poison', 'drain', 'meteor', 'guardian', 'focus',
                           'chainBolt', 'quake', 'blizzard', 'curse', 'cleanse', 'dragonFire', 'judgment', 'seal', 'weaken', 'manaBurn',
                           'spring', 'gale', 'calmMind', 'meditate', 'insight'] },
    cavalry:     { name: S.t('騎兵'),   type: 'cavalry', price: 150, mul: {},
                   pool: ['charge', 'double', 'swift', 'sweep', 'confuse', 'vigor', 'knockStrike', 'execute', 'reap', 'warcry', 'rend', 'gale'] },
    heavycav:    { name: S.t('重騎'),   type: 'cavalry', price: 190, mul: { hp: 1.25, def: 1.35, atk: 1.1 }, moveMul: 1.2,
                   pool: ['charge', 'sweep', 'ironwall', 'vigor', 'pierce', 'rally', 'knockStrike', 'shieldBash', 'quake', 'stomp', 'breakArmy', 'warcry', 'tenacity'] },
    horsearcher: { name: S.t('弓騎'),   type: 'cavalry', price: 180, mul: { atk: 0.85, hp: 0.9 }, ranged: true, range: 3,
                   pool: ['double', 'pierce', 'sharpshoot', 'swift', 'charge', 'fire', 'arrowRain', 'triple', 'venomShot', 'snipe', 'precise', 'gale'] }
  };
  S.CLASS_KEYS = Object.keys(S.CLASSES);
  // ---- 職業專屬能力 (戰鬥規則在 battle.js，依 u.cls 判斷) ----
  S.CLASS_TRAITS = {
    spear:       { name: '拒馬', desc: '對騎兵類傷害 +40%；騎兵衝鋒打到長槍兵時沒有衝鋒加成' },
    shield:      { name: '大盾', desc: '受到弓箭傷害 −50%，身旁 1 格的友軍受到弓箭傷害 −25%' },
    halberd:     { name: '橫掃', desc: '近戰普通攻擊會同時掃到目標旁邊的敵人（50% 傷害）' },
    archer:      { name: '遠射', desc: '射程 +1，是射程最遠的兵種' },
    crossbow:    { name: '破甲', desc: '弩箭無視目標 40% 防禦，但裝填較慢' },
    strategist:  { name: '奇謀', desc: '特技發動率 ×2，特技耗 MP −30%' },
    cavalry:     { name: '突擊', desc: '移動後第一擊的衝鋒加成 ×1.6（其他騎兵 ×1.3）' },
    heavycav:    { name: '鐵騎', desc: '衝鋒命中會撞退並震暈敵人 0.8 秒；受到近戰傷害 −20%' },
    horsearcher: { name: '騎射', desc: '被敵人貼身時一定會邊退邊射，移動後第一箭也有衝鋒加成' }
  };
  S.classTraitText = function (cls) { var t = S.CLASS_TRAITS[cls]; return t ? '【' + t.name + '】' + t.desc : ''; };
  S.BASE_CLASS = { spear: 'spear', archer: 'archer', cavalry: 'cavalry' };   // 舊存檔的兵種 → 職業

  // ---- 技能：主動技能沿用 S.SKILLS (config.js)；另有四個被動技能 ----
  S.PASSIVES = {
    ironwall:   { name: S.t('鐵壁'), desc: S.t('防禦 +3% / 級') },
    vigor:      { name: S.t('強健'), desc: S.t('兵力 +3% / 級') },
    swift:      { name: S.t('疾攻'), desc: S.t('攻擊間隔 -2% / 級') },
    sharpshoot: { name: S.t('神射'), desc: S.t('攻擊 +2% / 級，5 級起射程 +1') },
    meditate:   { name: S.t('冥想'), desc: S.t('MP +4% / 級，智力 +1% / 級') },
    precise:    { name: S.t('精準'), desc: S.t('致命一擊 +1% / 級') },
    tenacity:   { name: S.t('金鐘'), desc: S.t('物理減傷 +1% / 級') },
    insight:    { name: S.t('慧眼'), desc: S.t('特技發動率 +3% / 級') }
  };
  S.SKILL_MAX = 10;
  // 被動技能的效果 (每級)：soldierStats 依此加成
  S.PASSIVE_FX = {
    ironwall: { defPct: 3 }, vigor: { hpPct: 3 }, swift: { swiftPct: 2 }, sharpshoot: { atkPct: 2 },
    meditate: { mpPct: 4, intPct: 1 }, precise: { crit: 1 }, tenacity: { dr: 1 }, insight: { skill: 3 }
  };
  S.skillName = function (id) { return (S.SKILLS[id] || S.PASSIVES[id]).name; };
  S.skillDesc = function (id, lv) {
    if (S.PASSIVES[id]) return S.PASSIVES[id].desc;
    return S.SKILLS[id].desc + S.t('（威力 +') + Math.round((lv - 1) * 6) + S.t('%）');
  };

  // ---- 品質 (顏色沿用裝備的品質) ----
  S.SOLDIER_QUALITIES = {
    normal: { name: S.t('普通'), mul: 1,    price: 1 },
    magic:  { name: S.t('魔法'), mul: 1.06, price: 2 },
    rare:   { name: S.t('稀有'), mul: 1.12, price: 4 },
    famous: { name: S.t('名將'), mul: 1.16, price: 6 },     // 三國名將 (famous.js)：名字固定，前綴 / 後綴隨機
    unique: { name: S.t('傳說'), mul: 1.2,  price: 8 }
  };

  // ---- 士兵的詞綴：前綴 = 能力 %、後綴 = 固定數值、中綴 = 特效 % ----
  // tiers：[稱號, 最低等級, 最小值, 最大值]
  S.SOLDIER_AFFIXES = {
    prefix: {
      atkPct: { label: S.t('攻擊'), unit: '%', tiers: [[S.t('勇猛'), 1, 5, 9], [S.t('驍勇'), 8, 10, 16], [S.t('無畏'), 18, 17, 25]] },
      hpPct:  { label: S.t('兵力'), unit: '%', tiers: [[S.t('強壯'), 1, 6, 10], [S.t('魁梧'), 8, 11, 18], [S.t('金剛'), 18, 19, 28]] },
      defPct: { label: S.t('防禦'), unit: '%', tiers: [[S.t('堅毅'), 1, 5, 9], [S.t('剛毅'), 8, 10, 16], [S.t('不動'), 18, 17, 25]] },
      intPct: { label: S.t('智力'), unit: '%', tiers: [[S.t('聰穎'), 1, 6, 10], [S.t('博學'), 8, 11, 18], [S.t('神機'), 18, 19, 28]] },
      sprPct: { label: S.t('精神'), unit: '%', tiers: [[S.t('沉著'), 1, 6, 10], [S.t('明鏡'), 8, 11, 18], [S.t('天心'), 18, 19, 28]] },
      mpPct:  { label: S.t('MP'), unit: '%', tiers: [[S.t('靈慧'), 2, 10, 18], [S.t('通玄'), 9, 19, 30], [S.t('仙骨'), 18, 31, 45]] },
      allPct: { label: S.t('全能力'), unit: '%', tiers: [[S.t('英傑'), 6, 3, 5], [S.t('無雙'), 18, 6, 9]] }
    },
    infix: {
      crit:     { label: S.t('致命一擊'), unit: '%', tiers: [[S.t('狂戰'), 3, 5, 9], [S.t('戰狂'), 15, 10, 15]] },
      leech:    { label: S.t('吸血'), unit: '%', tiers: [[S.t('嗜血'), 3, 3, 6], [S.t('飲血'), 15, 7, 10]] },
      burn:     { label: S.t('機率燃燒'), unit: '%', tiers: [[S.t('烈焰'), 3, 10, 20], [S.t('業火'), 15, 21, 30]] },
      stun:     { label: S.t('機率混亂'), unit: '%', tiers: [[S.t('雷鳴'), 5, 5, 9], [S.t('天雷'), 16, 10, 14]] },
      swiftPct: { label: S.t('攻擊速度'), unit: '%', tiers: [[S.t('疾風'), 3, 6, 10], [S.t('神速'), 15, 11, 18]] },
      crush:    { label: S.t('粉碎一擊'), unit: '%', tiers: [[S.t('碎骨'), 6, 3, 6], [S.t('粉碎'), 16, 7, 10]] },
      thorns:   { label: S.t('荊棘反彈'), unit: '%', tiers: [[S.t('荊棘'), 4, 8, 15], [S.t('鐵荊'), 16, 16, 25]] },
      wound:    { label: S.t('撕裂傷口'), unit: '%', tiers: [[S.t('撕裂'), 4, 8, 15], [S.t('裂魂'), 16, 16, 24]] },
      pierce:   { label: S.t('穿甲'), unit: '%', tiers: [[S.t('鋒銳'), 3, 6, 12], [S.t('穿雲'), 15, 13, 20]] },
      slow:     { label: S.t('機率緩速'), unit: '%', tiers: [[S.t('寒霜'), 3, 8, 15], [S.t('冰魄'), 15, 16, 25]] },
      mleech:   { label: S.t('吸魔'), unit: '%', tiers: [[S.t('噬魂'), 4, 3, 6], [S.t('攝魄'), 16, 7, 10]] },
      dr:       { label: S.t('物理減傷'), unit: '%', tiers: [[S.t('鐵骨'), 5, 4, 7], [S.t('金身'), 16, 8, 12]] },
      hpk:      { label: S.t('擊潰回復'), unit: '%', tiers: [[S.t('凱歌'), 6, 3, 5], [S.t('浴血'), 16, 6, 9]] },
      skill:    { label: S.t('特技發動率'), unit: '%', tiers: [[S.t('奇才'), 4, 8, 14], [S.t('鬼才'), 16, 15, 25]] }
    },
    suffix: {
      atk: { label: S.t('攻擊'), unit: '', tiers: [[S.t('豪力'), 1, 1, 2], [S.t('勇武'), 8, 3, 4], [S.t('霸王'), 18, 5, 7]] },
      def: { label: S.t('防禦'), unit: '', tiers: [[S.t('鐵壁'), 1, 1, 2], [S.t('金城'), 8, 3, 4], [S.t('磐石'), 18, 5, 7]] },
      hp:  { label: S.t('兵力'), unit: '', tiers: [[S.t('長命'), 1, 10, 20], [S.t('不死'), 8, 21, 35], [S.t('神魂'), 18, 36, 55]] },
      spr: { label: S.t('精神'), unit: '', tiers: [[S.t('赤心'), 1, 1, 2], [S.t('壯志'), 8, 3, 4], [S.t('英魄'), 18, 5, 7]] },
      int: { label: S.t('智力'), unit: '', tiers: [[S.t('睿智'), 1, 1, 2], [S.t('明哲'), 8, 3, 4], [S.t('臥龍'), 18, 5, 7]] },
      mp:  { label: S.t('MP'), unit: '', tiers: [[S.t('靈泉'), 1, 5, 10], [S.t('法海'), 8, 11, 18], [S.t('天機'), 18, 19, 28]] },
      move:{ label: S.t('移動速度'), unit: '%', tiers: [[S.t('追風'), 3, 4, 7], [S.t('赤兔'), 15, 8, 12]] }
    }
  };
  var EPITHETS = ['破軍', '血月', '蒼狼', '赤霄', '玄武', '蒼穹', '鬼哭', '龍吟', '天狼', '斷魂', '幽冥', '狂龍', '孤星', '飛燕'];
  var SURNAMES = '王李張劉陳楊趙黃周吳徐孫馬朱胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘于蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋付方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯'.split('');
  var GIVEN = '勇猛義忠安平飛虎龍豹雲山德仁明武剛強興遠英傑雄威烈鋒岳峰濤浩然振邦國華文成昭弘毅超群霸奎彪虔典俊朗'.split('');

  // ---- 傳說士兵：固定的名將級人物 ----
  S.UNIQUE_SOLDIERS = {
    zhoucang:   { name: '周倉',   cls: 'shield',      ilvl: 3,  skills: ['sweep', 'ironwall', 'vigor', 'rally'],
                  bonus: { hpPct: 30, defPct: 30, atk: 2 } },
    liaohua:    { name: '廖化',   cls: 'spear',       ilvl: 5,  skills: ['charge', 'pierce', 'double', 'vigor'],
                  bonus: { atkPct: 25, crit: 10 } },
    madai:      { name: '馬岱',   cls: 'cavalry',     ilvl: 7,  skills: ['charge', 'swift', 'double', 'sweep'],
                  bonus: { atkPct: 20, swiftPct: 15, hpPct: 10 } },
    gaoshun:    { name: '高順',   cls: 'heavycav',    ilvl: 10, skills: ['charge', 'ironwall', 'sweep', 'vigor'],
                  bonus: { atkPct: 25, defPct: 30, stun: 8 } },
    taishici:   { name: '太史慈', cls: 'horsearcher', ilvl: 13, skills: ['double', 'sharpshoot', 'pierce', 'swift'],
                  bonus: { atkPct: 30, crit: 12, hpPct: 15 } },
    fazheng:    { name: '法正',   cls: 'strategist',  ilvl: 16, skills: ['fire', 'thunder', 'confuse', 'heal'],
                  bonus: { intPct: 40, sprPct: 30, burn: 20 } },
    dianwei:    { name: '典韋',   cls: 'halberd',     ilvl: 9,  skills: ['triple', 'execute', 'sweep', 'vigor'],
                  bonus: { atkPct: 30, hpPct: 25, crit: 8 } },
    zhurong:    { name: '祝融',   cls: 'horsearcher', ilvl: 12, skills: ['arrowRain', 'double', 'fire', 'swift'],
                  bonus: { atkPct: 25, burn: 25, swiftPct: 10 } },
    pangtong:   { name: '龐統',   cls: 'strategist',  ilvl: 18, skills: ['meteor', 'poison', 'drain', 'focus'],
                  bonus: { intPct: 45, sprPct: 20, stun: 8 } }
  };

  function rnd(a, b) { return a + Math.floor(S.random() * (b - a + 1)); }
  function pick(list) { return list[Math.floor(S.random() * list.length)]; }
  var seq = 0;
  function newId() { return Date.now().toString(36) + (seq++).toString(36) + Math.floor(S.random() * 1e6).toString(36); }

  // ======================= 產生士兵 =======================
  // opts = { cls?, q?, ilvl, lv?, unique? }
  S.makeSoldier = function (opts) {
    var ilvl = Math.max(1, Math.min(S.MAX_ILVL, opts.ilvl || 1));
    if (opts.unique) {
      var u = S.UNIQUE_SOLDIERS[opts.unique];
      return { id: newId(), name: u.name, cls: u.cls, q: 'unique', uid: opts.unique, affixes: [], lv: opts.lv || 0, sp: opts.lv || 0,
               skills: u.skills.map(function (id) { return { id: id, lv: 1 }; }), equip: {}, active: false,
               perks: S.rollPerks ? S.rollPerks(u.cls) : [] };
    }
    var fam = opts.famous || null;               // [名字, 職業]
    var cls = fam ? fam[1] : opts.cls || pick(S.CLASS_KEYS);
    var q = fam ? 'famous' : opts.q || 'normal';
    var sol = { id: newId(), name: fam ? fam[0] : pick(SURNAMES) + pick(GIVEN) + (S.random() < 0.4 ? pick(GIVEN) : ''), cls: cls, q: q,
                affixes: [], lv: opts.lv || 0, sp: opts.lv || 0, equip: {}, active: false,
                skills: S.pickDistinct(S.CLASSES[cls].pool, 4, S.random).map(function (id) { return { id: id, lv: 1 }; }) };
    var nPre = 0, nSuf = 0, nInf = 0;
    if (q === 'magic') { var r = S.random(); nPre = r < 0.75 ? 1 : 0; nSuf = r >= 0.5 ? 1 : 0; nInf = S.random() < 0.15 ? 1 : 0; }
    if (q === 'rare') { nPre = rnd(1, 2); nSuf = rnd(1, 2); if (nPre + nSuf < 3) nPre++; nInf = S.random() < 0.5 ? 1 : 0; }
    if (q === 'famous') { nPre = rnd(1, 2); nSuf = rnd(1, 2); nInf = S.random() < 0.6 ? 1 : 0; }   // 名將：前綴、後綴各 1-2 條，都是隨機
    [['prefix', nPre], ['infix', nInf], ['suffix', nSuf]].forEach(function (p) {
      var keys = Object.keys(S.SOLDIER_AFFIXES[p[0]]).filter(function (k) { return S.SOLDIER_AFFIXES[p[0]][k].tiers[0][1] <= ilvl; });
      S.pickDistinct(keys, Math.min(p[1], keys.length), S.random).forEach(function (k) {
        var tiers = S.SOLDIER_AFFIXES[p[0]][k].tiers;
        var ok = tiers.map(function (t, i) { return i; }).filter(function (i) { return tiers[i][1] <= ilvl; });
        var t = ok[ok.length - 1 - Math.floor(S.random() * Math.min(2, ok.length))];
        sol.affixes.push({ k: k, g: p[0], t: t, v: rnd(tiers[t][2], tiers[t][3]) });
      });
    });
    if (q === 'rare') sol.title = pick(EPITHETS);
    sol.perks = S.rollPerks ? S.rollPerks(cls) : [];   // 個人特性 (perks.js)
    return sol;
  };

  // 徵兵處的候選人：品質依物品等級，等級跟著進度
  // owned：已經在麾下的名字 (同一位名將不會重複出現)
  S.rollRecruits = function (ilvl, n, owned) {
    var list = [];
    for (var i = 0; i < n; i++) {
      var r = S.random(), q = r < 0.5 ? 'normal' : r < 0.82 ? 'magic' : 'rare';
      var uniques = Object.keys(S.UNIQUE_SOLDIERS).filter(function (id) { return S.UNIQUE_SOLDIERS[id].ilvl <= ilvl; });
      var lv = Math.max(0, Math.floor((ilvl - 2) * 0.6) - rnd(0, 2));
      var famous = (S.FAMOUS || []).filter(function (f) { return !(owned || {})[f[0]] && !list.some(function (x) { return x.name === f[0]; }); });
      if (uniques.length && S.random() < 0.015 + ilvl * 0.001) list.push(S.makeSoldier({ unique: pick(uniques), ilvl: ilvl, lv: lv }));
      else if (famous.length && S.random() < 0.12) list.push(S.makeSoldier({ famous: pick(famous), ilvl: ilvl, lv: lv }));
      else list.push(S.makeSoldier({ q: q, ilvl: ilvl, lv: lv }));
    }
    return list;
  };

  // ======================= 讀取士兵資訊 =======================
  S.soldierTitle = function (sol) {
    if (sol.q === 'unique') return '';
    if (sol.q === 'rare') return S.t('「') + S.t(sol.title) + S.t('」');   // 稱號存檔是中文，顯示時翻譯
    var names = {};
    (sol.affixes || []).forEach(function (a) {
      if (!names[a.g]) names[a.g] = S.SOLDIER_AFFIXES[a.g][a.k].tiers[a.t][0];
    });
    return ['prefix', 'infix', 'suffix'].filter(function (g) { return names[g]; }).map(function (g) { return names[g]; }).join(S.lang === 'en' ? ' ' : '・');
  };
  S.soldierFullName = function (sol) {
    var t = S.soldierTitle(sol);
    return (t ? t + ' ' : '') + S.romanize(sol.name);   // 英文模式：名字轉拼音 (傳說士兵查字典)
  };
  S.soldierAffixLines = function (sol) {
    var lines = [];
    (sol.affixes || []).forEach(function (a) {
      var def = S.SOLDIER_AFFIXES[a.g][a.k];
      lines.push({ group: a.g, name: def.tiers[a.t][0], line: def.label + ' +' + a.v + def.unit });
    });
    if (sol.q === 'unique') {
      var b = S.UNIQUE_SOLDIERS[sol.uid].bonus;
      Object.keys(b).forEach(function (k) { lines.push({ group: 'unique', name: S.t('傳說'), line: bonusLabel(k) + ' +' + b[k] + (/Pct$|crit|leech|burn|stun|crush|thorns|wound|mleech|dr|hpk|skill|pierce|slow|move/.test(k) ? '%' : '') }); });
    }
    return lines;
  };
  function bonusLabel(k) {
    return { hpPct: S.t('兵力'), atkPct: S.t('攻擊'), defPct: S.t('防禦'), intPct: S.t('智力'), sprPct: S.t('精神'), swiftPct: S.t('攻擊速度'),
             atk: S.t('攻擊'), def: S.t('防禦'), hp: S.t('兵力'), spr: S.t('精神'), crit: S.t('致命一擊'), leech: S.t('吸血'), burn: S.t('機率燃燒'), stun: S.t('機率混亂'),
             crush: S.t('粉碎一擊'), thorns: S.t('荊棘反彈'), wound: S.t('撕裂傷口'), mleech: S.t('吸魔'), dr: S.t('物理減傷'), hpk: S.t('擊潰回復'),
             mpPct: 'MP', mp: 'MP', int: S.t('智力'), allPct: S.t('全能力'), skill: S.t('特技發動率'), pierce: S.t('穿甲'), slow: S.t('機率緩速'),
             move: S.t('移動速度') }[k] || k;
  }

  // 等級提升的費用 (每個士兵各自升級；約為以前「兵種等級」的三分之一，因為以前一次升一整個兵種)
  S.soldierLevelCost = function (lv) { return Math.round(S.levelCost(lv) * 0.35); };
  S.soldierPrice = function (sol) {
    var base = S.CLASSES[sol.cls].price * S.SOLDIER_QUALITIES[sol.q].price;
    return Math.round(base * (1 + 0.15 * sol.lv) / 10) * 10;
  };
  S.SOLDIER_EQUIP = { weapon: S.t('武器'), helm: S.t('頭盔'), armor: S.t('鎧甲') };   // 比照暗黑 2 的傭兵
  S.SOLDIER_EQUIP_KEYS = ['weapon', 'helm', 'armor'];

  // ======================= 能力計算 → 戰鬥用的 preset =======================
  S.soldierStats = function (sol) {
    var C = S.CLASSES[sol.cls], T = S.UNIT_TYPES[C.type], Q = S.SOLDIER_QUALITIES[sol.q];
    var lvMul = 1 + sol.lv * S.LEVEL.BONUS;
    var st = {};
    ['hp', 'mp', 'atk', 'def', 'int', 'spr'].forEach(function (k) { st[k] = T[k] * (C.mul[k] || 1) * Q.mul * lvMul; });
    var base = { hp: st.hp, mp: st.mp, atk: st.atk, def: st.def, int: st.int, spr: st.spr };   // 基礎：職業 × 品質 × 等級
    var pct = { hp: 0, mp: 0, atk: 0, def: 0, int: 0, spr: 0 }, flat = { hp: 0, mp: 0, atk: 0, def: 0, int: 0, spr: 0 };
    // 各來源的加成 (顯示「基礎 → 加成後」用)：詞綴 / 技能 / 特性 / 裝備
    var parts = {}, src = 'aff';
    ['aff', 'skill', 'perk', 'gear'].forEach(function (k) { parts[k] = { pct: { hp: 0, mp: 0, atk: 0, def: 0, int: 0, spr: 0 }, flat: { hp: 0, mp: 0, atk: 0, def: 0, int: 0, spr: 0 } }; });
    var procs = { crit: 0, leech: 0, burn: 0, stun: 0, slow: 0, pierce: 0, mleech: 0, crush: 0, wound: 0, thorns: 0, dr: 0, hpk: 0, skill: 0 }, swift = 0, moveMul = C.moveMul || 1, rangeBonus = 0;
    function addBonus(k, v) {
      var m = /^(hp|mp|atk|def|int|spr)Pct$/.exec(k);
      if (k === 'allPct') { ['hp', 'atk', 'def', 'int', 'spr'].forEach(function (s2) { addBonus(s2 + 'Pct', v); }); return; }
      if (k === 'move') { moveMul /= 1 + v / 100; return; }
      if (m) { pct[m[1]] += v; parts[src].pct[m[1]] += v; }
      else if (flat[k] != null) { flat[k] += v; parts[src].flat[k] += v; }
      else if (procs[k] != null) procs[k] += v;
      else if (k === 'swiftPct') swift += v;
    }
    (sol.affixes || []).forEach(function (a) { addBonus(a.k, a.v); });
    src = 'perk';
    (sol.perks || []).forEach(function (k) {   // 個人特性的能力加成
      var ps = S.PERKS && S.PERKS[k] && S.PERKS[k].stat;
      if (!ps) return;
      Object.keys(ps).forEach(function (sk) {
        addBonus(sk, ps[sk]);
      });
    });
    src = 'aff';
    if (sol.q === 'unique') { var b = S.UNIQUE_SOLDIERS[sol.uid].bonus; Object.keys(b).forEach(function (k) { addBonus(k, b[k]); }); }
    // 被動技能
    var skillLv = {};
    src = 'skill';
    (sol.skills || []).forEach(function (s) {
      skillLv[s.id] = s.lv;
      var fx = S.PASSIVE_FX[s.id];
      if (fx) Object.keys(fx).forEach(function (k) { addBonus(k, fx[k] * s.lv); });
      if (s.id === 'sharpshoot' && s.lv >= 5) rangeBonus = 1;
    });
    src = 'gear';
    // 裝備：武力 → 攻擊、體力 → 兵力、智力 → 智力、統率 → 防禦 / 精神；中綴特效同樣有效
    S.SOLDIER_EQUIP_KEYS.forEach(function (slot) {
      var it = sol.equip && sol.equip[slot];
      if (!it) return;
      var i = S.itemInfo(it).stats;
      addBonus('atk', (i.war || 0) * 0.4);
      addBonus('hp', (i.hp || 0) * 4);
      addBonus('int', (i.int || 0) * 0.4);
      addBonus('def', (i.lead || 0) * 0.3);
      addBonus('spr', (i.lead || 0) * 0.2);
      Object.keys(procs).forEach(function (k) { procs[k] += i[k] || 0; });
      if (i.speed) moveMul /= 1 + i.speed / 100;
    });
    ['hp', 'mp', 'atk', 'def', 'int', 'spr'].forEach(function (k) { st[k] = st[k] * (1 + pct[k] / 100) + flat[k]; });
    var bonus = {};                 // 每個來源各加了多少 (取整數)
    Object.keys(parts).forEach(function (pk) {
      bonus[pk] = {};
      Object.keys(base).forEach(function (k) { bonus[pk][k] = Math.round(base[k] * parts[pk].pct[k] / 100 + (parts[pk].flat[k] || 0)); });
    });
    Object.keys(base).forEach(function (k) { base[k] = Math.round(base[k]); });
    Object.keys(procs).forEach(function (k) { procs[k] = Math.min(S.PROC_CAP[k], procs[k]); });
    var phys = [], magic = [];
    (sol.skills || []).forEach(function (s) {
      var sk = S.SKILLS[s.id];
      if (!sk) return;
      (sk.kind === 'magic' ? magic : phys).push(s.id);
    });
    return {
      type: C.type, name: S.romanize(sol.name), lv: sol.lv, quality: sol.q, sol: sol,   // sol：戰鬥中查看武將詳情 (裝備、詞綴)
      hp: Math.round(st.hp), mp: Math.round(st.mp), atk: Math.round(st.atk), def: Math.round(st.def),
      int: Math.round(st.int), spr: Math.round(st.spr),
      physSkills: phys, magicSkills: magic, skillLv: skillLv, procs: procs, perks: (sol.perks || []).slice(),
      base: base, bonus: bonus,
      moveMul: moveMul, attackMul: (C.attackMul || 1) / (1 + swift / 100),
      ranged: C.ranged != null ? C.ranged : !!T.ranged, range: (C.range || T.range) + (T.ranged || C.ranged ? rangeBonus : 0)
    };
  };

  // ======================= 舊版存檔 =======================
  // 舊版的士兵是兵種字串，等級是整個兵種共用的 levels[type]
  S.normalizeSoldier = function (x, levels) {
    if (typeof x === 'string') {
      if (!S.UNIT_TYPES[x]) return null;
      var sol = S.makeSoldier({ cls: S.BASE_CLASS[x], q: 'normal', ilvl: 1, lv: (levels && levels[x]) || 0 });
      sol.active = true;
      return sol;
    }
    if (!x || !S.CLASSES[x.cls] || !S.SOLDIER_QUALITIES[x.q]) return null;
    if (x.q === 'unique' && !S.UNIQUE_SOLDIERS[x.uid]) return null;
    x.affixes = (x.affixes || []).filter(function (a) { return S.SOLDIER_AFFIXES[a.g] && S.SOLDIER_AFFIXES[a.g][a.k]; });
    x.skills = (x.skills || []).filter(function (s) { return S.SKILLS[s.id] || S.PASSIVES[s.id]; });
    x.equip = x.equip || {};
    S.SOLDIER_EQUIP_KEYS.forEach(function (k) { x.equip[k] = x.equip[k] ? S.normalizeItem(x.equip[k]) : null; });
    x.lv = x.lv || 0;
    x.sp = x.sp || 0;
    if (S.fixPerks) S.fixPerks(x);   // 舊存檔沒有個人特性：補兩個
    return x;
  };
})(window.Sango);
