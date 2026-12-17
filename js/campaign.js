/*
 * 過關模式：建立武將 → 營地 (選關卡、招募士兵、提升能力) → 出征 → 結算
 * 進度透過 S.store (js/account.js) 儲存：登入存 Supabase，未登入存在本機
 *
 * 進度 profile：
 *   general  { name, hp, war, int, lead, beard }   主將能力
 *   soldiers ['spear', 'archer', ...]              擁有的士兵
 *   levels   { spear, archer, cavalry }            兵種等級
 *   gold / exp                                     金錢 / 經驗值
 *   cleared                                        已通過的關卡數 (第 cleared+1 關以後未解鎖)
 *   stats    { wins, losses }   settings { speed, bars }
 */
(function (S) {
  'use strict';

  var C = S.CAMPAIGN;
  var createEl = document.getElementById('create');
  var campEl = document.getElementById('camp');
  var resultEl = document.getElementById('result');
  var fieldEl = document.getElementById('field');
  var SHORT = { spear: S.t('槍'), archer: S.t('弓'), cavalry: S.t('騎') };
  var BEARDS = [['', S.t('無')], ['#282018', S.t('黑')], ['#6a4020', S.t('棕')], ['#c8c8c8', S.t('白')]];
  var STAT_DESC = {
    hp: S.t('主將兵力'),
    war: S.t('主將攻擊、鼓舞效果'),
    int: S.t('主將魔法、火計 / 落雷傷害'),
    lead: S.t('主將防禦、全軍士兵防禦、堅守效果')
  };

  var profile = null;
  var view = null;                // 'create' | 'camp' | 'battle' | 'result'
  var stageIdx = 0;               // 營地選中的關卡
  var campMsg = '';

  function sfx(name, delay) {
    if (!S.Sound) return;
    if (delay) setTimeout(function () { S.Sound.play(name); }, delay); else S.Sound.play(name);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function unitName(t) { return S.UNIT_TYPES[t].name; }
  var BARRACKS = 30;              // 營舍上限 (出戰最多 S.CAMPAIGN.MAX_UNITS 隊)
  var RECRUITS = 6;               // 徵兵處的候選人數
  var pickedId = null;            // 營舍裡選中的士兵
  // 營地的分頁：出征 / 主將 / 營舍 / 酒館 / 商店 (記在這台裝置上)
  var CAMP_TABS = [['go', '🗺 天下'], ['general', S.t('👤 主將')], ['barracks', S.t('🏕 營舍')], ['tavern', S.t('🍶 酒館')], ['shop', S.t('🏪 商店')]];
  var campTab = 'go';
  try { campTab = localStorage.getItem('sango2.campTab') || 'go'; } catch (e) { /* 無痕模式等 */ }
  if (!CAMP_TABS.some(function (t) { return t[0] === campTab; })) campTab = 'go';
  function activeCount() { return profile.soldiers.filter(function (x) { return x.active; }).length; }
  function findSoldier(id) { for (var i = 0; i < profile.soldiers.length; i++) if (profile.soldiers[i].id === id) return profile.soldiers[i]; return null; }
  function className(sol) { return S.CLASSES[sol.cls].name; }

  function save() {
    return S.store.save(profile).catch(function () {});
  }

  function show(v) {
    view = v;
    createEl.hidden = v !== 'create';
    campEl.hidden = v !== 'camp';
    resultEl.hidden = v !== 'result';
    fieldEl.hidden = v !== 'battle' && v !== 'result';
    if (v !== 'camp') document.body.classList.remove('wide');
    if (v !== 'camp') stopMap();
  }

  // ======================= 讀取進度 =======================
  function loadProfile() {
    S.game.stop();
    show(null);
    return S.store.load().then(function (p) {
      profile = p;
      if (!profile) { renderCreate(); return; }
      // 舊資料補齊欄位；士兵轉成角色 (舊版的兵種等級算進每個士兵，之後歸零)
      profile.levels = Object.assign({ spear: 0, archer: 0, cavalry: 0 }, profile.levels);
      profile.soldiers = (profile.soldiers || []).map(function (x) { return S.normalizeSoldier(x, profile.levels); }).filter(Boolean);
      profile.levels = { spear: 0, archer: 0, cavalry: 0 };
      if (!activeCount()) profile.soldiers.slice(0, C.MAX_UNITS).forEach(function (x) { x.active = true; });
      profile.soldiers.filter(function (x) { return x.active; }).slice(C.MAX_UNITS).forEach(function (x) { x.active = false; });
      profile.recruits = (profile.recruits || []).map(function (x) { return S.normalizeSoldier(x); }).filter(Boolean);
      profile.stats = Object.assign({ wins: 0, losses: 0 }, profile.stats);
      profile.gold = Number(profile.gold) || 0;
      profile.exp = Number(profile.exp) || 0;
      profile.cleared = Math.min(S.STAGES.length, Number(profile.cleared) || 0);
      if (!profile.world) profile.world = S.World.create(profile.difficulty || 'normal');
      S.World.fix(profile.world);
      profile.unified = profile.unified || {};
      updateCap();
      profile.clearedBy = Object.assign({ normal: profile.cleared, nightmare: 0, hell: 0 }, profile.clearedBy);
      if (!diffUnlocked(profile.difficulty)) profile.difficulty = 'normal';
      profile.items = (profile.items || []).map(S.normalizeItem).filter(Boolean);
      // 裝備搬到 10 個位置 (舊版的武器 / 防具 / 寶物三欄也會自動轉換)，放不下的放回背包
      var moved = S.migrateEquip(profile.equip);
      profile.equip = moved.equip;
      profile.items = profile.items.concat(moved.extra);
      profile.shop = (profile.shop || []).map(S.normalizeItem).filter(Boolean);
      if (!profile.shop.length || !profile.recruits.length) restock();
      save();                     // 把轉換後的新格式存回去
      S.game.applySettings(profile.settings);
      stageIdx = 0;
      campMsg = '';
      renderCamp();
    }).catch(function (err) {
      profile = null;
      show(null);
      campEl.hidden = false;
      campEl.innerHTML = S.t('<p class="msg error">讀取進度失敗：') + esc((err && err.message) || err) +
        S.t('</p><button id="btn-reload">重試</button>');
      document.getElementById('btn-reload').addEventListener('click', loadProfile);
    });
  }

  // ======================= 建立武將 =======================
  function renderCreate() {
    show('create');
    var cr = C.CREATE;
    var stats = {};
    S.STAT_KEYS.forEach(function (k) { stats[k] = cr.BASE + cr.POINTS / 4; });
    var units = ['spear', 'spear', 'archer', 'archer', 'cavalry'].slice(0, C.START_UNITS);
    while (units.length < C.START_UNITS) units.push('spear');

    createEl.innerHTML =
      S.t('<h2>建立你的武將</h2>') +
      '<div class="cr-row">' +
        S.t('<label>名字 <input id="cr-name" maxlength="8" placeholder="例如：趙雲"></label>') +
        S.t('<label>鬍子 <select id="cr-beard">') + BEARDS.map(function (b) {
          return '<option value="' + b[0] + '">' + b[1] + '</option>';
        }).join('') + '</select></label>' +
      '</div>' +
      '<table class="cr-stats"><tbody>' + S.STAT_KEYS.map(function (k) {
        return '<tr><th>' + S.STAT_NAMES[k] + '</th>' +
          '<td><button data-stat="' + k + '" data-d="-5">−5</button><button data-stat="' + k + '" data-d="-1">−</button></td>' +
          '<td class="val" id="cr-' + k + '"></td>' +
          '<td><button data-stat="' + k + '" data-d="1">+</button><button data-stat="' + k + '" data-d="5">+5</button></td>' +
          '<td class="desc">' + STAT_DESC[k] + '</td></tr>';
      }).join('') + '</tbody></table>' +
      S.t('<p>剩餘點數 <b id="cr-left"></b>　<small>（每項 ') + cr.MIN + '–' + cr.MAX + S.t('）</small></p>') +
      S.t('<h3>初始士兵（') + C.START_UNITS + S.t(' 隊）</h3>') +
      '<div class="cr-units">' + units.map(function (t, i) {
        return '<select data-unit="' + i + '">' + S.CLASS_KEYS.map(function (k) {
          return '<option value="' + k + '"' + (k === t ? ' selected' : '') + '>' + S.CLASSES[k].name + '</option>';
        }).join('') + '</select>';
      }).join('') + '</div>' +
      S.t('<p class="hint">槍兵 剋 騎兵 · 騎兵 剋 弓兵 · 弓兵 剋 槍兵</p>') +
      '<h3>天下設定</h3><div class="cr-world">' +
        '<label>起兵地 <select id="cr-start"><option value="random">隨機（每次開局在不同的城起兵）</option><option value="zhuo">涿郡（史實）</option></select></label>' +
        '<label>城的強弱 <select id="cr-strength"><option value="history">依照史實（董卓、袁紹最強，黃巾與小諸侯較弱）</option>' +
          '<option value="random">隨機（每座城的強弱都是亂數）</option></select></label>' +
        '<label>敵人成長速度 <select id="cr-growth">' + S.World.GROWTH_KEYS.map(function (k) {
          return '<option value="' + k + '"' + (k === 'normal' ? ' selected' : '') + '>' + S.World.GROWTH[k].name + '（×' + S.World.GROWTH[k].m + '）</option>';
        }).join('') + '</select></label>' +
        '<small class="muted">每個月敵人的等級、隊數、武將品質都會成長；遊戲中也能在天下地圖下方調整</small>' +
      '</div>' +
      '<p class="muted small">存檔欄位：第 ' + (S.store.slot() + 1) + ' 欄　<button id="cr-slots">💾 存檔欄位</button></p>' +
      S.t('<div class="cr-row"><button id="cr-random">🎲 隨機分配</button>') +
      S.t('<button id="cr-ok" class="primary">確定，開始征戰</button></div>') +
      '<p class="msg" id="cr-msg"></p>';

    function left() {
      return cr.BASE * S.STAT_KEYS.length + cr.POINTS -
        S.STAT_KEYS.reduce(function (s, k) { return s + stats[k]; }, 0);
    }
    function refresh() {
      S.STAT_KEYS.forEach(function (k) { document.getElementById('cr-' + k).textContent = stats[k]; });
      document.getElementById('cr-left').textContent = left();
      Array.prototype.forEach.call(createEl.querySelectorAll('[data-stat]'), function (b) {
        var k = b.dataset.stat, d = Number(b.dataset.d);
        b.disabled = d > 0 ? stats[k] >= cr.MAX || left() <= 0 : stats[k] <= cr.MIN;
      });
    }
    createEl.onclick = function (e) {   // 用 onclick 覆寫，重新建立時不會重複綁定
      var b = e.target.closest('[data-stat]');
      if (!b) return;
      var k = b.dataset.stat, d = Number(b.dataset.d);
      if (d > 0) d = Math.min(d, left());
      stats[k] = Math.max(cr.MIN, Math.min(cr.MAX, stats[k] + d));
      refresh();
    };
    document.getElementById('cr-slots').addEventListener('click', showSlots);
    document.getElementById('cr-random').addEventListener('click', function () {
      S.STAT_KEYS.forEach(function (k) { stats[k] = cr.MIN; });
      while (left() > 0) {
        var k = S.STAT_KEYS[(S.random() * 4) | 0];
        if (stats[k] < cr.MAX) stats[k]++;
      }
      Array.prototype.forEach.call(createEl.querySelectorAll('[data-unit]'), function (sel) {
        sel.value = S.CLASS_KEYS[(S.random() * S.CLASS_KEYS.length) | 0];
      });
      refresh();
    });
    document.getElementById('cr-ok').addEventListener('click', function () {
      var name = document.getElementById('cr-name').value.trim();
      var msg = document.getElementById('cr-msg');
      if (!name) { msg.textContent = S.t('請輸入武將名字'); return; }
      if (left() > 0) { msg.textContent = S.t('還有 ') + left() + S.t(' 點能力沒有分配'); return; }
      var soldiers = Array.prototype.map.call(createEl.querySelectorAll('[data-unit]'), function (sel) {
        var sol = S.makeSoldier({ cls: sel.value, q: 'normal', ilvl: 1 });
        sol.active = true;
        return sol;
      });
      profile = {
        general: { name: name, hp: stats.hp, war: stats.war, int: stats.int, lead: stats.lead,
                   beard: document.getElementById('cr-beard').value || null },
        soldiers: soldiers,
        levels: { spear: 0, archer: 0, cavalry: 0 },
        items: [],                  // 背包裡 (未裝備) 的裝備
        equip: S.migrateEquip({}).equip,
        gold: C.START_GOLD,
        exp: 0,
        cleared: 0,
        clearedBy: { normal: 0, nightmare: 0, hell: 0 },
        difficulty: 'normal',
        world: S.World.create('normal', { strength: document.getElementById('cr-strength').value, growth: document.getElementById('cr-growth').value, start: document.getElementById('cr-start').value }), unified: {},
        stats: { wins: 0, losses: 0 },
        settings: S.game.getSettings()
      };
      restock();
      stageIdx = 0;
      campMsg = name + ' 在' + W.node(profile.world.at).name + '舉兵！點相鄰的城（紅色虛線圈）出兵攻打；覺得打不過，就先去討伐附近的賊寨（帳篷）練功';
      updateCap();
      save();
      renderCamp();
    });
    refresh();
  }

  // ======================= 營地 =======================
  // ======================= 難度 =======================
  // profile.clearedBy[難度] = 該難度已通過的關卡數；profile.cleared 保留普通難度的進度 (舊版相容)
  function diffKey() { return profile.difficulty || 'normal'; }
  function D() { return S.DIFFICULTIES[diffKey()]; }
  function clr() { return Math.min(S.STAGES.length - 1, Math.floor(S.World.owned(profile.world) / 4)); }
  function setClr(n) {
    profile.clearedBy[diffKey()] = n;
    if (diffKey() === 'normal') profile.cleared = n;
  }
  function diffUnlocked(k) {
    var i = S.DIFFICULTY_KEYS.indexOf(k);
    if (i <= 0) return i === 0;
    return !!(profile.unified || {})[S.DIFFICULTY_KEYS[i - 1]];
  }
  function stageIlvl(i) { return Math.min(S.MAX_ILVL, i + 1 + D().ilvl); }
  function battleOpts(i) { return { eliteChance: D().elite, ilvl: stageIlvl(i), mf: playerArmy().procs.mf, df: playerArmy().procs.df, siege: cur && !exploring ? cur.siege : null, field: cur && !exploring ? cur.field : null }; }

  function playerArmy() { return S.playerArmy(profile); }
  function playerLevels() { return S.playerLevels(profile); }
  function enemyArmy(st) {   // 天下模式的城：每隊兵都是帶著裝備的武將
    if (st.node != null && !st.outer) return W.army(st, S.stageLevels(st, diffKey()), stageIlvl(st.scale));
    return Object.assign({}, st.general, { units: st.units.slice() });
  }
  function levelText(st) {
    var lv = S.stageLevels(st, diffKey());
    var vals = ['general', 'spear', 'archer', 'cavalry'].map(function (k) { return lv[k]; });
    if (vals.every(function (v) { return v === vals[0]; })) return vals[0] ? 'Lv' + vals[0] : '';
    return S.t('主將Lv') + lv.general + S.t(' 槍Lv') + lv.spear + S.t(' 弓Lv') + lv.archer + S.t(' 騎Lv') + lv.cavalry;
  }
  function stageLabel(i) { return (diffKey() === 'normal' ? '' : S.t('【') + D().name + S.t('】')) + S.t('第 ') + (i + 1) + S.t(' 關 ') + S.STAGES[i].title; }

  // ======================= 裝備 =======================
  var SHOP_SIZE = 9;                // 每個部位各一件
  var bagFilter = 'all', bagSort = 'new';   // 背包的篩選 / 排序
  function shopLevel() { return Math.min(S.MAX_ILVL, clr() + 1 + D().ilvl); }
  function restock() {
    profile.shop = S.rollShop(shopLevel(), SHOP_SIZE);
    profile.recruits = S.rollRecruits(shopLevel(), RECRUITS, ownedNames());
  }

  function itemName(item) {
    var info = S.itemInfo(item);
    return '<span class="iname q-' + info.q + '">' + esc(info.name) + '</span>';
  }
  // 一件裝備：名稱 (品質顏色)、品質 / 欄位、屬性
  function itemLine(item, buttons, extra, affBtn) {
    var info = S.itemInfo(item);
    return '<div class="item">' + itemName(item) +
      '<span class="itag">' + S.QUALITIES[info.q].name + S.t('・') + S.ITEM_SLOTS[info.slot] +
        (info.setId ? S.t('・') + S.SETS[info.setId].name : '') + '</span>' +
      '<span class="idesc">' + info.lines.join(S.t('、')) + (extra || '') + '</span>' +
      '<span class="ibtns">' + buttons + '</span>' +
      (info.affixes && info.affixes.length ? '<span class="iaff">' + info.affixes.map(function (a) {
        return '<span class="aff-' + a.group + S.t('">【') + S.AFFIX_GROUPS[a.group] + S.t('】') + a.name + S.t('：') + a.line + (affBtn ? affBtn(a.i) : '') + '</span>';
      }).join('') + '</span>' : '') + '</div>';
  }
  // 和目前裝備比較 (估價高低；戒指和比較差的那枚比)
  function compare(item) {
    var cur = profile.equip[S.equipTarget(profile.equip, item)];
    if (!cur) return S.t(' <small class="up">▲ 空欄</small>');
    var d = S.itemValue(item) - S.itemValue(cur);
    return d > 0 ? ' <small class="up">▲</small>' : d < 0 ? ' <small class="down">▼</small>' : '';
  }
  // 把背包第 i 件裝上，原本那一欄的裝備放回背包
  function equipItem(i) {
    var item = profile.items[i];
    profile.items.splice(i, 1);
    var old = S.equipInto(profile.equip, item);
    if (old) profile.items.push(old);
  }
  // 放進背包；該欄位空著就直接裝上；背包滿了自動賣掉。回傳說明文字
  // 玩家有沒有這件套裝 / 暗金 (背包或身上)
  function hasSpec(d) {
    var id = d.set || d.unique, q = d.set ? 'set' : 'unique', all = profile.items.slice();
    S.EQUIP_SLOT_KEYS.forEach(function (k) { if (profile.equip[k]) all.push(profile.equip[k]); });
    return all.some(function (it) { return it.q === q && it.id === id; });
  }
  function fortCost(i) { var lv = (world().forts || {})[i] || 0; return lv >= W.FORT_HOLD.length - 1 ? null : (lv + 1) * (120 + 60 * W.node(i).tier); }
  function fortBox(i) {
    var lv = (world().forts || {})[i] || 0, c = fortCost(i);
    return '<p class="fort">🏯 城防 ' + lv + ' 級：敵軍來犯而你趕不回來時，有 ' + Math.round(W.FORT_HOLD[lv] * 100) + '% 機率自己守住' +
      '<br><small class="muted">每級城防每月維持費 ' + W.FORT_UPKEEP + ' 金；守住一次會損耗一級</small>' +
      (c != null ? '<br><button data-fort="' + i + '"' + (profile.gold < c ? ' disabled' : '') + '>🏯 加強城防到 ' + (lv + 1) + ' 級（' + c + ' 金，守住 ' + Math.round(W.FORT_HOLD[lv + 1] * 100) + '%）</button>' : '') + '</p>';
  }
  function sigLine(name) {
    if (!W.SIG[name]) return '';
    return '<br><span class="q-unique">⭐ 招牌裝備：' + W.SIG[name].map(function (d) {
      var nm = d.set ? S.SET_ITEMS[d.set].name : S.UNIQUES[d.unique].name;
      return '<span class="' + (d.set ? 'q-set' : 'q-unique') + '">' + nm + (hasSpec(d) ? '✓' : '') + '</span>';
    }).join('、') + '</span> <small class="muted">（' + ((world().beaten || {})[name] ? '再打倒有 40% 機率' : '打倒必掉一件') + '）</small>';
  }
  function gainItem(item) {
    if (S.hasEmptySlot(profile.equip, item)) { S.equipInto(profile.equip, item); return S.t('（已裝備）'); }
    if (profile.items.length >= S.BAG_SIZE) {
      var gain = S.itemSellPrice(item);
      profile.gold += gain;
      return S.t('（背包已滿，自動賣出 +') + gain + S.t(' 金）');
    }
    profile.items.push(item);
    return '';
  }

  // ======================= 一鍵最佳裝備 =======================
  // 主將：從背包 + 身上挑出總價值最高的組合 (套裝加成也算進去)；士兵：剩下的武器 / 頭盔 / 鎧甲依出戰士兵的強弱分配
  function gearScore(equip) {
    var v = 0;
    S.EQUIP_SLOT_KEYS.forEach(function (k) { if (equip[k]) v += S.statsValue(S.itemInfo(equip[k]).stats); });
    S.setStatus(equip).forEach(function (s) { s.bonus.forEach(function (b) { if (b.active) v += S.statsValue(b.stats); }); });
    return v;
  }
  function fits(item, key) { return S.equipKeysFor(S.itemInfo(item).slot).indexOf(key) >= 0; }
  function bestGeneralGear() {
    var pool = profile.items.slice(), equip = {};
    S.EQUIP_SLOT_KEYS.forEach(function (k) { if (profile.equip[k]) pool.push(profile.equip[k]); });
    S.EQUIP_SLOT_KEYS.forEach(function (k) {        // 先各欄位挑價值最高的
      var best = null;
      pool.forEach(function (it) { if (fits(it, k) && S.EQUIP_SLOT_KEYS.every(function (o) { return equip[o] !== it; }) && (!best || S.itemValue(it) > S.itemValue(best))) best = it; });
      equip[k] = best;
    });
    for (var pass = 0; pass < 4; pass++) {          // 再逐欄試換，看套裝加成能不能讓總分更高
      var better = false;
      S.EQUIP_SLOT_KEYS.forEach(function (k) {
        var base = gearScore(equip), keep = equip[k];
        pool.forEach(function (it) {
          if (!fits(it, k) || S.EQUIP_SLOT_KEYS.some(function (o) { return o !== k && equip[o] === it; })) return;
          equip[k] = it;
          var sc = gearScore(equip);
          if (sc > base + 0.01) { base = sc; keep = it; better = true; }
        });
        equip[k] = keep;
      });
      if (!better) break;
    }
    var changed = S.EQUIP_SLOT_KEYS.filter(function (k) { return equip[k] !== profile.equip[k]; }).length;
    var used = S.EQUIP_SLOT_KEYS.map(function (k) { return equip[k]; });
    profile.items = pool.filter(function (it) { return used.indexOf(it) < 0; });
    S.EQUIP_SLOT_KEYS.forEach(function (k) { profile.equip[k] = equip[k] || null; });
    return changed;
  }
  function soldierScore(item, sol) {
    var s = S.itemInfo(item).stats, magic = S.soldierStats(sol).int > S.soldierStats(sol).atk;
    return (s.war || 0) * (magic ? 0.6 : 2) + (s.hp || 0) + (s.int || 0) * (magic ? 2 : 0.3) + (s.lead || 0) * 1.2 +
      (['crit', 'leech', 'burn', 'stun', 'slow', 'pierce', 'mleech', 'wound', 'thorns'].reduce(function (n, k) { return n + (s[k] || 0); }, 0) * 0.5 +
       ((s.crush || 0) + (s.dr || 0) + (s.hpk || 0)) * 1.2) + (s.speed || 0) * 0.2;
  }
  function bestSoldierGear() {
    var team = profile.soldiers.filter(function (s) { return s.active; }).sort(function (a, b) {
      var qa = Object.keys(S.SOLDIER_QUALITIES).indexOf(a.q), qb = Object.keys(S.SOLDIER_QUALITIES).indexOf(b.q);
      return qb - qa || b.lv - a.lv;
    });
    var pool = profile.items.filter(function (it) { return S.SOLDIER_EQUIP[S.itemInfo(it).slot]; }), before = [];
    team.forEach(function (sol) { S.SOLDIER_EQUIP_KEYS.forEach(function (k) { before.push(sol.equip[k] || null); if (sol.equip[k]) pool.push(sol.equip[k]); sol.equip[k] = null; }); });
    team.forEach(function (sol) {
      S.SOLDIER_EQUIP_KEYS.forEach(function (k) {
        var best = null, bs = 0;
        pool.forEach(function (it) { if (S.itemInfo(it).slot === k) { var sc = soldierScore(it, sol); if (sc > bs) { bs = sc; best = it; } } });
        if (best) { sol.equip[k] = best; pool.splice(pool.indexOf(best), 1); }
      });
    });
    var after = [], changed = 0;
    team.forEach(function (sol) { S.SOLDIER_EQUIP_KEYS.forEach(function (k) { after.push(sol.equip[k] || null); }); });
    after.forEach(function (it, i) { if (it !== before[i]) changed++; });
    var worn = after.filter(Boolean);
    profile.items = profile.items.filter(function (it) { return worn.indexOf(it) < 0; }).concat(pool.filter(function (it) { return profile.items.indexOf(it) < 0; }));
    return changed;
  }

  // ======================= 部隊詳情 (彈出視窗) =======================
  var TYPE_NOTE = { spear: '近戰。克制騎兵，怕弓兵', archer: '遠程。克制槍兵，被騎兵貼身時很弱', cavalry: '移動快、衝鋒加成。克制弓兵，怕槍兵' };
  var MUL_NAME = { hp: '兵力', atk: '攻擊', def: '防禦', int: '智力', spr: '精神', mp: 'MP' };
  function classNote(sol) {
    var c = S.CLASSES[sol.cls], muls = Object.keys(c.mul || {}).map(function (k) { return MUL_NAME[k] + '×' + c.mul[k]; });
    return unitName(c.type) + '系：' + TYPE_NOTE[c.type] + (muls.length ? '；' + muls.join('、') : '') + (c.ranged ? '；遠程' : '');
  }
  function gearList(slots, equip, names) {
    return slots.map(function (k) {
      var it = equip[k];
      return '<div class="dslot"><span class="slot-name">' + names[k] + '</span>' + (it ? itemLine(it, '') : '<span class="muted">（空）</span>') + '</div>';
    }).join('');
  }
  function showDetail() {
    var old = document.getElementById('detail'); if (old) old.remove();
    var g = profile.general, army = playerArmy();
    var team = profile.soldiers.slice().sort(function (a, b) { return (b.active ? 1 : 0) - (a.active ? 1 : 0); });
    var h = '<div class="detail-box"><button data-closedetail="1" class="detail-close">✕ 關閉</button><h2>📋 部隊詳情</h2>' +
      '<section class="dcard general"><h3>👤 主將 ' + esc(g.name) + '</h3>' +
      '<p>基本能力：' + S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k] + ' ' + g[k]; }).join('　') + '</p>' +
      '<p>加上裝備：' + S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k] + ' <b>' + army[k] + '</b>'; }).join('　') +
        (army.commandBonus ? '　開戰軍令 +' + army.commandBonus : '') + (army.troopBonus ? '　全軍士兵 +' + Math.round(army.troopBonus * 100) + '%' : '') +
        (army.speedBonus ? '　移動 +' + Math.round(army.speedBonus * 100) + '%' : '') + '</p>' +
      (S.PROC_KEYS.some(function (k) { return army.procs[k]; }) ? '<p class="aff-infix">特效：' + S.statLines(army.procs).join('、') + '</p>' : '') +
      '<p class="muted small">體力 → 主將兵力；武力 → 攻擊；智力 → 魔法與 MP；統率 → 防禦、精神，以及全軍士兵的防禦</p>' +
      '<h4>裝備</h4>' + gearList(S.EQUIP_SLOT_KEYS, profile.equip, S.EQUIP_SLOTS) +
      S.setStatus(profile.equip).map(function (st) {
        return '<p class="set-status q-set">套裝「' + st.name + '」' + st.count + '/' + st.total + '：' + st.bonus.map(function (b) {
          return '<span class="' + (b.active ? 'on' : 'off') + '">' + b.n + ' 件 ' + S.statLines(b.stats).join('、') + '</span>'; }).join('　') + '</p>';
      }).join('') + '</section>' +
      team.map(function (sol) {
        var st = S.soldierStats(sol);
        return '<section class="dcard q-' + sol.q + '-border">' +
          '<h3>' + soldierLabel(sol) + ' <small>' + S.SOLDIER_QUALITIES[sol.q].name + '・' + className(sol) + '・Lv' + sol.lv + (sol.active ? '・<b class="on">出戰中</b>' : '・休息中') + '</small></h3>' +
          '<p class="muted small">' + classNote(sol) + '</p>' +
          '<p>兵力 ' + st.hp + '　MP ' + st.mp + '　攻擊 ' + st.atk + '　防禦 ' + st.def + '　智力 ' + st.int + '　精神 ' + st.spr + (st.ranged ? '　射程 ' + st.range : '') + '</p>' +
          (S.soldierAffixLines(sol).length ? '<div class="iaff">' + soldierAffixText(sol) + '</div>' : '') +
          '<h4>技能</h4><ul class="dskills">' + sol.skills.map(function (k) {
            return '<li><b>' + S.skillName(k.id) + '</b> Lv' + k.lv + '：' + (S.PASSIVES[k.id] ? '被動・' : '') + S.skillDesc(k.id, k.lv) + '</li>';
          }).join('') + '</ul>' +
          '<h4>裝備</h4>' + gearList(S.SOLDIER_EQUIP_KEYS, sol.equip, S.SOLDIER_EQUIP) + '</section>';
      }).join('') + '</div>';
    var el = document.createElement('div'); el.id = 'detail'; el.className = 'detail'; el.innerHTML = h;
    el.addEventListener('click', function (e) { if (e.target === el) el.remove(); });
    campEl.appendChild(el);
  }

  // ---- 鄰近敵城的武將情報：和我軍任一座城相鄰的敵城 (同一個月內快取，不用每次重算戰場) ----
  var intelCache = { key: '', list: [] };
  function neighborIntel() {
    var w = world(), key = w.turn + '|' + w.growth + '|' + w.at + '|' + w.owner.join(',') + '|' + JSON.stringify(w.breach || 0);
    if (intelCache.key === key) return intelCache.list;
    var seen = {}, list = [];
    w.owner.forEach(function (o, j) {
      if (o !== 'player') return;
      W.ADJ[j].forEach(function (i) { if (w.owner[i] !== 'player' && !seen[i]) { seen[i] = true; list.push(i); } });
    });
    list = list.map(function (i) {
      var st = innerStage(w, i), out = outerStage(st);
      return { i: i, st: st, outer: out.general, outerSt: out, ready: W.ADJ[w.at].indexOf(i) >= 0, brk: breached(w, i),
               threat: !!(w.threat && w.threat.f === w.owner[i]) };
    }).sort(function (a, b) { return (b.ready - a.ready) || (W.node(a.i).tier - W.node(b.i).tier); });
    intelCache = { key: key, list: list };
    return list;
  }
  // 城的特性：精銳之城 / 猛將雲集 (等級更高、武將品質與裝備更好、常帶精英詞綴)
  function traitTag(st) {
    var T = st.trait && W.TRAITS[st.trait];
    return T ? '<p class="trait" style="color:' + T.color + '">⚠【' + T.name + '】' + (T.lv < 0 ? '守軍等級 ' + T.lv + '、少 1 隊，是好下手的目標' : '守軍等級 +' + T.lv + '、多 ' + T.extra + ' 隊，武將品質與裝備更好，' + (T.eliteAff >= 0.5 ? '大多' : '不少') + '帶著精英詞綴') + '</p>' : '';
  }
  function troopText(units) {
    return S.UNIT_KINDS.concat(S.ENEMY_KINDS).map(function (k) { var c = units.filter(function (u) { return u === k; }).length; return c ? unitName(k) + '×' + c : ''; }).filter(Boolean).join(' ');
  }
  function statText(g) { return S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k] + ' ' + g[k]; }).join('　'); }
  // 地圖右側的精簡版
  function intelBox() {
    var list = neighborIntel();
    if (!list.length) return '';
    return '<div class="wbox intel"><h3>🔍 鄰近敵城武將 <button class="tiny" data-intel="1">詳細</button></h3>' + list.map(function (r) {
      var n = W.node(r.i), g = r.st.general;
      return '<p class="intel-row' + (r.ready ? ' ready' : '') + '" data-seecity="' + r.i + '"><i class="fdot" style="background:' + S.FACTIONS[r.st.faction].color + '"></i>' +
        '<b>' + n.name + '</b>' + (r.st.trait ? '<small style="color:' + W.TRAITS[r.st.trait].color + '">【' + W.TRAITS[r.st.trait].name + '】</small>' : '') + ' ' + (W.SIG[g.name] ? '⭐' : '') + g.name + ' <small class="muted">' + S.STAT_KEYS.map(function (k) { return g[k]; }).join('/') + ' Lv' + r.st.lv.general + '</small>' +
        (r.ready ? ' <small class="on">可出兵</small>' : '') + (r.brk ? ' <small class="on">外圍已破</small>' : '') + '</p>';
    }).join('') + '<small class="muted">數字依序是' + S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k]; }).join('/') + '；點一下在地圖上選取</small></div>';
  }
  // 守將麾下的武將：職業、等級、能力、技能、裝備
  function officerList(st, title, open) {
    var offs = W.officers(st, S.stageLevels(st, diffKey()), stageIlvl(st.scale));
    if (!offs) return '';
    return '<details class="offs"' + (open ? ' open' : '') + '><summary>' + (title || '麾下武將') + ' ' + offs.length + ' 位（點開看能力與裝備）</summary>' + offs.map(function (o) {
      var p = W.officerPreset(o), kind = o.kind !== S.CLASSES[o.cls].type ? unitName(o.kind) : S.CLASSES[o.cls].name;
      return '<div class="off"><b class="q-' + o.q + '">' + esc(S.soldierFullName(o)) + '</b> <small>' + S.SOLDIER_QUALITIES[o.q].name + '・' + kind + '・Lv' + o.lv + '</small>' +
        '<br><small>兵力 ' + p.hp + '　攻擊 ' + p.atk + '　防禦 ' + p.def + '　智力 ' + p.int + '　精神 ' + p.spr + '・技能：' +
          p.physSkills.concat(p.magicSkills).map(function (id) { return S.skillName(id) + (p.skillLv && p.skillLv[id] ? ' Lv' + p.skillLv[id] : ''); }).join('、') + '</small>' +
        '<br><small>裝備：' + (S.SOLDIER_EQUIP_KEYS.filter(function (k) { return o.equip[k]; }).map(function (k) { return itemName(o.equip[k]); }).join('、') || '無') + '</small></div>';
    }).join('') + '</details>';
  }
  // 來犯的敵軍 (我方守城時出場的人)
  function threatIntel(w) {
    if (!w.threat) return '';
    var t = w.threat, st = W.stage(w, t.node, t.f, true), g = st.general;
    return '<section class="dcard" style="border-left-color:#ff6040"><h3>⚠ ' + facName(t.f) + '軍進攻' + W.node(t.node).name +
      ' <small>' + (w.at === t.node ? '已兵臨城下' : '還有 ' + t.left + ' 個月') + '</small></h3>' +
      '<p>守城戰出場：敵將 <b>' + g.name + '</b>　Lv' + st.lv.general + '　' + statText(g) + '</p>' +
      '<p>敵軍 ' + troopText(st.units) + '　Lv' + st.lv.spear + '</p>' + officerList(st, '來犯的武將', true) + '</section>';
  }
  // 彈出視窗的完整版 (任何分頁都能打開)
  function showIntel() {
    var old = document.getElementById('detail'); if (old) old.remove();
    var w = world(), list = profile.world ? neighborIntel() : [];
    var h = '<div class="detail-box"><button data-closedetail="1" class="detail-close">✕ 關閉</button><h2>🔍 鄰近敵城武將</h2>' +
      '<p class="muted small">和我軍領地相鄰的敵城（' + W.monthText(w.turn) + '）。攻城要先打倒外圍甕城守將，再攻內城的守將。我軍主將：' + statText(playerArmy()) + '</p>' +
      (list.length ? '' : '<p>目前沒有相鄰的敵城。</p>') + threatIntel(w) +
      list.map(function (r) {
        var n = W.node(r.i), st = r.st, g = st.general, f = st.faction, beaten = (w.beaten || {})[g.name];
        return '<section class="dcard" style="border-left-color:' + S.FACTIONS[f].color + '">' +
          '<h3>' + n.name + ' <small>' + { c: '城', k: '首都', p: '關隘' }[n.kind] + ' ' + stars(n.tier) + '・' + facName(f) +
            (r.ready ? '・<b class="on">可以出兵</b>' : '・要先行軍到相鄰的城') + (r.brk ? '・<b class="on">外圍已破</b>' : '') +
            (r.threat ? '・<b class="bad">這個勢力正在進攻我軍</b>' : '') + '</small></h3>' +
          traitTag(st) + '<p>守將 <b>' + g.name + '</b>' + (st.named ? ' <small class="q-unique">名將</small>' : '') + (beaten ? ' <small class="muted">（曾被你打敗）</small>' : '') +
            '　Lv' + st.lv.general + '　' + statText(g) + sigLine(g.name) + '</p>' +
          '<p>敵軍 ' + troopText(st.units) + '　Lv' + st.lv.spear + fieldLine(st.field, st.siege) + '</p>' +
          '<h4>① 外圍甕城出場</h4><p>甕城守將 <b>' + r.outer.name + '</b>　' + statText(r.outer) + '</p>' +
          officerList(r.outerSt, '甕城的武將') +
          '<h4>② 內城攻城戰出場</h4><p>守將 <b>' + g.name + '</b>，城牆上的箭塔比外圍少一座</p>' +
          officerList(st, '內城的武將') +
          '<p class="muted small">獎勵 💰 ' + Math.round(st.gold * D().reward) + ' 金 ⭐ ' + Math.round(st.exp * D().reward) + ' 經驗・掉落 iLv' + stageIlvl(st.scale) + '</p>' +
          '<button data-seecity="' + r.i + '">🗺 在地圖上查看</button></section>';
      }).join('') + '</div>';
    var el = document.createElement('div'); el.id = 'detail'; el.className = 'detail'; el.innerHTML = h;
    el.addEventListener('click', function (e) { if (e.target === el) el.remove(); });
    campEl.appendChild(el);
  }

  function renderEquipBox() {
    var sets = S.setStatus(profile.equip);
    return S.t('<div class="box wide"><h3>裝備 ') + '<button data-bestgear="1" class="best-gear" title="從背包和身上挑出總價值最高的組合（套裝加成也算），剩下的武器、頭盔、鎧甲分給出戰的士兵">⚡ 最佳裝備</button>' + S.t(' <small>') +
        S.QUALITY_KEYS.map(function (q) { return '<span class="q-' + q + '">' + S.QUALITIES[q].name + '</span>'; }).join(' ') +
      '</small></h3>' +
      '<div class="equip-slots doll">' + S.EQUIP_SLOT_KEYS.map(function (slot) {   // 仿暗黑 2 的人形配置
        var item = profile.equip[slot];
        return '<div class="slot s-' + slot + (item ? ' q-' + item.q + '-border' : '') + '"><span class="slot-name">' + S.EQUIP_SLOTS[slot] + '</span>' +
          (item ? itemLine(item, '<button data-unequip="' + slot + S.t('">卸下</button>') + enhBtn(slot, item), '', function (ai) {
            var rc = S.rerollCost(item);
            return ' <button class="tiny" data-wash="' + slot + ':' + ai + '" title="洗煉：重骰這條詞綴的數值，25% 機率升級"' + (profile.gold < rc ? ' disabled' : '') + '>🎲' + rc + '</button>';
          }) : S.t('<span class="muted">（空）</span>')) + '</div>';
      }).join('') + '</div>' +
      sets.map(function (s) {
        return S.t('<p class="set-status q-set">套裝「') + s.name + S.t('」') + s.count + '/' + s.total + S.t('：') +
          s.bonus.map(function (b) {
            return '<span class="' + (b.active ? 'on' : 'off') + '">' + b.n + S.t(' 件 ') + S.statLines(b.stats).join(S.t('、')) + '</span>';
          }).join(S.t('　')) + '</p>';
      }).join('') +
      S.t('<h4>背包 <small>') + profile.items.length + ' / ' + S.BAG_SIZE + S.t(' 件</small></h4>') +
      renderBagTools() +
      renderBagList(true) +
      '</div>';
  }
  function enhBtn(slot, item) {
    if ((item.plus || 0) >= S.MAX_PLUS) return '<small class="q-unique"> 已強化到極限</small>';
    var c = S.enhanceCost(item);
    return '<button data-enh="' + slot + '" title="強化：體力、武力、智力、統率各 +10%；+5 以上失敗會掉一級"' + (profile.gold < c ? ' disabled' : '') + '>⚒ 強化+' + ((item.plus || 0) + 1) +
      '<small>' + c + ' 金・' + S.enhanceRate(item) + '%</small></button>';
  }
  // 背包清單：主將分頁可以裝備 + 賣出；商店分頁只賣出
  function renderBagList(canEquip) {
    return profile.items.length ? bagView().map(function (i) {
      var item = profile.items[i];
      return itemLine(item, (canEquip ? '<button data-equip="' + i + S.t('">裝備</button>') : '') +
        '<button data-sellitem="' + i + S.t('">賣出<small>') + S.itemSellPrice(item) + S.t(' 金</small></button>'), compare(item));
    }).join('') || S.t('<p class="hint">這個部位沒有裝備</p>') : S.t('<p class="hint">還沒有裝備。打贏戰鬥會掉落裝備，也可以到「商店」購買</p>');
  }
  function renderShop() {
    return S.t('<div class="box wide"><h3>商店 <small>物品等級 ') + shopLevel() + S.t('，每場戰鬥後進新貨</small></h3>') +
      (profile.shop.length ? profile.shop.map(function (item, i) {
        var price = S.itemValue(item);
        return itemLine(item, '<button data-buyitem="' + i + '"' + (profile.gold < price ? ' disabled' : '') + S.t('>購買<small>') +
          price + S.t(' 金</small></button>'), compare(item));
      }).join('') : S.t('<p class="hint">貨架空了，打完下一場戰鬥會進新貨</p>')) +
      '</div>' +
      S.t('<div class="box wide"><h3>賣出 <small>背包 ') + profile.items.length + ' / ' + S.BAG_SIZE + S.t(' 件</small></h3>') +
      renderBagTools() + renderBagList(false) +
      '</div>';
  }

  // 背包：篩選 + 排序後要顯示的索引
  function bagView() {
    var idx = profile.items.map(function (it, i) { return i; }).filter(function (i) {
      return bagFilter === 'all' || S.itemInfo(profile.items[i]).slot === bagFilter;
    });
    if (bagSort === 'value') idx.sort(function (a, b) { return S.itemValue(profile.items[b]) - S.itemValue(profile.items[a]); });
    else if (bagSort === 'quality') idx.sort(function (a, b) {
      return S.QUALITY_KEYS.indexOf(profile.items[b].q) - S.QUALITY_KEYS.indexOf(profile.items[a].q) ||
        S.itemValue(profile.items[b]) - S.itemValue(profile.items[a]);
    });
    else idx.reverse();           // 最新撿到的在前面
    return idx;
  }
  function renderBagTools() {
    if (!profile.items.length) return '';
    var count = {};
    profile.items.forEach(function (it) { count[S.itemInfo(it).slot] = (count[S.itemInfo(it).slot] || 0) + 1; });
    var nNormal = profile.items.filter(function (it) { return it.q === 'normal'; }).length;
    var nMagic = profile.items.filter(function (it) { return it.q === 'magic'; }).length;
    var nRare = profile.items.filter(function (it) { return it.q === 'rare'; }).length;
    return '<div class="bag-tools"><span class="bag-filter">' +
      [['all', S.t('全部'), profile.items.length]].concat(S.ITEM_SLOT_KEYS.map(function (k) { return [k, S.ITEM_SLOTS[k].split(S.t('・'))[0], count[k] || 0]; }))
        .map(function (f) {
          return '<button data-bagfilter="' + f[0] + '"' + (bagFilter === f[0] ? ' class="on"' : '') + (f[2] ? '' : ' disabled') + '>' +
            f[1] + '<small>' + f[2] + '</small></button>';
        }).join('') + '</span>' +
      S.t('<span class="bag-sort">排序 ') + [['new', S.t('最新')], ['value', S.t('價值')], ['quality', S.t('品質')]].map(function (o) {
        return '<button data-bagsort="' + o[0] + '"' + (bagSort === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</span>' +
      '<span class="bag-sell"><button data-sellall="normal"' + (nNormal ? '' : ' disabled') + S.t('>賣出全部普通<small>') + nNormal + '</small></button>' +
      '<button data-sellall="magic"' + (nMagic ? '' : ' disabled') + S.t('>賣出全部魔法<small>') + nMagic + '</small></button>' +
      '<button data-sellall="rare" class="q-rare"' + (nRare ? '' : ' disabled') + S.t('>賣出全部稀有<small>') + nRare + '</small></button></span></div>';
  }

  // ======================= 營舍 / 徵兵處 =======================
  function soldierLabel(sol) {
    return '<span class="sname q-' + sol.q + '">' + esc(S.soldierFullName(sol)) + '</span>';
  }
  function soldierSkillsText(sol) {
    return sol.skills.map(function (k) { return S.skillName(k.id) + (k.lv > 1 ? k.lv : ''); }).join(S.t('・'));
  }
  function soldierAffixText(sol) {
    return S.soldierAffixLines(sol).map(function (a) {
      return '<span class="aff-' + a.group + '">' + (a.group === 'unique' ? '' : S.t('【') + S.AFFIX_GROUPS[a.group] + S.t('】') + a.name + S.t('：')) + a.line + '</span>';
    }).join('');
  }
  // ---- 武將離隊：單人 (卡片上的按鈕) 或批次勾選；退回 3 成身價，身上的裝備放回倉庫 ----
  // 武將能力表：基礎 (職業 × 品質 × 等級) + 詞綴 / 技能 / 特性 / 裝備 = 合計
  var STAT_COLS = [['hp', '兵力'], ['mp', 'MP'], ['atk', '攻擊'], ['def', '防禦'], ['int', '智力'], ['spr', '精神']];
  var BONUS_ROWS = [['aff', '詞綴'], ['skill', '技能'], ['perk', '特性'], ['gear', '裝備']];
  function statTable(st) {
    if (!st.base) return '';
    var head = '<tr><th></th>' + STAT_COLS.map(function (c) { return '<th>' + S.t(c[1]) + '</th>'; }).join('') + '</tr>';
    var rows = '<tr class="base"><th>' + S.t('基礎') + '</th>' + STAT_COLS.map(function (c) { return '<td>' + st.base[c[0]] + '</td>'; }).join('') + '</tr>';
    BONUS_ROWS.forEach(function (r) {
      var b = st.bonus[r[0]];
      if (!STAT_COLS.some(function (c) { return b[c[0]]; })) return;   // 沒有加成的來源不顯示
      rows += '<tr class="add"><th>' + S.t(r[1]) + '</th>' + STAT_COLS.map(function (c) { return '<td>' + (b[c[0]] ? '+' + b[c[0]] : '') + '</td>'; }).join('') + '</tr>';
    });
    rows += '<tr class="total"><th>' + S.t('合計') + '</th>' + STAT_COLS.map(function (c) { return '<td>' + st[c[0]] + '</td>'; }).join('') + '</tr>';
    return '<table class="stattab">' + head + rows + '</table>';
  }

  var dismissMode = false, dismissSel = {};
  function refundOf(sol) { return Math.floor(S.soldierPrice(sol) * 0.3); }
  function dismissSoldiers(list) {
    list = list.filter(Boolean);
    if (!list.length || list.length >= profile.soldiers.length) return false;   // 至少留一位
    var gold = 0;
    list.forEach(function (sd) {
      S.SOLDIER_EQUIP_KEYS.forEach(function (k) { if (sd.equip[k]) profile.items.push(sd.equip[k]); });
      profile.soldiers.splice(profile.soldiers.indexOf(sd), 1);
      gold += refundOf(sd);
    });
    if (!activeCount()) profile.soldiers[0].active = true;
    profile.gold += gold;
    pickedId = null;
    campMsg = (list.length === 1 ? S.soldierFullName(list[0]) : list.length + ' 位武將') + ' 離隊了，退回 ' + gold + ' 金（身上的裝備放回倉庫）';
    sfx('coin');
    save();
    return true;
  }
  function renderBarracks() {
    var picked = pickedId && findSoldier(pickedId);
    var selList = profile.soldiers.filter(function (x) { return dismissSel[x.id]; });
    return S.t('<div class="box wide"><h3>營舍 ') + '<button data-bestgear="1" class="best-gear" title="主將和出戰的士兵各自換上最好的裝備">⚡ 最佳裝備</button>' +
      ' <button data-dismissmode="1" class="' + (dismissMode ? 'on' : '') + '" title="勾選多位武將一起離隊">' + (dismissMode ? '✕ 取消批次離隊' : '👋 批次離隊') + '</button>' +
      S.t(' <small>出戰 ') + activeCount() + ' / ' + C.MAX_UNITS + S.t('・共 ') + profile.soldiers.length + ' / ' + BARRACKS + S.t(' 人</small></h3>') +
      (dismissMode ? '<div class="dismiss-bar">點卡片勾選要離隊的武將：已選 <b>' + selList.length + '</b> 位，退回 ' + selList.reduce(function (a, x) { return a + refundOf(x); }, 0) + ' 金　' +
        '<button class="danger" data-dismissgo="1"' + (selList.length && selList.length < profile.soldiers.length ? '' : ' disabled') + '>讓選取的武將離隊</button></div>' : '') +
      (canSpend().length ? '<p class="sp-note">✨ 分頁上的數字 = 有技能點可以分配的士兵人數：' + canSpend().map(function (x) { return esc(S.soldierFullName(x)) + '（' + x.sp + ' 點）'; }).join('、') + '。點選士兵，在「技能」按 ▲ 分配</p>' : '') +
      '<div class="cards">' + profile.soldiers.map(function (sol) {
        var st = S.soldierStats(sol);
        return '<div class="card' + (sol.active ? ' active' : '') + (picked === sol && !dismissMode ? ' picked' : '') + (dismissMode && dismissSel[sol.id] ? ' dsel' : '') + ' q-' + sol.q + '-border" data-pick="' + sol.id + '">' +
          (dismissMode ? '<span class="dcheck">' + (dismissSel[sol.id] ? '☑' : '☐') + '</span>' : '') +
          '<img class="cicon" src="' + S.classIcon(sol.cls) + '" alt="">' + soldierLabel(sol) +
          '<span class="cmeta" title="' + S.classTraitText(sol.cls) + '">' + className(sol) + '・' + S.CLASS_TRAITS[sol.cls].name + S.t('　Lv') + sol.lv + (sol.sp ? S.t('　<b class="sp">技能點 ') + sol.sp + '</b>' : '') + '</span>' +
          S.t('<span class="cstat">兵 ') + st.hp + S.t('　攻 ') + st.atk + S.t('　防 ') + st.def + S.t('　智 ') + st.int + '</span>' +
          '<span class="cskill">' + soldierSkillsText(sol) + '</span>' +
          (sol.perks && sol.perks.length ? '<span class="cperk" title="' + S.perksText(sol) + '">' + S.t('特性：') + S.perkNames(sol) + '</span>' : '') +
          '<button data-active="' + sol.id + '" class="' + (sol.active ? 'on' : '') + '"' +
            (!sol.active && activeCount() >= C.MAX_UNITS ? S.t(' disabled title="出戰已滿 9 隊"') : '') + '>' + (sol.active ? S.t('出戰中') : S.t('休息中')) + '</button>' +
          (dismissMode ? '' : ' <button data-dismiss="' + sol.id + '" class="tiny danger"' + (profile.soldiers.length <= 1 ? ' disabled' : '') + ' title="讓這位武將離隊，退回 ' + refundOf(sol) + ' 金">離隊</button>') +
          '</div>';
      }).join('') + '</div>' +
      (picked ? renderSoldierDetail(picked) : S.t('<p class="hint">點選士兵查看技能、升級與裝備</p>')) +
      '</div>';
  }
  function renderSoldierDetail(sol) {
    var st = S.soldierStats(sol), cost = S.soldierLevelCost(sol.lv), maxLv = sol.lv >= S.LEVEL.MAX;
    var fits = profile.items.map(function (it, i) { return i; }).filter(function (i) {
      return S.SOLDIER_EQUIP[S.itemInfo(profile.items[i]).slot];
    }).sort(function (a, b) { return S.itemValue(profile.items[b]) - S.itemValue(profile.items[a]); }).slice(0, 8);
    return '<div class="sdetail">' +
      '<div class="shead">' + soldierLabel(sol) + '<span class="muted">' + S.SOLDIER_QUALITIES[sol.q].name + S.t('・') + className(sol) +
        S.t('　Lv') + sol.lv + '</span>' +
        '<button data-solv="' + sol.id + '"' + (maxLv || profile.exp < cost ? ' disabled' : '') + '>' +
          (maxLv ? S.t('已達上限') : 'Lv▲<small>' + cost + S.t(' 經驗</small>')) + '</button>' +
        '<button data-dismiss="' + sol.id + '" class="danger"' + (profile.soldiers.length <= 1 ? ' disabled' : '') + '>離隊</button></div>' +
      '<div class="trait">' + S.classTraitText(sol.cls) + '</div>' +
      (sol.perks && sol.perks.length ? '<div class="perks">' + sol.perks.map(function (k) { return '<span class="perk">' + S.perkText(k) + '</span>'; }).join('') + '</div>' : '') +
      statTable(st) +
      S.t('<div class="sstats">') + (st.ranged ? S.t('射程 ') + st.range : '') +
        (Object.keys(st.procs).some(function (k) { return st.procs[k]; }) ? S.t('　<span class="aff-infix">') + S.statLines(st.procs).join(S.t('、')) + '</span>' : '') + '</div>' +
      (S.soldierAffixLines(sol).length ? '<div class="iaff">' + soldierAffixText(sol) + '</div>' : '') +
      S.t('<h4>技能 <small>每升一級得到 1 點技能點（目前 ') + sol.sp + S.t(' 點），技能最高 ') + S.SKILL_MAX + S.t(' 級</small></h4>') +
      '<div class="skills">' + sol.skills.map(function (k, i) {
        var passive = !!S.PASSIVES[k.id];
        return '<div class="skill' + (passive ? ' passive' : '') + '"><b>' + S.skillName(k.id) + '</b> Lv' + k.lv +
          '<small>' + (passive ? S.t('被動・') : '') + S.skillDesc(k.id, k.lv) + '</small>' +
          '<button data-skill="' + i + '"' + (!sol.sp || k.lv >= S.SKILL_MAX ? ' disabled' : '') + '>▲</button></div>';
      }).join('') + '</div>' +
      S.t('<h4>裝備 <small>武力→攻擊、體力→兵力、智力→智力、統率→防禦 / 精神；開戰軍令等主將專用屬性對士兵無效</small></h4>') +
      '<div class="sequip">' + S.SOLDIER_EQUIP_KEYS.map(function (slot) {
        var it = sol.equip[slot];
        return '<div class="slot">' + '<span class="slot-name">' + S.SOLDIER_EQUIP[slot] + '</span>' +
          (it ? itemLine(it, '<button data-sunequip="' + slot + S.t('">卸下</button>')) : S.t('<span class="muted">（空）</span>')) + '</div>';
      }).join('') + '</div>' +
      (fits.length ? S.t('<h4>倉庫裡可以裝備的 <small>依價值排序，前 8 件</small></h4>') + fits.map(function (i) {
        return itemLine(profile.items[i], '<button data-sequip="' + i + S.t('">裝備</button>'));
      }).join('') : '') +
      '</div>';
  }
  function ownedNames() { var o = {}; profile.soldiers.forEach(function (x) { o[x.name] = true; }); return o; }
  function rerollCost() { return 30 + shopLevel() * 15; }
  function renderRecruits() {
    var full = profile.soldiers.length >= BARRACKS;
    return S.t('<div class="box wide"><h3>酒館 <small>招募士兵，每場戰鬥後換一批人') + (full ? S.t('・營舍已滿') : '') + '</small>' +
      '<button data-reroll="1" class="reroll"' + (profile.gold < rerollCost() ? ' disabled' : '') + S.t('>🍶 換一批<small>') + rerollCost() + S.t(' 金</small></button></h3>') +
      (profile.recruits.length ? profile.recruits.map(function (sol, i) {
        var price = S.soldierPrice(sol), st = S.soldierStats(sol);
        return '<div class="item recruit"><img class="cicon" src="' + S.classIcon(sol.cls) + '" alt="">' + soldierLabel(sol) +
          '<span class="itag">' + S.SOLDIER_QUALITIES[sol.q].name + S.t('・') + className(sol) + S.t('・Lv') + sol.lv + '</span>' +
          S.t('<span class="idesc">兵 ') + st.hp + S.t('　攻 ') + st.atk + S.t('　防 ') + st.def + S.t('　智 ') + st.int + S.t('　技能：') + soldierSkillsText(sol) + '<br><span class="trait">' + S.classTraitText(sol.cls) + '</span>' +
            (sol.perks && sol.perks.length ? '<br><span class="perk">' + S.perksText(sol) + '</span>' : '') + '</span>' +
          '<span class="ibtns"><button data-hire="' + i + '"' + (full || profile.gold < price ? ' disabled' : '') + S.t('>招募<small>') + price + S.t(' 金</small></button></span>') +
          (S.soldierAffixLines(sol).length ? '<span class="iaff">' + soldierAffixText(sol) + '</span>' : '') + '</div>';
      }).join('') : S.t('<p class="hint">今天酒館裡沒有人想從軍，下次再來吧</p>')) +
      '</div>';
  }

  function preview() {
    var st = S.STAGES[stageIdx];
    S.game.setup([playerArmy(), enemyArmy(st)], [playerLevels(), S.stageLevels(st, diffKey())], null, battleOpts(stageIdx));
    S.game.setCaption({ title: stageLabel(stageIdx), sub: 'vs ' + st.general.name + S.t('　按「出征」開戰') });
  }

  function renderCamp() {
    show('camp');
    var g = profile.general;
    var army = playerArmy();          // 含裝備加成

    campEl.innerHTML =
      '<div class="camp-head">' +
        '<div class="gen"><b>' + esc(g.name) + '</b> ' + S.STAT_KEYS.map(function (k) {
          var plus = army[k] - g[k];
          return '<span>' + S.STAT_NAMES[k] + ' ' + army[k] + (plus ? '<small class="plus">(+' + plus + ')</small>' : '') + '</span>';
        }).join('') + '</div>' +
        (S.PROC_KEYS.some(function (k) { return army.procs[k]; }) ?
          S.t('<div class="procs">特效：') + S.statLines(army.procs).join(S.t('、')) + '</div>' : '') +
        '<div class="res"><span class="gold">💰 ' + profile.gold + S.t(' 金</span>') +
          '<span class="exp">⭐ ' + profile.exp + S.t(' 經驗</span>') +
          S.t('<span class="muted">戰績 ') + profile.stats.wins + S.t('勝 ') + profile.stats.losses + S.t('敗</span></div>') +
      '</div>' +
      '<p class="msg camp-msg' + (campMsg ? '' : ' empty') + '" title="' + esc(campMsg) + '">' + (campMsg ? esc(campMsg) : '&nbsp;') + '</p>' +   // 固定保留一行，分頁列不會上下跳
      '<nav class="camp-tabs">' + CAMP_TABS.map(function (t) {
        return '<button data-tab="' + t[0] + '"' + (t[0] === campTab ? ' class="on"' : '') + '>' + t[1] + tabBadge(t[0]) + '</button>';
      }).join('') + '<button data-detail="1" class="detail-btn" title="主將、每位士兵與裝備的完整說明">📋 部隊詳情</button>' +
        (profile.world ? '<button data-intel="1" title="和我軍領地相鄰的敵城守將、兵力與能力">🔍 鄰近武將</button>' : '') + '</nav>' +
      '<div class="camp-page">' + renderTab() + '</div>' +
      '<div class="camp-foot"><button data-slots="1">💾 存檔欄位（目前第 ' + (S.store.slot() + 1) + ' 欄）</button> ' + S.t('<button id="btn-reset" class="danger">重新建立武將</button></div>');

    document.body.classList.add('wide');   // 每個分頁都用同樣的寬度，切換時不會忽大忽小
    if (campTab === 'go') startMap();
  }

  // 分頁上的提示：可以升級 / 有技能點 / 有新的人或貨
  // 有技能點、而且還有技能沒練滿的士兵 (練滿的點數用不掉，不算)
  function canSpend() {
    return profile.soldiers.filter(function (sol) { return sol.sp > 0 && sol.skills.some(function (k) { return k.lv < S.SKILL_MAX; }); });
  }
  function tabBadge(tab) {
    var g = profile.general, n = 0;
    if (tab === 'general') n = S.STAT_KEYS.some(function (k) { return g[k] < C.STAT_MAX && profile.exp >= S.statCost(g[k]); }) ? '▲' : 0;
    if (tab === 'barracks') n = canSpend().length;
    if (tab === 'tavern') n = profile.recruits.length;
    if (tab === 'shop') n = profile.shop.length;
    var tip = { general: '經驗值夠了，可以提升主將能力', barracks: n + ' 位士兵有技能點可以分配', tavern: '酒館裡有 ' + n + ' 位可以招募的人', shop: '商店貨架上有 ' + n + ' 件裝備' }[tab];
    return n ? '<small class="badge' + (tab === 'general' || tab === 'barracks' ? ' hot' : '') + '" title="' + tip + '">' + n + '</small>' : '';
  }

  function renderTab() {
    var g = profile.general, st = S.STAGES[stageIdx];
    var first = stageIdx >= clr();
    var rate = (first ? 1 : C.REPLAY_RATE) * D().reward;
    if (campTab === 'general') {
      return '<div class="camp-cols">' +
        S.t('<div class="box"><h3>主將能力 <small>用經驗值（目前 ') + profile.exp + S.t('）</small></h3>') +
          '<table class="ups"><tbody>' +
          S.STAT_KEYS.map(function (k) {
            var max = g[k] >= C.STAT_MAX, cost = S.statCost(g[k]);
            return '<tr><th>' + S.STAT_NAMES[k] + '</th><td>' + g[k] + '</td><td>' +
              '<button data-up="' + k + '"' + (max || profile.exp < cost ? ' disabled' : '') +
              ' title="' + STAT_DESC[k] + '">' + (max ? S.t('已達上限') : '+' + C.STAT_STEP + '<small>' + cost + S.t(' 經驗</small>')) +
              '</button></td></tr>';
          }).join('') +
          '</tbody></table>' +
          S.t('<p class="hint">士兵的等級與技能在「營舍」裡各自提升</p>') +
        '</div>' +
        renderEquipBox() +
      '</div>';
    }
    if (campTab === 'barracks') return '<div class="camp-cols">' + renderBarracks() + '</div>';
    if (campTab === 'tavern') return '<div class="camp-cols">' + renderRecruits() + '</div>';
    if (campTab === 'shop') return '<div class="camp-cols">' + renderShop() + '</div>';
    return renderWorld();
  }

  campEl.addEventListener('click', function (e) {
    if (view !== 'camp' || !profile) return;
    var b = e.target.closest('button') || e.target.closest('[data-pick]') || e.target.closest('[data-seecity]');
    if (!b || b.disabled) return;
    var d = b.dataset, C2 = C;
    if (d.tab) {
      if (d.tab === campTab) return;
      campTab = d.tab;
      try { localStorage.setItem('sango2.campTab', campTab); } catch (err) { /* 存不了就算了 */ }
      campMsg = '';
      sfx('click');
    } else if (d.diff) {
      if (!diffUnlocked(d.diff) || d.diff === diffKey()) return;
      if (!window.confirm('換成' + S.DIFFICULTIES[d.diff].name + '難度會重新開始一個新的天下（武將、士兵、裝備都保留），確定嗎？')) return;
      profile.difficulty = d.diff;
      profile.world = S.World.create(d.diff, worldOpts()); updateCap(); mapUI.sel = -1;
      restock();
      campMsg = S.t('切換到') + D().name + S.t('難度：敵軍 +') + D().lv + S.t(' 級，掉落的物品等級 +') + D().ilvl + S.t('，獎勵 ×') + D().reward;
      save();
    } else if (d.stage != null) {
      stageIdx = Number(d.stage);
      campMsg = '';
    } else if (d.reroll) {
      if (profile.gold < rerollCost()) return;
      profile.gold -= rerollCost();
      profile.recruits = S.rollRecruits(shopLevel(), RECRUITS, ownedNames());
      campMsg = S.t('酒館來了一批新面孔');
      sfx('coin');
      save();
    } else if (d.hire != null) {
      var rec = profile.recruits[Number(d.hire)], price = rec && S.soldierPrice(rec);
      if (!rec || profile.gold < price || profile.soldiers.length >= BARRACKS) return;
      profile.gold -= price;
      profile.recruits.splice(Number(d.hire), 1);
      rec.active = activeCount() < C2.MAX_UNITS;
      profile.soldiers.push(rec);
      pickedId = rec.id;
      campMsg = S.t('招募了') + className(rec) + ' ' + S.soldierFullName(rec) + (rec.active ? S.t('（出戰）') : S.t('（營舍待命）'));
      sfx(rec.q === 'unique' ? 'loot_unique' : 'coin');
      save();
    } else if (d.active) {
      var sa = findSoldier(d.active);
      if (!sa) return;
      if (!sa.active && activeCount() >= C2.MAX_UNITS) return;
      if (sa.active && activeCount() <= 1) { campMsg = S.t('至少要有一隊士兵出戰'); renderCamp(); return; }
      sa.active = !sa.active;
      campMsg = S.soldierFullName(sa) + (sa.active ? S.t(' 出戰') : S.t(' 回營舍休息'));
      save();
    } else if (d.solv) {
      var sl = findSoldier(d.solv), lc = sl && S.soldierLevelCost(sl.lv);
      if (!sl || profile.exp < lc || sl.lv >= S.LEVEL.MAX) return;
      profile.exp -= lc;
      sl.lv++;
      sl.sp++;
      campMsg = S.soldierFullName(sl) + S.t(' 升到 Lv') + sl.lv + S.t('，得到 1 點技能點');
      sfx('levelup');
      save();
    } else if (d.skill != null) {
      var sk = findSoldier(pickedId), skill = sk && sk.skills[Number(d.skill)];
      if (!skill || !sk.sp || skill.lv >= S.SKILL_MAX) return;
      sk.sp--;
      skill.lv++;
      campMsg = S.soldierFullName(sk) + S.t(' 的「') + S.skillName(skill.id) + S.t('」提升到 ') + skill.lv + S.t(' 級');
      sfx('levelup');
      save();
    } else if (d.sequip != null) {
      var se = findSoldier(pickedId), sit = profile.items[Number(d.sequip)];
      var sslot = sit && S.itemInfo(sit).slot;
      if (!se || !S.SOLDIER_EQUIP[sslot]) return;
      profile.items.splice(Number(d.sequip), 1);
      if (se.equip[sslot]) profile.items.push(se.equip[sslot]);
      se.equip[sslot] = sit;
      campMsg = S.soldierFullName(se) + S.t(' 裝備了') + S.itemInfo(sit).name;
      sfx('equip');
      save();
    } else if (d.sunequip) {
      var su = findSoldier(pickedId);
      if (!su || !su.equip[d.sunequip]) return;
      if (profile.items.length >= S.BAG_SIZE) { campMsg = S.t('倉庫已滿，無法卸下'); renderCamp(); return; }
      profile.items.push(su.equip[d.sunequip]);
      su.equip[d.sunequip] = null;
      campMsg = S.soldierFullName(su) + S.t(' 卸下了裝備');
      sfx('equip');
      save();
    } else if (d.dismiss) {
      var sd = findSoldier(d.dismiss);
      if (!sd || profile.soldiers.length <= 1) return;
      if (!window.confirm('讓 ' + S.soldierFullName(sd) + ' 離隊？退回 ' + refundOf(sd) + ' 金，身上的裝備會放回倉庫')) return;
      dismissSoldiers([sd]);
    } else if (d.dismissmode) {
      dismissMode = !dismissMode; dismissSel = {}; sfx('click');
    } else if (d.dismissgo) {
      var dl3 = profile.soldiers.filter(function (x) { return dismissSel[x.id]; });
      if (!window.confirm('讓這 ' + dl3.length + ' 位武將離隊？' + dl3.map(function (x) { return S.soldierFullName(x); }).join('、') + '\n身上的裝備會放回倉庫。')) return;
      if (dismissSoldiers(dl3)) { dismissMode = false; dismissSel = {}; }
    } else if (d.pick && dismissMode && campTab === 'barracks') {
      if (dismissSel[d.pick]) delete dismissSel[d.pick]; else dismissSel[d.pick] = true;
    } else if (d.pick) {
      pickedId = pickedId === d.pick ? null : d.pick;
    } else if (d.up) {
      var sc = S.statCost(profile.general[d.up]);
      if (profile.exp < sc || profile.general[d.up] >= C2.STAT_MAX) return;
      profile.exp -= sc;
      profile.general[d.up] = Math.min(C2.STAT_MAX, profile.general[d.up] + C2.STAT_STEP);
      campMsg = S.STAT_NAMES[d.up] + S.t(' 提升到 ') + profile.general[d.up];
      sfx('levelup');
      save();
    } else if (d.bagfilter) {
      bagFilter = d.bagfilter;
    } else if (d.bagsort) {
      bagSort = d.bagsort;
    } else if (d.sellall) {
      var list = profile.items.filter(function (it) { return it.q === d.sellall; });
      var total = list.reduce(function (sum, it) { return sum + S.itemSellPrice(it); }, 0);
      if (!list.length || !window.confirm(S.t('賣掉背包裡全部 ') + list.length + S.t(' 件') + S.QUALITIES[d.sellall].name + S.t('裝備，獲得 ') + total + S.t(' 金？'))) return;
      profile.items = profile.items.filter(function (it) { return it.q !== d.sellall; });
      profile.gold += total;
      campMsg = S.t('賣掉 ') + list.length + S.t(' 件') + S.QUALITIES[d.sellall].name + S.t('裝備，獲得 ') + total + S.t(' 金');
      sfx('coin');
      save();
    } else if (d.buyitem != null) {
      var bi = profile.shop[Number(d.buyitem)], price = bi && S.itemValue(bi);
      if (!bi || profile.gold < price) return;
      if (profile.items.length >= S.BAG_SIZE && !S.hasEmptySlot(profile.equip, bi)) { campMsg = S.t('背包已滿，先賣掉一些裝備吧'); renderCamp(); return; }
      profile.gold -= price;
      profile.shop.splice(Number(d.buyitem), 1);
      campMsg = S.t('購買了') + S.itemInfo(bi).name + gainItem(bi);
      sfx('coin');
      save();
    } else if (d.equip != null) {
      var ei = profile.items[Number(d.equip)];
      equipItem(Number(d.equip));
      campMsg = S.t('裝備了') + S.itemInfo(ei).name;
      sfx('equip');
      save();
    } else if (d.unequip) {
      var ui = profile.equip[d.unequip];
      if (!ui) return;
      if (profile.items.length >= S.BAG_SIZE) { campMsg = S.t('背包已滿，無法卸下'); renderCamp(); return; }
      profile.items.push(ui);
      profile.equip[d.unequip] = null;
      campMsg = S.t('卸下了') + S.itemInfo(ui).name;
      sfx('equip');
      save();
    } else if (d.bestgear) {
      var gc = bestGeneralGear(), sc2 = bestSoldierGear();
      campMsg = gc || sc2 ? '⚡ 換上最佳裝備：主將換了 ' + gc + ' 件，士兵換了 ' + sc2 + ' 件' : '⚡ 目前已經是最佳裝備了';
      sfx('equip');
      save();
    } else if (d.detail) {
      showDetail();
      return;
    } else if (d.mapzoom) {
      mapUI.zoom = Number(d.mapzoom); sfx('click');
      try { localStorage.setItem('sango2.mapZoom', String(mapUI.zoom)); } catch (e) { /* 無痕模式 */ }
      var cvz = document.getElementById('wmap'); if (cvz) cvz.style.width = mapUI.zoom * 100 + '%';
      Array.prototype.forEach.call(document.querySelectorAll('[data-mapzoom]'), function (x) { x.classList.toggle('on', Number(x.dataset.mapzoom) === mapUI.zoom); });
      centerMap();
      return;
    } else if (d.mappol) {
      mapUI.political = d.mappol === 'pol'; sfx('click');
      try { localStorage.setItem('sango2.mapPol', mapUI.political ? '1' : '0'); } catch (e) { /* 無痕模式 */ }
      Array.prototype.forEach.call(document.querySelectorAll('[data-mappol]'), function (x) { x.classList.toggle('on', (x.dataset.mappol === 'pol') === mapUI.political); });
      return;
    } else if (d.slots) {
      sfx('click'); showSlots();
      return;
    } else if (d.growth) {
      var gw = world(); if (gw.growth === d.growth) return;
      gw.growth = d.growth;
      campMsg = '敵人成長速度改為「' + W.GROWTH[d.growth].name + '」（×' + W.GROWTH[d.growth].m + '）';
      save();
    } else if (d.intel) {
      sfx('click'); showIntel();
      return;
    } else if (d.seecity != null) {
      var dl2 = document.getElementById('detail'); if (dl2) dl2.remove();
      mapUI.sel = Number(d.seecity); sfx('click');
      if (campTab === 'go') { refreshSide(); return; }
      campTab = 'go'; campMsg = '';
    } else if (d.closedetail) {
      var dl = document.getElementById('detail'); if (dl) dl.remove();
      return;
    } else if (d.enh) {
      var eh = profile.equip[d.enh]; if (!eh) return;
      var ec = S.enhanceCost(eh); if (profile.gold < ec) return;
      profile.gold -= ec;
      var er = S.enhance(eh);
      campMsg = er === 'up' ? '⚒ 強化成功！' + S.itemInfo(eh).name : er === 'down' ? '💥 強化失敗，掉回 +' + (eh.plus || 0) : '強化失敗…（花了 ' + ec + ' 金）';
      sfx(er === 'up' ? 'equip' : 'click');
      save();
    } else if (d.wash) {
      var rp = d.wash.split(':'), rit = profile.equip[rp[0]]; if (!rit) return;
      var rcost = S.rerollCost(rit); if (profile.gold < rcost) return;
      profile.gold -= rcost;
      var rr = S.rerollAffix(rit, Number(rp[1]));
      campMsg = rr ? '🎲 洗煉：' + rr.from + ' → ' + rr.to : '';
      sfx('coin');
      save();
    } else if (d.fort != null) {
      var fw = world(), fi = Number(d.fort), fc = fortCost(fi);
      if (fw.owner[fi] !== 'player' || fc == null || profile.gold < fc) return;
      profile.gold -= fc; fw.forts = fw.forts || {}; fw.forts[fi] = (fw.forts[fi] || 0) + 1;
      campMsg = '🏯 ' + W.node(fi).name + '的城防提升到 ' + fw.forts[fi] + ' 級';
      sfx('coin');
      save(); renderCamp(); return;
    } else if (d.sellitem != null) {
      var si = profile.items[Number(d.sellitem)], gain = S.itemSellPrice(si), sname = S.itemInfo(si).name;
      if (si.q !== 'normal' && !window.confirm(S.t('賣掉「') + sname + S.t('」，獲得 ') + gain + S.t(' 金？'))) return;
      profile.items.splice(Number(d.sellitem), 1);
      profile.gold += gain;
      campMsg = S.t('賣掉') + sname + S.t('，獲得 ') + gain + S.t(' 金');
      sfx('coin');
      save();
    } else if (d.act) {
      worldAct(d.act, d.node != null ? Number(d.node) : -1);
      return;
    } else if (b.id === 'btn-reset') {
      if (!window.confirm(S.t('確定要刪除「') + profile.general.name + S.t('」和所有進度，重新建立武將嗎？'))) return;
      profile = null;
      S.store.save(null).catch(function () {});
      renderCreate();
      return;
    } else {
      return;
    }
    renderCamp();
  });

  // ======================= 天下大地圖 =======================
  var W = S.World, mapUI = { sel: -1, march: null, name: '', political: true }, mapRAF = 0;
  try { mapUI.political = localStorage.getItem('sango2.mapPol') !== '0'; } catch (e) { /* 無痕模式 */ }   // 預設勢力圖
  mapUI.zoom = 1.5;               // 天下地圖放大倍率 (放大後可以拖曳)
  try { var mz = Number(localStorage.getItem('sango2.mapZoom')); if ([1, 1.5, 2, 2.5].indexOf(mz) >= 0) mapUI.zoom = mz; } catch (e) { /* 無痕模式 */ }
  function world() { return profile.world; }
  function worldOpts() { var w = profile.world || {}; return { strength: w.strength, growth: w.growth, start: w.start || 'zhuo' }; }

  // ======================= 存檔欄位 (5 欄) =======================
  function slotSummary(p) {
    var w = p.world || {}, own = w.owner ? w.owner.filter(function (o) { return o === 'player'; }).length : 0;
    return '<b>' + esc(p.general.name) + '</b>　' + (S.DIFFICULTIES[p.difficulty || 'normal'] || S.DIFFICULTIES.normal).name + '　' +
      (w.turn != null ? W.monthText(w.turn) : '') + '　領地 ' + own + ' 座　士兵 ' + (p.soldiers || []).length + ' 隊' +
      '<br><small class="muted">城的強弱：' + (W.STRENGTH[w.strength] || '隨機') + '・敵人成長：' + (W.GROWTH[w.growth] || W.GROWTH.normal).name +
      '・戰績 ' + ((p.stats || {}).wins || 0) + ' 勝 ' + ((p.stats || {}).losses || 0) + ' 敗</small>';
  }
  function showSlots() {
    var old = document.getElementById('detail'); if (old) old.remove();
    var el = document.createElement('div'); el.id = 'detail'; el.className = 'detail';
    el.innerHTML = '<div class="detail-box"><button data-closedetail="1" class="detail-close">✕ 關閉</button><h2>💾 存檔欄位</h2><p class="muted">讀取中…</p></div>';
    (view === 'create' ? createEl : campEl).parentNode.appendChild(el);
    function render(list) {
      var cur = S.store.slot();
      el.querySelector('.detail-box').innerHTML = '<button data-closedetail="1" class="detail-close">✕ 關閉</button><h2>💾 存檔欄位</h2>' +
        '<p class="muted small">' + (S.store.isCloud() ? '已登入：5 個欄位都存在帳號裡' : '訪客：5 個欄位存在這台裝置的瀏覽器') + '</p>' +
        list.map(function (p, n) {
          return '<section class="dcard slot' + (n === cur ? ' cur' : '') + '"><h3>第 ' + (n + 1) + ' 欄' + (n === cur ? ' <small class="on">目前</small>' : '') + '</h3>' +
            (p ? '<p>' + slotSummary(p) + '</p>' : '<p class="muted">（空）</p>') +
            '<p>' + (p ? (n !== cur || !profile ? '<button class="primary" data-slotload="' + n + '">▶ 讀取</button> ' : '') +
                         '<button class="danger" data-slotdel="' + n + '">🗑 刪除</button>'
                       : '<button class="primary" data-slotnew="' + n + '">✚ 在這裡開新局</button>') + '</p></section>';
        }).join('') + '</div>';
    }
    function refresh() { S.store.list().then(render).catch(function (err) { el.querySelector('.detail-box').innerHTML += '<p class="msg error">' + esc((err && err.message) || err) + '</p>'; }); }
    el.addEventListener('click', function (e) {
      if (e.target === el || e.target.closest('[data-closedetail]')) { el.remove(); return; }
      var b = e.target.closest('button'); if (!b) return;
      var d = b.dataset;
      if (d.slotload != null) { el.remove(); S.store.setSlot(Number(d.slotload)); loadProfile(); }
      else if (d.slotnew != null) { el.remove(); S.store.setSlot(Number(d.slotnew)); S.game.stop(); profile = null; renderCreate(); }
      else if (d.slotdel != null) {
        var n = Number(d.slotdel);
        if (!window.confirm('確定要刪除第 ' + (n + 1) + ' 欄的存檔嗎？刪除後無法復原。')) return;
        S.store.save(null, n).then(function () {
          if (n === S.store.slot()) { el.remove(); S.game.stop(); profile = null; renderCreate(); return; }
          refresh();
        });
      }
    });
    refresh();
  }
  // 可出戰的部隊上限跟著領地成長：起兵時 5 隊，每 3 座城 +1，最多 9 隊
  function updateCap() { if (profile && profile.world) C.MAX_UNITS = Math.min(9, 5 + Math.floor(W.owned(profile.world) / 3)); }
  function facName(f) { return S.FACTIONS[f].name; }
  function stars(t) { return '★★★★★'.slice(0, t) + '<span class="muted">' + '★★★★★'.slice(t) + '</span>'; }

  function renderWorld() {
    var w = world(), own = W.owned(w);
    var diffs = S.DIFFICULTY_KEYS.filter(function (k) { return diffUnlocked(k); });
    return '<div class="world">' +
      '<div class="wmap"><div class="wzoom">地圖大小：' + [1, 1.5, 2, 2.5].map(function (z) { return '<button class="tiny' + (z === mapUI.zoom ? ' on' : '') + '" data-mapzoom="' + z + '">' + z + 'x</button>'; }).join('') +
        ' <small class="muted">放大後按住滑鼠拖曳移動地圖</small></div>' +
        '<div class="wscroll" id="wscroll"><canvas id="wmap" width="' + W.W + '" height="' + W.H + '" style="width:' + mapUI.zoom * 100 + '%"></canvas></div>' +
        '<p class="hint">點地圖上的城看情報；紅色虛線圈是相鄰的敵城，可以出兵。橘色虛線圈的帳篷是野外討伐點，可以反覆來練功、撿裝備。金色虛線圈的圓形徽章（墓、洞、隱、寺、戰、泉、礦、商）是探索點，去探索可能得到寶物、金錢、經驗、武將，也可能遇到伏兵。每次行軍、作戰或探索都會過一個月。</p></div>' +
      '<div class="wside" id="wside">' + sidePanel() + '</div></div>' +
      (diffs.length > 1 ? '<div class="diffs">' + diffs.map(function (k) {
        var dd = S.DIFFICULTIES[k];
        return '<button class="diff' + (k === diffKey() ? ' selected' : '') + '" data-diff="' + k + '" style="--dc:' + dd.color + '">' + dd.name + '</button>';
      }).join('') + '</div>' : '') +
      '<div class="growths">地圖：<button class="tiny' + (mapUI.political ? '' : ' on') + '" data-mappol="terrain">🏞 地形</button><button class="tiny' + (mapUI.political ? ' on' : '') + '" data-mappol="pol">🚩 勢力圖</button>　' +
        '敵人成長速度：' + W.GROWTH_KEYS.map(function (k) {
        return '<button class="tiny' + (k === w.growth ? ' on' : '') + '" data-growth="' + k + '" title="每個月敵人的等級、隊數、武將品質的成長倍率">' + W.GROWTH[k].name + ' ×' + W.GROWTH[k].m + '</button>';
      }).join('') + '　<small class="muted">城的強弱：' + (W.STRENGTH[w.strength] || '隨機') + '</small></div>' +
      '<p class="muted small">出戰上限 ' + C.MAX_UNITS + ' 隊（領地每 3 座城 +1，最多 9 隊）・已統一：' +
        (S.DIFFICULTY_KEYS.filter(function (k) { return (profile.unified || {})[k]; }).map(function (k) { return S.DIFFICULTIES[k].name; }).join('、') || '還沒有') +
        '・目前領地 ' + own + ' 座</p>';
  }

  function sidePanel() {
    var w = world(), i = mapUI.sel, h = '';
    if (w.threat) {
      var t = w.threat, tn = W.node(t.node);
      h += '<div class="wbox threat"><b>⚠ ' + facName(t.f) + '軍進攻' + tn.name + '！</b><br>' +
        (w.at === t.node ? '敵軍已兵臨城下' : '還有 ' + t.left + ' 個月，趕到' + tn.name + '迎戰，否則會失守') +
        (w.at === t.node ? '<br><button class="primary" data-act="defend" data-node="' + t.node + '">⚔ 迎戰</button>' : '') + '</div>';
    }
    if (i >= W.SITE0) return h + sitePanel(i - W.SITE0) + factionsAndLog();
    if (i >= W.CAMP0) return h + campPanel(i - W.CAMP0) + factionsAndLog();
    if (i < 0) i = w.at;
    var n = W.node(i), f = w.owner[i], adj = W.ADJ[w.at].indexOf(i) >= 0, here = i === w.at;
    h += '<div class="wbox"><h3>' + n.name + ' <small>' + { c: '城', k: '首都', p: '關隘' }[n.kind] + ' ' + stars(n.tier) + '</small></h3>' +
      '<p>勢力：<span class="fdot" style="background:' + S.FACTIONS[f].color + '"></span>' + (f === 'player' ? '我軍' : facName(f)) + '</p>';
    if (f !== 'player') {
      var st = innerStage(w, i), brk = breached(w, i);
      h += traitTag(st) + '<p>守將 <b>' + st.general.name + '</b>（' + S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k] + st.general[k]; }).join(' ') + '）<br>' +
        '敵軍 ' + S.UNIT_KINDS.concat(S.ENEMY_KINDS).map(function (k) { var c = st.units.filter(function (u) { return u === k; }).length; return c ? unitName(k) + '×' + c : ''; }).filter(Boolean).join(' ') +
        '　Lv' + st.lv.spear + fieldLine(st.field, st.siege) +
        '<br>獎勵 💰 ' + Math.round(st.gold * D().reward) + ' 金 ⭐ ' + Math.round(st.exp * D().reward) + ' 經驗' +
        (st.drops ? '＋' + st.drops.map(function (dr) {
          if (dr.unique) return '<span class="q-unique">' + S.UNIQUES[dr.unique].name + '</span>';
          if (dr.set) return '<span class="q-set">' + S.SET_ITEMS[dr.set].name + '</span>';
          return '<span class="q-' + dr.quality + '">' + S.QUALITIES[dr.quality].name + '裝備</span>';
        }).join('、') : '') + '<br><small class="muted">掉落裝備等級 iLv' + stageIlvl(st.scale) + '（越強的城越高）</small>' + sigLine(st.general.name) + '</p>' + officerList(outerStage(st), '① 甕城的武將') + officerList(st, '② 內城的武將');
      if (adj) {
        // 攻城兩段：① 外圍甕城 (探索大地圖，打倒甕城守將) → ② 內城攻城戰 (破城門)
        h += '<div class="siege-steps"><span class="' + (brk ? 'done' : 'now') + '">① 外圍甕城' + (brk ? ' ✓ 已攻破（還剩 ' + (w.breach.until - w.turn) + ' 個月）' : '') + '</span>' +
          '<span class="' + (brk ? 'now' : '') + '">② 內城攻城戰</span></div>' +
          (brk ? '' : '<small class="muted">先在城外的大地圖上擊破敵營、打倒甕城守將（獎勵 ×' + S.EXPLORE.REWARD_MULT + '，途中撿到的裝備都能帶走），之後才能攻打內城</small>');
        h += oddsBox(st, 'n' + i) + '<small class="muted">（上面是②內城攻城戰的推演）</small>';
        h += '<div class="go-btns"><button class="primary big" data-act="attack" data-node="' + i + '">' + (brk ? '⚔ 進攻內城' : '⚔ 出兵攻打（先破外圍）') + '</button></div>';
      } else h += '<p class="muted">不相鄰，要沿著道路先打下中間的城</p>';
    } else if (here) {
      h += '<p>我軍駐紮在這裡。</p><button data-act="rest" data-node="' + i + '">⏳ 休整一個月（收稅）</button>' + fortBox(i);
    } else if (adj) {
      h += '<button class="primary" data-act="march" data-node="' + i + '">🚶 行軍到' + n.name + '（一個月）</button>';
    if (f === 'player' && !here) h += fortBox(i);
    } else h += '<p class="muted">我軍的城。要沿著道路行軍過去</p>';
    h += '</div>';
    return h + intelBox() + factionsAndLog();
  }
  // 野外討伐點的情報
  function campPanel(k) {
    var w = world(), c = W.CAMPS[k], kind = W.CAMP_KINDS[c[4]], st = W.campStage(w, k), open = W.campOpen(w, k), near = W.campNear(w, k), h;
    h = '<div class="wbox"><h3>⛺ ' + c[1] + ' <small>' + kind.name + ' ' + stars(W.campTier(k)) + '</small></h3>' +
      '<p class="muted small">野外的討伐點：打贏不會佔領，可以一再回來練功、撿裝備（剛打過的話獎勵會少一點）。附近的城：' + c[5].map(function (j) { return W.node(j).name; }).join('、') + '</p>' +
      '<p class="small">探索地圖：<b>' + (S.EXPLORE_THEMES[st.theme] || {}).name + '</b>（' + siteFeature(st.theme) + '）</p>';
    if (!open) return h + '<p>已經討伐過了，大約 ' + (w.camps[k].until - w.turn) + ' 個月後又會聚集。</p></div>';
    h += '<p>首領 <b>' + st.general.name + '</b>（' + S.STAT_KEYS.map(function (q) { return S.STAT_NAMES[q] + st.general[q]; }).join(' ') + '）<br>' +
      '敵軍 ' + S.UNIT_KINDS.concat(S.ENEMY_KINDS).map(function (q) { var n = st.units.filter(function (u) { return u === q; }).length; return n ? unitName(q) + '×' + n : ''; }).filter(Boolean).join(' ') +
      '　Lv' + st.lv.spear + fieldLine(st.field, null) + '<br>獎勵 💰 ' + Math.round(st.gold * D().reward) + ' 金 ⭐ ' + Math.round(st.exp * D().reward) + ' 經驗＋隨機裝備 (iLv' + stageIlvl(st.scale) + ')' +
      (st.boss ? '<br><b class="q-unique">★ 敗走的名將 ' + st.boss + ' 盤據在此！</b>' + sigLine(st.boss) : '') +
      (st.heat < 1 ? '<br><small class="muted">最近剛討伐過，獎勵 ×' + st.heat.toFixed(1) + '（每過一個月回復一些）</small>' : '') + '</p>';
    if (!near) return h + '<p class="muted">要先移動到附近的城（' + c[5].map(function (j) { return W.node(j).name; }).join('、') + '）才能出兵</p></div>';
    return h + oddsBox(st, 'c' + k) + '<div class="go-btns"><button class="primary big" data-act="hunt" data-node="' + (W.CAMP0 + k) + '">⚔ 討伐</button></div></div>';
  }
  // ---- 探索點 ----
  // 每種探索點可能的結果：[種類, 權重, 參數]
  var SITE_OUT = {
    tomb:    [['item', 30, 'rare'], ['item', 10, 'unique'], ['gold', 15], ['ambush', 35], ['none', 10]],
    cave:    [['item', 30, 'magic'], ['item', 15, 'rare'], ['gold', 20], ['ambush', 25], ['none', 10]],
    hermit:  [['exp', 30], ['stat', 25], ['recruit', 30], ['item', 15, 'rare']],
    temple:  [['exp', 25], ['stat', 20], ['item', 30, 'magic'], ['item', 10, 'rare'], ['gold', 15]],
    ruins:   [['items', 35], ['item', 15, 'rare'], ['ambush', 35], ['none', 15]],
    spring:  [['stat', 40], ['exp', 30], ['item', 15, 'rare'], ['none', 15]],
    mine:    [['gold', 55], ['item', 15, 'magic'], ['ambush', 25], ['none', 5]],
    caravan: [['gold', 20], ['item', 35, 'rare'], ['recruit', 25], ['exp', 20]]
  };
  // 探索地圖主題的特色 (給玩家看)
  function siteFeature(theme) {
    return { tomb: '陰暗的墓道、好幾座迷宮，寶箱多但小心寶箱怪', cave: '岩洞地形，到處是埋藏的寶物和野獸', mine: '岩洞地形，很多金礦脈',
             ruins: '散落的廢墟，很多兵器架', temple: '有城牆的寺院，很多古碑和神壇', spring: '山多水多，很多靈泉和野獸',
             hermit: '深山裡有很多流浪武者和古碑', caravan: '開闊的商路，很多金礦、兵器架和流浪武者',
             bandit: '山寨有柵欄城牆，岩石多', steppe: '開闊的草原，狼群和馬賊多', yellow: '大片廢墟，神壇和古碑多',
             jungle: '茂密的叢林和沼澤，毒蛇猛虎多', water: '湖泊河流交錯，要找淺灘過河' }[theme] || '';
  }
  var OUT_NAME = { item: '寶物', items: '一堆裝備', gold: '金錢', exp: '經驗', stat: '主將能力', recruit: '投奔的武將', ambush: '伏兵', none: '一無所獲' };
  function sitePanel(k) {
    var w = world(), c = W.SITES[k], K = W.SITE_KINDS[c[4]], open = W.siteOpen(w, k), near = W.siteNear(w, k);
    var outs = SITE_OUT[c[4]], tot = outs.reduce(function (a, o) { return a + o[1]; }, 0);
    outs = outs.filter(function (o) { return o[0] !== 'ambush' && o[0] !== 'none'; }); tot = outs.reduce(function (a, o) { return a + o[1]; }, 0);
    var TH = S.EXPLORE_THEMES[c[4]] || {}, st = W.siteStage(w, k);
    var h = '<div class="wbox"><h3>' + K.ch + ' ' + c[1] + ' <small>' + K.name + ' ' + stars(W.siteTier(k)) + '</small></h3>' +
      '<p class="muted small">' + K.desc + '。附近的城：' + c[5].map(function (j) { return W.node(j).name; }).join('、') + '</p>' +
      '<p class="small">探索地圖：<b>' + (TH.name || K.name) + '</b>（' + siteFeature(c[4]) + '）<br>深處的首領 <b>' + esc(st.general.name) + '</b>　敵軍 ' + st.units.length + ' 隊　Lv' + st.lv.spear + '</p>' +
      '<p class="small">打倒首領：必得稀有裝備＋首領守著的寶物（' + outs.map(function (o) { return (o[0] === 'item' ? (S.QUALITIES[o[2]] || {}).name + OUT_NAME.item : OUT_NAME[o[0]]) + ' ' + Math.round(o[1] / tot * 100) + '%'; }).join('、') + '）' +
        (w.sites[k].visits ? '<br><small class="muted">已探索 ' + w.sites[k].visits + ' 次，可以一再回來</small>' : '') + '</p>';
    if (!near) return h + '<p class="muted">要先移動到附近的城（' + c[5].map(function (j) { return W.node(j).name; }).join('、') + '）才能去探索</p></div>';
    return h + '<div class="go-btns"><button class="primary big" data-act="explore" data-node="' + (W.SITE0 + k) + '">🔍 前往探索（一個月）</button></div></div>';
  }
  // 探索點打贏後，首領守著的寶物：依探索點的種類抽一項 (伏兵、一無所獲除外)；主將能力每個探索點最多加 3 次
  function siteTreasure(k) {
    var w = world(), c = W.SITES[k], ar = playerArmy().procs, tier = W.siteTier(k), own = W.owned(w);
    var outs = SITE_OUT[c[4]].filter(function (o) { return o[0] !== 'ambush' && o[0] !== 'none' && (o[0] !== 'stat' || (w.sites[k].visits || 0) <= 3); });
    var r = Math.random() * outs.reduce(function (a, o) { return a + o[1]; }, 0), o = outs[outs.length - 1];
    for (var q = 0; q < outs.length; q++) { r -= outs[q][1]; if (r < 0) { o = outs[q]; break; } }
    var ilvl = stageIlvl(Math.max(0, Math.min(9, Math.floor(own / 5) + tier - 1)));
    var lines = [], items = [];
    function item(qual) { items.push(S.makeItem({ ilvl: ilvl, quality: qual, mf: ar.mf })); }
    if (o[0] === 'item') item(o[2]);
    else if (o[0] === 'items') { var n = 2 + (Math.random() < 0.4 ? 1 : 0); for (var t = 0; t < n; t++) item(Math.random() < 0.25 ? 'rare' : 'magic'); }
    else if (o[0] === 'gold') { var gd = Math.round((80 + 40 * tier + 6 * own) * D().reward * (c[4] === 'mine' ? 1.6 : 1) * (1 + (ar.gf || 0) / 100)); profile.gold += gd; lines.push('💰 得到 ' + gd + ' 金'); }
    else if (o[0] === 'exp') { var xp = Math.round((120 + 60 * tier + 10 * own) * D().reward * (1 + (ar.xf || 0) / 100)); profile.exp += xp; lines.push('⭐ 得到 ' + xp + ' 經驗'); }
    else if (o[0] === 'stat') {
      var g = profile.general, keys = S.STAT_KEYS.filter(function (s) { return g[s] < C.STAT_MAX; });
      if (keys.length) { var sk = keys[(Math.random() * keys.length) | 0], up = Math.min(C.STAT_MAX - g[sk], 1 + (Math.random() < 0.35 ? 1 : 0)); g[sk] += up; lines.push('💪 主將' + S.STAT_NAMES[sk] + ' +' + up + (c[4] === 'spring' ? '（喝了靈泉）' : '（受高人指點）')); }
      else { var xp2 = 200 * tier; profile.exp += xp2; lines.push('⭐ 得到 ' + xp2 + ' 經驗'); }
    }
    else if (o[0] === 'recruit') {
      var sol = S.makeSoldier({ q: Math.random() < 0.35 ? 'rare' : 'magic', ilvl: ilvl, lv: Math.max(0, Math.round(own / 2)) });
      if (profile.soldiers.length < BARRACKS) { sol.active = activeCount() < C.MAX_UNITS; profile.soldiers.push(sol); lines.push('🤝 ' + S.soldierFullName(sol) + '（' + className(sol) + '）前來投奔' + (sol.active ? '，加入出戰' : '，在營舍待命')); }
      else { var gd2 = 100 * tier; profile.gold += gd2; lines.push('營舍已滿，' + S.soldierFullName(sol) + ' 只好離開，留下 ' + gd2 + ' 金'); }
    }
    else lines.push('什麼也沒找到…');
    if (items.length && Math.random() < (ar.df || 0) / 100) { item('magic'); lines.push('🍀 掉寶率：多找到一件'); }
    items.forEach(function (it) { profile.items.push(it); var info = S.itemInfo(it); lines.unshift('🎁 寶物【' + S.QUALITIES[info.q].name + '】<span class="q-' + info.q + '">' + esc(info.name) + '</span>（已放進背包）'); });
    return lines;
  }
  function factionsAndLog() {
    var w = world(), h = '';
    // 各路諸侯
    var count = {};
    w.owner.forEach(function (o) { count[o] = (count[o] || 0) + 1; });
    h += '<div class="wbox"><h3>群雄</h3><div class="facs">' + Object.keys(S.FACTIONS).filter(function (k) { return count[k]; }).sort(function (a, b) { return count[b] - count[a]; }).map(function (k) {
      return '<span><i class="fdot" style="background:' + S.FACTIONS[k].color + '"></i>' + (k === 'player' ? '<b>我軍</b>' : facName(k)) + ' ' + count[k] + '</span>';
    }).join('') + '</div></div>';
    h += '<div class="wbox wlog">' + w.log.slice(-8).reverse().map(function (l) {
      return '<p class="' + l.kind + '"><small>' + W.monthText(l.turn) + '</small> ' + esc(l.text) + '</p>';
    }).join('') + '</div>';
    return h;
  }

  // ======================= 戰力評估：電腦代打雙方模擬 16 場 =======================
  var oddsCache = {}, oddsJob = null, SIMS = 16;
  function armyKey() { return JSON.stringify([playerArmy(), C.MAX_UNITS, diffKey()]); }
  // 戰場說明 + 縮圖 (fieldgen.js 產生的隨機戰場)
  var FIELD_COL = { '.': '#7c8c44', 'W': '#d8c8a4', '#': '#8a8272', 'T': '#3e6a26', 'f': '#5a7434', 's': '#4a5634', '~': '#4282b0', '=': '#8ab8d0' };
  var fieldImgs = {};
  function fieldImg(f) {
    var key = f.map.join('') + f.leftSide;
    if (fieldImgs[key]) return fieldImgs[key];
    var c = document.createElement('canvas'), Z = 5; c.width = f.map[0].length * Z; c.height = f.map.length * Z;
    var g = c.getContext('2d');
    f.map.forEach(function (row, y) { for (var x = 0; x < row.length; x++) { g.fillStyle = FIELD_COL[row[x]] || '#7c8c44'; g.fillRect(x * Z, y * Z, Z, Z); } });
    f.gates.forEach(function (p) { g.fillStyle = '#7a4a26'; g.fillRect(p[0] * Z, p[1] * Z, Z, Z); });
    f.towers.forEach(function (p) { g.fillStyle = '#6a3a2a'; g.fillRect(p[0] * Z, p[1] * Z, Z, Z); });
    // 我軍 (藍) / 敵軍 (紅) 的布陣位置
    [0, 1].forEach(function (side) {
      var left = side === f.leftSide, x0 = left ? 1 : f.map[0].length - 7, y0 = 7 + f.shift[side];
      g.fillStyle = side === 0 ? 'rgba(88,168,248,0.75)' : 'rgba(248,90,60,0.75)';
      g.fillRect(x0 * Z, y0 * Z, 6 * Z, 8 * Z);
    });
    return (fieldImgs[key] = c.toDataURL());
  }
  function fieldLine(f, siege) {
    if (!f) return siege ? '<br>🏯 箭塔 ×' + siege.towers : '';
    var gates = f.gates.length, parts = [];
    if (f.castle === 'pass') parts.push('關門 ' + gates + ' 道');
    else if (f.castle) parts.push('城門 ' + gates + ' 道');
    if (f.towers.length) parts.push('箭塔 ×' + f.towers.length);
    return '<br>🗺 戰場：' + (f.from ? '從' + f.from + '（' + f.dir + '方）出兵' : '從' + f.dir + '方進攻') +
      (parts.length ? '・' + parts.join('・') : '') +
      '<span class="field-prev"><img src="' + fieldImg(f) + '" alt="戰場縮圖" title="藍 = 我軍、紅 = 敵軍；棕色是城門與箭塔">' +
      '<small class="muted">' + (f.desc || []).concat(f.castle ? ['要先打破城門（或拆掉城牆上的箭塔）才進得了城'] : []).join('<br>') + '</small></span>';
  }
  function oddsBox(st, id) {
    var key = id + '|' + world().turn + '|' + world().at + '|' + armyKey(), hit = oddsCache[key];   // 戰場依出兵的城而不同
    setTimeout(function () { runOdds(st, key); }, 0);
    return '<div class="odds" id="odds">' + (hit != null ? oddsHtml(hit) : '⚖ 戰力評估：推演中…') + '</div>';
  }
  function oddsHtml(p) {
    var pc = Math.round(p * 100), cls = p >= 0.75 ? 'g' : p >= 0.45 ? 'y' : p >= 0.25 ? 'o' : 'r';
    var word = p >= 0.75 ? '穩操勝券' : p >= 0.45 ? '勢均力敵' : p >= 0.25 ? '一場苦戰' : '建議先練功、換裝備';
    return '<span class="odds-' + cls + '">⚖ 戰力評估：勝率約 ' + pc + '%・' + word + '</span><br><small class="muted">由電腦代打雙方推演 ' + SIMS + ' 場；親自指揮、善用計策通常會更好</small>';
  }
  function runOdds(st, key) {
    if (oddsCache[key] != null) return;
    if (oddsJob) oddsJob.cancel = true;
    var job = oddsJob = { cancel: false }, wins = 0, done = 0;
    var mine = playerArmy(), lv = [playerLevels(), S.stageLevels(st, diffKey())], ilvl = stageIlvl(st.scale);
    (function chunk() {
      if (job.cancel) return;
      for (var k = 0; k < 4 && done < SIMS; k++, done++) {
        var b = new S.Battle([mine, enemyArmy(st)], { levels: lv, control: [false, false], autoTactics: [true, false], eliteChance: D().elite, ilvl: ilvl, siege: st.siege, field: st.field });
        var guard = 0; while (b.state === 'fighting' && guard++ < 60000) b.step(S.SIM_DT);
        if (b.winner === 0) wins++;
      }
      if (done < SIMS) { setTimeout(chunk, 0); return; }
      oddsCache[key] = wins / SIMS; oddsJob = null;
      var el = document.getElementById('odds'); if (el) el.innerHTML = oddsHtml(wins / SIMS);
    })();
  }
  function refreshSide() { var el = document.getElementById('wside'); if (el) el.innerHTML = sidePanel(); }

  function startMap() {
    var cv = document.getElementById('wmap'); if (!cv) return;
    mapUI.name = profile.general.name;
    // 拖曳捲動 (放大時)；拖過就不算點擊
    var sc = document.getElementById('wscroll'), drag = null, dragged = false;
    if (sc) {
      sc.onmousedown = function (e) { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, l: sc.scrollLeft, t: sc.scrollTop }; dragged = false; };
      window.onmousemove = function (e) {
        if (!drag) return;
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) dragged = true;
        if (dragged) { sc.scrollLeft = drag.l - dx; sc.scrollTop = drag.t - dy; sc.classList.add('dragging'); }
      };
      window.onmouseup = function () { drag = null; if (sc) sc.classList.remove('dragging'); };
    }
    centerMap();
    cv.onclick = function (e) {
      if (dragged) { dragged = false; return; }
      var r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W.W / r.width, y = (e.clientY - r.top) * W.H / r.height;
      var i = W.at(world(), x, y); if (i < 0 || mapUI.march) return;
      mapUI.sel = i; sfx('click'); refreshSide();
    };
    cancelAnimationFrame(mapRAF);
    (function frame() {
      var c = document.getElementById('wmap');
      if (!c || view !== 'camp' || campTab !== 'go') return;
      W.draw(c, world(), mapUI);
      mapRAF = requestAnimationFrame(frame);
    })();
  }
  function stopMap() { cancelAnimationFrame(mapRAF); }
  // 把我軍所在的城捲到畫面中間
  function centerMap() {
    var sc = document.getElementById('wscroll'), cv = document.getElementById('wmap'); if (!sc || !cv || !profile) return;
    var n = W.node(world().at);
    requestAnimationFrame(function () {
      sc.scrollLeft = n.x / W.W * cv.offsetWidth - sc.clientWidth / 2;
      sc.scrollTop = n.y / W.H * cv.offsetHeight - sc.clientHeight / 2;
    });
  }

  // 過一個月 (行軍、休整、每場戰鬥之後)
  function passMonth() {
    var w = world(), r = W.tick(w), notes = [];
    profile.gold = Math.max(0, profile.gold + r.gold); notes.push('稅收 💰 +' + (r.gold + r.upkeep) + (r.upkeep ? '，城防維持 −' + r.upkeep : ''));
    if (r.held != null) notes.push('🏯 ' + W.node(r.held).name + '靠城防守住了！');
    if (r.lost != null) {
      notes.push('⚠ ' + W.node(r.lost).name + '失守了');
      if (w.at === r.lost) {             // 所在的城丟了：退到相鄰的我軍城
        var back = W.ADJ[r.lost].filter(function (j) { return w.owner[j] === 'player'; })[0];
        if (back != null) { w.at = w.from = back; notes.push('我軍退守' + W.node(back).name); }
      }
    }
    updateCap();
    return notes;
  }

  function worldAct(act, i) {
    var w = world();
    if (act === 'march' || act === 'rest') {
      if (act === 'march' && (W.ADJ[w.at].indexOf(i) < 0 || w.owner[i] !== 'player')) return;
      var go = function () {
        mapUI.march = null;
        if (act === 'march') { w.at = w.from = i; mapUI.sel = -1; }
        var notes = passMonth();
        campMsg = (act === 'march' ? '行軍到' + W.node(i).name : '休整了一個月') + '。' + notes.join('，');
        save(); renderCamp();
      };
      if (act === 'march') { mapUI.march = { a: w.at, b: i, t0: performance.now(), dur: 650 }; sfx('click'); setTimeout(go, 680); } else go();
      return;
    }
    if (act === 'attack' || act === 'inner') {
      if (W.ADJ[w.at].indexOf(i) < 0 || w.owner[i] === 'player') return;
      // 攻城分兩段：先在大地圖上打掉外圍甕城 (探索模式)，破了之後才進攻內城 (攻城戰)
      if (breached(w, i)) fight(innerStage(w, i), false);
      else fight(outerStage(W.stage(w, i)), true);
      return;
    }
    if (act === 'explore') {
      var sk2 = i - W.SITE0;
      if (sk2 < 0 || !W.siteOpen(w, sk2) || !W.siteNear(w, sk2)) return;
      fight(W.siteStage(w, sk2), true);   // 探索點：有特色的探索地圖，打倒守在深處的首領就能拿到寶物
      return;
    }
    if (act === 'hunt') {
      var k = i - W.CAMP0;
      if (k < 0 || !W.campOpen(w, k) || !W.campNear(w, k)) return;
      fight(W.campStage(w, k), true);   // 討伐點：有特色的探索地圖
      return;
    }
    if (act === 'defend' && w.threat && w.threat.node === i && w.at === i) {
      fight(W.stage(w, i, w.threat.f, true), false);
    }
  }

  // ======================= 出征與結算 =======================
  var exploring = false;          // 這場是探索模式
  var cur = null;                 // 這一場的敵軍 (S.World.stage)

  // ---- 攻城兩段式 ----
  // 外圍甕城：探索模式，守的是甕城守將 (比城主弱一些)；打倒他就攻破外圍，兩個月內可以直接進攻內城
  var OUTER_KEEP = 2;
  function breached(w, i) { return !!(w.breach && w.breach.node === i && w.breach.until > w.turn); }
  function outerStage(st) {
    var g = st.general, rng = W.seeded(st.node * 131 + world().turn * 7 + 3), sur = '張王李趙陳劉楊黃周吳徐孫胡朱高林何郭馬羅';
    var name = sur[(rng() * sur.length) | 0] + ['忠', '勇', '威', '武', '烈', '剛', '猛', '毅'][(rng() * 8) | 0];
    var o = Object.assign({}, st, {
      title: W.node(st.node).name + '外圍戰', outer: true, drops: null, boss: null, field: null, siege: null,
      geo: st.field && st.field.geo, from: st.field && st.field.from, dir: st.field && st.field.dir,
      general: Object.assign({}, g, { name: name }),   // 甕城守將和城主一樣強
      gold: Math.round(st.gold * 0.5), exp: Math.round(st.exp * 0.5)
    });
    return o;
  }
  // 外圍甕城的探索地圖：守將身邊的部隊也是武將 (和內城同一批人)
  function outerMap(st) {
    var ex = S.makeExplore(st.scale, null, diffKey(), st.geo, { theme: st.theme || 'fortress' });
    if (st.node == null) return ex;
    var offs = (W.officers(st, S.stageLevels(st, diffKey()), stageIlvl(st.scale)) || []).map(W.officerPreset), k = 0;
    ex.spawns.forEach(function (sp) {
      if (sp.camp !== 0 || sp.type === 'general' || k >= offs.length) return;
      sp.preset = offs[k++]; sp.type = sp.preset.type;
      if (sp.preset.elite) sp.elite = sp.preset.elite;
    });
    return ex;
  }
  // 內城：外圍已破，城牆上的箭塔少一座
  function innerStage(w, i) {
    var st = W.stage(w, i);
    if (st.field && st.field.towers.length) st.field = Object.assign({}, st.field, { towers: st.field.towers.slice(1) });
    if (st.siege && st.siege.towers > 0) st.siege = Object.assign({}, st.siege, { towers: st.siege.towers - 1 });
    st.title = W.node(i).name + '內城攻城戰';
    return st;
  }

  function fight(st, explore) {
    cur = st; exploring = !!explore;
    stageIdx = st.scale; S.STAGES[stageIdx] = st;      // 戰鬥引擎與探索地圖用關卡序號決定規模
    S.game.setup([playerArmy(), enemyArmy(st)], [playerLevels(), S.stageLevels(st, diffKey())],
                 explore ? outerMap(st) : null, battleOpts(stageIdx));
    S.game.setCaption(explore ? null : { title: st.title, sub: 'vs ' + st.general.name });
    startBattle();
  }

  function startBattle() {
    show('battle');
    S.game.start();
    fieldEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // 被收服的流浪武者加入營舍 (營舍滿了就只能讓他離開)；回傳說明 [{ sol, joined }]
  function takeRecruits() {
    return S.game.getRecruited().map(function (sol) {
      if (profile.soldiers.length >= BARRACKS) return { sol: sol, joined: false };
      sol.active = activeCount() < C.MAX_UNITS;
      profile.soldiers.push(sol);
      return { sol: sol, joined: true };
    });
  }
  function recruitText(list) {
    return list.map(function (r) {
      return '<span class="sname q-' + r.sol.q + '">' + esc(S.soldierFullName(r.sol)) + S.t('</span>（') + className(r.sol) + ' Lv' + r.sol.lv + S.t('）') +
        (r.joined ? (r.sol.active ? S.t('加入並出戰') : S.t('加入營舍')) : S.t('<span class="muted">營舍已滿，只好讓他離開</span>'));
    }).join(S.t('、'));
  }
  // 打敗的守將有機會投降，成為你麾下的一隊 (依他的能力決定兵種)
  function surrender(o, lv) {
    if (profile.soldiers.length >= BARRACKS || S.random() > 0.4) return null;
    var war = o[2], intl = o[3], lead = o[4];
    var cls = intl >= 75 && intl > war ? 'strategist' : war >= 88 ? (lead >= 80 ? 'heavycav' : 'halberd') : lead >= 78 ? 'shield' : war >= 80 ? 'cavalry' : S.random() < 0.5 ? 'crossbow' : 'spear';
    if (!S.CLASSES[cls]) cls = 'spear';
    var sol = S.makeSoldier({ famous: [o[0], cls], ilvl: stageIlvl(stageIdx) + 2, lv: Math.max(1, lv) });   // 投降的守將成為名將 (前綴、後綴隨機)
    var w = world(); w.joined = w.joined || {}; w.joined[o[0]] = true;   // 投降的名將不會再流落野外
    sol.active = activeCount() < C.MAX_UNITS;
    profile.soldiers.push(sol);
    return sol;
  }

  S.game.onRetreat = function () {
    S.game.stop();
    if (exploring) {              // 探索模式撤退：撿到的裝備可以帶回來
      var found = S.game.getLoot();
      found.forEach(gainItem);
      var joined = takeRecruits().filter(function (r) { return r.joined; });
      campMsg = S.t('已撤退') + (found.length ? S.t('，帶回 ') + found.length + S.t(' 件裝備') : S.t('，這次沒有撿到裝備')) +
        (joined.length ? S.t('；') + joined.map(function (r) { return S.soldierFullName(r.sol); }).join(S.t('、')) + S.t(' 加入了營舍') : '');
      save();
    } else {
      campMsg = S.t('已撤退，這場戰鬥沒有獎勵');
    }
    renderCamp();
  };

  S.game.onSettings = function () {
    if (!profile) return;
    profile.settings = S.game.getSettings();
    save();
  };

  S.game.onOver = function (winner) {
    if (!profile || view !== 'battle' || !cur) return;
    S.game.stop();                // 收起暫停 / 撤退與計策列，戰場停在結束畫面
    var st = cur, w = world(), camp = st.camp != null, site = st.site != null, node = camp ? { name: W.CAMPS[st.camp][1] } : site ? { name: W.SITES[st.site][1] } : W.node(st.node), defend = /保衛戰$/.test(st.title);
    var win = winner === 0;
    var gold = 0, exp, note;
    var mult = (exploring ? S.EXPLORE.REWARD_MULT : 1) * D().reward;
    var expBonus = S.game.getExpBonus() + (playerArmy().procs.xf || 0) / 100;   // 經驗壇、經驗獲得
    var cap = null, joinedOfficer = null, lines = [], capBefore = C.MAX_UNITS;
    if (win) {
      gold = Math.round(st.gold * mult * (1 + playerArmy().procs.gf / 100));   // 聚財
      exp = Math.round(st.exp * mult * (1 + expBonus));
      note = (exploring ? S.t('探索 ×') + S.EXPLORE.REWARD_MULT : '') + (D().reward > 1 ? ' ' + D().name + ' ×' + D().reward : '') + (expBonus ? '・經驗 +' + Math.round(expBonus * 100) + '%' : '') + (playerArmy().procs.gf ? '・金錢 +' + playerArmy().procs.gf + '%' : '');
      profile.stats.wins++;
      if (st.outer) {
        w.breach = { node: st.node, until: w.turn + OUTER_KEEP };
        lines.push('🏯 攻破了' + node.name + '的外圍甕城！內城的箭塔少了一座');
        lines.push('可以乘勝進攻內城；或先回去整頓，' + OUTER_KEEP + ' 個月內都能直接攻打內城');
      }
      else if (site) { W.siteVisited(w, st.site); W.say(w, '探索了' + node.name + '！', 'good'); lines.push('打倒了盤據在' + node.name + '深處的首領，找到他守著的寶物！'); lines = lines.concat(siteTreasure(st.site)); }
      else if (camp) { W.campCleared(w, st.camp); lines.push('討伐了' + node.name + '！賊眾四散，幾個月後才會再聚集'); }
      else if (defend) { w.threat = null; W.say(w, '擊退了' + facName(st.faction) + '軍，守住' + node.name + '！', 'good'); lines.push('守住了' + node.name + '！'); }
      else {
        var o = W.defender(w, st.node);
        cap = W.capture(w, st.node);
        if (w.threat && w.threat.node === st.node) w.threat = null;
        joinedOfficer = surrender(o, st.lv.spear);
        lines.push('攻下' + node.name + '！');
        if (cap.fell) lines.push('🏴 ' + cap.fell + '勢力滅亡了！');
      }
    } else {
      exp = Math.round(st.exp * C.LOSS_EXP_RATE * D().reward * (1 + expBonus));
      note = (winner < 0 ? S.t('平手') : S.t('戰敗')) + S.t('，仍獲得部分經驗');
      profile.stats.losses++;
      if (defend && w.threat) { var t = w.threat; w.threat = null; w.owner[t.node] = t.f; W.say(w, node.name + '被' + facName(t.f) + '軍攻陷了…', 'bad'); lines.push(node.name + '失守了…');
        var back = W.ADJ[t.node].filter(function (j) { return w.owner[j] === 'player'; })[0]; if (back != null) { w.at = w.from = back; lines.push('我軍退守' + W.node(back).name); } }
      else lines.push(site ? '在' + node.name + '被擊退了，只帶回途中撿到的東西' : camp ? '討伐失敗，退回' + W.node(w.at).name + '重整' : st.outer ? '外圍甕城久攻不下，退回' + W.node(w.at).name + '重整' : '攻勢受挫，退回' + W.node(w.at).name + '重整');
    }
    if (exploring) {               // 探索地圖上挖到的金子、古碑的經驗 (輸了也帶得走)
      var found = S.game.getFound(), fg = Math.round(found.gold * (1 + (playerArmy().procs.gf || 0) / 100)), fx = Math.round(found.exp * (1 + expBonus));
      if (fg || fx) { gold += fg; exp += fx; lines.push('⛏ 探索途中得到' + (fg ? ' 💰 ' + fg + ' 金' : '') + (fx ? ' ⭐ ' + fx + ' 經驗' : '')); }
    }
    profile.gold += gold;
    profile.exp += exp;
    var outerWin = win && st.outer;
    var monthNotes = outerWin ? ['外圍戰不消耗月份'] : passMonth();   // 攻破外圍後同一個月就能進攻內城
    if (C.MAX_UNITS > capBefore) lines.push('🎖 領地擴大，可出戰部隊上限提升到 ' + C.MAX_UNITS + ' 隊！');
    var loot = exploring ? S.game.getLoot().slice() : win ? [S.rollLoot(stageIlvl(stageIdx), playerArmy().procs.mf)].concat(S.game.getLoot()) : [];
    if (win && Math.random() < (playerArmy().procs.df || 0) / 100) loot.push(S.rollLoot(stageIlvl(stageIdx), playerArmy().procs.mf));   // 掉寶率：多掉一件
    if (win && !defend) (st.drops || []).forEach(function (dr) { loot.push(S.makeItem(Object.assign({ ilvl: stageIlvl(stageIdx) }, dr))); });
    // 繳獲：敵方武將身上的裝備，每件 12% 機率，一場最多 2 件
    if (win && st.node != null && !st.outer) {
      var taken = [];
      (W.officers(st, S.stageLevels(st, diffKey()), stageIlvl(stageIdx)) || []).forEach(function (o) {
        S.SOLDIER_EQUIP_KEYS.forEach(function (k) { if (o.equip[k] && taken.length < 2 && S.random() < 0.12) taken.push(o.equip[k]); });
      });
      if (taken.length) { loot = loot.concat(taken); lines.push('🎒 繳獲敵將的裝備 ' + taken.length + ' 件'); }
    }
    // 名將的招牌裝備 (第一次打倒必掉，之後 40%)
    var sigs = win ? W.defeated(w, st.boss || st.general.name, hasSpec) : [];
    sigs.forEach(function (dr) { loot.push(S.makeItem(Object.assign({ ilvl: stageIlvl(stageIdx) }, dr))); });
    if (sigs.length) lines.push('⭐ 打倒' + st.general.name + '，得到他的招牌裝備！');
    // 保底：連續 7 場勝利都沒拿到套裝 / 暗金，下一場的戰利品必定是
    if (win) {
      var lucky = loot.some(function (it) { return it.q === 'set' || it.q === 'unique'; });
      profile.pity = lucky ? 0 : (profile.pity || 0) + 1;
      if (!lucky && profile.pity >= 7) {
        loot.push(S.makeItem({ ilvl: stageIlvl(stageIdx), quality: S.random() < 0.5 ? 'set' : 'unique' }));
        profile.pity = 0; lines.push('🍀 鍥而不捨：連戰多場終於撿到寶物！');
      }
    }
    var lootNotes = loot.map(gainItem);
    var newcomers = takeRecruits();   // 探索中收服的流浪武者
    sfx(win ? 'win' : 'lose');
    var bestQ = -1;
    loot.forEach(function (it) { bestQ = Math.max(bestQ, S.QUALITY_KEYS.indexOf(S.itemInfo(it).q)); });
    if (bestQ >= 0) sfx('loot_' + S.QUALITY_KEYS[bestQ], 1300);
    var unified = cap && cap.unified;
    if (unified) { profile.unified = profile.unified || {}; profile.unified[diffKey()] = true; }
    restock();
    save();

    var nextDiff = S.DIFFICULTY_KEYS[S.DIFFICULTY_KEYS.indexOf(diffKey()) + 1];
    show('result');
    resultEl.innerHTML =
      '<h2 class="' + (win ? 'win' : 'lose') + '">' + (unified ? '🏆 天下統一！' : win ? S.t('勝利！') : winner < 0 ? S.t('平手') : S.t('敗北…')) + '</h2>' +
      '<p>' + st.title + S.t('　vs ') + st.general.name + (st.faction ? '（' + facName(st.faction) + '）' : '') + '</p>' +
      '<p class="reward">' + (gold ? '💰 +' + gold + S.t(' 金　') : '') + '⭐ +' + exp + S.t(' 經驗') + (note ? ' <small>（' + note + '）</small>' : '') + '</p>' +
      '<p>' + lines.join('<br>') + '</p>' +
      (joinedOfficer ? '<p class="newcomer">🤝 ' + st.general.name + ' 投降了，成為你麾下的 <span class="sname q-rare">' + esc(S.soldierFullName(joinedOfficer)) + '</span>（' + className(joinedOfficer) + '）' + (joinedOfficer.active ? '，加入出戰' : '，在營舍待命') + '</p>' : '') +
      (loot.length ? S.t('<div class="loot"><b>🎁 戰利品</b>') + loot.map(function (item, i) {
        return itemLine(item, '', lootNotes[i] ? ' <small>' + lootNotes[i] + '</small>' : '');
      }).join('') + '</div>' : '') +
      (newcomers.length ? '<p class="newcomer">🤝 ' + recruitText(newcomers) + '</p>' : '') +
      '<p class="muted small">' + W.monthText(w.turn) + '：' + monthNotes.join('，') + '</p>' +
      (unified ? '<p class="unlock">你以 ' + esc(profile.general.name) + ' 之名平定了天下！' + (nextDiff ? '🔓 解鎖' + S.DIFFICULTIES[nextDiff].name + '難度：敵軍更強、掉落更好的裝備，可以帶著現在的軍隊重新征戰。' : '地獄難度也統一了，天下無敵！') + '</p>' : '') +
      (win ? '' : S.t('<p class="hint">回營地招募士兵、升級士兵與技能、換裝備後再挑戰吧</p>')) +
      '<div class="cr-row">' + (outerWin ? '<button id="btn-inner" class="primary">⚔ 乘勝進攻內城</button>' : '') +
      '<button id="btn-camp" class="' + (outerWin ? '' : 'primary') + '">回到天下地圖</button>' +
      (unified && nextDiff ? '<button id="btn-next">以' + S.DIFFICULTIES[nextDiff].name + '難度重新征戰</button>' : '') + '</div>';
    document.getElementById('btn-camp').addEventListener('click', function () {
      S.game.stop(); campTab = 'go'; mapUI.sel = -1; campMsg = ''; renderCamp();
    });
    var ib = document.getElementById('btn-inner');
    if (ib) ib.addEventListener('click', function () { S.game.stop(); fight(innerStage(world(), st.node), false); });
    var nb = document.getElementById('btn-next');
    if (nb) nb.addEventListener('click', function () {
      profile.difficulty = nextDiff; profile.world = S.World.create(nextDiff, worldOpts()); updateCap(); restock(); save();
      S.game.stop(); campTab = 'go'; mapUI.sel = -1; campMsg = '新的天下，' + D().name + '難度。這次在' + W.node(world().at).name + '起兵！'; renderCamp();
    });
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ======================= 軍師 (advisor.js) 用的掛鉤 =======================
  S.advisorHooks = {
    profile: function () { return view === 'camp' ? profile : null; },
    army: playerArmy,
    maxUnits: function () { return C.MAX_UNITS; },
    barracks: function () { return BARRACKS; },
    // 可以推演的目標：敵軍來犯 / 地圖上選的討伐點 / 相鄰的敵城 (內城攻城戰)
    targets: function (camps) {
      if (!profile || !profile.world) return [];
      var w = world(), out = [], sel = mapUI.sel;
      if (w.threat) out.push({ city: W.node(w.threat.node).name, name: W.node(w.threat.node).name + '守城戰', st: W.stage(w, w.threat.node, w.threat.f, true), defend: true, ready: true, node: w.threat.node });
      if (sel >= W.CAMP0 && sel < W.SITE0) {
        var k = sel - W.CAMP0;
        if (W.campOpen(w, k)) out.push({ city: W.CAMPS[k][1], name: W.CAMPS[k][1], st: W.campStage(w, k), selected: true, ready: W.campNear(w, k), camp: true, node: sel });
      }
      neighborIntel().forEach(function (r) { out.push({ city: W.node(r.i).name, name: W.node(r.i).name, st: r.st, ready: r.ready, selected: r.i === sel, node: r.i }); });
      if (camps) W.CAMPS.forEach(function (c, j) {   // 附近可以討伐的野外據點
        if (W.CAMP0 + j !== sel && W.campOpen(w, j) && W.campNear(w, j)) out.push({ city: c[1], name: c[1], st: W.campStage(w, j), ready: true, camp: true, node: W.CAMP0 + j });
      });
      return out;
    },
    // 一群士兵 (都當作出戰) → 戰鬥用的我軍
    armyOf: function (sols) {
      return S.playerArmy(Object.assign({}, profile, { soldiers: sols.map(function (s) { return Object.assign({}, s, { active: true }); }) }));
    },
    // 電腦代打一場 (和戰力評估同樣的設定)；回傳 { win, hp: 我軍剩餘兵力比例 }
    battle: function (army, st, stance, seed) {
      var b = new S.Battle([army, enemyArmy(st)], { levels: [playerLevels(), S.stageLevels(st, diffKey())], control: [false, false], autoTactics: [true, false],
        eliteChance: D().elite, ilvl: stageIlvl(st.scale), siege: st.siege, field: st.field, seed: seed });
      if (stance) b.setStance(0, stance);
      var guard = 0; while (b.state === 'fighting' && guard++ < 60000) b.step(S.SIM_DT);
      var hp = [0, 0], max = [0, 0];
      b.units.forEach(function (u) { if (!u.structure && u.side >= 0 && u.side < 2) { max[u.side] += u.maxHp; if (!u.dead) hp[u.side] += Math.max(0, u.hp); } });
      return { win: b.winner === 0, hp: max[0] ? hp[0] / max[0] : 0, foe: max[1] ? hp[1] / max[1] : 1, time: b.time };
    },
    hire: function (i, replaceId) {
      var rec = profile.recruits[i], price = rec && S.soldierPrice(rec);
      if (!rec || profile.gold < price || profile.soldiers.length >= BARRACKS) return '錢不夠或營舍已滿';
      var out = replaceId && findSoldier(replaceId);
      if (out && out.active && activeCount() >= C.MAX_UNITS) out.active = false;
      profile.gold -= price;
      profile.recruits.splice(i, 1);
      rec.active = activeCount() < C.MAX_UNITS;
      profile.soldiers.push(rec);
      campMsg = '招募了' + className(rec) + ' ' + S.soldierFullName(rec) + (rec.active ? '（出戰）' : '（營舍待命）') + (out && !out.active ? '，' + S.soldierFullName(out) + ' 回營舍休息' : '');
      sfx(rec.q === 'unique' ? 'loot_unique' : 'coin');
      save(); renderCamp();
      return campMsg;
    },
    setLineup: function (ids) {
      var on = {}; ids.slice(0, C.MAX_UNITS).forEach(function (id) { on[id] = true; });
      if (!profile.soldiers.some(function (s) { return on[s.id]; })) return;
      profile.soldiers.forEach(function (s) { s.active = !!on[s.id]; });
      campMsg = '軍師調整了出戰陣容'; save(); renderCamp();
    },
    addSkill: function (id, idx) {   // 只改資料；全部加完再呼叫 commit
      var sol = findSoldier(id), sk = sol && sol.skills[idx];
      if (!sk || !sol.sp || sk.lv >= S.SKILL_MAX) return false;
      sol.sp--; sk.lv++;
      return true;
    },
    commit: function (msg) { campMsg = msg || ''; save(); if (view === 'camp') renderCamp(); },
    select: function (node) { if (node == null) return; campTab = 'go'; mapUI.sel = node; renderCamp(); }   // 在地圖上選取
  };

  // ======================= 啟動 =======================
  S.store.onChange = loadProfile;
  S.store.ready.then(loadProfile);
})(window.Sango);
