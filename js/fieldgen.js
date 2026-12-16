/*
 * 隨機戰場 (天下模式)：依兩座城的相對位置與沿途地理產生 32×22 的戰場
 *
 *   S.genField(g) → { map, towers: [[x, y]], gates: [[x, y]], leftSide, shift: [我方, 敵方], desc }
 *   g = { seed, attacker: 0|1 (哪一方是攻方), attackerLeft (攻方從西邊來), north (攻方在北邊的程度 -1..1),
 *         castle: null | 'city' | 'capital' | 'pass', towers, moat, river, mount (0..1), south (0..1), west (0..1) }
 *
 * 先以「攻方在左、守方在右」產生，攻方從東邊來就左右翻轉。
 * 地圖字元：'.' 平地  'W' 城牆  '#' 岩石  'T' 樹木  'f' 森林  's' 沼澤  '~' 河水  '=' 橋 / 淺灘
 * 城門與箭塔是守方的建築單位 (structure)，佔住城牆上的缺口：打倒城門 (或箭塔) 才進得了城
 */
(function (S) {
  'use strict';

  var COLS = 32, ROWS = 22;

  function mulberry(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  S.genField = function (g) {
    var best = null;
    for (var tries = 0; tries < 8; tries++) {
      var f = build(g, mulberry((g.seed | 0) + tries * 977), tries);
      if (connected(f)) { best = f; break; }
    }
    if (!best) best = build(g, mulberry(g.seed | 0), 99);   // 障礙全拿掉的保底版本
    // 攻方從東邊來：左右翻轉
    if (!g.attackerLeft) {
      best.grid = best.grid.map(function (row) { return row.slice().reverse(); });
      var mx = function (p) { return [COLS - 1 - p[0], p[1]]; };
      best.towers = best.towers.map(mx); best.gates = best.gates.map(mx); best.outside = best.outside.map(mx);
    }
    var leftSide = g.attackerLeft ? g.attacker : 1 - g.attacker;
    var shift = [0, 0];
    shift[g.attacker] = best.attShift; shift[1 - g.attacker] = best.defShift;
    return { map: best.grid.map(function (r) { return r.join(''); }), towers: best.towers, gates: best.gates, outside: best.outside,
             defender: 1 - g.attacker,
             leftSide: leftSide, shift: shift, desc: best.desc };
  };

  function build(g, rng, tries) {
    var grid = [], x, y, i;
    for (y = 0; y < ROWS; y++) { grid.push([]); for (x = 0; x < COLS; x++) grid[y].push('.'); }
    function set(x, y, ch) { if (x >= 0 && y >= 0 && x < COLS && y < ROWS) grid[y][x] = ch; }
    function get(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS ? grid[y][x] : 'W'; }
    var calm = tries >= 99 ? 0 : Math.max(0, 1 - tries * 0.15);   // 連不通就重試，障礙越來越少
    var desc = [];
    // 攻方在北邊：攻方往上、城往下 (反之亦然)
    var north = Math.max(-1, Math.min(1, g.north || 0));
    var cs = g.castle && g.castle !== 'pass' ? Math.round(north) : Math.round(north * 2);   // 城的上下位移 (攻方在北 → 城偏南)
    var attShift = -Math.round(north * 3);
    var towers = [], gates = [];
    var zoneL = 8, zoneR = COLS - 9;           // 兩邊布陣區 (不放障礙)

    // ---- 城 / 關 ----
    if (g.castle === 'pass') {
      var px = 21, gy = 10 + cs;
      for (y = 0; y < ROWS; y++) set(px, y, 'W');
      gates.push([px, gy], [px, gy + 1]);
      [gy - 5, gy + 6, gy - 9, gy + 10, gy - 2, gy + 3].slice(0, g.towers || 0).forEach(function (ty) {
        if (ty >= 0 && ty < ROWS) towers.push([px, ty]);
      });
      // 關隘夾在山谷裡：上下兩側是岩壁
      for (x = 10; x < px; x++) {
        var dTop = 2 + ((rng() * 2) | 0), dBot = 2 + ((rng() * 2) | 0);
        if (x > 14) { dTop++; dBot++; }
        for (y = 0; y < dTop; y++) set(x, y, '#');
        for (y = ROWS - dBot; y < ROWS; y++) set(x, y, '#');
      }
      zoneR = px;
      desc.push(S.t('關隘：城牆橫跨山谷，只有中間一道關門'));
    } else if (g.castle) {
      var fx = 22, y0 = 2 + cs, y1 = 19 + cs, cy = 10 + cs;
      for (y = y0; y <= y1; y++) set(fx, y, 'W');
      for (x = fx; x < COLS; x++) { set(x, y0, 'W'); set(x, y1, 'W'); }
      gates.push([fx, cy], [fx, cy + 1]);
      if (g.castle === 'capital') {             // 都城：雙層城牆、兩道城門 (甕城)
        for (y = cy - 2; y <= cy + 3; y++) set(fx - 1, y, 'W');
        set(fx - 1, cy - 2, 'W'); set(fx - 1, cy + 3, 'W');
        for (x = fx - 3; x < fx; x++) { set(x, cy - 2, 'W'); set(x, cy + 3, 'W'); }
        for (y = cy - 2; y <= cy + 3; y++) set(fx - 3, y, 'W');
        gates.push([fx - 3, cy], [fx - 3, cy + 1]);
        for (y = cy - 1; y <= cy + 2; y++) { set(fx - 1, y, '.'); set(fx - 2, y, '.'); }
        desc.push(S.t('都城：城門外還有一圈甕城，要連破兩道門'));
      } else desc.push(S.t('城池：四面城牆，正面一道城門'));
      var spots = [[fx, cy - 4], [fx, cy + 5], [fx, y0], [fx, y1], [fx, cy - 7], [fx, cy + 8]];
      spots.slice(0, g.towers || 0).forEach(function (p) { towers.push(p); });
      if (g.moat) {                             // 護城河：城門前一座橋
        for (y = y0 - 1; y <= y1 + 1; y++) set(fx - (g.castle === 'capital' ? 5 : 2), y, '~');
        set(fx - (g.castle === 'capital' ? 5 : 2), cy, '='); set(fx - (g.castle === 'capital' ? 5 : 2), cy + 1, '=');
        desc.push(S.t('城外有護城河，只能從橋上過去'));
      }
      zoneR = fx - (g.castle === 'capital' ? 6 : 3);
    }
    gates.concat(towers).forEach(function (p) { set(p[0], p[1], '.'); });   // 城門、箭塔所在的格子是空的 (由建築單位佔住)

    // ---- 沿途的河 (兩城之間隔著大河)：中間一條縱向的河，兩三處淺灘 ----
    var left = zoneL, right = Math.min(zoneR - 2, COLS - 9);
    if (g.river && calm > 0) {
      var rx = Math.round((left + right) / 2) - 1, fords = [];
      var nf = 2 + ((rng() * 2) | 0);
      for (i = 0; i < nf; i++) fords.push(2 + Math.floor((i + 0.2 + rng() * 0.6) * (ROWS - 4) / nf));
      for (y = 0; y < ROWS; y++) {
        if (y > 0 && rng() < 0.3) rx += rng() < 0.5 ? -1 : 1;
        rx = Math.max(left + 1, Math.min(right - 2, rx));
        var ford = fords.some(function (fy) { return Math.abs(fy - y) <= 0; }) || fords.some(function (fy) { return fy + 1 === y; });
        set(rx, y, ford ? '=' : '~'); set(rx + 1, y, ford ? '=' : '~');
      }
      desc.push(S.t('兩軍之間隔著一條河，只能從淺灘渡河'));
    }

    // ---- 山地：岩石群；南方：森林、沼澤；北方：平原 ----
    function blob(ch, n, size, avoid) {
      for (var k = 0; k < n; k++) {
        var bx = left + ((rng() * (right - left)) | 0), by = (rng() * ROWS) | 0, len = 1 + ((rng() * size) | 0);
        for (var j = 0; j < len; j++) {
          if (get(bx, by) === '.' && !(avoid && near(bx, by))) set(bx, by, ch);
          if (rng() < 0.5) bx += rng() < 0.5 ? -1 : 1; else by += rng() < 0.5 ? -1 : 1;
        }
      }
    }
    function near(x0, y0) {                     // 城門前留空地
      return gates.some(function (p) { return Math.abs(p[0] - x0) <= 3 && Math.abs(p[1] - y0) <= 2; });
    }
    var rocks = Math.round((g.mount || 0) * 9 * calm + rng() * 2 * calm);
    blob('#', rocks, 4, true);
    if (g.mount > 0.4) desc.push(S.t('山地：岩石遮蔽，路線曲折'));
    var forest = Math.round(((g.south || 0) * 6 + 1.5) * calm);
    blob('f', forest, 7, false);
    blob('T', Math.round((g.south || 0) * 4 * calm), 3, true);
    if (g.south > 0.5) {
      blob('s', Math.round(2 * calm + (g.river ? 2 : 0)), 5, true);
      desc.push(S.t('南方：森林與沼澤多，移動不便'));
    } else if ((g.south || 0) < 0.2 && (g.mount || 0) < 0.3) desc.push(S.t('北方平原：開闊，利於騎兵'));

    // 守方的步兵、騎兵在城外列陣 (城門前方)；弓兵與主將留在城裡
    var outside = [];
    if (gates.length) {
      var gx = gates[gates.length - 1][0], gy0 = gates[gates.length - 1][1];
      var x1 = gx - (g.moat ? 3 : 2) - (g.castle === 'capital' && g.moat ? 0 : 0), x0 = x1 - 4;
      for (x = x0; x <= x1; x++) for (y = 1; y < ROWS - 1; y++) {
        var ch = get(x, y);
        if (ch === '.' || ch === 'f' || ch === 's') outside.push([x, y]);
      }
      outside.sort(function (a, b) {
        return (Math.abs(a[1] - gy0 - 0.5) + Math.abs(a[0] - x1) * 0.7) - (Math.abs(b[1] - gy0 - 0.5) + Math.abs(b[0] - x1) * 0.7);
      });
    }
    return { grid: grid, towers: towers, gates: gates, outside: outside, attShift: attShift, defShift: g.castle ? cs : -attShift, desc: desc };
  }

  // 攻方布陣區能不能走到守方 (城門與箭塔當成可通過；淺灘、平地、森林、沼澤可走)
  function connected(f) {
    var grid = f.grid, seen = {}, q = [], open = {};
    f.gates.concat(f.towers).forEach(function (p) { open[p[0] + ',' + p[1]] = 1; });
    function pass(x, y) {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
      var ch = grid[y][x];
      return open[x + ',' + y] || !(ch === 'W' || ch === '#' || ch === 'T' || ch === '~');
    }
    for (var y = 0; y < ROWS; y++) if (pass(1, y)) { q.push([1, y]); seen[1 + ',' + y] = 1; }
    for (var h = 0; h < q.length; h++) {
      for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
        if (dx && dy) continue;
        var nx = q[h][0] + dx, ny = q[h][1] + dy, k = nx + ',' + ny;
        if (seen[k] || !pass(nx, ny)) continue;
        seen[k] = 1; q.push([nx, ny]);
      }
    }
    // 守方主將的位置 (右邊第 2 欄、中間) 要能走到；布陣區不能被擋住太多
    return !!seen[(COLS - 2) + ',' + 10] || !!seen[(COLS - 2) + ',' + 11] || !!seen[(COLS - 2) + ',' + 9] || !!seen[(COLS - 2) + ',' + 12];
  }
})(window.Sango);
