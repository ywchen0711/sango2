/*
 * 精英敵人與神壇 (仿暗黑破壞神 2；不依賴 DOM，可在 Node 中模擬)
 *   精英：生命 2 倍，帶 1–2 個詞綴，被打倒必定掉落魔法以上的裝備
 *   神壇：探索地圖上的一次性增益，我軍走上去就會啟動
 */
(function (S) {
  'use strict';

  var B = S.Battle.prototype;
  function cheb(ax, ay, bx, by) { return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); }

  S.ELITE_HP = 2;
  S.ELITE_AFFIXES = {
    berserk:  { name: S.t('狂暴'), desc: S.t('攻擊 ×1.5') },
    swift:    { name: S.t('疾風'), desc: S.t('移動與攻擊加快') },
    stone:    { name: S.t('石膚'), desc: S.t('防禦 ×1.8') },
    vampire:  { name: S.t('吸血'), desc: S.t('造成傷害的 25% 回復自己') },
    fire:     { name: S.t('火焰'), desc: S.t('死亡時爆炸，燒傷周圍敵人') },
    summoner: { name: S.t('召喚'), desc: S.t('第一次遇敵時叫出兩隊援兵') }
  };
  S.ELITE_KEYS = Object.keys(S.ELITE_AFFIXES);

  // 隨機 1–2 個不重複的精英詞綴
  S.rollEliteAffixes = function (rng) {
    rng = rng || S.random;
    var n = rng() < 0.6 ? 1 : 2;
    return S.pickDistinct(S.ELITE_KEYS, n, rng);
  };

  // 把單位變成精英
  B.makeElite = function (u, ids) {
    u.elite = ids.slice();
    u.maxHp = u.hp = Math.round(u.maxHp * S.ELITE_HP);
    ids.forEach(function (id) {
      if (id === 'berserk') { u.atk = Math.round(u.atk * 1.5); u.int = Math.round(u.int * 1.3); }
      if (id === 'swift') { u.moveTime *= 0.6; u.attackTime *= 0.75; }
      if (id === 'stone') { u.def = Math.round(u.def * 1.8); u.spr = Math.round(u.spr * 1.5); }
    });
    u.name = ids.map(function (id) { return S.ELITE_AFFIXES[id].name; }).join(S.t('・')) + S.t('的') + u.name;
  };
  B.hasElite = function (u, id) { return !!u.elite && u.elite.indexOf(id) >= 0; };

  // 一般出征：敵方士兵依機率成為精英
  B.rollElites = function (chance) {
    var self = this;
    this.units.forEach(function (u) {
      if (u.side === 1 && !u.isGeneral && !u.structure && self.rng() < chance) self.makeElite(u, S.rollEliteAffixes(self.rng));
    });
  };

  // 精英被打倒：火焰強化爆炸；必定掉落魔法以上的裝備
  B.eliteOnKill = function (e) {
    var self = this;
    if (this.hasElite(e, 'fire')) {
      this.addBurst(e, '#ff6020', 'boom');
      this.addText(e, S.t('爆炸!'), '#ff6020', 1.2, -0.6);
      this.sound('boom', e);
      this.alive(1 - e.side).forEach(function (o) {
        if (cheb(o.x, o.y, e.x, e.y) > 1) return;
        self.applyDamage(o, Math.max(1, Math.round(o.maxHp * 0.15 * self.aoeMul(o))), '#ff8040');
        if (!o.dead) self.applyBurn(e, o, { ratio: 0.5, dur: 4 });
      });
    }
    if (e.side !== 1 || !this.lootFound) return;
    var rare = Math.min(0.6, 0.25 * (1 + this.mf / 100));   // 尋寶提高稀有的機率
    var q = e.brute ? (this.rng() < Math.min(0.5, 0.25 * (1 + this.mf / 100)) ? 'unique' : 'rare') : this.rng() < rare ? 'rare' : 'magic';   // 強敵必掉稀有以上
    var item = S.makeItem({ ilvl: this.ilvl + (e.brute ? 2 : 0), quality: q });
    var info = S.itemInfo(item), color = S.QUALITIES[info.q].color;
    this.lootFound.push(item);
    this.addText(e, info.name, color, 1.6, -1.1);
    this.notify(S.t('擊倒精英 ') + e.name + S.t('！獲得【') + S.QUALITIES[info.q].name + S.t('】') + info.name, color);
    this.sound('loot_' + info.q, e);
  };

  // 吸血：造成傷害後回復
  B.eliteOnHit = function (u, dmg) {
    if (!this.hasElite(u, 'vampire') || u.dead) return;
    u.hp = Math.min(u.maxHp, u.hp + dmg * 0.25);
  };

  // 召喚：第一次有敵人靠近時，在身邊叫出兩隊同兵種的援兵
  B.eliteThink = function (u, enemies) {
    if (!this.hasElite(u, 'summoner') || u.summoned) return;
    if (!enemies.some(function (e) { return cheb(e.x, e.y, u.x, u.y) <= 6; })) return;
    u.summoned = true;
    var n = 0;
    for (var r = 1; r <= 3 && n < 2; r++) {
      for (var y = u.y - r; y <= u.y + r && n < 2; y++) {
        for (var x = u.x - r; x <= u.x + r && n < 2; x++) {
          if (cheb(x, y, u.x, u.y) !== r || !this.isFree(x, y, null) || this.chestAt(x, y)) continue;
          var m = this.addUnit(u.side, u.type, x, y, this.armies[u.side]);
          m.camp = u.camp;
          m.area = u.area;          // 洞穴裡叫出的援兵也在洞穴裡 (沒設的話會變成卡在原地、看不到的幽靈)
          m.awake = true;
          m.engaged = true;
          this.order.push(m.id);
          if (this.campLeft && u.camp != null) this.campLeft[u.camp]++;
          this.addBurst(m, '#c080ff');
          n++;
        }
      }
    }
    if (n) {
      this.addText(u, S.t('召喚!'), '#c080ff', 1.2, -0.6);
      this.notify(u.name + S.t(' 叫出了援兵！'), '#c080ff');
      this.sound('summon', u);
    }
  };

  // ======================= 神壇 (探索模式) =======================
  S.SHRINES = {
    war:     { name: S.t('戰神壇'), color: '#ff6040', desc: S.t('全軍攻擊 +30%，60 秒') },
    guard:   { name: S.t('守護壇'), color: '#60a0ff', desc: S.t('全軍防禦 +40%，60 秒') },
    heal:    { name: S.t('回春壇'), color: '#60ff90', desc: S.t('全軍兵力全滿，一隊陣亡士兵歸隊') },
    exp:     { name: S.t('經驗壇'), color: '#80e0ff', desc: S.t('這場戰鬥的經驗值 +50%') },
    fortune: { name: S.t('財寶壇'), color: '#f8d838', desc: S.t('立刻獲得一件稀有裝備') },
    command: { name: S.t('軍令壇'), color: '#e070ff', desc: S.t('軍令全滿，計策冷卻歸零') }
  };
  S.SHRINE_KEYS = Object.keys(S.SHRINES);

  B.shrineAt = function (x, y) {
    var list = this.shrines || [];
    for (var i = 0; i < list.length; i++) if (list[i].x === x && list[i].y === y) return list[i];
    return null;
  };

  B.touchShrine = function (u, sh) {
    if (sh.used || u.side !== 0) return;
    sh.used = true;
    var def = S.SHRINES[sh.type], self = this, mine = this.alive(0);
    if (sh.type === 'war') mine.forEach(function (a) { self.addBuff(a, { kind: 'stat', stat: 'atk', mul: 1.3, t: 60 }); });
    if (sh.type === 'guard') mine.forEach(function (a) { self.addBuff(a, { kind: 'stat', stat: 'def', mul: 1.4, t: 60 }); });
    if (sh.type === 'heal') { mine.forEach(function (a) { a.hp = a.maxHp; }); this.reinforce(); }
    if (sh.type === 'exp') this.expBonus = (this.expBonus || 0) + 0.5;
    if (sh.type === 'fortune') this.lootFound.push(S.makeItem({ ilvl: this.ilvl, quality: 'rare' }));
    if (sh.type === 'command') { this.command[0] = S.COMMAND.MAX; this.tacticCd[0] = {}; this.globalCd[0] = 0; }
    mine.forEach(function (a) { if (cheb(a.x, a.y, u.x, u.y) <= 6) self.addBurst(a, def.color); });
    this.addText(u, def.name, def.color, 1.8, -0.6);
    this.notify(S.t('啟動') + def.name + S.t('：') + def.desc, def.color);
    this.sound('shrine', u);
  };

  // ======================= 自動探索 =======================
  // 玩家的主將沒有被操控時，自己挑下一個目標走過去 (途中照常迎擊看得到的敵人)：
  //   clear：先把地圖探索完 (寶箱、探索點、神壇、敵營、洞穴、迷霧)，最後才去打敵將
  //   boss ：直接去找敵將
  S.AUTO_EXPLORE = { off: S.t('關'), clear: S.t('探索優先'), boss: S.t('直取敵將') };

  function sleepingBoss(b, e) { return e.side === 1 && e.camp === 0 && !e.awake; }
  // 會不會吵醒敵將 / 強敵：探索優先時繞開
  B.autoDanger = function (x, y) {
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (e.dead || e.side !== 1 || e.awake || !this.here(e)) continue;
      if (e.camp === 0 && cheb(x, y, e.x, e.y) <= (e.aggro || S.EXPLORE.AGGRO) + 5) return true;   // 留一點距離：附近打起來也會吵醒敵將
      if (e.brute && cheb(x, y, e.x, e.y) <= (e.aggro || 3) + 2) return true;
    }
    return false;
  };
  // 敵將 (camp 0 的主將，沒有就挑一個 camp 0 的兵)
  B.bossUnit = function () {
    var any = null;
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (e.dead || e.side !== 1 || e.camp !== 0) continue;
      if (e.isGeneral) return e;
      any = any || e;
    }
    return any;
  };
  B.bossHere = function () { var b = this.bossUnit(); return b && this.here(b) ? b : null; };
  // 從目前的區域要走哪個出入口才會到 target 區域 (區域之間的 BFS)
  B.portalToward = function (target) {
    var prev = {}, q = [this.area], self = this;
    prev[this.area] = -1;
    for (var h = 0; h < q.length; h++) {
      var a = q[h];
      if (a === target) break;
      (this.areas[a].portals || []).forEach(function (p) { if (prev[p.to] === undefined && self.areas[p.to]) { prev[p.to] = a; q.push(p.to); } });
    }
    if (prev[target] === undefined || target === this.area) return null;
    var c = target;
    while (prev[c] !== this.area) c = prev[c];
    return (this.portals || []).filter(function (p) { return p.to === c; })[0] || null;
  };

  // 挑下一個目標 { x, y, kind, ref, portal }
  B.autoPick = function (g, mode) {
    var self = this, field = this.distanceField(g.x, g.y), seen = this.seen, best = null, bestD = Infinity;
    function consider(x, y, kind, ref, extra) {
      var d = field[self.idx(x, y)];
      if (kind === 'enemy') {       // 敵人站的格子：看旁邊一格
        d = -1;
        for (var k = 0; k < 8; k++) {
          var nx = x + [1, -1, 0, 0, 1, 1, -1, -1][k], ny = y + [0, 0, 1, -1, 1, -1, 1, -1][k];
          if (self.inBounds(nx, ny)) { var v = field[self.idx(nx, ny)]; if (v >= 0 && (d < 0 || v < d)) d = v; }
        }
      }
      if (d < 0 || self.autoSkipped(ref || (x + ',' + y))) return;
      d += extra || 0;
      if (d < bestD) { bestD = d; best = { x: x, y: y, kind: kind, ref: ref }; }
    }
    var area = this.areas[this.area];
    if (mode === 'boss') {
      var boss = this.bossHere();
      if (boss) { consider(boss.x, boss.y, 'enemy', boss); if (best) return best; }
    } else {
      this.chests.forEach(function (c) { if (c.open && seen[self.idx(c.x, c.y)] && !self.autoDanger(c.x, c.y)) consider(c.x, c.y, 'chest', c); });
      (this.shrines || []).forEach(function (sh) { if (!sh.used && seen[self.idx(sh.x, sh.y)] && !self.autoDanger(sh.x, sh.y)) consider(sh.x, sh.y, 'shrine', sh); });
      this.units.forEach(function (e) {
        if (e.dead || e.side !== 1 || !self.here(e) || e.camp === 0 || e.brute || e.passive || !seen[self.idx(e.x, e.y)]) return;
        if (self.autoDanger(e.x, e.y)) return;
        consider(e.x, e.y, 'enemy', e);
      });
      (this.mechs || []).forEach(function (m) {     // 拉桿、瞭望台
        if ((m.type === 'lever' || m.type === 'tower') && !m.used && seen[self.idx(m.x, m.y)] && !self.autoDanger(m.x, m.y)) consider(m.x, m.y, 'mech', m, m.type === 'tower' ? -6 : 0);
      });
      (this.portals || []).forEach(function (p) {   // 還沒去過的洞穴 / 迷宮
        var to = self.areas[p.to];
        if (to && !to.autoVisited && seen[self.idx(p.x, p.y)]) consider(p.x, p.y, 'portal', p, 4);
      });
      if (!best) {                  // 看得到的都處理完了：往最近的迷霧走
        var W = this.cols, fd = Infinity, fi = -1;
        for (var i = 0; i < field.length; i++) {
          var d = field[i];
          if (d > 0 && !seen[i] && d < fd && !this.autoDanger(i % W, (i / W) | 0) && !this.autoSkipped((i % W) + ',' + ((i / W) | 0))) { fd = d; fi = i; }
        }
        if (fi >= 0) best = { x: fi % W, y: (fi / W) | 0, kind: 'fog' };
      }
      if (best) return best;
      area.autoDone = true;         // 這個區域探索完了
      var boss2 = this.bossHere();
      if (boss2) { consider(boss2.x, boss2.y, 'enemy', boss2); if (best) return best; }
    }
    // 這個區域沒事了：先去還沒探索完的區域 (探索優先)，再往敵將所在的區域走
    var self2 = this;
    if (mode !== 'boss') {
      for (var ai = 0; ai < this.areas.length && !best; ai++) {
        if (ai === this.area || this.areas[ai].autoDone) continue;
        var hop = this.portalToward(ai);
        if (hop) consider(hop.x, hop.y, 'portal', hop);
      }
      if (best) return best;
    }
    var bu = this.bossUnit(), hop2 = bu && this.portalToward(bu.area || 0);
    if (hop2) consider(hop2.x, hop2.y, 'portal', hop2);
    return best;
  };

  B.autoSkipped = function (k) {
    var now = this.time;
    this.autoSkip = (this.autoSkip || []).filter(function (s) { return s.t > now; });
    return this.autoSkip.some(function (s) { return s.k === k; });
  };
  // 沿著「到目標的距離場」(不管單位) 走一步；擋路的是自己沒在動的士兵就換位置
  B.autoStep = function (g, goal) {
    if (!goal.field || goal.field.length !== this.cols * this.rows) goal.field = this.distanceField(goal.x, goal.y);
    var f = goal.field, cur = f[this.idx(g.x, g.y)], best = null, bestD = cur < 0 ? Infinity : cur;
    for (var d = 0; d < 8; d++) {
      var dx = [1, -1, 0, 0, 1, 1, -1, -1][d], dy = [0, 0, 1, -1, 1, -1, 1, -1][d], nx = g.x + dx, ny = g.y + dy;
      if (!this.inBounds(nx, ny)) continue;
      var v = f[this.idx(nx, ny)];
      if (v < 0 || v >= bestD) continue;
      if (this.canStep(g.x, g.y, dx, dy, g, false) || (this.canSwap(g, nx, ny) && this.canStep(g.x, g.y, dx, dy, g, true))) { bestD = v; best = [nx, ny]; }
    }
    if (!best) return false;
    this.moveTo(g, best[0], best[1]);
    return true;
  };
  B.autoValid = function (goal) {
    if (!goal) return false;
    if (goal.kind === 'chest') return goal.ref.open;
    if (goal.kind === 'shrine' || goal.kind === 'mech') return !goal.ref.used;
    if (goal.kind === 'enemy') { if (goal.x !== goal.ref.x || goal.y !== goal.ref.y) goal.field = null; goal.x = goal.ref.x; goal.y = goal.ref.y; return !goal.ref.dead && this.here(goal.ref); }
    if (goal.kind === 'fog') return !this.seen[this.idx(goal.x, goal.y)];
    return true;
  };

  // 由 exploreThink 呼叫：附近沒有敵人時；回傳 true 表示已處理 (移動或等待)
  B.autoExplore = function (g) {
    var mode = this.autoExploreMode && this.autoExploreMode[0];
    if (!mode || mode === 'off' || g.held || g.order) return false;
    this.areas[this.area].autoVisited = true;
    if (this.armyLagging(g)) {      // 等部隊跟上 (窄路上擠成一排時最多等 3 秒，不然會互相卡住)
      g.lagT = (g.lagT || 0) + 0.25;
      if (g.lagT < 3) { g.thinkCd = 0.25; return true; }
      if (g.lagT > 6) g.lagT = 0;
    } else g.lagT = 0;
    var mine = this.alive(0).filter(this.here, this), hp = 0, mx = 0;   // 兵力太低：原地休息回復 (非戰鬥時會慢慢回兵)
    mine.forEach(function (a) { hp += a.hp; mx += a.maxHp; });
    if ((g.hp < g.maxHp * 0.55 || hp < mx * 0.5) && !g.resting && this.time >= (g.restBan || 0)) {
      this.addText(g, S.t('休整'), '#80c0ff', 1.0, -0.6);
      g.resting = true; g.restHp = hp; g.restT = this.time + 5;
    }
    if (g.resting) {
      if (g.hp >= g.maxHp * 0.9 && hp >= mx * 0.85) g.resting = false;
      else if (this.time >= g.restT) {             // 5 秒沒回多少 (附近還有醒著的敵人)：別乾等
        if (hp < g.restHp + mx * 0.03) { g.resting = false; g.restBan = this.time + 20; }
        else { g.restHp = hp; g.restT = this.time + 5; }
      }
      if (g.resting) { g.thinkCd = 0.5; return true; }
    }
    var goal = this.autoGoal;
    if (!this.autoValid(goal) || goal.area !== this.area || this.time >= this.autoGoalT) {
      goal = this.autoGoal = this.autoPick(g, mode);
      if (goal) goal.area = this.area;
      this.autoGoalT = this.time + 2;
    }
    if (!goal) return false;
    if (goal.kind === 'portal' && cheb(g.x, g.y, goal.x, goal.y) <= 1) {   // 到了入口 (或入口被自己人站住)
      if (this.time >= this.travelReady) { this.autoGoal = null; this.travel(goal.ref); }
      g.thinkCd = 0.2;
      return true;
    }
    if (goal.kind === 'enemy' && cheb(g.x, g.y, goal.x, goal.y) <= 1) { this.autoGoalT = 0; return false; }
    // 敵人：走到旁邊；迷霧：走到附近就看得到了 (那格可能站著還沒看到的敵人)；寶箱 / 神壇 / 入口：踩上去
    var reach = goal.kind === 'enemy' ? 1 : goal.kind === 'fog' ? 2 : 0;
    if (reach && cheb(g.x, g.y, goal.x, goal.y) <= reach) { this.autoGoalT = 0; g.thinkCd = 0.2; return goal.kind !== 'enemy'; }
    if (!this.autoStep(g, goal)) {
      g.blockT = (g.blockT || 0) + 0.3; g.thinkCd = 0.3;
      if (g.blockT > 3) {           // 一直走不過去：這個目標先跳過
        (this.autoSkip = this.autoSkip || []).push({ k: goal.ref || (goal.x + ',' + goal.y), t: this.time + 20 });
        this.autoGoal = null; g.blockT = 0;
      }
    } else g.blockT = 0;
    return true;
  };
})(window.Sango);
