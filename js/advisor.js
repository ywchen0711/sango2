/*
 * 軍師：營地裡可以問問題的智慧助理 (右下角的「🧠 軍師」)
 *
 *   1. 推演引擎 (不需要任何 AI，所有裝置都能用)：
 *      用真正的戰鬥引擎在背景代打雙方，比較八種陣型、建議的出戰陣容、酒館的候選人換上去之後的勝率，
 *      再加上能力、相剋、職業特性、個人特性、技能的搭配評價。數字都是算出來的，不是猜的。
 *   2. AI 軍師 (選用)：在瀏覽器裡用 WebGPU 跑小型語言模型 (WebLLM + Qwen2.5)，
 *      讀推演引擎算好的戰情，用軍師的口吻回答，也能自由聊天。
 *      模型檔第一次從 Hugging Face 下載後存在瀏覽器快取，之後離線也能用；不需要 API key，也不會把存檔傳到任何伺服器。
 *      不支援 WebGPU 的裝置 (多數手機) 只用推演引擎回答。
 *
 * 需要 campaign.js 提供的 S.advisorHooks (存檔、目標城池、代打一場、招募、換陣容、加技能點)。
 */
(function (S) {
  'use strict';

  var L = function (zh, en) { return S.lang === 'en' ? en : zh; };
  var A = S.Advisor = {};
  function H() { return S.advisorHooks; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function name(sol) { return S.soldierFullName(sol); }
  function clsName(sol) { return S.CLASSES[sol.cls].name; }

  // ======================= 戰力估計 =======================
  // 只用來排序與快速比較；真正的結論交給推演
  function isMagic(p) { return p.int > p.atk * 1.2; }
  A.power = function (p) {
    var T = S.UNIT_TYPES[p.type], pr = p.procs || {};
    var a = p.atk, m = p.int;
    var off = (a * a + m * m) / Math.max(1, a + m);            // 物理 / 魔法依機率加權
    off *= 1 + (pr.crit || 0) / 100 + (pr.leech || 0) / 200 + (pr.burn || 0) / 300 + (pr.crush || 0) / 100 + (pr.wound || 0) / 300;
    off /= T.attackTime * (p.attackMul || 1);
    if (p.ranged) off *= 1.15 + 0.04 * Math.max(0, p.range - 4);  // 站在後面放箭比較不會被打
    var lv = 0; Object.keys(p.skillLv || {}).forEach(function (k) { lv += p.skillLv[k] - 1; });
    off *= 1 + lv * 0.012;
    var tough = p.hp * (1 + (p.def * 1.4 + p.spr * 0.6) / 40) * (1 + (pr.dr || 0) / 100);
    return Math.round(Math.sqrt(off * tough) * 3);
  };
  A.solPower = function (sol) { return A.power(S.soldierStats(sol)); };

  // ---- 對上某座城的敵軍：相剋 ----
  function enemyKinds(st) { return (st && st.units || []).slice(); }
  A.matchup = function (p, kinds) {
    if (!kinds.length || isMagic(p)) return 1;               // 魔法無視相剋
    var att = 0, def = 0;
    kinds.forEach(function (k) { att += S.matchup(p.type, k); def += S.matchup(k, p.type); });
    return Math.sqrt((att / kinds.length) / (def / kinds.length));
  };

  // ======================= 搭配評價 (職業 × 個人特性 × 技能) =======================
  var FRONT = { spear: 1, shield: 1, halberd: 1, heavycav: 1 };
  var STILL = { archer: 1, crossbow: 1, strategist: 1 };
  function perkFit(k, sol, p) {
    var mag = isMagic(p), phys = !mag, front = FRONT[sol.cls];
    switch (k) {
      case 'brave': case 'quick': case 'keen': return phys ? 2 : 0;
      case 'clever': return mag ? 2 : 0;
      case 'sturdy': case 'steady': case 'undying': case 'selfheal': return front ? 2 : 1;
      case 'vanguard': return sol.cls === 'cavalry' || sol.cls === 'heavycav' || sol.cls === 'halberd' ? 2 : 1;
      case 'inspire': case 'escort': return 2;
      case 'bloodlust': case 'headhunter': return phys || mag ? 2 : 1;
      case 'holdfast': return STILL[sol.cls] ? 2 : 1;
      case 'veteran': return sol.cls === 'strategist' ? 2 : 1;
      case 'marksman': case 'horseman': return 2;
      default: return 1;                                       // 背水、避矢、冷靜、機敏：看對手
    }
  }
  var GOOD_SKILLS = {
    spear: ['vigor', 'ironwall', 'pierce', 'triple', 'charge'],
    shield: ['guardian', 'heal', 'ironwall', 'vigor', 'shieldBash'],
    halberd: ['triple', 'execute', 'sweep', 'swift', 'double'],
    archer: ['sharpshoot', 'arrowRain', 'chainBolt', 'double', 'pierce'],
    crossbow: ['sharpshoot', 'execute', 'arrowRain', 'pierce', 'curse'],
    strategist: ['meteor', 'chainBolt', 'blizzard', 'heal', 'focus', 'thunder', 'quake'],
    cavalry: ['charge', 'execute', 'knockStrike', 'swift', 'double'],
    heavycav: ['charge', 'ironwall', 'vigor', 'knockStrike', 'quake'],
    horsearcher: ['sharpshoot', 'arrowRain', 'triple', 'double', 'swift']
  };
  function skillFit(id, sol) {
    var g = GOOD_SKILLS[sol.cls] || [], i = g.indexOf(id);
    return i < 0 ? 0 : i < 2 ? 2 : 1;
  }
  // 回傳 { grade: 'S'|'A'|'B'|'C', score, good: [...], bad: [...] }
  A.build = function (sol) {
    var p = S.soldierStats(sol), good = [], bad = [], sc = 0;
    (sol.perks || []).forEach(function (k) {
      var f = perkFit(k, sol, p), nm = S.PERKS[k].name;
      sc += f * 1.5;
      if (f === 2) good.push(L('特性「' + nm + '」很適合' + clsName(sol), 'trait ' + nm + ' suits a ' + clsName(sol)));
      if (f === 0) bad.push(L('特性「' + nm + '」對' + clsName(sol) + '幾乎沒用', 'trait ' + nm + ' is nearly useless on a ' + clsName(sol)));
    });
    (sol.skills || []).forEach(function (s) {
      var f = skillFit(s.id, sol);
      sc += f;
      if (f === 2) good.push(L('有核心技能「' + S.skillName(s.id) + '」', 'core skill ' + S.skillName(s.id)));
    });
    if (sol.cls === 'archer' || sol.cls === 'crossbow' || sol.cls === 'horsearcher') {
      var ss = (sol.skills || []).filter(function (s) { return s.id === 'sharpshoot'; })[0];
      if (ss) good.push(L('神射練到 5 級射程 +1' + (ss.lv >= 5 ? '（已達成）' : '（目前 ' + ss.lv + ' 級）'), 'Sharpshoot Lv5 gives +1 range' + (ss.lv >= 5 ? ' (done)' : ' (now Lv' + ss.lv + ')')));
    }
    if (sol.q === 'unique' || sol.q === 'famous') { sc += 2; good.push(L(S.SOLDIER_QUALITIES[sol.q].name + '品質，能力倍率較高', S.SOLDIER_QUALITIES[sol.q].name + ' quality: higher stat multiplier')); }
    var grade = sc >= 12 ? 'S' : sc >= 9 ? 'A' : sc >= 6 ? 'B' : 'C';
    return { grade: grade, score: sc, good: good, bad: bad };
  };

  // 隊上已經有幾個光環 (鼓舞 / 護衛 最多疊 3 層)
  function auraCount(list, k) { return list.filter(function (s) { return (s.perks || []).indexOf(k) >= 0; }).length; }
  function hasSkill(sol, id) { return (sol.skills || []).some(function (s) { return s.id === id; }); }

  // ======================= 推演 (代打) =======================
  // tasks：[{ sols, stance, seed }]；回傳 [{ win, hp }]；分段執行，不卡畫面
  var job = null;
  A.simulate = function (st, tasks, onProgress) {
    if (job) job.cancel = true;
    var me = job = { cancel: false }, out = [], i = 0, h = H();
    return new Promise(function (resolve, reject) {
      (function chunk() {
        if (me.cancel) { reject(new Error('cancel')); return; }
        var t0 = Date.now();
        while (i < tasks.length && Date.now() - t0 < 40) {
          var t = tasks[i++];
          try { out.push(h.battle(h.armyOf(t.sols), st, t.stance, t.seed)); }
          catch (e) { out.push({ win: false, hp: 0, err: e }); }
        }
        if (onProgress) onProgress(i / tasks.length);
        if (i < tasks.length) setTimeout(chunk, 0);
        else { if (job === me) job = null; resolve(out); }
      })();
    });
  };
  function seeds(n) { var a = []; for (var i = 0; i < n; i++) a.push(7001 + i * 131); return a; }   // 固定種子：比較時雙方擲同樣的骰子
  function summarize(res) {
    var w = 0, hp = 0, foe = 0, n = res.length;
    res.forEach(function (r) { if (r.win) w++; hp += r.hp; foe += r.foe == null ? 1 : r.foe; });
    // 勝率最重要；都打不贏時，看削減了多少敵軍
    return { win: w / n, hp: hp / n, foe: foe / n, score: w / n + 0.35 * hp / n + 0.2 * (1 - foe / n) };
  }
  // 依序推演多組 (每組同一批種子)
  A.compare = function (st, groups, n, onProgress) {
    var tasks = [], sd = seeds(n);
    groups.forEach(function (g) { sd.forEach(function (s) { tasks.push({ sols: g.sols, stance: g.stance, seed: s }); }); });
    return A.simulate(st, tasks, onProgress).then(function (res) {
      return groups.map(function (g, k) { return Object.assign({}, g, summarize(res.slice(k * n, k * n + n))); });
    });
  };

  // ======================= 情境 =======================
  function prof() { return H().profile(); }
  function activeList() { return prof().soldiers.filter(function (s) { return s.active; }); }
  function curStance() { var s = S.game && S.game.getSettings ? S.game.getSettings().stance : 'free'; return S.STANCES[s] ? s : 'free'; }
  function troopLine(st) {
    var c = {};
    enemyKinds(st).forEach(function (k) { c[k] = (c[k] || 0) + 1; });
    return Object.keys(c).map(function (k) { return S.UNIT_TYPES[k].name + '×' + c[k]; }).join(' ');
  }
  // 依問題挑目標城：問題裡有城名 → 那座；否則地圖上選的 → 敵軍來犯 → 第一座可以出兵的
  A.pickTarget = function (q) {
    var list = H().targets(true);
    if (!list.length) return null;
    var byName = q && list.filter(function (t) { return t.city && q.indexOf(t.city) >= 0; })[0];
    return byName || list.filter(function (t) { return t.selected; })[0] || list.filter(function (t) { return t.defend; })[0] ||
      list.filter(function (t) { return t.ready; })[0] || list[0];
  };

  // ---- 建議陣容：估計戰力 × 對這座城的相剋，再補一位治療 ----
  A.suggestLineup = function (st) {
    var kinds = enemyKinds(st), max = H().maxUnits();
    var rows = prof().soldiers.map(function (sol) {
      var p = S.soldierStats(sol), pw = A.power(p), m = A.matchup(p, kinds);
      return { sol: sol, power: pw, m: m, eff: pw * m };
    }).sort(function (a, b) { return b.eff - a.eff; });
    var pick = rows.slice(0, max);
    // 鼓舞 / 護衛光環最多疊 3 層：第 4 個以後的光環不加分 (這裡不處理，交給推演)
    if (!pick.some(function (r) { return hasSkill(r.sol, 'heal'); })) {
      var healer = rows.slice(max).filter(function (r) { return hasSkill(r.sol, 'heal'); })[0];
      if (healer && pick.length && healer.eff >= pick[pick.length - 1].eff * 0.75) pick[pick.length - 1] = healer;
    }
    return { rows: rows, pick: pick.map(function (r) { return r.sol; }) };
  };
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var ids = {}; a.forEach(function (s) { ids[s.id] = 1; });
    return b.every(function (s) { return ids[s.id]; });
  }

  // ======================= 各種問題的分析 =======================
  // 每個分析回傳 { title, html (給畫面), facts (給 AI 的純文字), actions: [{ label, run }] }

  // ---- 陣型：八種陣型各推演 n 場 ----
  A.formation = function (target, sols, onProgress) {
    var n = 6;
    var groups = S.STANCE_KEYS.map(function (k) { return { stance: k, sols: sols }; });
    return A.compare(target.st, groups, n, onProgress).then(function (res) {
      res.sort(function (a, b) { return b.score - a.score; });
      var best = res[0], cur = res.filter(function (r) { return r.stance === curStance(); })[0];
      var html = '<table class="adv-tbl"><tr><th>' + L('陣型', 'Stance') + '</th><th>' + L('勝率', 'Win') + '</th><th>' + L('我軍剩餘', 'Ours left') + '</th><th>' + L('敵軍剩餘', 'Foes left') + '</th></tr>' +
        res.map(function (r, i) {
          return '<tr' + (i === 0 ? ' class="best"' : '') + '><td title="' + esc(S.STANCES[r.stance].desc) + '">' + S.STANCES[r.stance].name +
            (r.stance === curStance() ? L('（目前）', ' (now)') : '') + '</td><td>' + pct(r.win) + '</td><td>' + pct(r.hp) + '</td><td>' + pct(r.foe) + '</td></tr>';
        }).join('') + '</table>' + hopeless(best, target);
      var facts = L('結論：打' + target.name + '用「' + S.STANCES[best.stance].name + '」最好，勝率 ' + pct(best.win) + (cur && cur !== best ? '（目前的「' + S.STANCES[cur.stance].name + '」是 ' + pct(cur.win) + '）' : '（就是目前的陣型）') + '。\n',
        'Conclusion: use ' + S.STANCES[best.stance].name + ' vs ' + target.name + ', win ' + pct(best.win) + (cur && cur !== best ? ' (current ' + S.STANCES[cur.stance].name + ': ' + pct(cur.win) + ')' : ' (already in use)') + '.\n') +
        L('對' + target.name + '，每種陣型代打 ' + n + ' 場的結果（勝率 / 平均剩餘兵力）：', 'Against ' + target.name + ', ' + n + ' auto-battles per stance (win rate / troops left): ') +
        res.map(function (r) { return S.STANCES[r.stance].name + ' ' + pct(r.win) + '/' + pct(r.hp); }).join('，') + (best.win < 0.3 ? L('。就算用最好的陣型勝算也很低，建議先去附近的討伐點練功、換裝備，或打比較弱的城', '. Even the best stance has poor odds: train at nearby camps or pick a weaker city first') : '') +
        L('。最好的是' + S.STANCES[best.stance].name + '：' + S.STANCES[best.stance].desc, '. Best: ' + S.STANCES[best.stance].name + ': ' + S.STANCES[best.stance].desc);
      var actions = best.stance !== curStance() ? [{ label: L('採用「' + S.STANCES[best.stance].name + '」', 'Use ' + S.STANCES[best.stance].name), run: function () {
        S.game.applySettings({ stance: best.stance }); if (S.game.onSettings) S.game.onSettings();
        return L('已改用「' + S.STANCES[best.stance].name + '」，下一場戰鬥開始就是這個陣型（戰鬥中也能用快捷鍵 ' + S.STANCES[best.stance].key + ' 切換）', 'Switched to ' + S.STANCES[best.stance].name + '.');
      } }] : [];
      var why = res.slice(0, 3).concat(res.length > 3 ? [res[res.length - 1]] : []).map(function (r) {
        return S.STANCES[r.stance].name + L('：勝率 ', ': win ') + pct(r.win) + L('，我軍剩餘 ', ', troops left ') + pct(r.hp) + '（' + S.STANCES[r.stance].desc + '）';
      });
      var llm = facts.split('\n')[0] + '\n' + why.map(function (x) { return '- ' + x; }).join('\n') + (best.win < 0.3 ? '\n- ' + L('就算最好的陣型勝算也很低，建議先去討伐點練功、換裝備', 'Even the best stance is weak: train at camps first') : '');
      return { best: best, cur: cur, res: res, html: html, facts: facts, llm: llm, actions: actions };
    });
  };

  // ---- 排兵布陣：建議陣容 + 最佳陣型 ----
  A.plan = function (target, onProgress) {
    var now = activeList(), sug = A.suggestLineup(target.st), stance = curStance();
    var changed = !sameSet(now, sug.pick);
    var out = { title: L('排兵布陣：', 'Battle plan: ') + target.name };
    var step1 = changed
      ? A.compare(target.st, [{ sols: now, stance: stance, tag: 'now' }, { sols: sug.pick, stance: stance, tag: 'sug' }], 10, function (f) { onProgress && onProgress(f * 0.4); })
      : Promise.resolve(null);
    return step1.then(function (cmp) {
      var useSug = cmp && cmp[1].score > cmp[0].score + 0.02;
      var sols = useSug ? sug.pick : now;
      return A.formation(target, sols, function (f) { onProgress && onProgress((changed ? 0.4 : 0) + f * (changed ? 0.6 : 1)); }).then(function (fm) {
        var kinds = enemyKinds(target.st), counter = counterTip(kinds);
        var html = '<p>' + L('敵軍：', 'Enemy: ') + esc(troopLine(target.st)) + '　' + L('守將 ', 'commander ') + '<b>' + esc(target.st.general.name) + '</b></p>' +
          (counter ? '<p>💡 ' + counter + '</p>' : '');
        var facts = L('目標：', 'Target: ') + target.name + L('，敵軍 ', ', enemy ') + troopLine(target.st) + '。' + (counter ? counter + '。' : '');
        var actions = [];
        if (cmp) {
          var out1 = sug.pick.filter(function (s) { return now.indexOf(s) < 0; }), in1 = now.filter(function (s) { return sug.pick.indexOf(s) < 0; });
          html += '<p>' + L('陣容：目前 ', 'Lineup: current ') + '<b>' + pct(cmp[0].win) + '</b>' + L('，建議 ', ', suggested ') + '<b>' + pct(cmp[1].win) + '</b>' +
            L('（各代打 10 場，剩餘兵力 ', ' (10 auto-battles each, troops left ') + pct(cmp[0].hp) + ' → ' + pct(cmp[1].hp) + '）</p>' +
            '<p class="adv-swap">⬆ ' + out1.map(function (s) { return esc(name(s)) + '<small>' + clsName(s) + '</small>'; }).join('、') +
            '<br>⬇ ' + in1.map(function (s) { return esc(name(s)) + '<small>' + clsName(s) + '</small>'; }).join('、') + '</p>';
          facts += L('建議陣容換上 ', 'Suggested lineup brings in ') + out1.map(name).join('、') + L('，換下 ', ', benches ') + in1.map(name).join('、') +
            L('；代打 10 場勝率 目前 ', '; win rate over 10 battles now ') + pct(cmp[0].win) + L('、建議 ', ', suggested ') + pct(cmp[1].win) + '。';
          if (useSug) actions.push({ label: L('套用建議陣容', 'Apply lineup'), run: function () { H().setLineup(sug.pick.map(function (s) { return s.id; })); return L('已換上建議陣容', 'Lineup applied'); } });
          else facts += L('建議陣容沒有比較好，維持目前陣容。', 'The suggestion is not better; keep the current lineup.');
        } else {
          html += '<p>' + L('目前的出戰陣容已經是估計戰力最好的組合。', 'Your current lineup is already the strongest by estimate.') + '</p>';
          facts += L('目前的出戰陣容已經是估計最好的組合。', 'The current lineup is already the best by estimate.');
        }
        html += '<h4>' + L('陣型推演', 'Stances') + (useSug ? L('（用建議陣容）', ' (suggested lineup)') : '') + '</h4>' + fm.html;
        facts += fm.facts;
        out.html = html; out.facts = facts; out.actions = actions.concat(fm.actions);
        var sb = S.STANCES[fm.best.stance].name;
        out.llm = L('結論：', 'Conclusion: ') + (useSug ? L('換上建議陣容（代打勝率 ' + pct(cmp[0].win) + ' → ' + pct(cmp[1].win) + '），', 'switch to the suggested lineup (' + pct(cmp[0].win) + ' → ' + pct(cmp[1].win) + '), ') : L('陣容不用換，', 'keep the lineup, ')) +
          L('陣型用「' + sb + '」（勝率 ' + pct(fm.best.win) + '）。', 'use ' + sb + ' (win ' + pct(fm.best.win) + ').') + '\n' +
          [L('敵軍：', 'Enemy: ') + troopLine(target.st), counter].concat(useSug ? [L('換上 ', 'In: ') + sug.pick.filter(function (s) { return now.indexOf(s) < 0; }).map(name).join('、') + L('，換下 ', '; out: ') + now.filter(function (s) { return sug.pick.indexOf(s) < 0; }).map(name).join('、')] : [])
            .concat(fm.llm.split('\n').slice(1).map(function (x) { return x.replace(/^- /, ''); })).filter(Boolean).map(function (x) { return '- ' + x; }).join('\n');
        return out;
      });
    });
  };
  function hopeless(best, target) {
    if (best.win >= 0.3) return '';
    return '<p class="bad">⚠ ' + L('就算用最好的陣型，對' + target.name + '的勝算也很低。可以問我「先打哪裡」，或先去討伐點練功、換裝備。',
      'Even the best stance has poor odds against ' + target.name + '. Ask me where to attack first, or train at camps and upgrade gear.') + '</p>';
  }

  // ---- 先打哪裡：每個可以出兵的目標各代打幾場 ----
  A.where = function (onProgress) {
    var list = H().targets(true).filter(function (t) { return t.ready; }), now = activeList();
    if (!list.length) return Promise.resolve({ title: L('先打哪裡', 'Where to attack'), html: '<p>' + L('附近沒有可以出兵的目標，先行軍到前線的城。', 'Nothing in reach: march to a frontier city first.') + '</p>', facts: L('附近沒有可以出兵的目標。', 'No targets in reach.'), actions: [] });
    var n = 6, out = [];
    // 每個目標的敵軍不同，所以分開推演
    return list.reduce(function (pr, t, k) {
      return pr.then(function () {
        return A.compare(t.st, [{ sols: now, stance: curStance(), t: t }], n, function (f) { onProgress && onProgress((k + f) / list.length); }).then(function (r) { out.push(r[0]); });
      });
    }, Promise.resolve()).then(function () {
      out.sort(function (a, b) { return b.score - a.score; });
      var html = '<table class="adv-tbl"><tr><th>' + L('目標', 'Target') + '</th><th>' + L('勝率', 'Win') + '</th><th>' + L('我軍剩餘', 'Ours left') + '</th><th>' + L('敵軍', 'Enemy') + '</th></tr>' +
        out.map(function (r, i) {
          return '<tr' + (i === 0 ? ' class="best"' : '') + '><td><b>' + esc(r.t.name) + '</b><br><small>' + (r.t.camp ? L('討伐點（不佔領，可反覆練功）', 'camp (repeatable)') : r.t.defend ? L('守城戰', 'defense') : L('攻城', 'city')) + '</small></td><td>' + pct(r.win) + '</td><td>' + pct(r.hp) + '</td><td><small>' + esc(troopLine(r.t.st)) + '</small></td></tr>';
        }).join('') + '</table><p class="muted small">' + L('用目前的出戰陣容與陣型，每個目標代打 ' + n + ' 場。攻城是②內城攻城戰的推演。', 'Current lineup and stance, ' + n + ' auto-battles per target; cities use the inner-siege battle.') + '</p>';
      var top = out[0];
      var facts = L('結論：先打' + top.t.name + (top.t.camp ? '（討伐點）' : '') + '，勝率 ' + pct(top.win) + '。\n', 'Conclusion: attack ' + top.t.name + ' first, win ' + pct(top.win) + '.\n') + L('先打哪裡（每個目標代打 ' + n + ' 場）：', 'Where to attack (' + n + ' battles each): ') + out.map(function (r) { return r.t.name + (r.t.camp ? L('(討伐點)', '(camp)') : '') + ' ' + pct(r.win); }).join('，') +
        L('。最好打的是 ', '. Easiest: ') + top.t.name;
      var llm = facts.split('\n')[0] + '\n' + out.slice(0, 4).map(function (r) { return '- ' + r.t.name + (r.t.camp ? L('（討伐點，打贏不佔領，可以反覆練功）', ' (camp, repeatable)') : '') + L('：勝率 ', ': win ') + pct(r.win) + L('，敵軍 ', ', enemy ') + troopLine(r.t.st); }).join('\n');
      return { title: L('先打哪裡', 'Where to attack'), html: html, facts: facts, llm: llm,
        actions: [{ label: L('在地圖上選 ', 'Select ') + top.t.name, run: function () { H().select(top.t.node); return L('已在地圖上選取' + top.t.name, top.t.name + ' selected'); } }] };
    });
  };

  function counterTip(kinds) {
    if (!kinds.length) return '';
    var c = { spear: 0, archer: 0, cavalry: 0 }, tips = [];
    kinds.forEach(function (k) { c[S.baseType(k)]++; });
    var top = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0];
    var beat = { cavalry: L('槍兵類（長槍兵、盾兵、戟兵）', 'spear-type units'), archer: L('騎兵類', 'cavalry'), spear: L('弓兵類', 'archers') }[top];
    if (c[top] / kinds.length >= 0.4) tips.push(L('敵軍以' + S.UNIT_TYPES[top].name + '為主，多派' + beat + '剋制', 'Mostly ' + S.UNIT_TYPES[top].name + ': bring ' + beat));
    if (kinds.indexOf('rattan') >= 0) tips.push(L('有藤甲兵：火屬性（火計、隕石）傷害 2 倍', 'Rattan troops take double fire damage'));
    if (kinds.indexOf('sorcerer') >= 0) tips.push(L('有黃巾術士：八卦陣、精神高或「冷靜」特性的武將比較耐打', 'Sorcerers: Bagua stance, high spirit or Calm trait'));
    if (kinds.indexOf('assassin') >= 0) tips.push(L('有刺客：盾兵與「護衛」光環保護後排', 'Assassins: shields and Escort aura protect the back line'));
    if (kinds.indexOf('elephant') >= 0) tips.push(L('有戰象：槍兵剋騎兵類，散開陣減少踐踏', 'War elephants: spears counter them, Spread reduces trampling'));
    return tips.join('；');
  }

  // ---- 酒館：每位候選人的評價；可能上陣的人用推演驗證 ----
  A.tavern = function (target, q, onProgress) {
    var p0 = prof(), recs = p0.recruits || [];
    if (!recs.length) return Promise.resolve({ title: L('酒館', 'Tavern'), html: '<p>' + L('酒館裡現在沒有人可以招募。', 'Nobody in the tavern right now.') + '</p>', facts: L('酒館沒有候選人。', 'The tavern is empty.'), actions: [] });
    var kinds = target ? enemyKinds(target.st) : [], now = activeList(), max = H().maxUnits();
    var nowEff = now.map(function (s) { var p = S.soldierStats(s); return { sol: s, eff: A.power(p) * A.matchup(p, kinds) }; }).sort(function (a, b) { return a.eff - b.eff; });
    var weakest = now.length >= max ? nowEff[0] : null;
    var rows = recs.map(function (rec, i) {
      var p = S.soldierStats(rec), pw = A.power(p), m = A.matchup(p, kinds), b = A.build(rec), price = S.soldierPrice(rec);
      return { i: i, rec: rec, p: p, power: pw, m: m, eff: pw * m, build: b, price: price, value: pw / price * 100,
               joins: !weakest || pw * m > weakest.eff, named: q && q.indexOf(rec.name) >= 0 };
    });
    rows.sort(function (a, b) { return (b.named - a.named) || (b.eff - a.eff); });
    var test = rows.filter(function (r) { return r.named || r.joins; }).slice(0, 3);
    var full = p0.soldiers.length >= H().barracks();
    var step = target && test.length ? (function () {
      var groups = [{ sols: now, stance: curStance(), tag: 'base' }].concat(test.map(function (r) {
        var sols = now.filter(function (s) { return !weakest || s !== weakest.sol; }).concat([r.rec]);
        return { sols: sols, stance: curStance(), row: r };
      }));
      return A.compare(target.st, groups, 8, onProgress);
    })() : Promise.resolve(null);
    return step.then(function (cmp) {
      var base = cmp && cmp[0];
      if (cmp) cmp.slice(1).forEach(function (g) { g.row.sim = g; });
      var html = '<table class="adv-tbl"><tr><th>' + L('候選人', 'Recruit') + '</th><th>' + L('戰力', 'Power') + '</th><th>' + L('搭配', 'Build') + '</th><th>' + L('價格', 'Price') + '</th>' +
        (cmp ? '<th>' + L('上陣後勝率', 'Win if fielded') + '</th>' : '') + '</tr>' +
        rows.map(function (r) {
          return '<tr' + (r === bestRow(rows, base) ? ' class="best"' : '') + '><td><b class="q-' + r.rec.q + '">' + esc(name(r.rec)) + '</b><br><small>' + clsName(r.rec) + ' Lv' + r.rec.lv +
            '・' + S.perkNames(r.rec) + '</small></td><td>' + r.power + (r.m !== 1 && kinds.length ? '<br><small>' + L('相剋 ×', 'matchup ×') + r.m.toFixed(2) + '</small>' : '') +
            '</td><td><b class="grade g' + r.build.grade + '">' + r.build.grade + '</b></td><td>' + r.price + (p0.gold < r.price ? '<br><small class="bad">' + L('錢不夠', 'too pricey') + '</small>' : '') + '</td>' +
            (cmp ? '<td>' + (r.sim ? pct(base.win) + ' → <b>' + pct(r.sim.win) + '</b>' : '<small>' + L('擠不進陣容', 'would not make the lineup') + '</small>') + '</td>' : '') + '</tr>' +
            '<tr class="sub"><td colspan="' + (cmp ? 5 : 4) + '"><small>' + (r.build.good.length ? '👍 ' + esc(r.build.good.join('、')) : '') + (r.build.bad.length ? '　👎 ' + esc(r.build.bad.join('、')) : '') + '</small></td></tr>';
        }).join('') + '</table>' +
        '<p class="muted small">' + L('戰力是用兵力、攻防、智力、攻速、特效估出來的；搭配 S > A > B > C 看特性與技能合不合這個職業。', 'Power is estimated from troops, attack/defense, intellect, speed and effects; Build S > A > B > C rates how well traits and skills fit the class.') +
        (weakest ? L('「上陣後勝率」是讓他換下目前最弱的 ' + name(weakest.sol) + '，對' + target.name + '代打 8 場。', ' "Win if fielded" swaps out your weakest, ' + name(weakest.sol) + ', and auto-battles ' + target.name + ' 8 times.') : '') + '</p>';
      var top = bestRow(rows, base);
      // 長期培養：買得起的人裡，估計戰力 × 搭配最好的
      var keep = rows.filter(function (r) { return r.price <= p0.gold; }).sort(function (a, b) { return (b.power * (1 + b.build.score / 40)) - (a.power * (1 + a.build.score / 40)); })[0];
      var kd = keep && L(keep.rec.name + '（' + clsName(keep.rec) + '，戰力 ' + keep.power + '，搭配 ' + keep.build.grade + '，' + keep.price + ' 金）', keep.rec.name + ' (' + clsName(keep.rec) + ', power ' + keep.power + ', build ' + keep.build.grade + ', ' + keep.price + ' gold)');
      var concl = top
        ? L('最值得招募的是 ' + top.rec.name + '（' + clsName(top.rec) + '，' + top.price + ' 金）' + (top.sim ? '：他上陣後對' + target.name + '的勝率從 ' + pct(base.win) + ' 提高到 ' + pct(top.sim.win) : '') + '。',
            'Best recruit: ' + top.rec.name + ' (' + clsName(top.rec) + ', ' + top.price + ' gold)' + (top.sim ? ': win rate vs ' + target.name + ' goes ' + pct(base.win) + ' → ' + pct(top.sim.win) : '') + '.')
        : base && base.win >= 0.85
          ? L('現在的隊伍打' + target.name + '已經很穩（勝率 ' + pct(base.win) + '），這一仗不需要招募。', 'Your team already beats ' + target.name + ' (' + pct(base.win) + '); no need to hire for this fight.') + (kd ? L('想長期培養的話，最值得的是 ' + kd + '。', ' For the long run, the best is ' + kd + '.') : '')
          : L('沒有人能明顯提高' + (target ? '對' + target.name + '的' : '') + '勝率。', 'Nobody clearly improves the odds' + (target ? ' vs ' + target.name : '') + '.') + (kd ? L('想長期培養的話，最值得的是 ' + kd + '。', ' For the long run, the best is ' + kd + '.') : '');
      html = '<p class="adv-concl">📌 ' + esc(concl) + '</p>' + html;
      var facts = L('結論：', 'Conclusion: ') + concl + '\n' + L('酒館候選人（目前金錢 ' + p0.gold + '）：', 'Tavern recruits (gold ' + p0.gold + '): ') + rows.map(function (r) {
        return name(r.rec) + L('（' + clsName(r.rec) + ' Lv' + r.rec.lv + '，戰力 ' + r.power + '，搭配 ' + r.build.grade + '，' + r.price + ' 金，特性 ' + S.perkNames(r.rec) +
          '，技能 ' + r.rec.skills.map(function (s) { return S.skillName(s.id); }).join('/') + (r.sim ? '，上陣後勝率 ' + pct(base.win) + '→' + pct(r.sim.win) : '') + '）',
          ' (' + clsName(r.rec) + ' Lv' + r.rec.lv + ', power ' + r.power + ', build ' + r.build.grade + ', ' + r.price + ' gold' + (r.sim ? ', win ' + pct(base.win) + '→' + pct(r.sim.win) : '') + ')');
      }).join('；') + (weakest ? L('。目前出戰最弱的是 ', '. Weakest fielded: ') + name(weakest.sol) + L('，戰力 ', ', power ') + Math.round(weakest.eff) : '') +
        (top ? L('。最推薦：', '. Top pick: ') + name(top.rec) : L('。沒有人明顯比現在的隊伍好。', '. Nobody clearly beats the current team.'));
      var actions = [];
      if (top && !full && p0.gold >= top.price) actions.push({ label: L('招募 ', 'Hire ') + top.rec.name + (weakest ? L('並換下 ', ', bench ') + weakest.sol.name : ''), run: function () {
        return H().hire(p0.recruits.indexOf(top.rec), weakest && weakest.sol.id);
      } });
      else if (keep && !full) actions.push({ label: L('招募 ', 'Hire ') + keep.rec.name + L('（長期培養）', ' (long term)'), run: function () {
        return H().hire(p0.recruits.indexOf(keep.rec), null);
      } });
      if (full) facts += L('（營舍已滿，要先讓人離隊才能招募）', ' (Barracks full)');
      var why = (base ? [L('目前隊伍對' + target.name + '的勝率 ', 'Current win rate vs ' + target.name + ' ') + pct(base.win)] : []).concat(rows.slice(0, 3).map(function (r) {
        return r.rec.name + L('：' + clsName(r.rec) + '，戰力 ' + r.power + '，搭配 ' + r.build.grade + '，' + r.price + ' 金' + (r.sim ? '，換他上陣後勝率 ' + pct(r.sim.win) + (r.sim.win < base.win ? '（反而下降）' : '') : '，擠不進陣容'),
          ': ' + clsName(r.rec) + ', power ' + r.power + ', build ' + r.build.grade + ', ' + r.price + ' gold' + (r.sim ? ', win if fielded ' + pct(r.sim.win) : ', would not make the lineup'));
      }));
      var llm = L('結論：', 'Conclusion: ') + concl + '\n' + why.map(function (x) { return '- ' + x; }).join('\n');
      return { llm: llm, title: L('酒館候選人', 'Tavern recruits') + (target ? L('（以' + target.name + '為例）', ' (vs ' + target.name + ')') : ''), html: html, facts: facts, actions: actions };
    });
  };
  // 推演過的人看勝率；沒有推演就看估計戰力與搭配
  function bestRow(rows, base) {
    var sim = rows.filter(function (r) { return r.sim; }).sort(function (a, b) { return b.sim.score - a.sim.score; })[0];
    if (sim) return base && sim.sim.score > base.score + 0.02 ? sim : null;
    return rows.filter(function (r) { return r.joins; }).sort(function (a, b) { return (b.eff * (1 + b.build.score / 40)) - (a.eff * (1 + a.build.score / 40)); })[0] || null;
  }

  // ---- 技能點：每個人該點哪個技能 ----
  function nextSkill(sol) {
    var opts = sol.skills.map(function (s, i) { return { s: s, i: i } }).filter(function (o) { return o.s.lv < S.SKILL_MAX; });
    if (!opts.length) return null;
    var ss = opts.filter(function (o) { return o.s.id === 'sharpshoot' && o.s.lv < 5; })[0];   // 神射先衝 5 級拿射程 +1
    if (ss) return ss;
    opts.sort(function (a, b) { return (skillFit(b.s.id, sol) - skillFit(a.s.id, sol)) || (a.s.lv - b.s.lv); });
    return opts[0];
  }
  A.skills = function () {
    var list = prof().soldiers.filter(function (s) { return s.sp > 0 && nextSkill(s); });
    if (!list.length) return Promise.resolve({ title: L('技能點', 'Skill points'), html: '<p>' + L('目前沒有士兵有技能點。到營舍花經驗值幫士兵升級就會得到技能點。', 'No skill points to spend. Level soldiers up in the barracks to earn them.') + '</p>',
      facts: L('沒有人有技能點。', 'No skill points.'), actions: [] });
    var lines = list.map(function (sol) {
      var plan = [], copy = sol.skills.map(function (s) { return { id: s.id, lv: s.lv }; }), tmp = { cls: sol.cls, skills: copy };
      for (var k = 0; k < sol.sp; k++) { var n = nextSkill(tmp); if (!n) break; n.s.lv++; plan.push(S.skillName(n.s.id)); }
      var cnt = {}; plan.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; });
      return { sol: sol, text: Object.keys(cnt).map(function (x) { return x + ' +' + cnt[x]; }).join('、') };
    });
    return Promise.resolve({
      title: L('技能點怎麼加', 'Where to spend skill points'),
      html: '<ul>' + lines.map(function (l) { return '<li><b>' + esc(name(l.sol)) + '</b> <small>' + clsName(l.sol) + '</small>：' + esc(l.text) + '</li>'; }).join('') + '</ul>' +
        '<p class="muted small">' + L('原則：弓手類先把「神射」練到 5 級（射程 +1），其他人先點職業的核心技能。', 'Rule of thumb: archers take Sharpshoot to Lv5 first (+1 range); others raise their class core skills.') + '</p>',
      facts: L('技能點建議：', 'Skill point plan: ') + lines.map(function (l) { return name(l.sol) + ' ' + l.text; }).join('；'),
      llm: L('結論：照下面的建議加點；弓手類先把神射練到 5 級（射程 +1），其他人先點職業的核心技能。', 'Conclusion: spend as below; archers take Sharpshoot to Lv5 first.') + '\n' + lines.map(function (l) { return '- ' + name(l.sol) + '（' + clsName(l.sol) + '）：' + l.text; }).join('\n'),
      actions: [{ label: L('照建議全部加點', 'Spend them all'), run: function () {
        var n = 0;
        list.forEach(function (sol) { while (sol.sp > 0) { var x = nextSkill(sol); if (!x) break; H().addSkill(sol.id, x.i); n++; } });
        H().commit(L('軍師幫你分配了 ' + n + ' 點技能點', 'Spent ' + n + ' skill points'));
        return L('已分配 ' + n + ' 點技能點', 'Spent ' + n + ' points');
      } }]
    });
  };

  // ---- 隊伍總評 ----
  A.team = function (target) {
    var now = activeList(), kinds = target ? enemyKinds(target.st) : [];
    var c = { spear: 0, archer: 0, cavalry: 0 };
    now.forEach(function (s) { c[S.CLASSES[s.cls].type]++; });
    var rows = now.map(function (s) { var p = S.soldierStats(s); return { sol: s, power: A.power(p), m: A.matchup(p, kinds), b: A.build(s) }; }).sort(function (a, b) { return a.power * a.m - b.power * b.m; });
    var notes = [];
    if (!now.some(function (s) { return hasSkill(s, 'heal'); })) notes.push(L('沒有會「治療」的人，久戰容易被磨掉', 'No healer: long fights wear you down'));
    if (c.spear < 2) notes.push(L('前排槍兵類太少，敵人容易衝到後排', 'Too few spear-type front liners'));
    if (c.archer === 0) notes.push(L('沒有遠程兵', 'No ranged units'));
    ['inspire', 'escort'].forEach(function (k) { var n = auraCount(now, k); if (n > 3) notes.push(L('「' + S.PERKS[k].name + '」光環有 ' + n + ' 個，超過 3 層的不會再疊加', n + ' ' + S.PERKS[k].name + ' auras: only 3 stack')); });
    var counter = counterTip(kinds);
    var html = '<p>' + L('出戰 ', 'Fielded ') + now.length + ' / ' + H().maxUnits() + L(' 隊：槍兵類 ', ': spear ') + c.spear + L('、弓兵類 ', ', archer ') + c.archer + L('、騎兵類 ', ', cavalry ') + c.cavalry + '</p>' +
      (notes.length ? '<ul>' + notes.map(function (n) { return '<li>⚠ ' + n + '</li>'; }).join('') + '</ul>' : '<p>' + L('組成很平均，沒有明顯的弱點。', 'Well balanced, no obvious gaps.') + '</p>') +
      (counter ? '<p>💡 ' + (target ? target.name + '：' : '') + counter + '</p>' : '') +
      '<p>' + L('最弱的兩位：', 'Weakest two: ') + rows.slice(0, 2).map(function (r) { return '<b>' + esc(name(r.sol)) + '</b>（' + L('戰力 ', 'power ') + r.power + '・' + L('搭配 ', 'build ') + r.b.grade + '）'; }).join('、') + '</p>';
    var facts = L('目前出戰 ', 'Fielded ') + now.length + L(' 隊（槍 ', ' (spear ') + c.spear + L('、弓 ', ', archer ') + c.archer + L('、騎 ', ', cavalry ') + c.cavalry + '）。' + notes.join('；') + (counter ? '。' + counter : '') +
      L('。最弱：', '. Weakest: ') + rows.slice(0, 2).map(function (r) { return name(r.sol) + L(' 戰力 ', ' power ') + r.power; }).join('、');
    return Promise.resolve({ title: L('隊伍總評', 'Team review'), html: html, facts: facts, actions: [],
      llm: L('結論：', 'Conclusion: ') + (notes.length ? notes[0] : L('隊伍組成很平均', 'the team is well balanced')) + '\n' + facts.split(/[。；]/).filter(Boolean).map(function (x) { return '- ' + x; }).join('\n') });
  };

  // ---- 遊戲知識：問到某個技能 / 特性 / 陣型 / 職業 / 兵種 ----
  A.lookup = function (q) {
    var hits = [];
    function add(nm, desc) { if (nm && q.indexOf(nm) >= 0 && hits.length < 6) hits.push('<b>' + nm + '</b>：' + desc); }
    Object.keys(S.SKILLS).forEach(function (k) { add(S.SKILLS[k].name, S.SKILLS[k].desc); });
    Object.keys(S.PASSIVES).forEach(function (k) { add(S.PASSIVES[k].name, S.PASSIVES[k].desc); });
    Object.keys(S.PERKS).forEach(function (k) { add(S.PERKS[k].name, L('（個人特性）', '(trait) ') + S.PERKS[k].desc); });
    Object.keys(S.STANCES).forEach(function (k) { add(S.STANCES[k].name, L('（陣型）', '(stance) ') + S.STANCES[k].desc); });
    Object.keys(S.CLASSES).forEach(function (k) { add(S.CLASSES[k].name, S.classTraitText(k)); });
    var KIND_NOTE = { rattan: L('防禦很高，但火屬性（火計、隕石）傷害 2 倍', 'very tough, but fire (Fire, Meteor) deals double damage'), sorcerer: L('會放火計、落雷、妖術等法術，精神高的武將和八卦陣比較耐打', 'casts spells; high spirit and Bagua resist them'),
                      assassin: L('暴擊率 20%，會斬首、連擊', '20% crit, executes'), elephant: L('攻擊會踐踏周圍 1 格，散開陣可以減少損失', 'tramples around it; Spread stance helps') };
    S.ENEMY_KINDS.forEach(function (k) { add(S.UNIT_TYPES[k].name, L('敵方特殊兵種，比照' + S.UNIT_TYPES[S.baseType(k)].name + '：', 'enemy special troop, counts as ' + S.UNIT_TYPES[S.baseType(k)].name + ': ') + (KIND_NOTE[k] || '')); });
    return hits;
  };

  // ======================= 問題 → 分析 =======================
  var RX = {
    plan: /排兵|布陣|佈陣|擺陣|陣容|出戰|上陣|派誰|誰上|怎麼打|怎麼贏|打得過|作戰|lineup|deploy|plan|beat/i,
    stance: /陣型|陣法|什麼陣|哪個陣|stance|formation/i,
    tavern: /酒館|招募|招誰|雇|買誰|值得|recruit|tavern|hire/i,
    skills: /技能點|加點|點技能|點哪|skill ?point/i,
    team: /弱點|隊伍|總評|分析|評估|缺什麼|team|weak/i,
    where: /打哪|先打|哪裡好打|哪座城|哪個城|好打|練功|where|easiest|which city/i
  };
  A.intent = function (q) {
    var recs = (prof().recruits || []).some(function (r) { return q.indexOf(r.name) >= 0; });
    if (RX.tavern.test(q) || recs) return 'tavern';
    if (RX.skills.test(q)) return 'skills';
    if (RX.where.test(q)) return 'where';
    if (RX.plan.test(q)) return 'plan';
    if (RX.stance.test(q)) return 'stance';
    if (RX.team.test(q)) return 'team';
    return null;
  };
  A.analyze = function (q, onProgress) {
    var it = A.intent(q), target = A.pickTarget(q);
    if (!it) {   // 自由問題：問到的技能 / 特性 / 陣型 / 職業，把規則交給 AI
      var hits = A.lookup(q);
      return Promise.resolve(hits.length ? { title: L('相關規則', 'Rules'), html: hits.join('<br>'), plain: true, actions: [],
        rules: hits.map(function (h) { return '- ' + h.replace(/<[^>]+>/g, ''); }).join('\n') } : null);
    }
    if (it === 'tavern') return A.tavern(target, q, onProgress);
    if (it === 'skills') return A.skills();
    if (it === 'team') return A.team(target);
    if (it === 'where') return A.where(onProgress);
    if (it === 'plan' || it === 'stance') {
      if (!target) return Promise.resolve({ title: L('排兵布陣', 'Battle plan'), html: '<p>' + L('先在天下地圖上選一座相鄰的敵城，我再幫你推演。', 'Pick an adjacent enemy city on the map first.') + '</p>', facts: L('還沒有選定目標城。', 'No target selected.'), actions: [] });
      if (it === 'stance') return A.formation(target, activeList(), onProgress).then(function (fm) { return { title: L('陣型推演：', 'Stances vs ') + target.name, html: fm.html, facts: fm.facts, actions: fm.actions }; });
      return A.plan(target, onProgress);
    }
    return Promise.resolve(null);
  };

  // ======================= 給 AI 的戰情摘要 =======================
  A.brief = function (q) {
    var p = prof(), g = p.general, army = H().army(), target = A.pickTarget(q || '');
    var line = function (s) {
      return name(s) + '(' + clsName(s) + ' Lv' + s.lv + L(' 戰力', ' power ') + A.solPower(s) + L(' 特性', ' traits ') + S.perkNames(s) + L(' 技能', ' skills ') + s.skills.map(function (k) { return S.skillName(k.id) + k.lv; }).join('/') + ')';
    };
    var now = activeList(), rest = p.soldiers.filter(function (s) { return !s.active; });
    return [
      L('主公 ' + g.name + '：', 'Lord ' + g.name + ': ') + S.STAT_KEYS.map(function (k) { return S.STAT_NAMES[k] + army[k]; }).join(' ') + L('，金錢 ', ', gold ') + p.gold + L('，經驗 ', ', exp ') + p.exp + L('，目前陣型 ', ', stance ') + S.STANCES[curStance()].name,
      L('出戰 ' + now.length + '/' + H().maxUnits() + '：', 'Fielded ' + now.length + '/' + H().maxUnits() + ': ') + now.map(line).join('；'),
      rest.length ? L('營舍待命：', 'Benched: ') + rest.slice(0, 8).map(line).join('；') + (rest.length > 8 ? L(' 等 ' + rest.length + ' 人', ' and more') : '') : '',
      (p.recruits || []).length ? L('酒館：', 'Tavern: ') + p.recruits.map(function (r) { return line(r) + ' ' + S.soldierPrice(r) + L('金', 'g'); }).join('；') : '',
      target ? L('目標 ', 'Target ') + target.name + L('：守將 ', ': commander ') + target.st.general.name + L('，敵軍 ', ', enemy ') + troopLine(target.st) : '',
      L('敵方特殊兵種：藤甲兵（比照槍兵，防禦高，但火屬性的火計、隕石傷害 2 倍）、黃巾術士（比照弓兵，會放法術）、刺客（比照騎兵，暴擊率 20%）、戰象（比照騎兵，攻擊會踐踏周圍 1 格）。',
        'Enemy special troops: rattan (spear-type, tough but takes double fire damage), Yellow Turban sorcerers (archer-type, cast spells), assassins (cavalry-type, 20% crit), war elephants (cavalry-type, trample around them).'),
      L('規則：槍剋騎、騎剋弓、弓剋槍（剋制傷害 ×1.5、被剋 ×0.7），魔法無視相剋。陣型：', 'Rules: spear>cavalry>archer>spear (x1.5 / x0.7), magic ignores counters. Stances: ') +
        S.STANCE_KEYS.map(function (k) { return S.STANCES[k].name + '=' + S.STANCES[k].desc; }).join('；')
    ].filter(Boolean).join('\n');
  };

  // ======================= AI 軍師 (WebLLM) =======================
  var WEBLLM = 'https://esm.run/@mlc-ai/web-llm@0.2.89';
  A.MODELS = [
    { id: 'Qwen2.5-0.5B-Instruct', size: '0.4 GB', name: L('輕巧', 'Light') },
    { id: 'Qwen2.5-1.5B-Instruct', size: '1 GB', name: L('標準（推薦）', 'Standard (recommended)') },
    { id: 'Qwen2.5-3B-Instruct', size: '2 GB', name: L('聰明（要好一點的顯示卡）', 'Smart (needs a better GPU)') }
  ];
  var llm = A.llm = { state: 'off', engine: null, model: null, text: '', progress: 0 };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem('sango2.adv.' + k); localStorage.setItem('sango2.adv.' + k, v); } catch (e) { return null; } }
  A.webgpu = function () {
    if (!navigator.gpu) return Promise.resolve(null);
    return navigator.gpu.requestAdapter().then(function (ad) { return ad ? { f16: ad.features.has('shader-f16') } : null; }).catch(function () { return null; });
  };
  A.loadModel = function (base, cb) {
    if (llm.state === 'loading') return Promise.reject(new Error('busy'));
    var onStatus = function () { renderAI(); if (cb) cb(); };   // 面板上的狀態一定跟著更新
    llm.state = 'loading'; llm.progress = 0; onStatus && onStatus();
    return A.webgpu().then(function (gpu) {
      if (!gpu) { llm.state = 'unsupported'; onStatus && onStatus(); throw new Error('no webgpu'); }
      var id = base + (gpu.f16 ? '-q4f16_1-MLC' : '-q4f32_1-MLC');
      return import(WEBLLM).then(function (webllm) {
        var opts = { initProgressCallback: function (r) { llm.text = r.text; llm.progress = r.progress || 0; onStatus && onStatus(); } };
        var make = (typeof Worker !== 'undefined')
          ? webllm.CreateWebWorkerMLCEngine(new Worker(new URL('js/advisor-worker.js', location.href), { type: 'module' }), id, opts)
          : webllm.CreateMLCEngine(id, opts);
        return make.then(function (engine) {
          if (llm.engine && llm.engine !== engine) try { llm.engine.unload(); } catch (e) { /* 舊的就算了 */ }
          llm.engine = engine; llm.model = base; llm.state = 'ready'; store('model', base); onStatus && onStatus();
          return engine;
        });
      });
    }).catch(function (e) {
      if (llm.state !== 'unsupported') { llm.state = 'error'; llm.text = String(e && e.message || e); }
      onStatus && onStatus();
      throw e;
    });
  };
  // 模型常常寫出簡體字：常見的字轉回繁體
  var S2T = '军軍将將战戰胜勝骑騎枪槍阵陣护護卫衛击擊伤傷弯彎术術计計谋謀杀殺强強对對为為这這个個们們说說让讓给給还還会會时時从從选選择擇级級点點队隊带帶领領东東门門关關围圍险險难難变變开開长長双雙发發锋鋒鱼魚鳞鱗鹤鶴盘盤势勢敌敵输輸赢贏场場数數觉覺应應该該种種类類样樣并並动動后後马馬亲親气氣灵靈节節实實际際优優适適进進远遠体體统統帅帥诸諸请請问問题題吗嗎么麼间間边邊处處当當务務须須钱錢买買经經验驗剑劍冲衝压壓减減损損据據显顯礼禮尽盡总總结結论論报報备備补補图圖块塊历歷练練运運装裝荐薦御禦现現认認观觀确確议議与與过過价價获獲资資讯訊产產质質头頭兴興举舉卖賣线線环環亏虧态態虑慮试試谁誰顺順预預频頻颗顆习習书書乐樂云雲专專业業丰豐临臨丽麗义義乌烏乔喬乱亂争爭亚亞仅僅仑侖仓倉仪儀众眾伙夥伟偉传傳伦倫侠俠侦偵侧側俭儉债債倾傾偿償储儲儿兒党黨兰蘭兹茲养養兽獸内內冈岡册冊写寫农農冯馮决決况況冻凍净淨凉涼凑湊凤鳳凭憑凯凱凿鑿刘劉则則刚剛创創删刪别別刹剎剂劑剧劇劝勸办辦励勵劲勁劳勞勋勳匀勻区區医醫华華协協单單卢盧却卻厂廠厅廳厌厭厕廁县縣参參叙敘叠疊叶葉号號叹嘆吓嚇听聽启啟吴吳员員响響团團园園圆圓圣聖坏壞坚堅坛壇坝壩坟墳坠墜垄壟垒壘垦墾声聲复復够夠夹夾夺奪奋奮奖獎妆妝妇婦妈媽娱娛孙孫学學宁寧宝寶宠寵审審宪憲宫宮宽寬宾賓寻尋导導寿壽尔爾尘塵尝嘗层層属屬岁歲岛島岭嶺峡峽币幣师師帐帳帜幟帮幫庆慶库庫庙廟废廢异異弃棄张張弹彈归歸录錄彻徹径徑忆憶忧憂怀懷怜憐恋戀恶惡恼惱悬懸惊驚惧懼惨慘惯慣愤憤懒懶戏戲户戶执執扩擴扫掃扬揚扰擾抚撫抢搶担擔拟擬拥擁拦攔挂掛挡擋挤擠挥揮捡撿换換掷擲揽攬搀攙摄攝摆擺摇搖断斷无無旧舊晓曉晕暈暂暫机機杂雜权權条條来來杨楊极極构構柜櫃标標栋棟树樹桥橋梦夢检檢欢歡欧歐毁毀毕畢汇匯汉漢汤湯沟溝没沒泪淚泽澤浅淺测測济濟浓濃涂塗涛濤润潤涨漲渐漸温溫湾灣湿濕满滿滥濫灭滅灯燈灾災炉爐炼煉烂爛烟煙热熱焕煥爱愛牵牽状狀犹猶独獨狮獅猎獵献獻琼瓊电電画畫畅暢疗療疯瘋痒癢瘾癮盖蓋着著矿礦码碼础礎离離积積称稱稳穩穷窮窃竊竞競笔筆笼籠简簡粮糧紧緊纠糾红紅约約纪紀纯純纳納纵縱纸紙组組细細织織终終绍紹绕繞绘繪络絡绝絕继繼绩績绪緒续續绳繩维維综綜绿綠缓緩编編缘緣缩縮罗羅罚罰网網职職聪聰肃肅胁脅胆膽脑腦脚腳脱脫脸臉舰艦艺藝芦蘆苍蒼苏蘇荣榮药藥营營萝蘿萧蕭虽雖虾蝦蚁蟻衬襯袭襲见見规規视視览覽订訂讨討训訓记記讲講许許设設访訪证證评評识識诈詐诉訴词詞诗詩诚誠话話诞誕询詢详詳语語误誤读讀课課调調谈談谎謊谓謂谢謝谱譜贝貝负負贡貢财財责責败敗货貨贩販贪貪购購贯貫贵貴费費贺賀赏賞赔賠赖賴赚賺赛賽赞贊赠贈赵趙趋趨跃躍践踐踪蹤车車轨軌转轉轮輪软軟轰轟轻輕载載较較辅輔辆輛辈輩辉輝辞辭达達迁遷迈邁违違连連迟遲逊遜递遞逻邏遗遺邓鄧邮郵邻鄰郑鄭酱醬释釋鉴鑑钉釘钟鐘钢鋼钥鑰铁鐵铜銅银銀锁鎖锅鍋错錯锦錦锻鍛镇鎮镜鏡闪閃闭閉闯闖闲閒闹鬧闻聞阳陽阴陰阶階陆陸陈陳随隨隐隱雾霧静靜韦韋韩韓页頁顶頂项項顾顧顿頓颜顏风風飞飛饭飯饮飲饰飾饱飽馆館驱驅驶駛驻駐驾駕骂罵骗騙鸟鳥鸡雞鸣鳴麦麥黄黃齐齊龙龍'.match(/../g);
  var S2T_MAP = {}; S2T.forEach(function (p) { S2T_MAP[p[0]] = p[1]; });
  A.toTrad = function (s) { return S.lang === 'en' ? s : s.replace(/[一-鿿]/g, function (c) { return S2T_MAP[c] || c; }); };

  var history = [];
  // analysis = true：推演過的問題，只給結論與理由 (小模型資料太多容易亂講)；false：自由聊天，給完整戰情
  function systemPrompt(brief, facts, analysis) {
    if (analysis === 'rules') return S.lang === 'en'
      ? 'You are the strategist of the player in the Three Kingdoms war game "Path of the Hegemon II". Answer the question in 2-3 plain English sentences using ONLY the game rules below. Restate the rules faithfully; do not add effects the rules do not mention.\n\n[Rules]\n' + facts
      : '你是三國戰爭遊戲《霸王之路2》裡替主公出主意的軍師。只能根據下面的【遊戲規則】，用繁體中文 2 到 3 句白話回答問題。照規則的意思說，不可以加上規則裡沒有寫的效果，也不要提到其他武將。\n\n【遊戲規則】\n' + facts;
    if (S.lang === 'en') return analysis
      ? 'You are the strategist of the player (your lord) in the Three Kingdoms war game "Path of the Hegemon II". You already ran the simulations. Answer in 2-4 plain English sentences: say the Conclusion first, then explain it with the numbers under Reasons. Never contradict the Conclusion and never mention units or numbers that are not listed.\n\n' + facts
      : 'You are the strategist advising the player (your lord) in the Three Kingdoms war game "Path of the Hegemon II". Answer in plain English, 2-5 sentences, conclusion first, like a wise but friendly strategist. Use ONLY the report below; copy numbers exactly; never invent units, numbers or rules. If the report does not cover it, say you are not sure.\n\n[Report]\n' + brief + (facts ? '\n' + facts : '');
    return analysis
      ? '你是三國戰爭遊戲《霸王之路2》裡替主公（玩家）出主意的軍師，已經用戰鬥引擎推演完了。請用繁體中文、2 到 4 句白話回答：第一句直接說出【結論】，再用【理由】裡的數字說明為什麼。不可以違背結論，也不可以提到理由裡沒有的武將或數字。\n\n【結論與理由】\n' + facts
      : '你是三國戰爭遊戲《霸王之路2》裡替主公（玩家）出主意的軍師。一律用繁體中文、2 到 5 句、小學生也看得懂的白話回答，先講結論，口吻像足智多謀但親切的三國謀士。' +
        '只能根據下面的【戰情】回答，數字一律照抄，不可以自己編造兵種、數字或規則；戰情裡沒有的就說不確定。\n\n【戰情】\n' + brief + (facts ? '\n' + facts : '');
  }
  A.ask = function (q, r, onText) {
    if (llm.state !== 'ready') return Promise.resolve(null);
    var analysis = r && r.rules ? 'rules' : !!(r && r.llm);
    var msgs = [{ role: 'system', content: systemPrompt(analysis ? '' : A.brief(q), r && (r.rules || r.llm || r.facts), analysis) }]
      .concat(analysis ? [] : history.slice(-4), [{ role: 'user', content: q }]);
    var text = '';
    return llm.engine.chat.completions.create({ messages: msgs, stream: true, temperature: 0.3, max_tokens: 320 }).then(function (stream) {
      var it = stream[Symbol.asyncIterator]();
      function next() {
        return it.next().then(function (x) {
          if (x.done) return;
          var d = x.value.choices && x.value.choices[0] && x.value.choices[0].delta;
          if (d && d.content) { text += d.content; onText(A.toTrad(text)); }
          return next();
        });
      }
      return next();
    }).then(function () {
      text = A.toTrad(text);
      history.push({ role: 'user', content: q }, { role: 'assistant', content: text });
      return text;
    });
  };
  A.stop = function () { if (llm.engine) try { llm.engine.interruptGenerate(); } catch (e) { /* 已經停了 */ } };

  // 沒有 AI 時的開場白與一般回答
  function plainAnswer(q) {
    var hits = A.lookup(q);
    if (hits.length) return hits.join('<br>');
    return L('主公，這個問題在下要開啟「AI 軍師」才能自由回答。不過以下這些我隨時能幫您推演：', 'My lord, I need the AI strategist switched on to answer that freely. These I can work out any time:');
  }

  // ======================= 介面 =======================
  var QUICK = [
    [L('⚔ 排兵布陣', '⚔ Battle plan'), L('這座城要怎麼排兵布陣？', 'How should I deploy against this city?')],
    [L('🍶 酒館誰最好', '🍶 Best recruit'), L('酒館裡哪個武將最值得招募？', 'Who is the best recruit in the tavern?')],
    [L('🚩 哪個陣型', '🚩 Which stance'), L('打這座城用哪個陣型最好？', 'Which stance is best for this city?')],
    [L('🗺 先打哪裡', '🗺 Where first'), L('現在先打哪裡最好？', 'Where should I attack first?')],
    [L('✨ 技能點', '✨ Skill points'), L('技能點要怎麼加？', 'Where should I spend skill points?')],
    [L('📋 隊伍總評', '📋 Team review'), L('我的隊伍有什麼弱點？', 'What are my team\'s weaknesses?')]
  ];
  var ui = null, busy = false;
  function build() {
    var fab = document.createElement('button');
    fab.id = 'adv-fab'; fab.className = 'adv-fab'; fab.hidden = true;
    fab.innerHTML = '🧠 ' + L('軍師', 'Strategist');
    fab.title = L('問軍師：排兵布陣、陣型、酒館武將、技能點', 'Ask the strategist about lineups, stances, recruits and skills');
    var box = document.createElement('section');
    box.id = 'adv'; box.className = 'adv'; box.hidden = true;
    box.innerHTML =
      '<header><b>🧠 ' + L('軍師帳', 'Strategist') + '</b><span id="adv-status" class="adv-status"></span><button class="tiny" data-adv="close">✕</button></header>' +
      '<div id="adv-ai" class="adv-ai"></div>' +
      '<div id="adv-log" class="adv-log"></div>' +
      '<div class="adv-quick">' + QUICK.map(function (q, i) { return '<button class="tiny" data-quick="' + i + '">' + q[0] + '</button>'; }).join('') + '</div>' +
      '<form id="adv-form" class="adv-form"><input id="adv-in" autocomplete="off" maxlength="200" placeholder="' + L('問軍師，例如：張飛值得招募嗎？打許昌用什麼陣？', 'Ask, e.g. Is Zhang Fei worth hiring? Which stance for Xuchang?') + '">' +
      '<button type="submit" id="adv-send">' + L('問', 'Ask') + '</button></form>';
    document.body.appendChild(fab);
    document.body.appendChild(box);
    ui = { fab: fab, box: box, log: box.querySelector('#adv-log'), ai: box.querySelector('#adv-ai'), status: box.querySelector('#adv-status'), input: box.querySelector('#adv-in'), send: box.querySelector('#adv-send') };
    fab.addEventListener('click', function () { box.hidden = !box.hidden; if (!box.hidden) { greet(); ui.input.focus(); } });
    box.addEventListener('click', onClick);
    box.querySelector('#adv-form').addEventListener('submit', function (e) { e.preventDefault(); var q = ui.input.value.trim(); if (q && !busy) { ui.input.value = ''; askQ(q); } });
    // 只在營地顯示
    var camp = document.getElementById('camp');
    function sync() { var on = camp && !camp.hidden && !!H() && !!prof(); fab.hidden = !on; if (!on) box.hidden = true; }
    if (camp) new MutationObserver(sync).observe(camp, { attributes: true, attributeFilter: ['hidden'] });
    setInterval(sync, 1500);
    sync();
    renderAI();
  }
  var greeted = false;
  function greet() {
    if (greeted) return; greeted = true;
    say('adv', L('主公，在下在此候命。排兵布陣、陣型、酒館裡的武將、技能點，都可以問我。推演用的是真正的戰鬥引擎，數字是代打出來的。', 'At your service, my lord. Ask me about lineups, stances, tavern recruits or skill points. My numbers come from real auto-battles.'));
    if (store('model') && llm.state === 'off') A.webgpu().then(function (g) { if (g) startModel(store('model')); });   // 之前開過：自動從快取載入
  }
  function renderAI() {
    if (!ui) return;
    var st = llm.state, h;
    if (st === 'ready') h = '✅ ' + L('AI 軍師已就位（', 'AI strategist ready (') + llm.model + L('，在你的電腦上運算）', ', running on your device)') + ' <button class="tiny" data-adv="unload">' + L('關閉', 'Turn off') + '</button>';
    else if (st === 'loading') h = '⏳ ' + L('載入 AI 模型中… ', 'Loading model… ') + Math.round(llm.progress * 100) + '%<div class="adv-bar"><i style="width:' + Math.round(llm.progress * 100) + '%"></i></div><small class="muted">' + esc(llm.text || '') + '</small>';
    else if (st === 'unsupported') h = '⚠ ' + L('這個瀏覽器不支援 WebGPU，AI 軍師無法開啟（請用電腦版 Chrome 或 Edge）。推演功能照常可用。', 'This browser has no WebGPU, so the AI strategist cannot run (use desktop Chrome or Edge). Simulations still work.');
    else h = (st === 'error' ? '⚠ ' + L('載入失敗：', 'Load failed: ') + esc(llm.text) + '<br>' : '') +
      L('🤖 開啟 AI 軍師：在你的瀏覽器裡跑語言模型，不用帳號、不上傳存檔。第一次要下載模型檔，之後離線也能用。', '🤖 Turn on the AI strategist: a language model runs in your browser. No account, nothing uploaded. The model downloads once, then works offline.') +
      '<br><select id="adv-model">' + A.MODELS.map(function (m) { return '<option value="' + m.id + '"' + (m.id === (store('model') || 'Qwen2.5-1.5B-Instruct') ? ' selected' : '') + '>' + m.name + '・' + m.size + '</option>'; }).join('') + '</select> ' +
      '<button class="tiny" data-adv="load">' + L('下載並開啟', 'Download & start') + '</button>';
    ui.ai.innerHTML = h;
    ui.status.textContent = st === 'ready' ? 'AI' : L('推演', 'sim');
  }
  function startModel(id) { A.loadModel(id).catch(function () { /* 狀態已顯示 */ }); }
  function onClick(e) {
    var b = e.target.closest('button'); if (!b) return;
    var d = b.dataset;
    if (d.adv === 'close') ui.box.hidden = true;
    else if (d.adv === 'load') startModel(ui.box.querySelector('#adv-model').value);
    else if (d.adv === 'unload') { try { llm.engine.unload(); } catch (err) { /* 已經關了 */ } llm.engine = null; llm.state = 'off'; store('model', ''); renderAI(); }
    else if (d.adv === 'stop') A.stop();
    else if (d.quick != null && !busy) askQ(QUICK[Number(d.quick)][1]);
    else if (d.act != null) {
      var act = actions[Number(d.act)]; if (!act || act.done) return;
      act.done = true; b.disabled = true;
      var msg = act.run();
      say('adv', '✔ ' + (msg || L('完成', 'Done')));
    }
  }
  var actions = [];
  function say(who, html) {
    var el = document.createElement('div');
    el.className = 'adv-msg from-' + who;
    el.innerHTML = html;
    ui.log.appendChild(el);
    ui.log.scrollTop = ui.log.scrollHeight;
    return el;
  }
  function setBusy(on) { busy = on; ui.send.disabled = on; Array.prototype.forEach.call(ui.box.querySelectorAll('[data-quick]'), function (b) { b.disabled = on; }); }
  function askQ(q) {
    say('me', esc(q));
    setBusy(true);
    var el = say('adv', '<span class="muted">' + L('推演中…', 'Simulating…') + '</span>');
    A.analyze(q, function (f) { el.innerHTML = '<span class="muted">' + L('推演中… ', 'Simulating… ') + Math.round(f * 100) + '%</span>'; })
      .then(function (r) {
        var card = r && (!r.plain || llm.state === 'ready') ? '<div class="adv-card"><h4>' + esc(r.title || '') + '</h4>' + r.html + (r.actions.length ? '<p class="adv-acts">' + r.actions.map(function (a) {
          actions.push(a); return '<button class="tiny primary" data-act="' + (actions.length - 1) + '">' + esc(a.label) + '</button>';
        }).join(' ') + '</p>' : '') + '</div>' : '';
        if (llm.state === 'ready') {
          el.innerHTML = '<p class="adv-say"><span class="muted">' + L('軍師思索中…', 'Thinking…') + '</span> <button class="tiny" data-adv="stop">' + L('停', 'Stop') + '</button></p>' + card;
          var p = el.querySelector('.adv-say');
          ui.log.scrollTop = Math.max(0, el.offsetTop - ui.log.offsetTop - 40);
          return A.ask(q, r, function (t) { p.innerHTML = esc(t).replace(/\n/g, '<br>'); })
            .catch(function (err) { p.innerHTML = '⚠ ' + esc(err.message || err); });
        }
        el.innerHTML = r && !r.plain ? card : '<p>' + plainAnswer(q) + '</p>' + (A.lookup(q).length ? '' : '<p class="adv-acts">' + QUICK.map(function (x, i) { return '<button class="tiny" data-quick="' + i + '">' + x[0] + '</button>'; }).join(' ') + '</p>');
      })
      .catch(function (err) { if (err && err.message === 'cancel') return; el.innerHTML = '⚠ ' + esc(err && err.message || err); console.error(err); })
      .then(function () { setBusy(false); ui.log.scrollTop = Math.max(0, el.offsetTop - ui.log.offsetTop - 40); });   // 捲到這次回答的開頭
  }
  A.askQ = function (q) { if (!ui) return; ui.box.hidden = false; greet(); askQ(q); };   // 測試用

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
  }
})(window.Sango);
