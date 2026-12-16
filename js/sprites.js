/*
 * 點陣圖資料 (16x16 單位、24x24 頭像)，皆面向右；左右翻轉在繪製時處理。
 * 調色盤字元：o 輪廓 a 盔甲 b 盔甲陰影 s 皮膚 w 金屬 k 木柄 h 馬 H 馬陰影 y 金飾
 */
(function (S) {
  'use strict';

  var COMMON = { s: '#f8b878', w: '#ffffff', k: '#a05818', y: '#f8d838',
                 r: '#d8a050', R: '#8a5a24', p: '#f8d020', n: '#2a2a38', N: '#4a4a5a', e: '#a0a8b8', E: '#686e80', t: '#f8f0d8' };

  S.SIDE_PALETTES = [
    { o: '#2e1e12', a: '#f0f0f8', b: '#6888e8', h: '#b87030', H: '#683810' },
    { o: '#3a1206', a: '#e04020', b: '#f8b070', h: '#b87030', H: '#683810' }
  ];
  var GENERAL_HORSE = { h: '#f0f0f0', H: '#8890a0' };

  // 替換最後幾列 (腳) 產生走路第二格
  function withRows(base, start, rows) {
    var out = base.slice();
    for (var i = 0; i < rows.length; i++) out[start + i] = rows[i];
    return out;
  }

  var SPEAR = [
    '...........w....',
    '..........www...',
    '...........k....',
    '....ooo....k....',
    '...oaaao...k....',
    '...osssoo..k....',
    '....ssso...k....',
    '...oaaaasssk....',
    '..oabaaao..k....',
    '..oabaaao..k....',
    '...oaaao...k....',
    '...obbbo...k....',
    '...oo.oo...k....',
    '...oo.oo........',
    '..ooo.ooo.......',
    '................'
  ];

  var ARCHER = [
    '................',
    '...........k....',
    '....ooo.....k...',
    '...oaaao.....k..',
    '...osssoo....k..',
    '....ssso......k.',
    '...oaaaasssswwk.',
    '..oabaaao.....k.',
    '..oabaaao....k..',
    '...oaaao.....k..',
    '...obbbo....k...',
    '...oo.oo...k....',
    '...oo.oo........',
    '..ooo.ooo.......',
    '................',
    '................'
  ];

  var CAVALRY = [
    '.......ooo......',
    '......oaaao...w.',
    '......osssoo..k.',
    '.......ssso..k..',
    '......oaaassk...',
    '.....oabaaaok.oo',
    '.....oaaaaaoohHo',
    '..o.oobbbbbohhHo',
    '.oHohhhhhhhhhhho',
    '.oHhhhhhhhhhhoo.',
    '..ohhhhhhhhhho..',
    '...ohhhoooohhho.',
    '...ohoho..ohoho.',
    '...ohoho..ohoho.',
    '...ooooo..ooooo.',
    '................'
  ];
  // 奔跑：四條腿保持筆直，前後各有一條抬起 (短一格)
  var CAVALRY_LEGS = [
    '...ohoho..ohoho.',
    '...ohooo..oooho.',
    '...ooo......ooo.'
  ];

  var GENERAL = withRows(CAVALRY, 0, [
    '......yoooy.....',
    '......oyyyo...y.'
  ]);

  S.SPRITE_DATA = {
    spear:   [SPEAR, withRows(SPEAR, 12, ['...oooo....k....', '...oo..oo.......', '..oo....oo......'])],
    archer:  [ARCHER, withRows(ARCHER, 11, ['...oooo....k....', '...oo..oo.......', '..oo....oo......'])],
    cavalry: [CAVALRY, withRows(CAVALRY, 12, CAVALRY_LEGS)],
    general: [GENERAL, withRows(GENERAL, 12, CAVALRY_LEGS)],
    wolf: [[
      '................',
      '................',
      '................',
      '...........o.o..',
      '..........ofofo.',
      '..........offffo',
      'o.........offefo',
      'of.oooooooffffnn',
      'offffffffffffoo.',
      '.offfffffffffo..',
      '..offfffffffdo..',
      '..odffdddffddo..',
      '..of.of...of.of.',
      '..of.of...of.of.',
      '..oo.oo...oo.oo.',
      '................'
    ], [
      '................',
      '................',
      '................',
      '...........o.o..',
      '..........ofofo.',
      '..........offffo',
      'o.........offefo',
      'of.oooooooffffnn',
      'offffffffffffoo.',
      '.offfffffffffo..',
      '..offfffffffdo..',
      '..odffdddffddo..',
      '..of..of.of..of.',
      '..of..of.of..of.',
      '..oo..oo.oo..oo.',
      '................'
    ]],
    boar: [[
      '................',
      '................',
      '................',
      '................',
      '....o.o.o.o.....',
      '...oddddddddoo..',
      '..odddddddddddo.',
      '.oddddddddddeddo',
      '.odddddddddddddn',
      '.oddddddddddddtn',
      '..oddddddddddto.',
      '..oddddddddddo..',
      '...od.od..od.od.',
      '...od.od..od.od.',
      '...oo.oo..oo.oo.',
      '................'
    ], [
      '................',
      '................',
      '................',
      '................',
      '....o.o.o.o.....',
      '...oddddddddoo..',
      '..odddddddddddo.',
      '.oddddddddddeddo',
      '.odddddddddddddn',
      '.oddddddddddddtn',
      '..oddddddddddto.',
      '..oddddddddddo..',
      '...od..od.od..od',
      '...od..od.od..od',
      '...oo..oo.oo..oo',
      '................'
    ]],
    bear: [[
      '................',
      '................',
      '...........oo...',
      '..........odoo..',
      '....oooooodddoo.',
      '...oddddddddedo.',
      '..odddddddddddno',
      '.oddddddddddddo.',
      '.odddddddddddo..',
      '.odddddddddddo..',
      '.oddddddddddddo.',
      '.oddddddddddddo.',
      '..odd.odd.odd.o.',
      '..odd.odd.odd.o.',
      '..ooo.ooo.ooo...',
      '................'
    ], [
      '................',
      '................',
      '...........oo...',
      '..........odoo..',
      '....oooooodddoo.',
      '...oddddddddedo.',
      '..odddddddddddno',
      '.oddddddddddddo.',
      '.odddddddddddo..',
      '.odddddddddddo..',
      '.oddddddddddddo.',
      '.oddddddddddddo.',
      '..odd..odd.odd..',
      '..odd..odd.odd..',
      '..ooo..ooo.ooo..',
      '................'
    ]],
    deer: [[
      '..........t.t...',
      '..........tt.t..',
      '...........tt...',
      '..........offo..',
      '..........ofeo..',
      '..........offnn.',
      '.w.......offo...',
      'owoooooooffo....',
      '.offffffffffo...',
      '.offffffffffo...',
      '..offffffffo....',
      '..of.of..of.of..',
      '..of.of..of.of..',
      '..of.of..of.of..',
      '..oo.oo..oo.oo..',
      '................'
    ], [
      '..........t.t...',
      '..........tt.t..',
      '...........tt...',
      '..........offo..',
      '..........ofeo..',
      '..........offnn.',
      '.w.......offo...',
      'owoooooooffo....',
      '.offffffffffo...',
      '.offffffffffo...',
      '..offffffffo....',
      '..of.of..of.of..',
      '..of..of.of..of.',
      '..of..of.of..of.',
      '..oo..oo.oo..oo.',
      '................'
    ]]
  };

  // 動物 (探索模式的野外)：毛色固定，不分陣營

  // ---- 敵軍特殊兵種與新的野獸 ----
  S.SPRITE_DATA.rattan = [[
      '...........w....',
      '..........www...',
      '...........k....',
      '....ooo....k....',
      '...oaaao...k....',
      '...osssoo..k....',
      '....ssso...k....',
      '...orRrRsssk....',
      '..orRrRro..k....',
      '..oRrRrRo..k....',
      '..orRrRro..k....',
      '...obbbo...k....',
      '...oR.Ro...k....',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], [
      '...........w....',
      '..........www...',
      '...........k....',
      '....ooo....k....',
      '...oaaao...k....',
      '...osssoo..k....',
      '....ssso...k....',
      '...orRrRsssk....',
      '..orRrRro..k....',
      '..oRrRrRo..k....',
      '..orRrRro..k....',
      '...obbbo...k....',
      '...oRooRo..k....',
      '...oo..oo.......',
      '..oo....oo......',
      '................'
    ]];

  // ---- 職業各自的外觀 (soldiers.js 的 S.CLASSES)：盾兵舉大盾、戟兵的月牙戟、弩兵端弩、謀士綸巾羽扇、重騎披馬鎧、弓騎持弓 ----
  var CLS_WALK = ['...oooo....k....', '...oo..oo.......', '..oo....oo......'], CAV_LEGS_AT = 12;
  S.SPRITE_DATA.shield = [[
      '................',
      '................',
      '................',
      '....ooo.........',
      '...oaaao........',
      '...osssoo.oooo..',
      '....ssso.obbbbo.',
      '...oaaaasobyybo.',
      '..oabaaaoobyybo.',
      '..oabaaaoobbbbo.',
      '...oaaao.obbbbo.',
      '...obbbo.obbbbo.',
      '...oo.oo..oooo..',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], withRows([
      '................',
      '................',
      '................',
      '....ooo.........',
      '...oaaao........',
      '...osssoo.oooo..',
      '....ssso.obbbbo.',
      '...oaaaasobyybo.',
      '..oabaaaoobyybo.',
      '..oabaaaoobbbbo.',
      '...oaaao.obbbbo.',
      '...obbbo.obbbbo.',
      '...oo.oo..oooo..',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], 12, ['...oooo...oooo..', '...oo..oo.......', '..oo....oo......'])];
  S.SPRITE_DATA.halberd = [[
      '...........w....',
      '..........wwww..',
      '...........kww..',
      '....oyo....kw...',
      '...oaaao...k....',
      '...osssoo..k....',
      '....ssso...k....',
      '...oaaaasssk....',
      '..oabaaao..k....',
      '..oabaaao..k....',
      '...oaaao...k....',
      '...obbbo...k....',
      '...oo.oo...k....',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], withRows([
      '...........w....',
      '..........wwww..',
      '...........kww..',
      '....oyo....kw...',
      '...oaaao...k....',
      '...osssoo..k....',
      '....ssso...k....',
      '...oaaaasssk....',
      '..oabaaao..k....',
      '..oabaaao..k....',
      '...oaaao...k....',
      '...obbbo...k....',
      '...oo.oo...k....',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], 12, CLS_WALK)];
  S.SPRITE_DATA.crossbow = [[
      '................',
      '................',
      '................',
      '...ooooo........',
      '....oaaao.......',
      '...osssoo....k..',
      '....ssso.....k..',
      '...oaaaasskkkkw.',
      '..oabaaao....k..',
      '..oabaaao....k..',
      '...oaaao........',
      '...obbbo........',
      '...oo.oo........',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], withRows([
      '................',
      '................',
      '................',
      '...ooooo........',
      '....oaaao.......',
      '...osssoo....k..',
      '....ssso.....k..',
      '...oaaaasskkkkw.',
      '..oabaaao....k..',
      '..oabaaao....k..',
      '...oaaao........',
      '...obbbo........',
      '...oo.oo........',
      '...oo.oo........',
      '..ooo.ooo.......',
      '................'
    ], 12, ['...oooo.........', '...oo..oo.......', '..oo....oo......'])];
  S.SPRITE_DATA.strategist = [[
      '................',
      '................',
      '....nnn.........',
      '...onnno........',
      '...osssoo.......',
      '....ssso...tt...',
      '...oaaaao.tttt..',
      '..oaaaaaosstt...',
      '..oayaaao.k.....',
      '..oaaaaao.......',
      '..oabaaao.......',
      '..oaaaaao.......',
      '.oaaaaaaao......',
      '.oabaaabao......',
      '.ooooooooo......',
      '................'
    ], [
      '................',
      '................',
      '....nnn.........',
      '...onnno........',
      '...osssoo..tt...',
      '....ssso..tttt..',
      '...oaaaao.stt...',
      '..oaaaaaos......',
      '..oayaaao.k.....',
      '..oaaaaao.......',
      '..oabaaao.......',
      '..oaaaaao.......',
      '.oaaaaaaao......',
      '.oabaaabao......',
      '.ooooooooo......',
      '................'
    ]];
  S.SPRITE_DATA.heavycav = [[
      '.......oyo......',
      '......oaaao...w.',
      '......osssoo..w.',
      '.......ssso..k..',
      '......oaaassk...',
      '.....oabaaaok.oo',
      '.....oaaaaaoowHo',
      '..o.oobbbbbohwHo',
      '.oHobbbbbbbbbbho',
      '.oHhbababababoo.',
      '..ohbbbbbbbbbo..',
      '...ohhhoooohhho.',
      '...ohoho..ohoho.',
      '...ohoho..ohoho.',
      '...ooooo..ooooo.',
      '................'
    ], withRows([
      '.......oyo......',
      '......oaaao...w.',
      '......osssoo..w.',
      '.......ssso..k..',
      '......oaaassk...',
      '.....oabaaaok.oo',
      '.....oaaaaaoowHo',
      '..o.oobbbbbohwHo',
      '.oHobbbbbbbbbbho',
      '.oHhbababababoo.',
      '..ohbbbbbbbbbo..',
      '...ohhhoooohhho.',
      '...ohoho..ohoho.',
      '...ohoho..ohoho.',
      '...ooooo..ooooo.',
      '................'
    ], CAV_LEGS_AT, CAVALRY_LEGS)];
  S.SPRITE_DATA.horsearcher = [[
      '.......ooo...k..',
      '......oaaao...k.',
      '......osssoosskk',
      '.......ssso...k.',
      '......oaaas..k..',
      '.....oabaaao..oo',
      '.....oaaaaaoohHo',
      '..o.oobbbbbohhHo',
      '.oHohhhhhhhhhhho',
      '.oHhhhhhhhhhhoo.',
      '..ohhhhhhhhhho..',
      '...ohhhoooohhho.',
      '...ohoho..ohoho.',
      '...ohoho..ohoho.',
      '...ooooo..ooooo.',
      '................'
    ], withRows([
      '.......ooo...k..',
      '......oaaao...k.',
      '......osssoosskk',
      '.......ssso...k.',
      '......oaaas..k..',
      '.....oabaaao..oo',
      '.....oaaaaaoohHo',
      '..o.oobbbbbohhHo',
      '.oHohhhhhhhhhhho',
      '.oHhhhhhhhhhhoo.',
      '..ohhhhhhhhhho..',
      '...ohhhoooohhho.',
      '...ohoho..ohoho.',
      '...ohoho..ohoho.',
      '...ooooo..ooooo.',
      '................'
    ], CAV_LEGS_AT, CAVALRY_LEGS)];
  S.SPRITE_DATA.sorcerer = [[
      '................',
      '...........y....',
      '....ooo...yyy...',
      '...oppppo..y....',
      '...osssoo..k....',
      '....ssso...k....',
      '...oaaaasssk....',
      '..oaaaaao..k....',
      '..oapaaao..k....',
      '..oaaaaao..k....',
      '..oabaaao..k....',
      '..oaaaaao..k....',
      '.oaaaaaaao.k....',
      '.oabaaabao......',
      '.ooooooooo......',
      '................'
    ], [
      '................',
      '..........w.w...',
      '....ooo...ywy...',
      '...oppppo.wyw...',
      '...osssoo..k....',
      '....ssso...k....',
      '...oaaaasssk....',
      '..oaaaaao..k....',
      '..oapaaao..k....',
      '..oaaaaao..k....',
      '..oabaaao..k....',
      '..oaaaaao..k....',
      '.oaaaaaaao.k....',
      '.oabaaabao......',
      '.ooooooooo......',
      '................'
    ]];
  S.SPRITE_DATA.assassin = [[
      '................',
      '................',
      '....ooo.........',
      '...onnno........',
      '...onssoo.......',
      '....ssso........',
      '...onnnaaa......',
      '..onNnnno.w.....',
      '..onNnnnsww.....',
      '...onnno........',
      '...oNNNo........',
      '..onn.nno.......',
      '..on...no.......',
      '.oo.....oo......',
      '................',
      '................'
    ], [
      '................',
      '................',
      '....ooo.........',
      '...onnno........',
      '...onssoo.......',
      '....ssso........',
      '...onnnaaa......',
      '..onNnnno.w.....',
      '..onNnnnsww.....',
      '...onnno........',
      '...oNNNo........',
      '...onnno........',
      '...on.no........',
      '...oo.oo........',
      '................',
      '................'
    ]];
  S.SPRITE_DATA.elephant = [[
      '................',
      '......oaao......',
      '.....oabaao.....',
      '....oooooooo....',
      '...oeeeeeeeeo...',
      '..oeeeeeeeeeeoo.',
      '.oeeeeeeeeeeeeeo',
      '.oeeeeeeeeeeoeo.',
      '.oeeeeeeeeeeeeet',
      '.oEeeeeeeeeeeeeo',
      '..oEeeeeeeeeeoeo',
      '..oeEEEEEEEEo.eo',
      '..oeeo.oeeo..eo.',
      '..oeeo.oeeo..o..',
      '..oooo.oooo.....',
      '................'
    ], [
      '................',
      '......oaao......',
      '.....oabaao.....',
      '....oooooooo....',
      '...oeeeeeeeeo...',
      '..oeeeeeeeeeeoo.',
      '.oeeeeeeeeeeeeeo',
      '.oeeeeeeeeeeoeo.',
      '.oeeeeeeeeeeeeet',
      '.oEeeeeeeeeeeeeo',
      '..oEeeeeeeeeeoeo',
      '..oeEEEEEEEEo.eo',
      '..oeeo..oeeo.eo.',
      '..oeeo..oeeo.o..',
      '..oooo..oooo....',
      '................'
    ]];
  S.SPRITE_DATA.tiger = [[
      '................',
      '................',
      '................',
      '................',
      '..........ooo...',
      '.........offfo..',
      'o........ofefwo.',
      'fo.ooooooffffwo.',
      'ofofffdffdffffo.',
      '.offdffdffdffo..',
      '..offffffffffo..',
      '..owffwwffwwfo..',
      '..of..of.of..of.',
      '..of..of.of..of.',
      '..oo..oo.oo..oo.',
      '................'
    ], [
      '................',
      '................',
      '................',
      '................',
      '..........ooo...',
      '.........offfo..',
      'o........ofefwo.',
      'fo.ooooooffffwo.',
      'ofofffdffdffffo.',
      '.offdffdffdffo..',
      '..offffffffffo..',
      '..owffwwffwwfo..',
      '..of...of.of.of.',
      '..of...of.of.of.',
      '..oo...oo.oo.oo.',
      '................'
    ]];
  S.SPRITE_DATA.snake = [[
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '..........ooo...',
      '.........oggeo..',
      '..ooo....ogggot.',
      '.ogggo..ogGgo...',
      'ogGgggooggGo....',
      'oggoGgggggo.....',
      '.oo.ooooooo.....',
      '................'
    ], [
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '.........ooo....',
      '........oggeo...',
      '.ooo....ogggo...',
      'ogggo..ogGgo....',
      'gGgggooggGo.....',
      'ggoGgggggo......',
      'oo.ooooooo......',
      '................'
    ]];

  var ANIMAL_PALETTES = {
    wolf: { o: '#202020', f: '#909098', d: '#606068', e: '#f8d838', n: '#202020' },
    boar: { o: '#201008', d: '#6a4020', e: '#f84020', n: '#c08060', t: '#f8f0d0' },
    bear: { o: '#100804', d: '#4a2a14', e: '#f8f0d0', n: '#201008' },
    deer: { o: '#382010', f: '#c08040', e: '#202020', n: '#382010', t: '#e8d8b0', w: '#ffffff' },
    tiger: { o: '#201008', f: '#e89030', d: '#2a1a10', e: '#f8e838', w: '#fff4e0' },
    snake: { o: '#102008', g: '#68b040', G: '#386820', e: '#f84030', t: '#f84060' }
  };


  // 頭像：O 輪廓 H 頭盔 h 頭盔飾 S 臉 E 眼 M 嘴 B 鬍鬚 A 鎧甲 a 鎧甲紋
  S.PORTRAIT_DATA = [
    '........OOOOOOOO........',
    '......OOHHHHHHHHOO......',
    '.....OHHHHhhhhHHHHO.....',
    '....OHHHHHHHHHHHHHHO....',
    '....OHHHHHHHHHHHHHHO....',
    '...OHHOOOOOOOOOOOOHHO...',
    '...OHOSSSSSSSSSSSSOHO...',
    '...OHOSSSSSSSSSSSSOHO...',
    '...OHOSOOOSSSSOOOSOHO...',
    '...OHOSSEESSSSEESSOHO...',
    '...OHOSSSSSSSSSSSSOHO...',
    '...OHOSSSSSOOSSSSSOHO...',
    '...OHOSSSSSSSSSSSSOHO...',
    '...OHOSBSSSSSSSSBSOHO...',
    '...OHOSBBSMMMMSBBSOHO...',
    '...OHOSBBBBBBBBBBSOHO...',
    '...OHHOSBBBBBBBBSOHHO...',
    '....OHHOSBBBBBBSOHHO....',
    '.....OHHOOBBBBOOHHO.....',
    '....OOAAAOOOOOOAAAOO....',
    '..OOAAAAAAAAAAAAAAAAOO..',
    '.OAAAAaAAAAAAAAAAaAAAAO.',
    'OAAAAAaAAAAAAAAAAaAAAAAO',
    'OAAAAAaAAAAAAAAAAaAAAAAO'
  ];

  function merge() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      for (var k in arguments[i]) out[k] = arguments[i][k];
    }
    return out;
  }

  function paint(rows, pal, solid) {
    var c = document.createElement('canvas');
    c.width = rows[0].length;
    c.height = rows.length;
    var g = c.getContext('2d');
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < rows[y].length; x++) {
        var ch = rows[y][x];
        if (ch === '.') continue;
        var col = solid || pal[ch];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  // 回傳 sprites[side][type] = { frames: [canvas...], flash: [canvas...] }
  S.buildSprites = function () {
    var out = [{}, {}];
    for (var side = 0; side < 2; side++) {
      for (var type in S.SPRITE_DATA) {
        var pal = ANIMAL_PALETTES[type] || merge(COMMON, S.SIDE_PALETTES[side], type === 'general' ? GENERAL_HORSE : {});
        var data = S.SPRITE_DATA[type];
        out[side][type] = {
          frames: data.map(function (r) { return paint(r, pal); }),
          flash: data.map(function (r) { return paint(r, null, '#ffffff'); })
        };
      }
    }
    return out;
  };

  // 營舍、酒館卡片上的小圖示 (我軍配色，放大 2 倍)
  var iconCache = {};
  S.classIcon = function (cls) {
    if (iconCache[cls]) return iconCache[cls];
    var data = S.SPRITE_DATA[cls] || S.SPRITE_DATA[(S.CLASSES[cls] || {}).type] || S.SPRITE_DATA.spear;
    var src = paint(data[0], merge(COMMON, S.SIDE_PALETTES[0]));
    var c = document.createElement('canvas'); c.width = c.height = 32;
    var g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0, 32, 32);
    return (iconCache[cls] = c.toDataURL());
  };

  S.buildPortrait = function (side, army) {
    var sp = S.SIDE_PALETTES[side];
    var skin = '#f0a040';
    var pal = {
      O: '#000000', H: side === 0 ? '#f0f0f8' : '#f8d0a0', h: sp.b,
      S: skin, E: '#000000', M: '#802000', B: army.beard || skin,
      A: sp.b, a: sp.o
    };
    return paint(S.PORTRAIT_DATA, pal);
  };
})(window.Sango);
