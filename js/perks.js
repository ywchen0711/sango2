/*
 * 武將的個人特性：每位武將 (士兵角色) 天生兩個特性，和職業專屬能力、詞綴分開
 *   stat：直接改能力 (在 soldiers.js 的 soldierStats 套用)
 *   其他：戰鬥規則 (下面的 Battle 掛鉤，依 u.pk[特性] 判斷)
 * 士兵物件多一個欄位 perks: ['brave', 'regen']；舊存檔讀取時自動補兩個
 */
(function (S) {
  'use strict';

  function cheb(ax, ay, bx, by) { return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); }

  // only：只有這種兵種 (base type) 才會抽到；ranged：只有遠程職業
  S.PERKS = {
    brave:     { name: S.t('剛勇'), desc: S.t('攻擊 +8%'), stat: { atkPct: 8 } },
    sturdy:    { name: S.t('強韌'), desc: S.t('兵力 +10%'), stat: { hpPct: 10 } },
    steady:    { name: S.t('穩重'), desc: S.t('防禦 +10%'), stat: { defPct: 10 } },
    clever:    { name: S.t('聰敏'), desc: S.t('智力 +12%、MP +20%'), stat: { intPct: 12, mpPct: 20 } },
    nimble:    { name: S.t('迅捷'), desc: S.t('移動速度 +12%'), stat: { move: 12 } },
    quick:     { name: S.t('快手'), desc: S.t('攻擊速度 +8%'), stat: { swiftPct: 8 } },
    keen:      { name: S.t('銳眼'), desc: S.t('致命一擊 +6%'), stat: { crit: 6 } },
    lastStand: { name: S.t('背水'), desc: S.t('兵力低於 30% 時，造成的傷害 +35%') },
    vanguard:  { name: S.t('先登'), desc: S.t('開戰後 20 秒內，造成的傷害 +20%') },
    undying:   { name: S.t('不屈'), desc: S.t('每場戰鬥第一次被打倒時撐住，兵力回到 25%') },
    inspire:   { name: S.t('鼓舞'), desc: S.t('周圍 2 格友軍攻擊 +8%（光環，多位武將的光環可疊加，最多 3 層）'), aura: { stat: 'atk', mul: 1.08, color: '#ff9060' } },
    escort:    { name: S.t('護衛'), desc: S.t('周圍 2 格友軍防禦 +8%（光環，多位武將的光環可疊加，最多 3 層）'), aura: { stat: 'def', mul: 1.08, color: '#80b0ff' } },
    bloodlust: { name: S.t('嗜戰'), desc: S.t('每擊潰一隊敵軍，造成的傷害 +6%（最多 5 層，到戰鬥結束）') },
    arrowWard: { name: S.t('避矢'), desc: S.t('受到弓箭傷害 −20%') },
    calm:      { name: S.t('冷靜'), desc: S.t('受到計謀與特技法術傷害 −20%') },
    evasive:   { name: S.t('機敏'), desc: S.t('10% 機率閃避普通攻擊與弓箭') },
    holdfast:  { name: S.t('堅守'), desc: S.t('站定 2 秒以上不移動時，受到的傷害 −20%') },
    selfheal:  { name: S.t('自癒'), desc: S.t('每秒回復 0.6% 兵力') },
    headhunter:{ name: S.t('獵首'), desc: S.t('對敵方主將與精英的傷害 +25%') },
    veteran:   { name: S.t('老練'), desc: S.t('特技發動率 +30%') },
    marksman:  { name: S.t('神箭'), desc: S.t('弓箭（遠程普通攻擊）傷害 +15%'), ranged: true },
    horseman:  { name: S.t('馬術'), desc: S.t('衝鋒傷害 +25%、移動速度 +6%'), only: 'cavalry', stat: { move: 6 } }
  };
  S.PERK_KEYS = Object.keys(S.PERKS);
  S.PERK_COUNT = 2;

  function fits(k, cls) {
    var p = S.PERKS[k], C = S.CLASSES[cls];
    if (!C) return true;
    var ranged = C.ranged != null ? C.ranged : !!(S.UNIT_TYPES[C.type] || {}).ranged;
    if (p.ranged && !ranged) return false;
    if (p.only && C.type !== p.only) return false;
    return true;
  }
  S.rollPerks = function (cls, rng) {
    return S.pickDistinct(S.PERK_KEYS.filter(function (k) { return fits(k, cls); }), S.PERK_COUNT, rng || S.random);
  };
  // 舊存檔 / 不合職業的特性：補足兩個
  S.fixPerks = function (sol) {
    var list = (sol.perks || []).filter(function (k) { return S.PERKS[k] && fits(k, sol.cls); });
    if (list.length < S.PERK_COUNT) {
      var pool = S.PERK_KEYS.filter(function (k) { return list.indexOf(k) < 0 && fits(k, sol.cls); });
      list = list.concat(S.pickDistinct(pool, S.PERK_COUNT - list.length, S.random));
    }
    sol.perks = list.slice(0, S.PERK_COUNT);
    return sol;
  };
  S.perkText = function (k) { var p = S.PERKS[k]; return p ? '【' + p.name + '】' + p.desc : ''; };
  S.perksText = function (sol) { return (sol && sol.perks || []).map(S.perkText).join(' '); };
  S.perkNames = function (sol) { return (sol && sol.perks || []).map(function (k) { return S.PERKS[k] ? S.PERKS[k].name : ''; }).join('・'); };

  if (!S.Battle) return;
  var B = S.Battle.prototype;

  // 造成 / 受到傷害的倍率 (battle.js 的 resolveHit 呼叫)；回傳 0 = 閃避
  B.perkDamage = function (u, t, hit, dmg) {
    var a = u.pk, d = t.pk, m = 1;
    if (a) {
      if (a.lastStand && u.hp < u.maxHp * 0.3) m *= 1.35;
      if (a.vanguard && this.time < 20) m *= 1.2;
      if (a.bloodlust && u.kills) m *= 1 + 0.06 * Math.min(5, u.kills);
      if (a.headhunter && (t.isGeneral || t.elite || t.brute)) m *= 1.25;
      if (a.marksman && hit.ranged) m *= 1.15;
      if (a.horseman && hit.charge) m *= 1.25;
    }
    if (d) {
      if (d.evasive && !hit.magic && this.rng() < 0.1) { this.addText(t, S.t('閃避'), '#c0f0ff', 0.8, -0.9); return 0; }
      if (d.arrowWard && hit.ranged) m *= 0.8;
      if (d.calm && hit.magic) m *= 0.8;
      if (d.holdfast && (t.stillT || 0) >= 2) m *= 0.8;
    }
    return m === 1 ? dmg : Math.max(1, Math.round(dmg * m));
  };

  // 不屈：第一次被打倒時撐住 (battle.js 的 applyDamage 呼叫)；回傳 true = 撐住了
  B.perkSurvive = function (e) {
    if (!e.pk || !e.pk.undying || e.undyingUsed) return false;
    e.undyingUsed = true;
    e.hp = Math.round(e.maxHp * 0.25);
    this.addText(e, S.t('不屈!'), '#ffe060', 1.4, -0.9);
    this.addBurst(e, '#ffe060');
    return true;
  };

  // 每步：自癒、堅守計時、光環 (battle.js 的 updateBuffs 呼叫)
  B.perkTick = function (u, dt) {
    var p = u.pk;
    u.stillT = u.isMoving() ? 0 : (u.stillT || 0) + dt;
    if (p.selfheal && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.006 * dt);
    if ((p.inspire || p.escort) && (u.auraT = (u.auraT || 0) - dt) <= 0) {
      u.auraT = 1;
      var self = this;
      ['inspire', 'escort'].forEach(function (k) {
        if (!p[k]) return;
        var A = S.PERKS[k].aura;
        self.units.forEach(function (o) {
          if (o === u || o.dead || o.side !== u.side || !self.here(o) || cheb(o.x, o.y, u.x, u.y) > 2) return;
          self.addBuff(o, { kind: 'aura', stat: A.stat, mul: A.mul, t: 1.5, color: A.color, src: u.id });
        });
      });
    }
  };
})(window.Sango);
