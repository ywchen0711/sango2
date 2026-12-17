/*
 * 探索地圖的機關與互動 (不依賴 DOM，可在 Node 中模擬)
 *   機關寶庫：城牆圍起來的小寶庫，門關著；地圖上某處的拉桿拉下去才會打開
 *   火藥桶：擋路的桶子，點一下 (附近要有我軍) 點燃引信，幾秒後爆炸，炸傷附近所有人；火計也會引爆，會連鎖
 *   傳送陣：成對的法陣，主將停在上面 (WASD 或點它) 全軍傳送到另一個
 *   瞭望台：我軍走上去，四周一大片迷霧全部揭開
 */
(function (S) {
  'use strict';

  function cheb(ax, ay, bx, by) { return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); }

  S.MECHS = {
    lever:  { name: S.t('機關拉桿'), color: '#e0a040', desc: S.t('走上去拉下拉桿，打開附近的機關寶庫') },
    gate:   { name: S.t('寶庫鐵閘'), color: '#a0a0b0', desc: S.t('關著的鐵閘，要找到地圖上的拉桿才能打開') },
    barrel: { name: S.t('火藥桶'), color: '#ff6020', desc: S.t('點一下點燃引信（附近要有我軍），3 秒後爆炸，炸傷周圍 2 格內所有人；火計也會引爆') },
    tele:   { name: S.t('傳送陣'), color: '#60e0ff', desc: S.t('主將停在上面，全軍傳送到成對的另一個傳送陣（點一下讓主將走過去）') },
    tower:  { name: S.t('瞭望台'), color: '#f0d070', desc: S.t('我軍走上去，四周一大片迷霧全部揭開') }
  };
  S.MECH_COUNTS = { vaults: 2, barrels: 5, teles: 2, towers: 3 };   // 野外 180x120 的數量 (小地圖按面積縮小)
  var FUSE = 3, BLAST = 2;

  // ======================= 產生 (explore.js 的 makeExplore 呼叫) =======================
  // o: { g 地圖 (可修改), P placer, rng, start, boss, centers 敵營中心, chests, AK, wallCh, mul }
  S.placeMechs = function (o) {
    var g = o.g, P = o.P, rng = o.rng, mechs = [], K = S.MECH_COUNTS, mul = o.mul == null ? 1 : o.mul;
    function n(base) { return Math.max(0, Math.round(base * mul * Math.sqrt(o.AK))); }
    function allOk(cx, cy, r) {
      for (var y = cy - r; y <= cy + r; y++) for (var x = cx - r; x <= cx + r; x++) if (!P.okCell(x, y)) return false;
      return true;
    }
    function takeBox(cx, cy, r) { for (var y = cy - r; y <= cy + r; y++) for (var x = cx - r; x <= cx + r; x++) P.take(x, y); }
    var keep = [{ x: o.start.x, y: o.start.y, gap: 16 }, { x: o.boss.x, y: o.boss.y, gap: 16 }];
    function far(list, gap) { return list.map(function (m) { return { x: m.x, y: m.y, gap: gap }; }); }

    // ---- 機關寶庫 + 拉桿 ----
    var vaults = [];
    for (var tries = 0; vaults.length < n(K.vaults) && tries < 60; tries++) {
      var c = P.spot(rng, keep.concat(far(vaults, 30), far(o.chests, 6)));
      if (!c || !allOk(c.x, c.y, 4)) continue;
      var sides = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(function (d) { return P.okCell(c.x + d[0] * 5, c.y + d[1] * 5); });
      if (!sides.length) continue;
      var sd = sides[Math.floor(rng() * sides.length)];
      // 拉桿：離寶庫 10–30 格
      var lever = null;
      for (var t = 0; t < 400 && !lever; t++) {
        var q = P.spot(rng, [{ x: c.x, y: c.y, gap: 10 }].concat(keep), 50);
        if (q && cheb(q.x, q.y, c.x, c.y) <= 30) lever = q;
      }
      if (!lever) continue;
      for (var y = c.y - 3; y <= c.y + 3; y++) for (var x = c.x - 3; x <= c.x + 3; x++) if (cheb(x, y, c.x, c.y) === 3) g[y][x] = o.wallCh;
      for (y = c.y - 2; y <= c.y + 2; y++) for (x = c.x - 2; x <= c.x + 2; x++) g[y][x] = '.';
      var gx = c.x + sd[0] * 3, gy = c.y + sd[1] * 3;
      g[gy][gx] = '.';
      takeBox(c.x, c.y, 4);
      P.take(lever.x, lever.y);
      var id = vaults.length;
      vaults.push(c);
      mechs.push({ type: 'gate', x: gx, y: gy, vault: id });
      mechs.push({ type: 'lever', x: lever.x, y: lever.y, vault: id });
      // 寶庫裡：一個稀有箱、一個裝備箱、一個金礦
      o.chests.push({ x: c.x, y: c.y, loot: true, quality: 'rare', vault: id });
      o.chests.push({ x: c.x - 2, y: c.y - 2, loot: true, vault: id });
      o.chests.push({ x: c.x + 2, y: c.y + 2, loot: false, poi: 'gold', vault: id });
    }

    // ---- 火藥桶：堆在敵營旁邊 (把敵人引過來再炸)；四周要空曠，才不會把路堵死 ----
    var camps = o.centers.slice().sort(function () { return rng() - 0.5; }).slice(0, n(K.barrels));
    camps.forEach(function (cc) {
      var made = 0;
      for (var t2 = 0; t2 < 60 && made < 2 + (rng() < 0.5 ? 1 : 0); t2++) {
        var bx = cc.x + Math.round((rng() * 2 - 1) * 5), by = cc.y + Math.round((rng() * 2 - 1) * 5);
        if (cheb(bx, by, cc.x, cc.y) < 2 || !allOk(bx, by, 1)) continue;
        if (mechs.some(function (m) { return m.type === 'barrel' && cheb(m.x, m.y, bx, by) < 2; })) continue;
        P.take(bx, by);
        mechs.push({ type: 'barrel', x: bx, y: by });
        made++;
      }
    });

    // ---- 傳送陣：成對，彼此離很遠 ----
    var pads = [];
    for (var p = 0; p < n(K.teles); p++) {
      var a = P.spot(rng, keep.concat(far(pads, 25)));
      if (!a) break;
      var b = null;
      for (var t3 = 0; t3 < 300 && !b; t3++) {
        var q2 = P.spot(rng, keep.concat(far(pads, 25), [{ x: a.x, y: a.y, gap: 55 }]), 30);
        if (q2) b = q2;
      }
      if (!b) break;
      P.take(a.x, a.y); P.take(b.x, b.y);
      pads.push(a, b);
      mechs.push({ type: 'tele', x: a.x, y: a.y, pair: p, to: { x: b.x, y: b.y } });
      mechs.push({ type: 'tele', x: b.x, y: b.y, pair: p, to: { x: a.x, y: a.y } });
    }

    // ---- 瞭望台 ----
    var towers = [];
    for (var w = 0; w < n(K.towers); w++) {
      var tw = P.spot(rng, [{ x: o.start.x, y: o.start.y, gap: 18 }, { x: o.boss.x, y: o.boss.y, gap: 12 }].concat(far(towers, 35)));
      if (!tw) break;
      P.take(tw.x, tw.y);
      towers.push(tw);
      mechs.push({ type: 'tower', x: tw.x, y: tw.y, r: 24 });
    }
    return mechs;
  };

  if (!S.Battle) return;
  var B = S.Battle.prototype;

  // 戰鬥開始：複製機關狀態；關著的門、火藥桶當成牆
  B.initMechs = function () {
    var self = this;
    this.areas.forEach(function (a) {
      a.mechs = (a.src.mechs || []).map(function (m) { return Object.assign({ used: false, open: false, fuse: 0 }, m); });
      a.mechs.forEach(function (m) { if (m.type === 'gate' || m.type === 'barrel') a.walls[m.y * a.cols + m.x] = true; });
    });
  };
  B.mechAt = function (x, y) {
    var list = this.mechs || [];
    for (var i = 0; i < list.length; i++) if (list[i].x === x && list[i].y === y && !list[i].gone) return list[i];
    return null;
  };

  // 單位走到某格 (battle.js 的 updateUnit 呼叫)；order：主將當時的命令 (傳送陣只在玩家讓主將停在上面時啟動)
  B.stepMech = function (u, order) {
    var m = this.mechAt(u.x, u.y);
    if (!m || u.side !== 0) return;
    var self = this, def = S.MECHS[m.type];
    if (m.type === 'lever' && !m.used) {
      m.used = true;
      var gate = this.mechs.filter(function (k) { return k.type === 'gate' && k.vault === m.vault; })[0];
      if (gate) {
        gate.open = true;
        this.walls[this.idx(gate.x, gate.y)] = false;
        this.effects.push({ fx: 'ring', x: gate.x, y: gate.y, color: def.color, t: 0, dur: 0.9 });
        // 讓玩家知道門在哪：把寶庫周圍揭開
        this.reveal(gate.x, gate.y, 5);
      }
      this.addText(u, S.t('喀啦！'), def.color, 1.4, -0.6);
      this.notify(S.t('拉下了機關拉桿：遠處傳來鐵閘升起的聲音，寶庫打開了！'), def.color);
      this.sound('shrine', u);
    } else if (m.type === 'tower' && !m.used) {
      m.used = true;
      this.reveal(m.x, m.y, m.r);
      this.addText(u, def.name, def.color, 1.4, -0.6);
      this.notify(S.t('登上瞭望台：四周的地形一覽無遺'), def.color);
      this.sound('shrine', u);
    } else if (m.type === 'tele' && u.isGeneral && order && this.time >= this.travelReady &&
               (order.kind === 'walk' || (order.kind === 'move' && order.x === u.x && order.y === u.y))) {
      this.travel({ to: this.area, tx: m.to.x, ty: m.to.y, tele: true });
      this.effects.push({ fx: 'ring', x: m.to.x, y: m.to.y, color: def.color, t: 0, dur: 0.9 });
      this.notify(S.t('傳送陣發動：全軍瞬間移動！'), def.color);
    }
  };

  // 揭開 (cx, cy) 周圍 r 格的迷霧
  B.reveal = function (cx, cy, r) {
    for (var y = cy - r; y <= cy + r; y++) for (var x = cx - r; x <= cx + r; x++) {
      if (!this.inBounds(x, y) || (x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r + r) continue;
      this.seen[this.idx(x, y)] = 1;
    }
  };

  // ---- 火藥桶 ----
  // 點燃：玩家點它 (附近 6 格內要有我軍)，或被火計 / 其他爆炸波及
  B.igniteBarrel = function (m, fuse) {
    if (!m || m.type !== 'barrel' || m.gone || (m.fuse > 0 && m.fuse <= (fuse || FUSE))) return false;
    m.fuse = fuse || FUSE;
    this.addText({ x: m.x, y: m.y, posX: function () { return m.x; }, posY: function () { return m.y; } }, S.t('嘶…'), '#ffb040', 1.0, -0.6);
    return true;
  };
  B.lightBarrel = function (side, m) {
    if (!m || m.type !== 'barrel' || m.gone || !this.seen[this.idx(m.x, m.y)]) return false;
    var near = this.alive(side).some(function (u) { return cheb(u.x, u.y, m.x, m.y) <= 6; });
    if (!near) return false;
    return this.igniteBarrel(m, FUSE);
  };
  B.updateMechs = function (dt) {
    var list = this.mechs || [], self = this;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type !== 'barrel' || m.gone || !(m.fuse > 0)) continue;
      m.fuse -= dt;
      if (m.fuse <= 0) this.explodeBarrel(m);
    }
  };
  B.explodeBarrel = function (m) {
    var self = this;
    m.gone = true; m.fuse = 0;
    this.walls[this.idx(m.x, m.y)] = false;
    this.effects.push({ fx: 'ring', x: m.x, y: m.y, color: '#ff6020', t: 0, dur: 0.7 });
    this.effects.push({ fx: 'zone', x: m.x, y: m.y, r: BLAST, color: '#ff6020', t: 0, dur: 0.8 });
    this.units.forEach(function (u) {
      if (u.dead || !self.here(u) || u.structure || cheb(u.x, u.y, m.x, m.y) > BLAST) return;
      var k = u.side === 0 ? 0.2 : (u.isGeneral || u.brute ? 0.15 : 0.45);   // 敵兵吃 45%，我軍 20%
      self.applyDamage(u, Math.max(1, Math.round(u.maxHp * k)), '#ff8040');
      if (!u.dead && !S.WEATHER[self.weather].noBurn) self.addBuff(u, { kind: 'burn', dps: Math.max(1, Math.round(u.maxHp * 0.02)), t: 3, tick: 1 });   // 著火
      if (!u.dead && !u.findBuff('stun')) { self.addBuff(u, { kind: 'stun', t: 0.8 }); }
    });
    (this.mechs || []).forEach(function (o) { if (o !== m && o.type === 'barrel' && !o.gone && cheb(o.x, o.y, m.x, m.y) <= BLAST) self.igniteBarrel(o, 0.35); });   // 連鎖爆炸
    this.notify(S.t('轟！火藥桶爆炸了！'), '#ff6020');
    this.sound('boom', m);
  };

  // 火計打到火藥桶旁邊：引爆
  var useTactic = B.useTactic;
  B.useTactic = function (side, id, tx, ty) {
    var ok = useTactic.apply(this, arguments);
    var tc = S.TACTICS && S.TACTICS[id];
    if (ok && this.explore && tc && tc.element === 'fire' && tx != null) {
      var self = this, r = (tc.radius || 1) + 1;
      (this.mechs || []).forEach(function (m) { if (m.type === 'barrel' && !m.gone && cheb(m.x, m.y, tx, ty) <= r) self.igniteBarrel(m, 0.5); });
    }
    return ok;
  };
})(window.Sango);
