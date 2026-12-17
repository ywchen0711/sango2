/*
 * 主迴圈與戰鬥介面（玩家固定是藍軍；關卡、營地流程在 js/campaign.js）
 */
(function (S) {
  'use strict';

  var canvas = document.getElementById('screen');
  var btnStart = document.getElementById('btn-start');
  var btnPause = document.getElementById('btn-pause');   // 戰場右上角的大暫停鈕
  var btnRetreat = document.getElementById('btn-retreat');
  var speedEl = document.getElementById('speed');
  var chkBars = document.getElementById('chk-bars');
  var chkAutoTac = document.getElementById('chk-autotac');
  var chkHold = document.getElementById('chk-hold'), lblHold = document.getElementById('lbl-hold');
  var selAuto = document.getElementById('sel-autoexp'), lblAuto = document.getElementById('lbl-autoexp');
  var btnSound = document.getElementById('btn-sound');
  var btnDash = document.getElementById('btn-dash');
  var btnWhirl = document.getElementById('btn-whirl');
  var btnRoar = document.getElementById('btn-roar');
  // 陣型按鈕依 S.STANCES 產生 (快捷鍵 = 定義裡的 key)
  var stanceBox = document.getElementById('stances'), stanceByCode = {};
  stanceBox.innerHTML = S.STANCE_KEYS.map(function (k) {
    stanceByCode['Key' + S.STANCES[k].key] = k;
    return '<button data-stance="' + k + '" class="tac">' + S.STANCES[k].name + '<kbd>' + S.STANCES[k].key + '</kbd></button>';
  }).join('');
  var stanceBtns = document.querySelectorAll('[data-stance]');
  var stanceKey = 'free';         // 我軍陣型 (下一場戰鬥沿用)
  var mouseWorld = null;          // 滑鼠所在的地圖座標 (格)，突進方向用
  var roster = document.getElementById('roster');
  var tacticsEl = document.getElementById('tactics');
  var tacInfo = document.getElementById('tac-info');
  var tacHint = document.getElementById('tac-hint');
  var btnGeneral = document.getElementById('btn-general');
  var btnCommand = document.getElementById('btn-command');
  var eventsEl = document.getElementById('events');

  var renderer = S.currentRenderer = new S.Renderer(canvas);   // S.currentRenderer：方便在主控台除錯
  var armies = S.DEFAULT_ARMIES.map(function (a) { return Object.assign({}, a, { units: a.units.slice() }); });
  var levels = null;
  var explore = null;             // 探索模式的地圖 (S.makeExplore)；一般戰鬥為 null
  var extra = {};                 // 其他戰鬥參數：eliteChance (敵兵成為精英的機率)、ilvl (掉落的物品等級)
  var battle, running = false, speed = 1, last = 0, acc = 0, tableT = 0;
  var active = false;             // 正式出征中 (營地預覽時為 false：不能下令、不能開始)
  var overFired = false;
  var rowById = {}, rosterSize = 0;
  var SIDE_NAMES = [S.t('我軍'), S.t('敵軍')];
  var SHORT = { spear: S.t('槍'), archer: S.t('弓'), cavalry: S.t('騎') };
  var humanSide = 0;              // 玩家固定操控藍軍
  var aiming = null;              // 正在瞄準的計策 id
  var commanding = false;         // 操控主將中：點地面移動、點敵人攻擊
  var mouseTile = null, hoverUnit = null;
  var hintT = 0, uiT = 0, logLen = -1;

  function newBattle() {
    renderer.manual = null;
    S.renderer = renderer;   // 測試用：鏡頭
    battle = S.currentBattle = new S.Battle(armies, { control: [true, false], autoTactics: [chkAutoTac.checked, false],
                                                      levels: levels, explore: explore,
                                                      eliteChance: extra.eliteChance, ilvl: extra.ilvl, mf: extra.mf, df: extra.df, siege: extra.siege, field: extra.field,
                                                      holdArchers: [chkHold.checked, false], autoExplore: [selAuto.value, 'off'] });
    lblAuto.hidden = !explore;   // S.currentBattle：方便在主控台除錯
    lblHold.hidden = !(battle.inside && battle.insideSide === humanSide);   // 只有我方守城時才顯示
    battle.setStance(humanSide, stanceKey);
    running = false;
    overFired = false;
    acc = 0;
    logLen = -1;
    cancelAim();
    setCommanding(false);
    buildRoster();
    updateUI();
    updateTactics();
    updateLog();
  }

  function updateUI() {
    btnStart.hidden = btnRetreat.hidden = !active;   // 速度與兵力條一直顯示，暫停 / 撤退只在戰鬥中
    btnStart.textContent = running ? S.t('⏸ 暫停（空白鍵）') : S.t('▶ 繼續（空白鍵）');
    btnPause.hidden = !active || battle.state === 'over';
    btnPause.textContent = running ? '⏸' : '▶';
    btnPause.classList.toggle('paused', !running);
    btnStart.disabled = battle.state === 'over';
    btnRetreat.disabled = battle.state === 'over';
  }

  // ======================= 計策列 =======================
  var tacButtons = {};
  document.getElementById('tac-buttons').innerHTML = S.TACTIC_IDS.map(function (id) {
    var tc = S.TACTICS[id];
    return '<button class="tac" data-tac="' + id + '" title="' + tc.desc + '"></button>';
  }).join('');
  S.TACTIC_IDS.forEach(function (id) {
    var btn = tacticsEl.querySelector('[data-tac="' + id + '"]');
    tacButtons[id] = btn;
    btn.addEventListener('click', function () { onTactic(id); });
  });
  btnGeneral.addEventListener('click', toggleGeneral);

  // ---- 主將技能與陣型 ----
  function doDash() {
    if (!canCommand()) return;
    var g = battle.generals[humanSide];
    if (!g || g.dead) return;
    var dx, dy;
    if (mouseWorld) { dx = mouseWorld.x - g.posX(); dy = mouseWorld.y - g.posY(); }
    else {                        // 沒有滑鼠 (觸控)：衝向最近的敵人
      var best = null, bd = 1e9;
      battle.alive(1 - humanSide).forEach(function (e) {
        var d = Math.max(Math.abs(e.x - g.x), Math.abs(e.y - g.y));
        if (d < bd && battle.isVisible(e.x, e.y)) { bd = d; best = e; }
      });
      dx = best ? best.x - g.x : g.facing; dy = best ? best.y - g.y : 0;
    }
    var why = battle.generalDash(humanSide, dx, dy);
    if (why) hint(S.GENERAL_SKILLS_DEF.dash.name + S.t('：') + why);
    updateTactics();
  }
  function doWhirl() {
    if (!canCommand()) return;
    var why = battle.generalWhirl(humanSide);
    if (why) hint(S.GENERAL_SKILLS_DEF.whirl.name + S.t('：') + why);
    updateTactics();
  }
  function doRoar() {
    if (!canCommand()) return;
    var why = battle.generalRoar(humanSide);
    if (why) hint(S.GENERAL_SKILLS_DEF.roar.name + S.t('：') + why);
    updateTactics();
  }
  function setStanceKey(k, user) {
    stanceKey = k;
    if (battle) battle.setStance(humanSide, k);
    Array.prototype.forEach.call(stanceBtns, function (b) { b.classList.toggle('on', b.dataset.stance === k); });
    if (user) { hint(S.t('陣型：') + S.STANCES[k].name + S.t('（') + S.STANCES[k].desc + S.t('）')); if (S.game.onSettings) S.game.onSettings(); }
  }
  btnDash.addEventListener('click', doDash);
  btnWhirl.addEventListener('click', doWhirl);
  btnRoar.addEventListener('click', doRoar);
  btnRoar.title = S.GENERAL_SKILLS_DEF.roar.desc;
  btnDash.title = S.GENERAL_SKILLS_DEF.dash.desc;
  btnWhirl.title = S.GENERAL_SKILLS_DEF.whirl.desc;
  Array.prototype.forEach.call(stanceBtns, function (b) {
    b.title = S.STANCES[b.dataset.stance].desc;
    b.addEventListener('click', function () { setStanceKey(b.dataset.stance, true); b.blur(); });
  });
  setStanceKey('free');
  btnCommand.addEventListener('click', function () { setCommanding(!commanding); updateTactics(); });

  function hint(text) { tacHint.textContent = text; hintT = 2.5; }

  function canCommand() { return active && battle.state === 'fighting'; }

  function onTactic(id) {
    if (!canCommand()) return;
    if (aiming === id) { cancelAim(); updateTactics(); return; }
    var why = battle.tacticBlocked(humanSide, id);
    if (why) { hint(S.TACTICS[id].name + S.t('：') + why); return; }
    if (S.TACTICS[id].target) {
      setCommanding(false);
      aiming = id;
      canvas.classList.add('aiming');
      hint(S.t('點選戰場上的目標位置施放「') + S.TACTICS[id].name + S.t('」（右鍵 / Esc 取消）'));
      updateAim();
    } else {
      battle.useTactic(humanSide, id);
    }
    updateTactics();
  }

  function cancelAim() {
    aiming = null;
    renderer.aim = null;
    canvas.classList.remove('aiming');
  }

  // 操控主將模式
  function setCommanding(on) {
    on = on && canCommand() && battle.generalAlive(humanSide);
    if (on && aiming) cancelAim();
    commanding = renderer.commanding = !!on;
    canvas.classList.toggle('commanding', commanding);
    if (on) hint(S.t('操控') + armies[humanSide].name + S.t('：點地面移動（右鍵 / Esc 結束）'));
  }

  function commandAt(tile, unit) {
    var ok;
    if (unit && unit.side !== humanSide) {
      ok = battle.commandGeneral(humanSide, { kind: 'attack', target: unit });
      hint(ok ? S.t('攻擊') + unit.name + S.t('！') : S.t('無法攻擊'));
    } else {
      ok = battle.commandGeneral(humanSide, { kind: 'move', x: tile.x, y: tile.y });
      hint(ok ? S.t('移動到指定位置') : S.t('無法移動到那裡'));
    }
  }

  function toggleGeneral() {
    if (!canCommand()) return;
    var g = battle.generals[humanSide];
    if (g && !g.dead) battle.orderGeneral(humanSide, !g.engaged);
    updateTactics();
  }

  function updateAim() {
    if (!aiming || !mouseTile) { renderer.aim = null; return; }
    var tc = S.TACTICS[aiming];
    renderer.aim = {
      x: mouseTile.x, y: mouseTile.y, radius: tc.radius, rx: tc.rx, ry: tc.ry, color: tc.color,
      targets: battle.tacticTargets(humanSide, aiming, mouseTile.x, mouseTile.y)
    };
  }

  function updateTactics() {
    tacticsEl.hidden = !active;
    if (!active) return;
    var side = humanSide;
    var g = battle.generals[side];
    var alive = battle.generalAlive(side);
    tacInfo.className = 'tac-info side' + side;
    tacInfo.textContent = armies[side].name + S.t('　軍令 ') +
      (alive ? Math.floor(battle.command[side]) : 0) + '/' + S.COMMAND.MAX;
    btnGeneral.innerHTML = (g && g.engaged ? S.t('主將待命') : S.t('主將出陣')) + '<kbd>Q</kbd>';
    btnGeneral.title = g && g.engaged ? S.t('主將退回後方待機，只反擊射程內的敵人') : S.t('主將親自上陣衝殺');
    btnGeneral.disabled = !alive || !canCommand();
    if (commanding && (!alive || !canCommand())) setCommanding(false);
    btnCommand.disabled = !alive || !canCommand();
    [['dash', btnDash], ['whirl', btnWhirl], ['roar', btnRoar]].forEach(function (p) {
      var def = S.GENERAL_SKILLS_DEF[p[0]], cd = battle.skillCooldown(side, p[0]);
      p[1].innerHTML = def.name + (cd > 0 ? '<small>' + Math.ceil(cd) + 's</small>' : '') + '<kbd>' + def.key + '</kbd>';
      p[1].disabled = !canCommand() || !!battle.skillBlocked(side, p[0]);
    });
    btnCommand.classList.toggle('aiming', commanding);
    S.TACTIC_IDS.forEach(function (id) {
      var tc = S.TACTICS[id];
      var cd = battle.tacticCd[side][id] || 0;
      var why = canCommand() ? battle.tacticBlocked(side, id) : '—';
      var btn = tacButtons[id];
      btn.innerHTML = tc.name + (cd > 0 ? '<small>' + Math.ceil(cd) + 's</small>' : '<small>' + tc.cost + S.t('令</small>')) +
        '<kbd>' + tc.key.toUpperCase() + '</kbd>';
      btn.disabled = !!why && aiming !== id;
      btn.classList.toggle('aiming', aiming === id);
    });
    if (aiming && battle.tacticBlocked(side, aiming)) cancelAim();
  }

  // 戰報：最新的在最上面
  function updateLog() {
    if (battle.log.length === logLen) return;
    logLen = battle.log.length;
    eventsEl.innerHTML = battle.log.slice(-6).reverse().map(function (l) { return '<li>' + l + '</li>'; }).join('');
  }

  // ---- 單位數值表 ----
  function skillCell(ids) {
    if (!ids.length) return '<td class="skill">—</td>';   // 士兵角色可能沒有物理或魔法技能 (四個技能都是另一類或被動)
    return '<td class="skill ' + S.SKILLS[ids[0]].kind + '">' + ids.map(function (id) {
      var sk = S.SKILLS[id];
      return '<span title="' + sk.desc + S.t('（MP ') + sk.mp + S.t('）">') + sk.name + '</span>';
    }).join(' ') + '</td>';
  }

  function buildRoster() {
    rowById = {};
    rosterSize = battle.units.length;
    roster.innerHTML = [0, 1].map(function (side) {
      var army = armies[side];
      var count = { spear: 0, archer: 0, cavalry: 0 };
      army.units.forEach(function (t) { var k = t.type || t; count[k] = (count[k] || 0) + 1; });
      var summary = S.UNIT_KINDS.concat(S.ENEMY_KINDS).filter(function (k) { return count[k]; })
        .map(function (k) { return (SHORT[k] || S.UNIT_TYPES[k].name) + '×' + count[k]; }).join(' ');
      var numbers = {};
      // 探索模式的敵軍太多，只列敵將
      var rows = battle.units.filter(function (u) { return u.side === side && (!explore || side === 0 || u.isGeneral); }).map(function (u) {
        var label = (u.isGeneral || u.named ? u.name : u.name + (numbers[u.type] = (numbers[u.type] || 0) + 1)) +
          (u.level ? ' <small class="lv">Lv' + u.level + '</small>' : '');
        return '<tr data-id="' + u.id + '"><td class="name">' + label + '</td>' +
          '<td class="hp"></td><td class="mp"></td>' +
          '<td>' + u.atk + '</td><td>' + u.def + '</td><td>' + u.int + '</td><td>' + u.spr + '</td>' +
          skillCell(u.physSkills) + skillCell(u.magicSkills) + '</tr>';
      }).join('');
      return '<section class="army side' + side + '"><h2>' + SIDE_NAMES[side] + S.t('・') + esc(army.name) +
        ' <small>' + summary + '</small></h2>' +
        S.t('<table><thead><tr><th>單位</th><th>HP</th><th>MP</th><th>攻擊</th><th>防禦</th><th>智力</th><th>精神</th>') +
        S.t('<th>物理特技</th><th>魔法特技</th></tr></thead><tbody>') + rows + '</tbody></table></section>';
    }).join('');

    Array.prototype.forEach.call(roster.querySelectorAll('tr[data-id]'), function (tr) {
      var id = Number(tr.dataset.id);
      rowById[id] = { tr: tr, hp: tr.querySelector('.hp'), mp: tr.querySelector('.mp') };
      tr.addEventListener('mouseenter', function () { setHighlight(id); });
      tr.addEventListener('mouseleave', function () { setHighlight(-1); });
    });
    refreshRoster();
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  function refreshRoster() {
    battle.units.forEach(function (u) {
      var row = rowById[u.id];
      if (!row) return;
      row.hp.textContent = Math.max(0, Math.ceil(u.hp)) + '/' + u.maxHp;
      row.mp.textContent = Math.floor(u.mp) + '/' + u.maxMp;
      row.tr.classList.toggle('dead', u.dead);
    });
  }

  function setHighlight(id) {
    if (renderer.highlightId === id) return;
    var old = rowById[renderer.highlightId];
    if (old) old.tr.classList.remove('hl');
    renderer.highlightId = id;
    if (rowById[id]) rowById[id].tr.classList.add('hl');
  }

  // 滑鼠位置 → 戰場格子與該處的單位 (點擊時也重算，手機點擊沒有 mousemove)
  // 探索模式加上鏡頭位移換成地圖座標；指到下方面板不算
  function screenPos(e) { return { x: e.offsetX / canvas.clientWidth * S.VIEW_W, y: e.offsetY / canvas.clientHeight * S.VIEW_H }; }
  function inMini(p) { var r = renderer.miniRect; return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
  // 點 / 拖曳小地圖：鏡頭改看那裡 (自由鏡頭)；按 M 或在小地圖按右鍵回到跟著主將
  function lookMini(p) {
    var r = renderer.miniRect;
    renderer.manual = { x: (p.x - r.x) / r.s, y: (p.y - r.y) / r.s };
  }
  function followGeneral() { if (renderer.manual) { renderer.manual = null; hint(S.t('鏡頭跟著主將')); } }
  function setZoom(z) {
    if (renderer.zoom === z) return;
    renderer.zoom = z;
    if (z === 1 && !explore) renderer.manual = null;
    hint(z > 1 ? S.t('鏡頭拉近（滾輪或 M 鍵看全場）') : S.t('看全場（滾輪或 M 鍵拉近）'));
    if (S.game.onSettings) S.game.onSettings();
  }
  var miniDrag = false;
  canvas.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    var p = screenPos(e);
    if (!inMini(p)) return;
    e.preventDefault(); miniDrag = true; lookMini(p);
    hint(S.t('自由鏡頭：按 M 或在小地圖按右鍵，回到跟著主將'));
  });
  window.addEventListener('mouseup', function () { miniDrag = false; });
  canvas.addEventListener('wheel', function (e) {
    if (!active || screenPos(e).y >= S.FIELD_H) return;
    e.preventDefault();
    setZoom(e.deltaY < 0 ? 2 : 1);
  }, { passive: false });
  function locate(e) {
    var p = screenPos(e), sx = p.x, sy = p.y, Z = renderer.viewZoom(battle);
    mouseTile = hoverUnit = null;
    if (sy >= S.FIELD_H || inMini(p)) return;
    var lx = sx / Z + renderer.cam.x, ly = sy / Z + renderer.cam.y;
    mouseWorld = { x: lx / S.TILE - 0.5, y: ly / S.TILE - 0.5 };
    var tx = Math.floor(lx / S.TILE), ty = Math.floor(ly / S.TILE);
    mouseTile = battle.inBounds(tx, ty) ? { x: tx, y: ty } : null;
    battle.units.forEach(function (u) {
      if (u.dead || !battle.here(u) || !battle.isVisible(u.x, u.y)) return;
      var x = u.posX() * S.TILE, y = u.posY() * S.TILE;
      if (lx >= x && lx < x + S.TILE && ly >= y && ly < y + S.TILE) hoverUnit = u;
    });
  }

  // 滑鼠指到戰場上的單位 → 表格對應列高亮；瞄準計策；指到寶箱 / 可操控的主將
  canvas.addEventListener('mousemove', function (e) {
    if (miniDrag) { lookMini(screenPos(e)); return; }
    locate(e);
    updateAim();
    renderer.hoverChest = mouseTile && active && !aiming && !commanding ? battle.chestAt(mouseTile.x, mouseTile.y) : null;
    var myGeneral = hoverUnit && hoverUnit === battle.generals[humanSide] && canCommand();
    canvas.classList.toggle('pointer', !!renderer.hoverChest || !!myGeneral);
    var hm = renderer.hoverMech = mouseTile && active && explore && !aiming && battle.mechAt && battle.mechAt(mouseTile.x, mouseTile.y);
    if (hm && !battle.seen[battle.idx(hm.x, hm.y)]) hm = renderer.hoverMech = null;
    if (hm) canvas.classList.add('pointer');
    var hp = renderer.hoverChest && renderer.hoverChest.poi && renderer.hoverChest.poi !== 'mimic' && S.POIS[renderer.hoverChest.poi];   // 探索點的說明
    canvas.title = hm ? S.MECHS[hm.type].name + '：' + S.MECHS[hm.type].desc + (hm.used ? S.t('（已使用）') : hm.open ? S.t('（已打開）') : '') :
                   hp ? hp.name + '：' + hp.desc + '（點一下派人過去）' : '';
    canvas.classList.toggle('commanding', commanding);
    canvas.classList.toggle('attack', !!hoverUnit && hoverUnit.side !== humanSide && canCommand() && !aiming);
    setHighlight(hoverUnit ? hoverUnit.id : -1);
  });
  canvas.addEventListener('mouseleave', function () {
    setHighlight(-1);
    mouseTile = hoverUnit = null;
    renderer.hoverChest = null;
    updateAim();
  });

  // 點擊：瞄準中 → 施放計策；操控主將中 → 移動 / 攻擊；點自己的主將 → 開始操控；點到寶箱 → 派最近的士兵去撿
  canvas.addEventListener('click', function (e) {
    if (inMini(screenPos(e))) return;   // 小地圖由 mousedown 處理
    locate(e);
    if (!canCommand() || !mouseTile) return;
    if (aiming) {
      if (battle.useTactic(humanSide, aiming, mouseTile.x, mouseTile.y)) { cancelAim(); hint(''); }
      else hint(S.t('範圍內沒有敵軍'));
      updateTactics();
      return;
    }
    var myGeneral = battle.generals[humanSide];
    if (hoverUnit && hoverUnit.side !== humanSide) {   // 左鍵點敵人：主將攻擊這個目標
      commandAt(mouseTile, hoverUnit);
      return;
    }
    var portal = explore && battle.portalAt(mouseTile.x, mouseTile.y);
    if (portal && battle.seen[battle.idx(portal.x, portal.y)]) {   // 點洞穴入口 / 出口：主將走過去並進入
      var okP = battle.commandGeneral(humanSide, { kind: 'move', x: portal.x, y: portal.y });
      hint(okP ? (portal.exit ? S.t('走向出口') : S.t('前往 ') + portal.name) : S.t('無法前往'));
      return;
    }
    var mech = explore && battle.mechAt(mouseTile.x, mouseTile.y);
    if (mech && battle.seen[battle.idx(mech.x, mech.y)]) {   // 機關：火藥桶點燃；拉桿、瞭望台、傳送陣讓主將走過去
      if (mech.type === 'barrel') { hint(battle.lightBarrel(humanSide, mech) ? S.t('點燃引信！3 秒後爆炸，快離開') : S.t('太遠了：要有部隊在火藥桶 6 格內')); return; }
      if (mech.type === 'gate') { hint(mech.open ? S.t('鐵閘已經打開了') : S.t('鐵閘關著：找到地圖上的機關拉桿（紅色把手）')); return; }
      var okM = battle.commandGeneral(humanSide, { kind: 'move', x: mech.x, y: mech.y });
      hint(okM ? S.t('前往') + S.MECHS[mech.type].name : S.t('無法前往'));
      return;
    }
    if (explore) { hint(S.t('用 W A S D 移動主將，點敵人攻擊；走進洞穴入口可以切換場景')); return; }
    if (hoverUnit && hoverUnit === myGeneral) {
      setCommanding(!commanding);
      if (!commanding) hint('');
      updateTactics();
      return;
    }
    if (commanding) { commandAt(mouseTile, hoverUnit); return; }
    var chest = battle.chestAt(mouseTile.x, mouseTile.y);
    if (chest) {
      var u = battle.fetchChest(humanSide, chest);
      hint(u ? S.t('派') + u.name + S.t('去撿寶箱') : S.t('沒有部隊能到達寶箱'));
    }
  });
  canvas.addEventListener('contextmenu', function (e) {
    if (inMini(screenPos(e))) { e.preventDefault(); followGeneral(); return; }
    if (aiming) { e.preventDefault(); cancelAim(); hint(''); updateTactics(); }
    else if (commanding) { e.preventDefault(); setCommanding(false); hint(''); updateTactics(); }
    else if (canCommand()) {      // 右鍵敵人：全軍集火
      e.preventDefault();
      locate(e);
      if (hoverUnit && hoverUnit.side !== humanSide && battle.setFocus(humanSide, hoverUnit)) hint(S.t('全軍集火：') + hoverUnit.name);
    }
  });

  function toggle() {
    if (!active || battle.state === 'over') return;
    running = !running;
    updateUI();
  }

  // 音效：取出戰鬥登記的事件播放；探索模式依離畫面中心的距離調整音量，太遠就不播
  function playSfx() {
    if (!battle.sfx.length) return;
    var list = battle.sfx;
    battle.sfx = [];
    if (!S.Sound) return;
    var Zs = renderer.viewZoom(battle), cx = (renderer.cam.x + S.FIELD_W / Zs / 2) / S.TILE, cy = (renderer.cam.y + S.FIELD_H / Zs / 2) / S.TILE;
    list.forEach(function (ev) {
      var vol = 1;
      if (explore && ev.x != null) {
        var d = Math.max(Math.abs(ev.x - cx), Math.abs(ev.y - cy));
        if (d > 22) return;
        vol = d < 10 ? 1 : 1 - (d - 10) / 16;
      }
      S.Sound.play(ev.n, vol);
    });
  }
  btnSound.addEventListener('click', function () {
    S.Sound.cycle();
    btnSound.textContent = S.Sound.icon();
    btnSound.blur();
    if (S.game.onSettings) S.game.onSettings();
  });

  function frame(ts) {
    var dt = Math.min(0.1, (ts - last) / 1000 || 0);
    last = ts;
    if (running) {
      acc += dt * speed;
      while (acc >= S.SIM_DT && battle.state !== 'over') {
        battle.step(S.SIM_DT);
        acc -= S.SIM_DT;
      }
      tableT -= dt;
      if (tableT <= 0) {
        tableT = 0.2;
        if (rosterSize !== battle.units.length) buildRoster();   // 伏兵加入
        refreshRoster();
      }
      if (battle.state === 'over' && !overFired) {
        overFired = true;
        running = false;
        refreshRoster();
        updateUI();
        if (S.game.onOver) S.game.onOver(battle.winner);
      }
    }
    playSfx();
    uiT -= dt;
    if (uiT <= 0) { uiT = 0.1; updateTactics(); updateLog(); if (aiming) updateAim(); }
    if (hintT > 0) { hintT -= dt; if (hintT <= 0) tacHint.textContent = ''; }
    renderer.draw(battle, running);
    requestAnimationFrame(frame);
  }

  // ---- 戰鬥中查看敵我武將的詳情 (打開時暫停，關掉後恢復) ----
  var btnUnits = document.getElementById('btn-units');
  // 能力：基礎 (開戰時，含等級 / 詞綴 / 特性 / 裝備) → 目前 (加上增益、光環、減益)
  var BUFF_STAT = { atk: '攻', def: '防', int: '智', spr: '精' };
  function battleStats(u) {
    var cols = ['atk', 'def', 'int', 'spr'], names = { atk: '攻擊', def: '防禦', int: '智力', spr: '精神' };
    var row = cols.map(function (k) {
      var now = Math.round(u.stat(k)), d = now - u[k];
      return S.t(names[k]) + ' ' + u[k] + (d ? ' → <b class="' + (d > 0 ? 'up' : 'down') + '">' + now + '</b>' : '');
    }).join(S.t('　'));
    var h = '<br><small class="bstats">' + S.t('基礎 → 目前：') + row + '</small>';
    var tags = {}, order = [];
    function tag(key, text, cls) { if (!tags[key]) { tags[key] = { text: text, n: 0, cls: cls }; order.push(key); } tags[key].n++; }
    (u.buffs || []).forEach(function (b) {
      var st = BUFF_STAT[b.stat] || '';
      if (b.kind === 'stat') tag('s' + b.stat + (b.mul > 1 ? '+' : '-'), S.t(st) + (b.mul > 1 ? '↑' : '↓') + ' ' + (b.mul > 1 ? '+' : '') + Math.round((b.mul - 1) * 100) + '%', b.mul > 1 ? 'up' : 'down');
      else if (b.kind === 'aura') tag('a' + b.stat, S.t('光環') + S.t(st) + ' +' + Math.round((b.mul - 1) * 100) + '%', 'up');
      else if (b.kind === 'haste') tag('haste', S.t('急行'), 'up');
      else if (b.kind === 'burn') tag('burn', S.t('燃燒'), 'down');
      else if (b.kind === 'bleed') tag('bleed', S.t('流血'), 'down');
      else if (b.kind === 'stun') tag('stun', S.t('混亂'), 'down');
      else if (b.kind === 'slow') tag('slow', S.t('緩速'), 'down');
      else if (b.kind === 'silence') tag('silence', S.t('封咒'), 'down');
      else if (b.kind === 'regen') tag('regen', S.t('春風'), 'up');
    });
    if (order.length) h += '<br><small>' + S.t('狀態：') + order.map(function (k) {
      var t = tags[k]; return '<span class="' + t.cls + '">' + t.text + (t.n > 1 ? ' ×' + t.n : '') + '</span>';
    }).join(S.t('、')) + '</small>';
    return h;
  }

  function unitCard(u) {
    var army = armies[u.side], sol = u.sol, q = sol ? sol.q : u.quality, kind;
    if (u.isGeneral) kind = S.t('主將');
    else if (sol) kind = (S.CLASSES[sol.cls].type === u.type ? S.CLASSES[sol.cls].name : S.UNIT_TYPES[u.type].name);
    else kind = S.UNIT_TYPES[u.type].name;
    var skills = u.physSkills.concat(u.magicSkills).map(function (id) {
      return (S.skillName ? S.skillName(id) : (S.SKILLS[id] || {}).name || id) + (u.skillLv && u.skillLv[id] ? ' Lv' + u.skillLv[id] : '');
    });
    var procs = u.isGeneral ? army.procs : u.procs, pl = procs && S.statLines ? S.statLines(procs) : [];
    var h = '<div class="ucard' + (u.dead ? ' dead' : '') + '"><b class="' + (q ? 'q-' + q : '') + '">' + esc(sol ? S.soldierFullName(sol) : u.name) + '</b> <small>' +
      (q && S.SOLDIER_QUALITIES[q] ? S.SOLDIER_QUALITIES[q].name + S.t('・') : '') + kind + (u.level ? S.t('・') + 'Lv' + u.level : '') + (u.dead ? S.t('・陣亡') : '') + '</small>';
    if (u.isGeneral) h += '<br><small>' + S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k] + ' ' + army[k]; }).join(S.t('　')) + '</small>';
    h += '<br><small>' + S.t('兵力 ') + Math.max(0, Math.ceil(u.hp)) + '/' + u.maxHp + S.t('　MP ') + Math.floor(u.mp) + '/' + u.maxMp + (u.ranged ? S.t('　射程 ') + u.range : '') + '</small>';
    h += battleStats(u);
    if (u.cls && S.CLASS_TRAITS) h += '<br><small class="trait">' + S.classTraitText(u.cls) + '</small>';
    if (u.sol && u.sol.perks && u.sol.perks.length) h += '<br><small class="perk">' + S.perksText(u.sol) + '</small>';
    if (skills.length) h += '<br><small>' + S.t('技能：') + skills.join(S.t('、')) + '</small>';
    if (sol && S.soldierAffixLines(sol).length) h += '<br><small class="aff">' + S.t('詞綴：') + S.soldierAffixLines(sol).map(function (a) { return a.line; }).join(S.t('、')) + '</small>';
    if (pl.length) h += '<br><small class="aff">' + S.t('特效：') + pl.join(S.t('、')) + '</small>';
    if (sol) {
      var gear = S.SOLDIER_EQUIP_KEYS.filter(function (k) { return sol.equip && sol.equip[k]; }).map(function (k) {
        var info = S.itemInfo(sol.equip[k]);
        return '<span class="q-' + info.q + '">' + esc(info.name) + '</span><span class="muted">（' + info.lines.join(S.t('、')) + '）</span>';
      });
      h += '<br><small>' + S.t('裝備：') + (gear.length ? gear.join(S.t('；')) : S.t('無')) + '</small>';
    }
    return h + '</div>';
  }
  function showUnits() {
    if (!active || !battle) return;
    var old = document.getElementById('udetail'); if (old) { old.remove(); return; }
    var wasRunning = running;
    running = false; updateUI();
    var html = '<div class="detail-box"><button class="detail-close" id="udetail-close">' + S.t('✕ 關閉') + '</button><h2>' + S.t('📋 敵我武將') + '</h2><div class="ucols">' +
      [0, 1].map(function (side) {
        var list = battle.units.filter(function (u) {
          if (u.side !== side || u.structure) return false;
          return !explore || side === 0 || u.isGeneral || u.sol || u.brute;   // 探索模式：敵方只列敵將、武將 (甕城的部隊、流浪武者) 與強敵
        }).sort(function (a, b) { return (b.isGeneral - a.isGeneral) || (a.dead - b.dead); });
        return '<section class="ucol side' + side + '"><h3>' + SIDE_NAMES[side] + S.t('・') + esc(armies[side].name) + '</h3>' + list.map(unitCard).join('') + '</section>';
      }).join('') + '</div></div>';
    var el = document.createElement('div'); el.id = 'udetail'; el.className = 'detail'; el.innerHTML = html;
    function close() { el.remove(); if (wasRunning && battle.state !== 'over') { running = true; updateUI(); } }
    el.addEventListener('click', function (e) { if (e.target === el || e.target.id === 'udetail-close') close(); });
    document.body.appendChild(el);
  }
  btnUnits.addEventListener('click', function () { btnUnits.blur(); showUnits(); });

  btnStart.addEventListener('click', toggle);
  btnPause.addEventListener('click', function () { toggle(); btnPause.blur(); });
  // 切到別的分頁 / 視窗縮小：自動暫停
  document.addEventListener('visibilitychange', function () { if (document.hidden && active && running && battle.state !== 'over') toggle(); });
  btnRetreat.addEventListener('click', function () {
    if (!active || battle.state === 'over') return;
    var wasRunning = running;
    running = false;
    updateUI();
    if (window.confirm(S.t('確定要撤退嗎？這場戰鬥不會獲得任何獎勵。'))) { if (S.game.onRetreat) S.game.onRetreat(); }
    else { running = wasRunning; updateUI(); }
  });
  // 速度按鈕 (+ / − 快捷鍵切換)
  var SPEEDS = [1, 2, 4, 8];
  function setSpeed(v, user) {
    speed = SPEEDS.indexOf(v) >= 0 ? v : 1;
    Array.prototype.forEach.call(speedEl.querySelectorAll('[data-speed]'), function (b) {
      b.classList.toggle('on', Number(b.dataset.speed) === speed);
    });
    if (user && S.game.onSettings) S.game.onSettings();
  }
  speedEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-speed]');
    if (b) { setSpeed(Number(b.dataset.speed), true); b.blur(); }
  });
  setSpeed(1);
  chkHold.addEventListener('change', function () {
    battle.holdArchers[humanSide] = chkHold.checked;
    hint(chkHold.checked ? S.t('弓兵堅守城內，只在城牆後放箭') : S.t('弓兵可以出城追擊'));
    chkHold.blur();
    if (S.game.onSettings) S.game.onSettings();
  });
  selAuto.addEventListener('change', function () {
    battle.autoExploreMode[0] = selAuto.value; battle.autoGoal = null;
    hint({ off: S.t('自動探索關閉：主將只迎擊附近的敵人'), clear: S.t('自動探索：先把寶箱、探索點、敵營、洞穴都清完，最後才打敵將'),
           boss: S.t('自動探索：直接去找敵將') }[selAuto.value]);
    selAuto.blur();
    if (S.game.onSettings) S.game.onSettings();
  });
  chkAutoTac.addEventListener('change', function () {
    battle.autoTactics[0] = chkAutoTac.checked;
    hint(chkAutoTac.checked ? S.t('計策交給電腦判斷施放（你仍可手動施放）') : S.t('計策改由你手動施放'));
    if (S.game.onSettings) S.game.onSettings();
  });
  chkBars.addEventListener('change', function () {
    renderer.showBars = chkBars.checked;
    if (S.game.onSettings) S.game.onSettings();
  });
  // ---- WASD / 方向鍵 直接操控主將 ----
  var WALK_KEYS = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0],
                    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  var held = {};                  // 目前按住的方向 (鍵盤或螢幕方向鍵)
  function applyWalk() {
    var dx = 0, dy = 0;
    Object.keys(held).forEach(function (k) { if (held[k]) { dx += held[k][0]; dy += held[k][1]; } });
    dx = Math.sign(dx); dy = Math.sign(dy);
    if (battle && active) battle.setWalk(humanSide, dx, dy);
  }
  function releaseAll() { held = {}; applyWalk(); }
  window.addEventListener('blur', releaseAll);
  document.addEventListener('keyup', function (e) {
    if (WALK_KEYS[e.code] && held[e.code]) { delete held[e.code]; applyWalk(); }
  });
  // 觸控裝置的方向搖桿 (疊在戰場左下角)：手指在圓盤上的方向 → 八方位，放開就停
  var pad = document.querySelector('.dpad'), knob = pad.querySelector('.knob'), padPointer = null;
  function padMove(e) {
    var r = pad.getBoundingClientRect(), R = r.width / 2;
    var vx = e.clientX - (r.left + R), vy = e.clientY - (r.top + R), dist = Math.sqrt(vx * vx + vy * vy);
    var reach = Math.min(dist, R * 0.4) / Math.max(dist, 1);          // 小圓點跟著手指，但不超出圓盤
    knob.style.transform = 'translate(' + Math.round(vx * reach) + 'px,' + Math.round(vy * reach) + 'px)';
    if (dist < R * 0.22) { delete held.pad; applyWalk(); return; }   // 太靠近中心：不動
    var oct = Math.round(Math.atan2(vy, vx) / (Math.PI / 4));          // 八方位
    var DIRS8 = { 0: [1, 0], 1: [1, 1], 2: [0, 1], 3: [-1, 1], 4: [-1, 0], '-4': [-1, 0], '-3': [-1, -1], '-2': [0, -1], '-1': [1, -1] };
    held.pad = DIRS8[oct];
    applyWalk();
  }
  function padEnd(e) {
    if (e.pointerId !== padPointer) return;
    padPointer = null;
    pad.classList.remove('on');
    knob.style.transform = '';
    delete held.pad;
    applyWalk();
  }
  pad.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    padPointer = e.pointerId;
    try { pad.setPointerCapture(e.pointerId); } catch (err) {}
    pad.classList.add('on');
    padMove(e);
  });
  pad.addEventListener('pointermove', function (e) { if (e.pointerId === padPointer) { e.preventDefault(); padMove(e); } });
  pad.addEventListener('pointerup', padEnd);
  pad.addEventListener('pointercancel', padEnd);
  pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // 有些裝置的 (pointer: coarse) 判斷不準：一碰觸控螢幕就顯示搖桿
  window.addEventListener('touchstart', function () { document.body.classList.add('touch'); }, { once: true, passive: true });

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' ||
        (t.tagName === 'INPUT' && t.type !== 'checkbox')) return;
    var si = SPEEDS.indexOf(speed);
    if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, si + 1)], true); return; }
    if (e.key === '-' || e.code === 'NumpadSubtract') { setSpeed(SPEEDS[Math.max(0, si - 1)], true); return; }
    if (!active) return;
    if (WALK_KEYS[e.code]) {
      e.preventDefault();         // 方向鍵不要捲動網頁
      if (!held[e.code]) { held[e.code] = WALK_KEYS[e.code]; applyWalk(); }
      return;
    }
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { if (!e.repeat) doDash(); }
    else if (e.code === 'KeyF') { if (!e.repeat) doWhirl(); }
    else if (e.code === 'KeyR') { if (!e.repeat) doRoar(); }
    else if (stanceByCode[e.code]) setStanceKey(stanceByCode[e.code], true);
    else if (e.code === 'KeyQ') toggleGeneral();
    else if (e.code === 'KeyM') { if (renderer.manual) followGeneral(); else setZoom(renderer.zoom > 1 ? 1 : 2); }
    else if (e.code === 'KeyI') { var ud = document.getElementById('udetail'); if (ud) ud.querySelector('#udetail-close').click(); else showUnits(); }
    else if (e.code === 'KeyE') { setCommanding(!commanding); updateTactics(); }
    else if (e.code === 'Escape') { cancelAim(); setCommanding(false); hint(''); updateTactics(); }
    else {
      S.TACTIC_IDS.forEach(function (id) {
        if (e.key.toLowerCase() === S.TACTICS[id].key) onTactic(id);
      });
    }
  });

  // ======================= 給 js/campaign.js 用的介面 =======================
  S.game = {
    onOver: null,                 // function (winner)：戰鬥結束
    onRetreat: null,              // 玩家按了撤退
    onSettings: null,             // 速度 / 兵力條改變
    // 布陣預覽：armies = [我軍, 敵軍]，lv = [我軍等級, 敵軍等級]
    // ex：探索模式的地圖 (S.makeExplore)，一般戰鬥省略
    setup: function (newArmies, lv, ex, opts) {
      armies = newArmies;
      levels = lv;
      explore = ex || null;
      extra = opts || {};
      active = false;
      newBattle();
    },
    // 探索模式途中撿到的裝備
    getLoot: function () { return (battle && battle.lootFound) || []; },
    getExpBonus: function () { return (battle && battle.expBonus) || 0; },   // 經驗壇
    getFound: function () { return { gold: (battle && battle.goldFound) || 0, exp: (battle && battle.expFound) || 0 }; },   // 探索點的金錢、經驗
    getRecruited: function () { return (battle && battle.recruited) || []; },   // 被收服的流浪武者
    isExplore: function () { return !!explore; },
    // 正式開戰
    start: function () {
      renderer.caption = null;
      active = true;
      running = true;
      updateUI();
      updateTactics();
    },
    // 離開戰鬥 (回營地)
    stop: function () {
      held = {};
      active = false;
      running = false;
      cancelAim();
      setCommanding(false);
      updateUI();
      updateTactics();
    },
    setCaption: function (c) { renderer.caption = c; },
    getSettings: function () { return { speed: speed, bars: chkBars.checked, autoTactics: chkAutoTac.checked, holdArchers: chkHold.checked, autoExplore: selAuto.value, zoom: renderer.zoom, sound: S.Sound.level, stance: stanceKey }; },
    applySettings: function (set) {
      set = set || {};
      if (set.speed) setSpeed(Number(set.speed));
      if (set.bars != null) { chkBars.checked = !!set.bars; renderer.showBars = chkBars.checked; }
      if (set.stance && S.STANCES[set.stance]) setStanceKey(set.stance);
      if (set.sound != null) { S.Sound.setLevel(set.sound); btnSound.textContent = S.Sound.icon(); }
      if (set.zoom === 1 || set.zoom === 2) renderer.zoom = set.zoom;
      if (set.holdArchers != null) { chkHold.checked = !!set.holdArchers; if (battle) battle.holdArchers[humanSide] = chkHold.checked; }
      if (set.autoExplore && S.AUTO_EXPLORE[set.autoExplore]) { selAuto.value = set.autoExplore; if (battle) battle.autoExploreMode[0] = selAuto.value; }
      if (set.autoTactics != null) { chkAutoTac.checked = !!set.autoTactics; if (battle) battle.autoTactics[0] = chkAutoTac.checked; }
    }
  };

  newBattle();
  requestAnimationFrame(frame);
})(window.Sango);
