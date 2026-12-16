/*
 * 霸王之路2 — 天下大地圖
 *   中國大陸上的城池與關隘 (依經緯度擺放)、各路諸侯、道路；你的軍隊一城一城打過去
 *   S.World.create(diff)      新的天下 (存進 profile.world)
 *   S.World.stage(w, id, ...) 攻打某座城時的敵軍 (給戰鬥引擎用，格式同原本的關卡)
 *   S.World.tick(w)           過一個月：收稅、諸侯互相攻伐、敵軍來犯
 *   S.World.draw(cv, w, ui)   畫地圖；S.World.at(w, x, y) 點到哪座城
 */
(function (S) {
  'use strict';

  var MW = 1000, MH = 800;                       // 地圖座標
  function px(lon) { return (lon - 97) * 34; }
  function py(lat) { return (43 - lat) * 33; }

  // ---- 諸侯：君主 + 部將 [名字, 體力, 武力, 智力, 統率, 鬍子] ----
  // kinds：這一路軍隊常帶的特殊兵種
  var F = {
    player:  { name: '義軍', color: '#f0d848', officers: [] },
    dong:    { name: '董卓', color: '#7a4aa0', kinds: ['cavalry', 'assassin'],
               officers: [['董卓', 80, 86, 50, 78, '#202020'], ['呂布', 98, 100, 30, 86, null], ['李傕', 78, 76, 30, 60, '#302010'], ['郭汜', 76, 74, 28, 58, '#302018'], ['華雄', 80, 86, 35, 60, '#282018'], ['徐榮', 76, 78, 55, 72, null], ['張濟', 70, 72, 40, 62, '#403020'], ['牛輔', 72, 70, 30, 56, '#302010']] },
    yuan:    { name: '袁紹', color: '#c47838', kinds: ['cavalry', 'archer'],
               officers: [['袁紹', 80, 70, 72, 82, '#302820'], ['顏良', 85, 92, 35, 66, '#302010'], ['文醜', 85, 90, 30, 70, '#201810'], ['張郃', 85, 88, 60, 80, null], ['高覽', 80, 82, 40, 68, '#403020'], ['麴義', 78, 80, 50, 76, '#302010'], ['田豐', 55, 30, 92, 70, '#c8c8c8']] },
    cao:     { name: '曹操', color: '#3a62b8', kinds: ['cavalry', 'spear'],
               officers: [['曹操', 82, 72, 92, 96, '#282018'], ['夏侯惇', 90, 90, 58, 86, '#181818'], ['夏侯淵', 85, 88, 55, 82, '#282018'], ['曹仁', 85, 84, 62, 88, '#302010'], ['典韋', 95, 96, 30, 60, '#201810'], ['李典', 75, 76, 72, 78, null], ['樂進', 80, 84, 50, 74, '#302010']] },
    zan:     { name: '公孫瓚', color: '#d8d8e0', kinds: ['cavalry', 'cavalry'],
               officers: [['公孫瓚', 82, 84, 58, 80, '#403020'], ['嚴綱', 70, 72, 40, 60, '#302010'], ['田楷', 68, 66, 50, 60, null], ['單經', 66, 68, 36, 56, '#302010']] },
    du:      { name: '公孫度', color: '#4a9a9a', kinds: ['cavalry', 'archer'],
               officers: [['公孫度', 75, 70, 68, 74, '#302820'], ['柳毅', 65, 64, 50, 58, null], ['陽儀', 64, 62, 52, 56, '#403020']] },
    kong:    { name: '孔融', color: '#90b8d8', kinds: ['archer'],
               officers: [['孔融', 55, 40, 88, 55, '#c8c8c8'], ['武安國', 78, 82, 30, 56, '#201810'], ['太史慈', 92, 94, 66, 82, null]] },
    yellow:  { name: '黃巾', color: '#a8a030', kinds: ['sorcerer', 'sorcerer', 'spear'],
               officers: [['張燕', 78, 80, 52, 70, '#302010'], ['波才', 70, 72, 48, 60, '#403020'], ['何儀', 68, 70, 30, 52, '#302010'], ['管亥', 80, 84, 25, 55, '#201810'], ['裴元紹', 66, 68, 28, 48, null]] },
    ma:      { name: '馬騰', color: '#8a6a50', kinds: ['cavalry', 'cavalry', 'cavalry'],
               officers: [['馬騰', 84, 86, 50, 82, '#302010'], ['馬超', 95, 97, 45, 80, null], ['韓遂', 76, 74, 70, 78, '#c8c8c8'], ['龐德', 88, 92, 60, 78, '#201810'], ['閻行', 80, 86, 50, 66, '#302010']] },
    lu:      { name: '張魯', color: '#8aa860', kinds: ['sorcerer', 'archer'],
               officers: [['張魯', 65, 50, 78, 70, '#403020'], ['楊昂', 70, 72, 40, 60, '#302010'], ['楊任', 72, 74, 48, 64, null], ['張衛', 70, 72, 42, 60, '#302010']] },
    zhang:   { name: '劉璋', color: '#4aa888', kinds: ['archer', 'spear'],
               officers: [['劉璋', 60, 40, 60, 55, null], ['張任', 85, 86, 72, 84, '#201810'], ['嚴顏', 84, 84, 66, 80, '#c8c8c8'], ['冷苞', 72, 74, 40, 60, '#302010'], ['吳懿', 76, 72, 64, 74, '#302010'], ['李嚴', 78, 76, 74, 78, null]] },
    meng:    { name: '孟獲', color: '#9a6030', kinds: ['elephant', 'rattan', 'rattan'],
               officers: [['孟獲', 90, 88, 40, 70, '#201810'], ['祝融', 84, 86, 40, 62, null], ['兀突骨', 96, 90, 10, 60, '#302010'], ['木鹿大王', 80, 78, 60, 64, '#c8c8c8'], ['孟優', 74, 70, 40, 52, '#302010']] },
    shu:     { name: '袁術', color: '#c04a88', kinds: ['spear', 'archer'],
               officers: [['袁術', 68, 60, 62, 64, '#302820'], ['紀靈', 75, 82, 42, 70, null], ['張勳', 68, 66, 46, 62, '#302010'], ['橋蕤', 70, 68, 40, 60, '#403020'], ['雷薄', 68, 70, 34, 56, '#302010']] },
    tao:     { name: '陶謙', color: '#7a90c0', kinds: ['spear'],
               officers: [['陶謙', 60, 40, 64, 60, '#c8c8c8'], ['臧霸', 82, 84, 50, 76, '#201810'], ['曹豹', 68, 64, 30, 50, '#302010']] },
    biao:    { name: '劉表', color: '#3a9a5a', kinds: ['archer', 'archer', 'spear'],
               officers: [['劉表', 65, 46, 74, 70, '#c8c8c8'], ['蔡瑁', 72, 68, 70, 78, '#302010'], ['文聘', 84, 84, 62, 82, null], ['黃祖', 70, 66, 48, 68, '#403020'], ['黃忠', 90, 94, 60, 82, '#d8d8d8'], ['魏延', 86, 90, 60, 78, '#201810'], ['劉磐', 78, 80, 40, 64, null], ['邢道榮', 76, 78, 20, 50, '#302010']] },
    sun:     { name: '孫堅', color: '#d04030', kinds: ['spear', 'archer'],
               officers: [['孫堅', 88, 90, 74, 90, '#403020'], ['程普', 80, 80, 70, 82, '#c8c8c8'], ['黃蓋', 82, 82, 64, 80, '#302010'], ['韓當', 80, 82, 50, 76, '#201810'], ['祖茂', 74, 76, 40, 62, null]] },
    yao:     { name: '劉繇', color: '#8a7ab0', kinds: ['archer', 'spear'],
               officers: [['劉繇', 62, 50, 64, 60, null], ['嚴白虎', 72, 74, 30, 58, '#201810'], ['王朗', 60, 40, 76, 62, '#c8c8c8'], ['笮融', 62, 60, 48, 50, '#302010'], ['張英', 70, 72, 40, 58, '#302010']] },
    xie:     { name: '士燮', color: '#50a8b0', kinds: ['rattan', 'archer'],
               officers: [['士燮', 66, 50, 80, 72, '#c8c8c8'], ['士壹', 64, 60, 62, 62, null], ['士徽', 68, 66, 46, 58, '#302010']] }
  };

  // ---- 城池與關隘：[id, 名字, 經度, 緯度, 等級 1-5, 開局的主人, 種類 (c 城 / p 關 / k 首都), 指定守將, 首次攻下的寶物] ----
  var NODES = [
    ['xiangping', '襄平', 123.2, 41.3, 2, 'du', 'k'],
    ['beiping', '北平', 116.9, 40.6, 2, 'zan', 'k'],
    ['zhuo', '涿郡', 115.97, 39.5, 1, 'player', 'k'],
    ['nanpi', '南皮', 116.7, 38.0, 2, 'yuan', 'c'],
    ['jinyang', '晉陽', 112.5, 37.9, 2, 'yellow', 'k'],
    ['ye', '鄴', 114.3, 36.3, 4, 'yuan', 'k', null, [{ quality: 'rare' }]],
    ['pingyuan', '平原', 116.3, 37.05, 1, 'yuan', 'c'],
    ['beihai', '北海', 118.8, 36.7, 2, 'kong', 'k', '太史慈'],
    ['puyang', '濮陽', 115.3, 35.85, 2, 'cao', 'c'],
    ['chenliu', '陳留', 114.9, 34.65, 3, 'cao', 'k', null, [{ unique: 'qinggang' }]],
    ['hulao', '虎牢關', 113.45, 35.3, 4, 'dong', 'p', '呂布', [{ quality: 'rare' }]],
    ['luoyang', '洛陽', 112.4, 34.6, 5, 'dong', 'c', null, [{ unique: 'warDrum' }]],
    ['tongguan', '潼關', 110.3, 34.55, 3, 'dong', 'p'],
    ['changan', '長安', 108.9, 34.3, 5, 'dong', 'k', null, [{ quality: 'rare' }]],
    ['tianshui', '天水', 105.7, 34.6, 2, 'ma', 'c'],
    ['jincheng', '金城', 103.8, 36.1, 2, 'ma', 'c'],
    ['wuwei', '武威', 102.6, 37.9, 3, 'ma', 'k', '馬超'],
    ['hanzhong', '漢中', 107.0, 33.1, 3, 'lu', 'k'],
    ['jiange', '劍閣', 105.5, 32.1, 3, 'zhang', 'p'],
    ['chengdu', '成都', 104.1, 30.7, 4, 'zhang', 'k', null, [{ quality: 'rare' }]],
    ['jiangzhou', '江州', 106.5, 29.6, 2, 'zhang', 'c', '嚴顏'],
    ['yongan', '永安', 109.5, 31.0, 2, 'zhang', 'p'],
    ['jianning', '建寧', 103.8, 25.5, 3, 'meng', 'k', null, [{ quality: 'rare' }]],
    ['yongchang', '永昌', 99.2, 25.1, 2, 'meng', 'c'],
    ['xuchang', '許昌', 114.0, 33.85, 2, 'yellow', 'c'],
    ['wan', '宛', 112.3, 33.25, 2, 'shu', 'c'],
    ['runan', '汝南', 114.6, 32.85, 2, 'shu', 'c'],
    ['xiapi', '下邳', 118.0, 34.3, 3, 'tao', 'k'],
    ['shouchun', '壽春', 116.8, 32.6, 4, 'shu', 'k', null, [{ quality: 'rare' }]],
    ['hefei', '合肥', 117.3, 31.85, 2, 'shu', 'p'],
    ['xinye', '新野', 112.7, 32.65, 1, 'biao', 'c'],
    ['xiangyang', '襄陽', 111.9, 31.85, 4, 'biao', 'k', null, [{ unique: 'dilu' }]],
    ['shangyong', '上庸', 110.2, 32.3, 2, 'biao', 'c'],
    ['jiangling', '江陵', 112.2, 30.3, 3, 'biao', 'c', null, [{ set: 'dragonBlade' }]],
    ['jiangxia', '江夏', 114.3, 30.6, 2, 'biao', 'c'],
    ['wuling', '武陵', 111.7, 29.0, 1, 'biao', 'c'],
    ['changsha', '長沙', 113.0, 28.2, 3, 'sun', 'k', '黃忠'],
    ['lingling', '零陵', 111.6, 26.4, 1, 'biao', 'c', '邢道榮'],
    ['guiyang', '桂陽', 113.0, 25.8, 1, 'sun', 'c'],
    ['chaisang', '柴桑', 116.0, 29.7, 2, 'sun', 'c'],
    ['lujiang', '廬江', 116.9, 30.95, 2, 'sun', 'c'],
    ['jianye', '建業', 118.8, 32.0, 3, 'yao', 'k'],
    ['wu', '吳', 120.6, 31.3, 2, 'yao', 'c'],
    ['kuaiji', '會稽', 120.6, 30.0, 2, 'yao', 'c'],
    ['nanhai', '南海', 113.3, 23.1, 2, 'xie', 'c'],
    ['jiaozhi', '交趾', 105.8, 21.0, 3, 'xie', 'k']
  ];
  // ---- 道路 ----
  var LINKS = ('xiangping-beiping beiping-zhuo zhuo-nanpi zhuo-jinyang nanpi-pingyuan nanpi-ye jinyang-ye pingyuan-ye pingyuan-beihai ' +
    'pingyuan-puyang ye-puyang beihai-xiapi puyang-chenliu puyang-xiapi chenliu-hulao chenliu-xuchang chenliu-xiapi hulao-luoyang ' +
    'jinyang-luoyang luoyang-tongguan luoyang-wan tongguan-changan changan-tianshui changan-hanzhong tianshui-jincheng jincheng-wuwei ' +
    'tianshui-hanzhong hanzhong-jiange hanzhong-shangyong jiange-chengdu chengdu-jiangzhou chengdu-jianning jiangzhou-yongan jiangzhou-jianning ' +
    'jianning-yongchang jianning-jiaozhi yongan-jiangling yongan-shangyong xuchang-wan xuchang-runan wan-xinye xinye-xiangyang shangyong-xiangyang ' +
    'xiangyang-jiangling jiangling-jiangxia jiangling-wuling wuling-changsha wuling-lingling changsha-jiangxia changsha-lingling changsha-guiyang ' +
    'changsha-chaisang lingling-guiyang guiyang-nanhai nanhai-jiaozhi lingling-jiaozhi runan-shouchun runan-jiangxia xiapi-shouchun shouchun-hefei ' +
    'hefei-lujiang lujiang-chaisang jiangxia-chaisang chaisang-jianye hefei-jianye xiapi-jianye jianye-wu wu-kuaiji kuaiji-chaisang ' +
    'xuchang-shouchun').split(' ').map(function (s) { return s.split('-'); });

  var BYID = {};
  NODES.forEach(function (n, i) { BYID[n[0]] = i; });
  var ADJ = NODES.map(function () { return []; });
  LINKS.forEach(function (l) { var a = BYID[l[0]], b = BYID[l[1]]; ADJ[a].push(b); ADJ[b].push(a); });

  // ---- 野外討伐點：可以重複討伐 (不會佔領)，打完過幾個月又會聚集。[id, 名字, 經度, 緯度, 種類, 鄰近的城] ----
  // 討伐點、探索點的探索地圖主題 (explore.js 的 S.EXPLORE_THEMES)
  var CAMP_THEME = { bandit: 'bandit', raider: 'steppe', yellow: 'yellow', nanman: 'jungle', pirate: 'water' };
  var CAMP_KINDS = {
    bandit: { name: '山賊', boss: '山賊頭目', units: ['spear', 'spear', 'archer', 'assassin', 'cavalry', 'spear'] },
    yellow: { name: '黃巾餘黨', boss: '黃巾渠帥', units: ['sorcerer', 'spear', 'spear', 'archer', 'sorcerer'] },
    nanman: { name: '蠻族', boss: '蠻王', units: ['rattan', 'rattan', 'spear', 'elephant', 'archer'] },
    raider: { name: '馬賊', boss: '馬賊首領', units: ['cavalry', 'cavalry', 'archer', 'cavalry', 'spear'] },
    pirate: { name: '水賊', boss: '水賊頭目', units: ['archer', 'assassin', 'spear', 'archer', 'spear'] }
  };
  var CAMPS = [
    ['heishan', '黑山賊寨', 113.7, 38.7, 'bandit', ['zhuo', 'jinyang', 'ye']],
    ['wuhuan', '烏桓營地', 119.6, 41.3, 'raider', ['beiping', 'xiangping']],
    ['taishan', '泰山賊寨', 117.2, 36.0, 'bandit', ['pingyuan', 'beihai', 'xiapi']],
    ['baibo', '白波賊寨', 111.3, 36.2, 'bandit', ['jinyang', 'luoyang', 'tongguan']],
    ['yingchuan', '潁川黃巾', 113.2, 34.0, 'yellow', ['xuchang', 'luoyang', 'chenliu', 'wan']],
    ['runanyt', '汝南黃巾', 115.4, 32.2, 'yellow', ['runan', 'shouchun']],
    ['qiang', '羌族部落', 101.6, 35.2, 'raider', ['jincheng', 'tianshui', 'wuwei']],
    ['qinling', '秦嶺山寨', 108.4, 33.55, 'bandit', ['changan', 'hanzhong', 'tianshui']],
    ['bashan', '巴山賊寨', 108.0, 31.6, 'bandit', ['jiangzhou', 'yongan', 'shangyong', 'hanzhong']],
    ['nanzhong', '南中蠻寨', 101.9, 27.6, 'nanman', ['jianning', 'chengdu', 'yongchang']],
    ['wulingman', '五溪蠻', 110.0, 27.9, 'nanman', ['wuling', 'lingling', 'jiangling']],
    ['jinfan', '錦帆水寨', 115.3, 30.0, 'pirate', ['jiangxia', 'chaisang', 'lujiang']],
    ['shanyue', '山越', 118.4, 29.2, 'bandit', ['chaisang', 'kuaiji', 'jianye']],
    ['donghai', '東海海賊', 119.9, 34.4, 'pirate', ['xiapi', 'jianye']],
    ['nanhaiz', '南海海賊', 116.3, 23.5, 'pirate', ['nanhai', 'guiyang']],
    ['jiaozhou', '交州蠻寨', 108.6, 22.6, 'nanman', ['jiaozhi', 'nanhai']]
  ];
  CAMPS.forEach(function (c) { c[5] = c[5].map(function (id) { return BYID[id]; }); });
  var CAMP0 = 1000;                          // 地圖上的點：城 0..45，討伐點 1000 + k，探索點 2000 + k

  // ---- 探索點：花一個月去探索，隨機得到寶物、金錢、經驗、能力、武將，或遇到伏兵 (結果在 campaign.js) ----
  // ch：地圖上的字；foe：伏兵的種類 (CAMP_KINDS)
  var SITE_KINDS = {
    tomb:    { name: '古墓', ch: '墓', color: '#b090d0', foe: 'bandit', desc: '前朝王侯的陵墓，可能埋著珍寶，也常有盜墓賊盤據' },
    cave:    { name: '山洞', ch: '洞', color: '#a08870', foe: 'bandit', desc: '深山裡的洞穴，有人在裡面藏過東西，也可能是賊窩' },
    hermit:  { name: '隱士草廬', ch: '隱', color: '#90c890', foe: null, desc: '隱居的高人，或許願意指點武藝、推薦人才' },
    temple:  { name: '古寺', ch: '寺', color: '#e0c060', foe: null, desc: '香火鼎盛的古寺，供奉著前人留下的法器' },
    ruins:   { name: '古戰場', ch: '戰', color: '#d07060', foe: 'raider', desc: '散落著兵器鎧甲的古戰場，常有馬賊來搜刮' },
    spring:  { name: '仙山靈泉', ch: '泉', color: '#70c8e8', foe: null, desc: '傳說喝了能強身健體的靈泉' },
    mine:    { name: '礦坑', ch: '礦', color: '#c8a050', foe: 'bandit', desc: '金銀銅鐵的礦坑，挖得到錢，也可能被賊佔了' },
    caravan: { name: '商隊', ch: '商', color: '#f0a040', foe: 'raider', desc: '往來各地的商隊，帶著稀有的貨物和投奔的人才' }
  };
  var SITES = [
    ['zhongshan', '中山王墓', 115.0, 38.6, 'tomb', ['zhuo', 'nanpi', 'ye']],
    ['taihang', '太行山洞', 113.3, 37.0, 'cave', ['jinyang', 'ye']],
    ['changping', '長平古戰場', 113.0, 35.8, 'ruins', ['jinyang', 'ye', 'luoyang']],
    ['muye', '牧野古戰場', 114.0, 35.2, 'ruins', ['chenliu', 'hulao', 'ye', 'puyang']],
    ['baima', '白馬寺', 112.9, 34.85, 'temple', ['luoyang', 'hulao']],
    ['yanchi', '河東鹽池', 110.9, 35.1, 'mine', ['tongguan', 'luoyang', 'jinyang']],
    ['lishan', '驪山靈泉', 109.6, 34.0, 'spring', ['changan', 'tongguan']],
    ['qinmu', '隴西古墓', 106.4, 34.0, 'tomb', ['tianshui', 'hanzhong']],
    ['silk', '絲路商隊', 104.8, 36.9, 'caravan', ['jincheng', 'wuwei', 'tianshui']],
    ['qilian', '祁連山洞', 100.6, 38.6, 'cave', ['wuwei']],
    ['qingcheng', '青城仙山', 102.8, 31.6, 'spring', ['chengdu', 'jiange']],
    ['emei', '峨眉古寺', 103.3, 29.5, 'temple', ['chengdu', 'jianning']],
    ['zhuti', '朱提銀礦', 104.7, 27.4, 'mine', ['jianning', 'jiangzhou']],
    ['zhangdong', '南中瘴洞', 101.5, 24.4, 'cave', ['yongchang', 'jianning']],
    ['bashu', '巴蜀隱士', 108.0, 30.3, 'hermit', ['jiangzhou', 'yongan']],
    ['wudang', '武當山洞', 111.0, 32.8, 'cave', ['shangyong', 'xiangyang', 'wan']],
    ['ruying', '汝潁名士', 113.4, 33.0, 'hermit', ['wan', 'xuchang', 'runan']],
    ['longzhong', '隱士草廬', 111.4, 32.2, 'hermit', ['xiangyang', 'xinye', 'shangyong']],
    ['jiangchuan', '長江商船', 113.3, 29.9, 'caravan', ['jiangling', 'jiangxia', 'changsha']],
    ['hengshan', '衡山古寺', 112.5, 27.2, 'temple', ['changsha', 'lingling', 'guiyang']],
    ['jingnan', '荊南礦坑', 110.7, 26.4, 'mine', ['lingling', 'wuling']],
    ['lushan', '廬山隱士', 115.9, 28.9, 'hermit', ['chaisang', 'lujiang']],
    ['wuwang', '吳王古墓', 119.6, 31.7, 'tomb', ['wu', 'jianye']],
    ['tiantai', '天台仙山', 121.0, 29.1, 'spring', ['kuaiji']],
    ['yangzhou', '揚州商隊', 119.4, 33.0, 'caravan', ['jianye', 'xiapi']],
    ['xuzhou', '徐州鐵礦', 117.2, 34.9, 'mine', ['xiapi', 'beihai']],
    ['taimiao', '泰山神廟', 117.9, 36.3, 'temple', ['beihai', 'pingyuan']],
    ['liaodong', '遼東商隊', 121.4, 40.8, 'caravan', ['xiangping', 'beiping']],
    ['yanshan', '燕山山洞', 117.8, 41.0, 'cave', ['beiping', 'zhuo']],
    ['luofu', '羅浮仙山', 114.2, 23.9, 'spring', ['nanhai', 'guiyang']],
    ['nanyue', '南越王墓', 112.2, 23.7, 'tomb', ['nanhai']],
    ['jiaogu', '交趾古城', 107.4, 22.1, 'ruins', ['jiaozhi']]
  ];
  SITES.forEach(function (c) { c[5] = c[5].map(function (id) { return BYID[id]; }); });
  var SITE0 = 2000;

  // 固定種子的亂數：同一個月看到的敵軍編成，就是實際打到的
  function seeded(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var BOSS_SUR = ['張', '王', '李', '趙', '劉', '陳', '楊', '黃', '孫', '周', '吳', '徐', '馬', '胡', '郭', '何', '高', '林', '羅', '鄭'];
  var BOSS_GIV = ['虎', '豹', '彪', '雄', '霸', '狼', '蛟', '鷹', '熊', '梟', '鐵牛', '黑塔', '赤眉', '大眼', '獨眼', '飛燕', '白騎', '左髭', '青牛', '雷公'];

  // ---- 名將的招牌裝備：打倒他第一次一定掉一件 (優先你還沒有的)，之後再遇到有 30% 機率 ----
  // 套裝分散在各路諸侯：集齊一套，差不多就是把那一帶打下來了
  var SIG = {
    '呂布':   [{ set: 'halberd' }, { set: 'redHare' }, { set: 'beastArmor' }, { set: 'zijinHelm' }, { set: 'lionmanBelt' }],
    '曹操':   [{ set: 'weiSword' }, { set: 'weiRobe' }, { set: 'mengde' }],
    '劉表':   [{ set: 'wolongFan' }, { set: 'baguaRobe' }, { set: 'longzhong' }],
    '公孫瓚': [{ set: 'yajiao' }, { set: 'silverArmor' }, { set: 'yezhao' }, { unique: 'baima' }],
    '董卓':   [{ unique: 'qixing' }, { set: 'beastArmor' }],
    '典韋':   [{ unique: 'shuangtie' }],
    '馬超':   [{ unique: 'xiliang' }],
    '黃忠':   [{ unique: 'baodiao' }],
    '太史慈': [{ unique: 'duanji' }],
    '嚴顏':   [{ unique: 'laojiang' }],
    '邢道榮': [{ unique: 'kaishan' }],
    '孫堅':   [{ unique: 'guding' }],
    '祝融':   [{ unique: 'feidao' }],
    '孟獲':   [{ unique: 'mengbing' }, { unique: 'tengjia' }],
    '華雄':   [{ unique: 'huaxiong' }],
    '張魯':   [{ unique: 'taiping' }],
    '袁紹':   [{ unique: 'baihua' }, { set: 'greenRobe' }],
    '顏良':   [{ set: 'chunqiu' }],
    '文醜':   [{ unique: 'tigerClaw' }]
  };
  // 名將所在：先找各勢力的部將
  function officer(name) { var hit = null; for (var k in F) F[k].officers.forEach(function (o) { if (o[0] === name) hit = { o: o, f: k }; }); return hit; }
  // 打倒某位將領 → 要掉的招牌裝備 (have(spec) 回傳玩家是否已經有那件)
  function defeated(w, name, have) {
    w.beaten = w.beaten || {};
    var list = SIG[name]; if (!list) return [];
    var n = w.beaten[name] = (w.beaten[name] || 0) + 1;
    if (n > 1 && S.random() >= 0.4) return [];
    var fresh = list.filter(function (d) { return !have(d); });
    var pool = fresh.length ? fresh : list;
    return [pool[(S.random() * pool.length) | 0]];
  }
  function sigText(name) {
    var list = SIG[name]; if (!list) return '';
    return list.map(function (d) { return d.set ? S.SET_ITEMS[d.set].name : S.UNIQUES[d.unique].name; }).join('、');
  }

  // ---- 平衡參數 (tools/world-sim.js 用來調整)：敵軍等級 = 城的等級×tier + base + 領地×own + 月數×turn，名將據點再加 named ----
  // 守將能力 ×(stat0 + 城的等級×statTier + 領地×statOwn)，最多 1；早期的小城守將比較弱，越往後越接近原本的能力
  var BAL = { tier: 1.8, base: -1.2, own: 0.3, turn: 0.05, named: 3, camp: -1.65, qTurn: 1 / 24, stat0: 0.75, statTier: 0.06, statOwn: 0.008, namedStat: 0.15 };
  function enemyLv(tier, own, turn, named) { return Math.max(0, Math.round(tier * BAL.tier + BAL.base + own * BAL.own + turn * BAL.turn)) + (named ? BAL.named : 0); }
  // 城的強弱：每張新地圖開局時隨機決定 (整局固定)，讓強弱不平均；回合越久敵人越強 (BAL.turn、武將品質 BAL.qTurn)
  var TRAITS = { weak:   { name: '守備薄弱', lv: -1, q: -1, eliteAff: 0, extra: -1, color: '#90c070' },
                 elite:  { name: '精銳之城', lv: 2, q: 2, eliteAff: 0.2, extra: 1, color: '#ff9040' },
                 heroes: { name: '猛將雲集', lv: 4, q: 4, eliteAff: 0.5, extra: 2, color: '#ff5040' },
                 tyrant: { name: '霸主之城', lv: 7, q: 6, eliteAff: 0.8, extra: 3, color: '#ff3070' } };
  // 開新局時選：史實 (依 190 年各路諸侯的實力) 或隨機
  var STRENGTH = { history: '依照史實', random: '隨機' };
  // 史實：[首都的強度, 其他城的強度]；董卓挾天子、袁紹四世三公最強，黃巾與小諸侯較弱
  var HISTORY = { dong: ['tyrant', 'heroes'], yuan: ['heroes', 'elite'], cao: ['heroes', 'elite'], sun: ['heroes', 'elite'],
                  shu: ['elite', 'elite'], zan: ['elite', null], biao: ['elite', null], ma: ['elite', 'elite'], meng: ['elite', null],
                  zhang: ['elite', null], lu: [null, null], du: [null, null], tao: [null, 'weak'], kong: [null, 'weak'],
                  yao: [null, 'weak'], xie: [null, 'weak'], yellow: ['elite', 'weak'] };
  var RANK = { weak: 0, null: 1, elite: 2, heroes: 3, tyrant: 4 };
  function rollTraits(mode, start, owner) {
    start = start == null ? BYID.zhuo : start;
    return NODES.map(function (n, i) {
      if (i === start) return null;
      var r = S.random();
      if (ADJ[start].indexOf(i) >= 0) return r < 0.4 ? 'weak' : null;   // 起兵地旁邊的城不會太強，開局才打得動
      if (mode === 'history') {
        var h = HISTORY[owner ? owner[i] : n[5]] || [null, null], t = n[6] === 'k' ? h[0] : h[1];
        if ((n[7] || n[6] === 'p') && RANK[t] < RANK.elite) t = 'elite';   // 有名將坐鎮的城、關隘至少是精銳
        if (r < 0.15 && t !== 'tyrant') t = ['weak', null, 'elite', 'heroes', 'tyrant'][RANK[t] + 1];   // 小小的變數
        return t;
      }
      return r < 0.06 ? 'tyrant' : r < 0.18 ? 'heroes' : r < 0.42 ? 'elite' : r < 0.55 ? 'weak' : null;
    });
  }
  // 成長速度：敵人隨月份變強的快慢 (等級、隊數、武將品質都乘上這個倍率)
  var GROWTH = { slow: { name: '緩慢', m: 0.5 }, normal: { name: '標準', m: 1 }, fast: { name: '快速', m: 1.6 }, extreme: { name: '極速', m: 2.4 } };
  var GROWTH_KEYS = ['slow', 'normal', 'fast', 'extreme'];
  function grownTurn(w) { return w.turn * (GROWTH[w.growth] || GROWTH.normal).m; }
  function cityTrait(w, i) { return (w.traits || [])[i] || null; }
  function statMul(tier, own, named) { return Math.min(1, BAL.stat0 + tier * BAL.statTier + own * BAL.statOwn + (named ? BAL.namedStat : 0)); }
  function scaleGen(o, k) { return { name: o[0], hp: Math.round(o[1] * k), war: Math.round(o[2] * k), int: Math.round(o[3] * k), lead: Math.round(o[4] * k), beard: o[5] }; }

  var FORT_HOLD = [0, 0.4, 0.65, 0.85], FORT_UPKEEP = 6;   // 城防 0-3 級：自己守住的機率；每級每月維持費

  // ======================= 天下的狀態 =======================
  // opts = { strength: 'history' | 'random', growth: GROWTH_KEYS }
  // 起兵地：涿郡 (史實) 或隨機一座一般的城 (不含首都、關隘)
  var STARTS = { random: '隨機', zhuo: '涿郡（史實）' };
  function pickStart(mode) {
    if (mode === 'zhuo') return BYID.zhuo;
    var c = []; NODES.forEach(function (n, i) { if (n[6] !== 'k' && n[6] !== 'p') c.push(i); });
    return c[Math.floor(S.random() * c.length)];
  }
  // opts = { strength: 'history' | 'random', growth: GROWTH_KEYS, start: 'random' | 'zhuo' }
  function create(diff, opts) {
    opts = opts || {};
    var strength = STRENGTH[opts.strength] ? opts.strength : 'random';
    var startMode = STARTS[opts.start] ? opts.start : 'random', start = pickStart(startMode);
    var owner = NODES.map(function (n) { return n[5]; }), chief = NODES.map(function (n) { return n[7] || null; });
    if (start !== BYID.zhuo) {        // 涿郡交給隔壁城最多的勢力 (通常是公孫瓚)
      var cnt = {}; ADJ[BYID.zhuo].forEach(function (j) { if (owner[j] !== 'player') cnt[owner[j]] = (cnt[owner[j]] || 0) + 1; });
      owner[BYID.zhuo] = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0] || 'zan';
      owner[start] = 'player'; chief[start] = null; chief[BYID.zhuo] = null;
    }
    return {
      v: 1, diff: diff || 'normal', turn: 0, at: start, from: start, start: startMode,
      strength: strength, growth: GROWTH[opts.growth] ? opts.growth : 'normal',
      owner: owner,
      traits: rollTraits(strength, start, NODES.map(function (n) { return n[5]; })),   // 每座城的強弱 (開局決定)
      // 每座城的守將：首都是君主，關隘與指定的城有名將，其他輪流派部將
      chief: chief,
      taken: owner.map(function (o) { return o === 'player'; }),   // 曾經攻下 (首次獎勵只拿一次)
      fallen: {},                                                      // 被打敗收服 / 戰死的武將
      threat: null, log: [{ turn: 0, text: '群雄割據，天下大亂。你在' + NODES[start][1] + '舉兵！' }],
      camps: CAMPS.map(function () { return { until: 0, heat: 0, wins: 0 }; }),
      sites: SITES.map(function () { return { until: 0, visits: 0 }; })
    };
  }
  function fix(w) { if (!w.sites) w.sites = SITES.map(function () { return { until: 0, visits: 0 }; }); if (!w.traits) w.traits = rollTraits('random'); if (!w.growth) w.growth = 'normal'; if (!w.strength) w.strength = 'random'; if (!w.camps) w.camps = CAMPS.map(function () { return { until: 0, heat: 0, wins: 0 }; }); return w; }
  function campOpen(w, k) { return w.camps[k].until <= w.turn; }
  // 駐紮的城就在旁邊，或只隔一條路，都可以出兵討伐
  function campNear(w, k) { var l = CAMPS[k][5]; return l.indexOf(w.at) >= 0 || ADJ[w.at].some(function (j) { return w.owner[j] === 'player' && l.indexOf(j) >= 0; }); }
  function campTier(k) { var t = 0; CAMPS[k][5].forEach(function (i) { t += NODES[i][4]; }); return Math.max(1, Math.round(t / CAMPS[k][5].length)); }
  // 討伐點的敵軍：等級比附近的城低一點，獎勵是城的六成，最近剛打過的話再打折
  function campStage(w, k) {
    fix(w);
    var c = CAMPS[k], kind = CAMP_KINDS[c[4]], tier = campTier(k), own = owned(w), rng = seeded(k * 7919 + w.turn * 131 + 5);
    var boss = w.camps[k].boss && officer(w.camps[k].boss);
    var lv = Math.max(0, enemyLv(tier, own, grownTurn(w), false) + Math.round(BAL.camp)) + (boss ? 2 : 0);
    var count = Math.min(9, 3 + tier + Math.floor(own / 7) + (boss ? 1 : 0)), units = [];
    for (var i = 0; i < count; i++) units.push(kind.units[i < kind.units.length ? i : (rng() * kind.units.length) | 0]);
    var base = (46 + tier * 7 + own * 0.6) * statMul(tier, own, false), st = function (d) { return Math.round(Math.min(95, base + d + (rng() - 0.5) * 16)); };
    var heat = Math.max(0.4, 1 - 0.2 * w.camps[k].heat) * (boss ? 1.5 : 1);
    var bossName = kind.boss + ' ' + BOSS_SUR[(rng() * BOSS_SUR.length) | 0] + BOSS_GIV[(rng() * BOSS_GIV.length) | 0];
    return {
      title: c[1] + '討伐戰',
      boss: boss ? boss.o[0] : null,
      general: boss ? scaleGen(boss.o, statMul(tier + 1, own, true))
                    : { name: bossName, hp: st(4), war: st(6), int: st(-14), lead: st(-4), beard: ['#201810', '#403020', null, '#302010'][(rng() * 4) | 0] },
      units: units, lv: { general: lv, spear: lv, archer: lv, cavalry: lv },
      gold: Math.round((40 + 25 * tier + 4 * own) * heat), exp: Math.round((70 + 40 * tier + 7 * own) * heat), heat: heat,
      drops: null, camp: k, theme: CAMP_THEME[c[4]] || 'bandit', faction: null, scale: Math.max(0, Math.min(9, Math.floor(own / 5) + tier - 1)),
      field: battlefield([NODES[w.at][2], NODES[w.at][3]], [c[2], c[3]], 0, null, 0, k * 7919 + w.turn * 131 + 5)
    };
  }
  // 探索點：附近的城 (駐紮在那裡，或隔一條路的我軍城) 才能去；探索過要等幾個月才會再有東西
  function siteOpen(w, k) { fix(w); return w.sites[k].until <= w.turn; }
  function siteNear(w, k) { var l = SITES[k][5]; return l.indexOf(w.at) >= 0 || ADJ[w.at].some(function (j) { return w.owner[j] === 'player' && l.indexOf(j) >= 0; }); }
  function siteTier(k) { var t = 0; SITES[k][5].forEach(function (i) { t += NODES[i][4]; }); return Math.max(1, Math.round(t / SITES[k][5].length)); }
  function siteVisited(w, k) { fix(w); var s = w.sites[k]; s.visits++; s.until = w.turn; }   // 可以重複探索
  // 探索遇到的伏兵：比討伐點強一點，打贏有稀有裝備
  function siteStage(w, k) {
    fix(w);
    var c = SITES[k], kind = CAMP_KINDS[SITE_KINDS[c[4]].foe || 'bandit'], tier = siteTier(k), own = owned(w), seed = k * 6151 + w.turn * 97 + 11, rng = seeded(seed);
    var lv = Math.max(0, enemyLv(tier, own, grownTurn(w), false) + Math.round(BAL.camp) + 1);
    var count = Math.min(10, 4 + tier + Math.floor(own / 6)), units = [];
    for (var i = 0; i < count; i++) units.push(kind.units[i < kind.units.length ? i : (rng() * kind.units.length) | 0]);
    var base = (48 + tier * 7 + own * 0.6) * statMul(tier, own, false), st = function (d) { return Math.round(Math.min(95, base + d + (rng() - 0.5) * 16)); };
    return {
      title: c[1] + '探索',
      general: { name: kind.boss + ' ' + BOSS_SUR[(rng() * BOSS_SUR.length) | 0] + BOSS_GIV[(rng() * BOSS_GIV.length) | 0], hp: st(5), war: st(7), int: st(-12), lead: st(-3), beard: ['#201810', '#403020', null][(rng() * 3) | 0] },
      units: units, lv: { general: lv, spear: lv, archer: lv, cavalry: lv },
      gold: 50 + 30 * tier + 5 * own, exp: 80 + 45 * tier + 8 * own, heat: 1,
      drops: [{ quality: 'rare' }], site: k, theme: c[4], faction: null, scale: Math.max(0, Math.min(9, Math.floor(own / 5) + tier - 1)),
      field: battlefield([NODES[w.at][2], NODES[w.at][3]], [c[2], c[3]], 0, null, 0, seed)
    };
  }
  function campCleared(w, k) {
    var c = w.camps[k]; c.heat++; c.wins++; c.until = w.turn; c.boss = null;   // 可以馬上再討伐 (獎勵會因為最近打過而打折)
    say(w, '討伐了' + CAMPS[k][1] + '！', 'good');
  }
  function owned(w) { return w.owner.filter(function (o) { return o === 'player'; }).length; }
  function alive(w, f) { return w.owner.indexOf(f) >= 0; }
  function say(w, text, kind) { w.log.push({ turn: w.turn, text: text, kind: kind || '' }); if (w.log.length > 60) w.log.shift(); }
  function monthText(turn) { var y = 190 + Math.floor(turn / 12); return y + ' 年 ' + (turn % 12 + 1) + ' 月'; }

  // 這座城的守將：指定的名將 → 首都的君主 → 還沒被打敗的部將
  function defender(w, i, f) {
    f = f || w.owner[i];
    var fac = F[f], k, hit = null;
    if (w.chief[i] && !w.fallen[w.chief[i]]) for (k in F) F[k].officers.forEach(function (o) { if (o[0] === w.chief[i]) hit = o; });
    if (hit) return hit;
    var ruler = fac.officers[0];
    if (ruler && NODES[i][6] === 'k' && NODES[i][5] === f && !w.fallen[ruler[0]]) return ruler;
    var list = fac.officers.slice(1).filter(function (o) { return !w.fallen[o[0]]; });
    if (list.length) return list[i % list.length];
    if (ruler && !w.fallen[ruler[0]]) return ruler;
    return ['無名校尉', 62, 64, 40, 52, '#302010'];
  }

  // 攻打 / 守衛某座城時的敵軍 (格式同原本的關卡)
  function stage(w, i, f, defend) {
    f = f || w.owner[i];
    var n = NODES[i], tier = n[4], own = owned(w), fac = F[f];
    var o = defender(w, i, f);
    var isRuler = o[0] === fac.officers[0][0], named = !!(isRuler || n[7] || SIG[o[0]]);
    var trait = defend ? null : cityTrait(w, i), T = trait ? TRAITS[trait] : null;
    fix(w);
    var gt = grownTurn(w);
    var lv = Math.max(0, enemyLv(tier, own, gt, false) + (T ? T.lv : 0));
    var count = Math.max(3, Math.min(12, 3 + tier + Math.floor(own / 4) + Math.floor(gt / 24) + (T ? T.extra : 0)));
    var rng = seeded(i * 7919 + w.turn * 131 + (defend ? 17 : 0)), units = [];
    var kinds = (fac.kinds || ['spear']).concat(['spear', 'archer', 'cavalry']);
    for (var k = 0; k < count; k++) units.push(k < 2 ? 'spear' : kinds[(rng() * kinds.length) | 0]);
    if (own >= 6 && tier >= 3 && units.indexOf('assassin') < 0 && rng() < 0.5) units[units.length - 1] = 'assassin';
    return {
      title: defend ? n[1] + '保衛戰' : n[1] + (n[6] === 'p' ? '攻關戰' : '攻城戰'),
      general: scaleGen(o, statMul(tier, own, named)),
      units: units, named: named, turn: w.turn, gturn: gt, defend: !!defend, trait: trait,
      // 攻城：守方的箭塔 (城越大越多，關隘、首都再多一座)；保衛戰是我軍的城，箭塔數 = 1 + 城防等級
      siege: defend ? { side: 0, towers: 1 + ((w.forts || {})[i] || 0) }
                    : { side: 1, towers: Math.min(4, (tier <= 1 ? 1 : tier <= 3 ? 2 : 3) + (n[6] === 'c' ? 0 : 1)) },
      lv: { general: lv + (named ? BAL.named : 0), spear: lv + (named ? Math.max(0, BAL.named - 1) : 0), archer: lv + (named ? Math.max(0, BAL.named - 1) : 0), cavalry: lv + (named ? Math.max(0, BAL.named - 1) : 0) },
      gold: Math.round((60 + 35 * tier + 5 * own) * (defend ? 0.8 : 1)),
      exp: Math.round((80 + 45 * tier + 8 * own) * (defend ? 0.8 : 1)),
      drops: !defend && !w.taken[i] ? (n[8] || (n[6] === 'k' ? [{ quality: 'magic' }] : null)) : null,
      node: i, faction: f, scale: Math.max(0, Math.min(9, Math.floor(own / 5) + tier - 1)),
      // 戰場：依出兵 (或來犯) 的城和這座城的相對位置、沿途的河流與山地產生
      field: (function () {
        var from = defend ? origin(w, i, f) : (w.at !== i ? w.at : origin(w, i, 'player'));
        var towers = defend ? 1 + ((w.forts || {})[i] || 0) : Math.min(4, (tier <= 1 ? 1 : tier <= 3 ? 2 : 3) + (n[6] === 'c' ? 0 : 1));
        return battlefield([NODES[from][2], NODES[from][3]], [n[2], n[3]], defend ? 1 : 0,
          n[6] === 'p' ? 'pass' : n[6] === 'k' && tier >= 3 ? 'capital' : 'city', towers, i * 7919 + w.turn * 131 + (defend ? 17 : 0), from);
      })()
    };
  }
  // ---- 城裡的武將：每一隊兵都由一位武將率領，和我方士兵同一套 (職業、品質、詞綴、技能、等級、武器 / 頭盔 / 鎧甲) ----
  // 以城、月份當亂數種子：同一個月看到的陣容固定；levels = S.stageLevels(st, 難度)，ilvl = 裝備的物品等級
  var CLS_OF = { spear: ['spear', 'spear', 'shield', 'halberd'], archer: ['archer', 'archer', 'crossbow', 'strategist'],
                 cavalry: ['cavalry', 'cavalry', 'heavycav', 'horsearcher'], rattan: ['shield'], sorcerer: ['strategist'], assassin: ['halberd'], elephant: ['heavycav'] };
  function officers(st, levels, ilvl) {
    if (st.node == null || !st.units) return null;
    var tier = NODES[st.node][4], rng = seeded(st.node * 977 + (st.turn || 0) * 61 + (st.defend ? 5 : 0) + (st.outer ? 11 : 0)), keep = S.random, list = [];
    S.random = rng;
    try {
      st.units.forEach(function (kind, k) {
        var base = S.baseType(kind), cls = CLS_OF[kind][(rng() * CLS_OF[kind].length) | 0];
        var T = st.trait ? TRAITS[st.trait] : null, qt = Math.max(0, tier + (T ? T.q : 0) + (st.gturn != null ? st.gturn : st.turn || 0) * BAL.qTurn);
        var r = rng(), q = r < 0.04 + 0.05 * qt ? 'rare' : r < 0.3 + 0.08 * qt ? 'magic' : 'normal';
        var lv = Math.max(0, (levels && (levels[kind] != null ? levels[kind] : levels[base])) || 0);
        var sol = S.makeSoldier({ cls: cls, q: q, ilvl: ilvl, lv: lv });
        if (st.named && k === 0) sol = S.makeSoldier({ famous: [sol.name, cls], ilvl: ilvl, lv: lv });   // 名將麾下有一位名將品質的勇將
        sol.skills.forEach(function (sk, j) { sk.lv = Math.min(S.SKILL_MAX, 1 + Math.floor((lv + (3 - j)) / 4)); });
        // 裝備：一定有武器，城越大越常有頭盔、鎧甲；品質隨城的等級
        S.SOLDIER_EQUIP_KEYS.forEach(function (slot, j) {
          if (j > 0 && rng() > 0.35 + 0.13 * qt) return;
          var rq = rng(), iq = rq < 0.03 * qt ? 'rare' : rq < 0.2 + 0.08 * qt ? 'magic' : 'normal';
          sol.equip[slot] = S.makeItem({ ilvl: ilvl, quality: iq, slot: slot });
        });
        sol.kind = kind;
        if (rng() < (T ? T.eliteAff : 0.04 + 0.02 * tier)) sol.eliteAff = S.rollEliteAffixes(rng);   // 精英詞綴 (狂暴、石膚…)
        list.push(sol);
      });
    } finally { S.random = keep; }
    return list;
  }
  // 武將 → 戰鬥用的 preset；特殊兵種 (藤甲、術士、刺客、戰象) 保留兵種的能力比例與技能
  function officerPreset(sol) {
    var p = S.soldierStats(sol), kind = sol.kind, T = S.UNIT_TYPES;
    if (sol.eliteAff) p.elite = sol.eliteAff;
    if (kind && kind !== p.type && T[kind]) {
      var bt = T[S.CLASSES[sol.cls].type];
      ['hp', 'mp', 'atk', 'def', 'int', 'spr'].forEach(function (k) { p[k] = Math.max(1, Math.round(p[k] * T[kind][k] / Math.max(1, bt[k]))); });
      p.type = kind; p.ranged = !!T[kind].ranged; p.range = T[kind].range; p.moveMul = 1; p.attackMul = 1;
      if (T[kind].skills) { p.physSkills = T[kind].skills.phys.slice(0, 2); p.magicSkills = T[kind].skills.magic.slice(0, 2); }
      if (T[kind].procs) Object.keys(T[kind].procs).forEach(function (k) { p.procs[k] = (p.procs[k] || 0) + T[kind].procs[k]; });
    }
    return p;
  }
  // 戰鬥用的敵軍
  function army(st, levels, ilvl) {
    var offs = officers(st, levels, ilvl);
    return Object.assign({}, st.general, { units: offs ? offs.map(officerPreset) : st.units.slice() });
  }

  // 來犯 / 出兵的城：相鄰、屬於該勢力的城 (沒有就任一相鄰的城)
  function origin(w, i, f) {
    var adj = ADJ[i].filter(function (j) { return w.owner[j] === f; });
    return (adj.length ? adj : ADJ[i].length ? ADJ[i] : [i])[0];
  }

  // ======================= 戰場地理 =======================
  // a = 攻方所在 [經度, 緯度]，b = 戰場 (守方)；attacker：攻方是我方 (0) 還是敵方 (1)
  function battlefield(a, b, attacker, castle, towers, seed, fromIdx) {
    var dx = b[0] - a[0], dy = b[1] - a[1], dist = Math.sqrt(dx * dx + dy * dy) || 1;
    var mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    var river = RIVERS.some(function (r) { return crosses(a, b, r); });
    var moat = !!castle && castle !== 'pass' && RIVERS.some(function (r) { return riverDist(b, r) < 0.45; });
    var mount = 0;
    MOUNTS.forEach(function (m) {
      [mid, b].forEach(function (p) {
        var ex = (p[0] - m[0]) / (m[2] + 0.6), ey = (p[1] - m[1]) / (m[3] + 0.6);
        mount = Math.max(mount, m[4] * Math.exp(-(ex * ex + ey * ey)));
      });
    });
    if (b[0] < 104) mount = Math.max(mount, 0.5);   // 西南、西北多山
    var south = Math.max(0, Math.min(1, (32 - mid[1]) / 7));
    var g = { seed: seed, attacker: attacker, attackerLeft: dx >= 0, north: -dy / dist, castle: castle, towers: towers,
              moat: moat, river: river, mount: Math.min(1, mount), south: south };
    var f = S.genField ? S.genField(g) : null;
    if (!f) return null;
    var dirs = ['東', '東北', '北', '西北', '西', '西南', '南', '東南'];
    var ang = Math.atan2(-dy, -dx), k = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;   // 攻方從哪個方向來
    f.from = fromIdx != null ? NODES[fromIdx][1] : null;
    f.dir = dirs[k];
    f.river = river; f.moat = moat; f.castle = castle;
    f.geo = { ux: dx / dist, uy: -dy / dist, river: river, mount: g.mount, south: south };   // 探索地圖 (外圍甕城) 也照這個方向與地理
    return f;
  }
  function crosses(a, b, line) {
    for (var i = 0; i + 1 < line.length; i++) if (segX(a, b, line[i], line[i + 1])) return true;
    return false;
  }
  function segX(p1, p2, p3, p4) {
    function o(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
    return o(p1, p2, p3) * o(p1, p2, p4) < 0 && o(p3, p4, p1) * o(p3, p4, p2) < 0;
  }
  function riverDist(p, line) {
    var best = 1e9;
    for (var i = 0; i + 1 < line.length; i++) {
      var a = line[i], b = line[i + 1], vx = b[0] - a[0], vy = b[1] - a[1];
      var t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy)));
      var qx = a[0] + vx * t - p[0], qy = a[1] + vy * t - p[1];
      best = Math.min(best, Math.sqrt(qx * qx + qy * qy));
    }
    return best;
  }

  // 攻下一座城
  function capture(w, i) {
    var f = w.owner[i], fac = F[f], st = { joined: null };
    var o = defender(w, i, f);
    w.owner[i] = 'player'; w.taken[i] = true; w.from = w.at = i; w.fallen[o[0]] = true;
    if (w.chief[i] === o[0]) w.chief[i] = null;
    say(w, '攻下' + NODES[i][1] + '！' + fac.name + '軍的' + o[0] + '敗走', 'good');
    st.officer = o;
    if (!alive(w, f)) { say(w, fac.name + '勢力滅亡了！', 'big'); st.fell = fac.name; }
    if (owned(w) === NODES.length) { say(w, '天下統一！', 'big'); st.unified = true; }
    return st;
  }

  // 過一個月：收稅、諸侯互相攻伐、敵軍來犯
  function tick(w) {
    var R = S.random, out = { gold: 0, lost: null, news: [] };
    w.turn++; fix(w);
    w.camps.forEach(function (c) { c.heat = Math.max(0, c.heat - 0.5); if (c.boss && c.bossUntil <= w.turn) c.boss = null; });
    // 敗走的名將 (沒有投降的) 偶爾流落到野外，帶著招牌裝備盤據一座賊寨幾個月
    if (R() < 0.12) {
      var roam = Object.keys(SIG).filter(function (nm) { return w.fallen[nm] && !(w.joined || {})[nm] && !w.camps.some(function (c) { return c.boss === nm; }); });
      var free = w.camps.map(function (c, k) { return k; }).filter(function (k) { return !w.camps[k].boss; });
      if (roam.length && free.length) {
        var nm = roam[(R() * roam.length) | 0], ck = free[(R() * free.length) | 0];
        w.camps[ck].boss = nm; w.camps[ck].bossUntil = w.turn + 5; w.camps[ck].until = Math.min(w.camps[ck].until, w.turn);
        say(w, '傳聞敗走的' + nm + '流落到' + CAMPS[ck][1] + '，聚眾自立！', 'big');
      }
    }
    w.owner.forEach(function (o, i) { if (o === 'player') out.gold += 4 + NODES[i][4] * 4; });
    // 城防的維持費：領地越大、城防越多，開銷越重
    w.forts = w.forts || {}; out.upkeep = 0;
    Object.keys(w.forts).forEach(function (i) { if (w.owner[i] !== 'player') delete w.forts[i]; else out.upkeep += w.forts[i] * FORT_UPKEEP; });
    out.gold -= out.upkeep;
    // 來犯的敵軍：期限到了還沒迎戰，那座城就失守
    if (w.threat) {
      w.threat.left--;
      if (w.threat.left <= 0) {
        var t = w.threat; w.threat = null;
        var fl = w.forts[t.node] || 0;
        if (w.owner[t.node] === 'player' && fl && R() < FORT_HOLD[fl]) {
          w.forts[t.node] = fl - 1; out.held = t.node;
          say(w, NODES[t.node][1] + '的守軍靠著城防擊退了' + F[t.f].name + '軍！', 'good');
        } else if (w.owner[t.node] === 'player' && alive(w, t.f)) {
          delete w.forts[t.node];
          w.owner[t.node] = t.f; out.lost = t.node;
          say(w, F[t.f].name + '軍攻陷了' + NODES[t.node][1] + '…', 'bad');
        }
      }
    }
    // 諸侯之間的戰爭
    var power = {};
    w.owner.forEach(function (o, i) { power[o] = (power[o] || 0) + NODES[i][4]; });
    Object.keys(F).forEach(function (f) {
      if (f === 'player' || !alive(w, f) || R() > 0.1) return;
      var targets = [];
      w.owner.forEach(function (o, i) { if (o === f) ADJ[i].forEach(function (j) { if (w.owner[j] !== f && w.owner[j] !== 'player') targets.push([i, j]); }); });
      if (!targets.length) return;
      var tg = targets[(R() * targets.length) | 0], g = w.owner[tg[1]];
      if (R() < power[f] / (power[f] + power[g] * 1.3)) {
        w.owner[tg[1]] = f; w.chief[tg[1]] = null; power[f] += NODES[tg[1]][4]; power[g] -= NODES[tg[1]][4];
        var txt = F[f].name + '攻下了' + F[g].name + '的' + NODES[tg[1]][1];
        say(w, txt); out.news.push(txt);
        if (!alive(w, g)) { say(w, F[g].name + '被' + F[f].name + '消滅了', 'big'); out.news.push(F[g].name + '被' + F[f].name + '消滅了'); }
      }
    });
    // 敵軍來犯你的城 (打下 3 座以後才會開始)
    var own = owned(w);
    if (!w.threat && own >= 3 && R() < Math.min(0.32, 0.12 + own * 0.008)) {
      var cands = [];
      w.owner.forEach(function (o, i) { if (o === 'player') ADJ[i].forEach(function (j) { var g = w.owner[j]; if (g !== 'player') cands.push([i, g]); }); });
      if (cands.length) {
        var c = cands[(R() * cands.length) | 0];
        w.threat = { node: c[0], f: c[1], left: 2 };
        say(w, '⚠ ' + F[c[1]].name + '軍進攻' + NODES[c[0]][1] + '！兩個月內趕去迎戰，否則會失守', 'bad');
      }
    }
    return out;
  }

  // ======================= 畫地圖 =======================
  // 海岸線 (經緯度，大略)、河流、山脈
  var COAST = [[126, 43], [124.4, 40.0], [123.5, 39.7], [121.6, 38.9], [121.1, 39.6], [122.2, 40.5], [121.0, 40.9], [119.6, 39.9], [118.2, 39.1], [117.7, 38.6],
    [118.5, 38.0], [119.1, 37.2], [120.3, 37.6], [122.5, 37.3], [121.0, 36.7], [120.3, 36.0], [119.3, 35.0], [120.2, 34.0], [120.9, 32.6], [121.9, 31.6], [121.9, 30.9],
    [121.0, 30.3], [122.0, 29.8], [121.5, 28.4], [120.5, 27.4], [119.6, 25.7], [118.2, 24.4], [116.5, 23.0], [114.9, 22.6], [113.6, 22.2], [112.0, 21.7], [110.4, 20.4],
    [109.7, 21.5], [108.3, 21.6], [106.7, 20.7], [106.0, 19.9], [105.6, 18.8], [97, 18.8], [97, 43]];
  var KOREA = [[124.4, 40.0], [125.2, 39.5], [125.1, 38.6], [126.0, 37.5], [126, 43]];
  var ISLES = [[109.8, 19.1, 1.1, 0.75], [121.0, 23.8, 0.6, 1.3]];   // 海南、台灣 (中心經緯度、半徑)
  var RIVERS = [
    [[101.0, 35.7], [103.8, 36.1], [105.5, 37.5], [106.4, 39.0], [107.5, 40.6], [109.8, 40.6], [111.2, 40.2], [110.6, 38.5], [110.4, 36.0], [110.3, 34.65], [112.4, 34.85], [113.7, 34.95], [115.0, 35.7], [116.5, 36.6], [118.9, 37.7]],
    [[97, 32.5], [100.5, 30.5], [102.5, 28.5], [104.6, 28.8], [106.5, 29.6], [108.4, 30.8], [110.3, 31.0], [111.3, 30.7], [112.2, 30.3], [113.1, 29.4], [114.3, 30.6], [116.0, 29.7], [117.4, 30.6], [118.8, 32.0], [120.3, 31.9], [121.8, 31.4]],
    [[106.9, 33.1], [109.0, 32.7], [110.8, 32.6], [112.1, 32.0], [113.4, 31.0], [114.3, 30.6]],
    [[105.7, 34.6], [107.1, 34.4], [108.9, 34.4], [110.3, 34.6]],
    [[113.5, 32.5], [115.5, 32.5], [117.0, 32.9], [119.0, 33.3], [120.0, 33.6]],
    [[110.5, 25.5], [112.6, 27.0], [112.9, 28.2], [113.1, 29.4]],
    [[104.0, 24.5], [107.0, 23.5], [110.0, 23.4], [113.3, 23.1]]
  ];
  // 山脈：[經度, 緯度, 經向半徑, 緯向半徑, 高度]
  var MOUNTS = [[108.0, 33.8, 3.2, 0.55, 1], [113.8, 37.3, 0.6, 2.4, 0.85], [99.5, 31.0, 3.2, 4.5, 1.2], [108.5, 32.0, 2.2, 0.5, 0.8], [112.5, 25.3, 3.5, 0.6, 0.7],
    [102.5, 38.8, 3.5, 0.9, 0.8], [118.5, 41.5, 3.5, 0.8, 0.6], [111.0, 29.0, 0.6, 1.5, 0.6], [117.5, 27.0, 1.2, 1.8, 0.55], [104.0, 33.6, 1.2, 0.8, 0.9], [117.6, 36.2, 0.8, 0.5, 0.6]];

  function inPoly(P, x, y) {
    var ins = false;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++) {
      var xi = P[i][0], yi = P[i][1], xj = P[j][0], yj = P[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  function hash(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
  function noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  // ---- 開源美術：img/worldmap.png (真實地形：AWS Terrain Tiles 高程、Natural Earth 河湖；山和樹來自 CC0 的 Ninja Adventure 素材包)
  //      img/mapicons.png (城池圖示，同一素材包)；都由 tools/build_map.py 產生。圖還沒載入時先畫程式生成的地圖
  var MAPIMG = typeof Image !== 'undefined' ? new Image() : {}, ICONS = typeof Image !== 'undefined' ? new Image() : {};   // Node (模擬工具) 沒有 Image
  MAPIMG.onload = function () { base = null; tintCache = null; };
  MAPIMG.src = 'img/worldmap.png?v=1'; ICONS.src = 'img/mapicons.png?v=1';
  var ICON_RECT = { village: [0, 16, 16, 16], town: [16, 0, 16, 32], capital: [32, 16, 32, 16], pass: [64, 0, 16, 32] };

  // 地形底圖：每 4 個點一格，像素風
  var CELL = 4, GW = MW / CELL, GH = MH / CELL, base = null, landMask = null, nearest = null;
  function buildBase() {
    if (MAPIMG.complete && MAPIMG.naturalWidth) {
      var mc = document.createElement('canvas'); mc.width = MAPIMG.naturalWidth; mc.height = MAPIMG.naturalHeight;
      var mg = mc.getContext('2d'); mg.drawImage(MAPIMG, 0, 0);
      var md = null; try { md = mg.getImageData(0, 0, mc.width, mc.height).data; } catch (e) { md = null; }
      if (md) {
        landMask = new Uint8Array(GW * GH); nearest = new Int16Array(GW * GH);
        var sx = mc.width / GW, sy = mc.height / GH;
        for (var q0 = 0; q0 < GW * GH; q0++) { var ix = Math.floor((q0 % GW + 0.5) * sx), iy = Math.floor((Math.floor(q0 / GW) + 0.5) * sy); landMask[q0] = md[(iy * mc.width + ix) * 4 + 3] === 255 ? 1 : 0; }
        base = mc; findNearest(); return;
      }
    }
    var c = document.createElement('canvas'); c.width = GW; c.height = GH;
    var g = c.getContext('2d'), img = g.createImageData(GW, GH), d = img.data;
    landMask = new Uint8Array(GW * GH); nearest = new Int16Array(GW * GH);
    var riverG = document.createElement('canvas'); riverG.width = GW; riverG.height = GH;
    var rg = riverG.getContext('2d'); rg.strokeStyle = '#000'; rg.lineCap = 'round'; rg.lineJoin = 'round';
    RIVERS.forEach(function (r, k) {
      rg.lineWidth = k < 2 ? 1.6 : 1.1; rg.beginPath();
      r.forEach(function (p, i) { var x = px(p[0]) / CELL, y = py(p[1]) / CELL; if (i) rg.lineTo(x, y); else rg.moveTo(x, y); });
      rg.stroke();
    });
    var rv = rg.getImageData(0, 0, GW, GH).data;
    for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++) {
      var lon = 97 + (x + 0.5) * CELL / 34, lat = 43 - (y + 0.5) * CELL / 33, i = y * GW + x, o = i * 4;
      var land = inPoly(COAST, lon, lat) || inPoly(KOREA, lon, lat);
      ISLES.forEach(function (s) { if (((lon - s[0]) / s[2]) * ((lon - s[0]) / s[2]) + ((lat - s[1]) / s[3]) * ((lat - s[1]) / s[3]) < 1) land = true; });
      var n = noise(x / 9, y / 9) * 0.6 + noise(x / 3.5, y / 3.5) * 0.4, r, gg, b;
      if (!land) {
        var deep = 0; for (var k = 1; k < 7 && !deep; k++) { /* 近岸較淺 */ var lx = 97 + (x + 0.5 + k) * CELL / 34; if (inPoly(COAST, lx, lat)) deep = k; }
        r = 46; gg = 88; b = 122; if (deep && deep < 4) { r = 62; gg = 108; b = 138; }
        if (hash(x, y * 3) > 0.985) { r += 40; gg += 40; b += 40; }
        d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255; continue;
      }
      landMask[i] = 1;
      // 北方黃土、南方綠地、西邊高原
      var north = Math.max(0, Math.min(1, (lat - 30) / 9)), west = Math.max(0, Math.min(1, (103 - lon) / 5));
      r = 110 + north * 70 - west * 6; gg = 150 + north * 20 - west * 20; b = 78 + north * 20 + west * 10;
      if (lat > 39.5 && lon < 112) { r += 22; gg += 8; b += 4; }   // 塞外草原 / 沙漠
      var mt = 0;
      MOUNTS.forEach(function (m) { var dx = (lon - m[0]) / m[2], dy = (lat - m[1]) / m[3], e = dx * dx + dy * dy; if (e < 1) mt = Math.max(mt, (1 - e) * m[4]); });
      mt *= 0.7 + n * 0.6;
      if (mt > 0.25) { r -= 28; gg -= 34; b -= 20; }
      if (mt > 0.55) { r = 132 + n * 20; gg = 118 + n * 14; b = 96; }
      if (mt > 0.9) { r = 214; gg = 210; b = 204; }
      var k2 = 0.9 + n * 0.2; r *= k2; gg *= k2; b *= k2;
      if (rv[o + 3] > 90) { r = 70; gg = 124; b = 160; }
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
    // 山的筆觸：小三角形
    g.putImageData(img, 0, 0);
    for (y = 0; y < GH; y += 3) for (x = 0; x < GW; x += 4) {
      var lon2 = 97 + (x + 0.5) * CELL / 34, lat2 = 43 - (y + 0.5) * CELL / 33, mt2 = 0;
      MOUNTS.forEach(function (m) { var dx = (lon2 - m[0]) / m[2], dy = (lat2 - m[1]) / m[3], e = dx * dx + dy * dy; if (e < 1) mt2 = Math.max(mt2, (1 - e) * m[4]); });
      if (mt2 > 0.3 && hash(x, y) < 0.7 && landMask[y * GW + x]) {
        var ox = x + ((y / 3) % 2 ? 2 : 0);
        g.fillStyle = 'rgba(60,46,34,0.55)'; g.fillRect(ox, y + 1, 3, 1); g.fillRect(ox + 1, y, 1, 1);
        g.fillStyle = 'rgba(255,248,230,0.35)'; g.fillRect(ox + 1, y, 1, 1);
      }
    }
    // 長城
    g.fillStyle = '#6a5a4a';
    for (var lo = 100; lo < 119.6; lo += 0.12) {
      var la = 39.2 + Math.sin((lo - 100) * 0.55) * 0.7 + (lo > 112 ? 1.2 : 0.6) - (lo < 104 ? 0.3 : 0);
      if (hash(lo * 10, 3) < 0.85) g.fillRect(Math.round(px(lo) / CELL), Math.round(py(la) / CELL), 1, 1);
    }
    base = c; findNearest();
  }
  function findNearest() {
    for (var q = 0; q < GW * GH; q++) {
      var cx = (q % GW + 0.5) * CELL, cy = (Math.floor(q / GW) + 0.5) * CELL, best = 0, bd = 1e9;
      for (var j = 0; j < NODES.length; j++) { var dd = (cx - px(NODES[j][2])) * (cx - px(NODES[j][2])) + (cy - py(NODES[j][3])) * (cy - py(NODES[j][3])); if (dd < bd) { bd = dd; best = j; } }
      nearest[q] = bd < 140 * 140 ? best : -1;
    }
  }

  // 勢力範圍：依最近的城上色，邊界畫深一點
  var tintCache = null, tintKey = '';
  // pol = 勢力圖模式：實心上色；一般模式淡淡上色。邊界都是 2 格寬的深色線
  function tint(w, pol) {
    var key = w.owner.join(',') + (pol ? '|p' : '');
    if (tintCache && key === tintKey) return tintCache;
    var c = document.createElement('canvas'); c.width = GW; c.height = GH;
    var g = c.getContext('2d'), img = g.createImageData(GW, GH), d = img.data;
    var cols = {};
    Object.keys(F).forEach(function (f) { var h = F[f].color; cols[f] = [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; });
    for (var q = 0; q < GW * GH; q++) {
      if (!landMask[q] || nearest[q] < 0) continue;
      var f = w.owner[nearest[q]], col = cols[f], x = q % GW, y = Math.floor(q / GW);
      var edge = 0;   // 0 內部、1 緊貼邊界、2 邊界內側第二格
      for (var dy2 = -2; dy2 <= 2 && edge !== 1; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) {
        var xx = x + dx2, yy = y + dy2; if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
        var qq = yy * GW + xx; if (nearest[qq] < 0 || !landMask[qq] || w.owner[nearest[qq]] === f) continue;
        var dd2 = Math.max(Math.abs(dx2), Math.abs(dy2)); if (dd2 === 1) { edge = 1; break; } if (dd2 === 2) edge = 2;
      }
      var o = q * 4;
      if (edge === 1) { d[o] = col[0] * 0.45; d[o + 1] = col[1] * 0.45; d[o + 2] = col[2] * 0.45; d[o + 3] = 235; }   // 深色邊界線
      else { d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = edge ? 230 : pol ? 175 : f === 'player' ? 120 : 92; }
    }
    g.putImageData(img, 0, 0);
    tintCache = c; tintKey = key;
    return c;
  }

  // 城、關、首都的小圖示 (像素風)
  function icon(g, x, y, kind, col, tier) {
    var s = 2, X = Math.round(x), Y = Math.round(y);
    function r(c, a, b, w, h) { g.fillStyle = c; g.fillRect(X + a * s, Y + b * s, w * s, h * s); }
    if (kind === 'p') {                                   // 關隘：城門
      r('#2a2018', -6, -6, 12, 9); r('#b8a890', -5, -5, 10, 7); r(col, -5, -7, 10, 2); r('#2a2018', -2, -2, 4, 4); r('#5a4030', -1, -1, 2, 3);
      r('#8a7a60', -5, 0, 10, 1); return;
    }
    var w = kind === 'k' ? 8 : 6 + (tier > 2 ? 1 : 0);
    r('#2a2018', -w - 1, -w + 1, w * 2 + 2, w + 2);
    r('#c8b898', -w, -w + 2, w * 2, w);                  // 城牆
    for (var k = -w; k < w; k += 2) r('#c8b898', k, -w + 1, 1, 1);
    r('#9a8a70', -w, 1, w * 2, 1);
    r(col, -3, -w - 2, 6, 3); r('#2a2018', -4, -w - 3, 8, 1);   // 屋頂 (勢力色)
    if (kind === 'k') { r(col, -w + 1, -w - 1, 3, 2); r(col, w - 4, -w - 1, 3, 2); r('#f0d060', -1, -w - 6, 1, 4); r('#e03020', 0, -w - 6, 3, 2); }
    r('#3a2a20', -1, -1, 2, 2);
  }

  // 勢力的旗號字 (公孫瓚 / 公孫度、袁紹 / 袁術 這種同姓的用名字區分)
  var FLAG_CH = { player: '義', dong: '董', yuan: '袁', cao: '曹', zan: '瓚', du: '度', kong: '孔', yellow: '黃', ma: '馬', lu: '魯',
                  zhang: '璋', meng: '孟', shu: '術', tao: '陶', biao: '表', sun: '孫', yao: '繇', xie: '士' };
  function flagCh(f) { return FLAG_CH[f] || (F[f] && F[f].name[0]) || '?'; }
  function inkOn(hex) {   // 旗面亮就用深色字，暗就用淺色字
    var r = parseInt(hex.substr(1, 2), 16), gg = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
    return r * 0.299 + gg * 0.587 + b * 0.114 > 150 ? '#2a1a10' : '#fff4dc';
  }
  // 城上的勢力大旗：旗桿 + 黑框旗面 + 勢力字，微微飄動
  function banner(g, x, y, f, t, big) {
    var col = F[f].color, bw = big ? 19 : 16, bh = big ? 17 : 15, wv = Math.sin(t / 260 + x) > 0.3 ? 1 : 0;
    g.fillStyle = '#2a2018'; g.fillRect(x - 1, y - bh - 8, 2, bh + 12);
    g.fillStyle = '#f0d060'; g.fillRect(x - 2, y - bh - 10, 4, 3);                 // 旗桿頂
    g.fillStyle = '#1a120c'; g.fillRect(x + 1, y - bh - 8 + wv, bw + 2, bh + 2);   // 黑框
    g.fillStyle = col; g.fillRect(x + 2, y - bh - 7 + wv, bw, bh);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x + 2, y - bh - 7 + wv, bw, 2);
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x + 2, y - 9 + wv, bw, 2);
    g.fillStyle = inkOn(col); g.font = 'bold ' + (big ? 14 : 12) + 'px "Microsoft JhengHei", "Noto Sans TC", sans-serif'; g.textAlign = 'center';
    g.fillText(flagCh(f), x + 2 + bw / 2, y - 9 + wv - (bh - (big ? 14 : 12)) / 2);
  }

  // 主將的旗子
  function flag(g, x, y, name, t) {
    var wv = Math.sin(t / 200) > 0 ? 1 : 0;
    g.fillStyle = '#2a2018'; g.fillRect(x - 1, y - 34, 3, 30);
    g.fillStyle = '#e8c040'; g.fillRect(x + 2, y - 34 + wv, 18, 12); g.fillStyle = '#b08a20'; g.fillRect(x + 2, y - 24 + wv, 18, 2);
    g.fillStyle = '#7a1a10'; g.font = 'bold 11px "Microsoft JhengHei", sans-serif'; g.textAlign = 'center'; g.fillText((name || '我')[0], x + 11, y - 24 + wv);
  }

  function draw(cv, w, ui) {
    if (!base) buildBase();
    var g = cv.getContext('2d'), now = performance.now(), dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = cv.clientWidth || MW, want = Math.min(2800, Math.round(cw * dpr));   // 放大時解析度設上限，避免每格重畫太大的圖
    if (cv.width !== want) { cv.width = want; cv.height = Math.round(want * MH / MW); }
    g.setTransform(cv.width / MW, 0, 0, cv.height / MH, 0, 0);
    g.imageSmoothingEnabled = false;
    var pol = !!ui.political;
    g.drawImage(base, 0, 0, MW, MH);
    if (pol) { g.fillStyle = 'rgba(236,228,208,0.55)'; g.fillRect(0, 0, MW, MH); }   // 勢力圖：地形淡化
    g.drawImage(tint(w, pol), 0, 0, MW, MH);
    // 道路
    LINKS.forEach(function (l) {
      var a = NODES[BYID[l[0]]], b = NODES[BYID[l[1]]], ia = BYID[l[0]], ib = BYID[l[1]];
      var hot = (ia === w.at || ib === w.at);
      g.strokeStyle = hot ? 'rgba(255,236,170,0.95)' : pol ? 'rgba(70,50,34,0.3)' : 'rgba(70,50,34,0.55)'; g.lineWidth = hot ? 3 : pol ? 1.5 : 2;
      g.setLineDash(hot ? [] : [5, 4]);
      g.beginPath(); g.moveTo(px(a[2]), py(a[3])); g.lineTo(px(b[2]), py(b[3])); g.stroke();
    });
    g.setLineDash([]);
    // 野外討伐點：帳篷
    fix(w);
    g.textAlign = 'center';
    CAMPS.forEach(function (c, k) {
      var x = px(c[2]), y = py(c[3]), open = campOpen(w, k), near = campNear(w, k);
      if (pol && !near) return;   // 勢力圖：只畫鄰近的討伐點
      g.globalAlpha = open ? 1 : 0.45;
      if (ui.sel === CAMP0 + k) { g.strokeStyle = '#fff6c0'; g.lineWidth = 2; g.beginPath(); g.arc(x, y - 4, 16 + Math.sin(now / 160) * 2, 0, 6.283); g.stroke(); }
      if (w.camps[k].boss && open) { g.fillStyle = '#ff5040'; g.font = 'bold 12px sans-serif'; g.fillText('★', x + 10, y - 10); }
      if (near && open) { g.strokeStyle = 'rgba(255,170,60,0.95)'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(x, y - 4, 13, 0, 6.283); g.stroke(); g.setLineDash([]); }
      if (ICONS.complete && ICONS.naturalWidth) g.drawImage(ICONS, 80, 16, 16, 16, x - 10, y - 14, 20, 20);
      else { g.fillStyle = '#a07040'; g.beginPath(); g.moveTo(x - 8, y + 4); g.lineTo(x, y - 10); g.lineTo(x + 8, y + 4); g.fill(); }
      g.font = '11px "Microsoft JhengHei", sans-serif';
      var tw = g.measureText(c[1]).width + 6;
      g.fillStyle = 'rgba(60,30,10,0.7)'; g.fillRect(x - tw / 2, y + 7, tw, 14);
      g.fillStyle = open ? '#ffd8a0' : '#b0a090'; g.fillText(c[1], x, y + 18);
      g.globalAlpha = 1;
    });
    // 探索點：圓形徽章 + 種類的字；可以去的有金色虛線圈，探索過的變淡
    SITES.forEach(function (c, k) {
      var x = px(c[2]), y = py(c[3]), K = SITE_KINDS[c[4]], open = siteOpen(w, k), near = siteNear(w, k);
      if (pol && !near && !open) return;
      g.globalAlpha = open ? 1 : 0.4;
      if (ui.sel === SITE0 + k) { g.strokeStyle = '#fff6c0'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 14 + Math.sin(now / 160) * 2, 0, 6.283); g.stroke(); }
      if (near && open) { g.strokeStyle = 'rgba(255,220,90,0.95)'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(x, y, 11.5, 0, 6.283); g.stroke(); g.setLineDash([]); }
      g.fillStyle = '#1a120c'; g.beginPath(); g.arc(x, y, 9, 0, 6.283); g.fill();
      g.fillStyle = K.color; g.beginPath(); g.arc(x, y, 7.5, 0, 6.283); g.fill();
      g.fillStyle = '#1a0e06'; g.font = 'bold 10px "Microsoft JhengHei", "Noto Sans TC", sans-serif'; g.textAlign = 'center'; g.fillText(K.ch, x, y + 3.5);
      if (open && (near || !pol)) {
        g.font = '10px "Microsoft JhengHei", sans-serif'; var tw = g.measureText(c[1]).width + 6;
        g.fillStyle = 'rgba(30,20,10,0.7)'; g.fillRect(x - tw / 2, y + 10, tw, 13);
        g.fillStyle = '#ffe8b0'; g.fillText(c[1], x, y + 20);
      }
      g.globalAlpha = 1;
    });
    // 城池
    NODES.forEach(function (n, i) {
      var x = px(n[2]), y = py(n[3]), f = w.owner[i], col = F[f].color;
      var near = ADJ[w.at].indexOf(i) >= 0;
      if (ui.sel === i) { g.strokeStyle = '#fff6c0'; g.lineWidth = 2; g.beginPath(); g.arc(x, y - 4, 22 + Math.sin(now / 160) * 2, 0, 6.283); g.stroke(); }
      if (w.threat && w.threat.node === i) { g.fillStyle = 'rgba(230,40,30,' + (0.35 + Math.sin(now / 120) * 0.2) + ')'; g.beginPath(); g.arc(x, y - 4, 20, 0, 6.283); g.fill(); }
      if (near && f !== 'player') { g.strokeStyle = 'rgba(255,90,60,0.9)'; g.lineWidth = 2; g.setLineDash([4, 3]); g.beginPath(); g.arc(x, y - 4, 17, 0, 6.283); g.stroke(); g.setLineDash([]); }
      if (pol) {                    // 勢力圖：城是勢力色的圓點 (首都較大、有金框)
        var rr = n[6] === 'k' ? 7 : 5;
        g.fillStyle = '#1a120c'; g.beginPath(); g.arc(x, y - 2, rr + 2, 0, 6.283); g.fill();
        g.fillStyle = n[6] === 'k' ? '#f0d060' : '#f4ecd8'; g.beginPath(); g.arc(x, y - 2, rr + 1, 0, 6.283); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(x, y - 2, rr, 0, 6.283); g.fill();
      } else if (ICONS.complete && ICONS.naturalWidth) {
        var key = n[6] === 'k' ? 'capital' : n[6] === 'p' ? 'pass' : n[4] >= 3 ? 'town' : 'village', rc = ICON_RECT[key];
        var sc = key === 'capital' ? 1.25 : 1.5, iw = rc[2] * sc, ih = rc[3] * sc, ix0 = Math.round(x - iw / 2), iy0 = Math.round(y + 6 - ih);
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x, y + 5, iw / 2 + 2, 5, 0, 0, 6.283); g.fill();
        g.drawImage(ICONS, rc[0], rc[1], rc[2], rc[3], ix0, iy0, iw, ih);
      } else icon(g, x, y, n[6], col, n[4]);
      if (!pol) banner(g, x + 9, y - 6, f, now, n[6] === 'k' || n[4] >= 4);   // 勢力大旗 (勢力圖改用大字勢力名)
      var tr = f !== 'player' && cityTrait(w, i);   // 城的強弱標記
      if (tr && tr !== 'weak') {
        var mark = tr === 'tyrant' ? '☠' : tr === 'heroes' ? '▲▲' : '▲';
        g.font = 'bold 12px sans-serif'; g.textAlign = 'right'; g.lineWidth = 3; g.strokeStyle = '#1a0a06';
        g.strokeText(mark, x - 8, y - 6); g.fillStyle = TRAITS[tr].color; g.fillText(mark, x - 8, y - 6);
      }
    });
    regionLabels(g, w, pol);
    NODES.forEach(function (n, i) {      // 城名最後畫，才不會被隔壁城的旗子蓋住
      var x = px(n[2]), y = py(n[3]), f = w.owner[i];
      var label = n[1], fs = pol ? 11 : n[6] === 'k' || n[4] >= 4 ? 14 : 12;
      g.font = 'bold ' + fs + 'px "Microsoft JhengHei", "Noto Sans TC", sans-serif';
      var tw = g.measureText(label).width + 8;
      g.fillStyle = 'rgba(20,16,12,0.72)'; g.fillRect(x - tw / 2, y + 7, tw, fs + 5);
      g.fillStyle = f === 'player' ? '#ffe070' : '#f4ecd8'; g.fillText(label, x, y + 7 + fs);
    });
    // 行軍中的動畫
    var m = ui.march, ax = px(NODES[w.at][2]), ay = py(NODES[w.at][3]);
    if (m) { var k = Math.min(1, (now - m.t0) / m.dur); ax = px(NODES[m.a][2]) + (px(NODES[m.b][2]) - px(NODES[m.a][2])) * k; ay = py(NODES[m.a][3]) + (py(NODES[m.b][3]) - py(NODES[m.a][3])) * k; }
    flag(g, ax + 10, ay - 2, ui.name, now);
    // 勢力一覽：旗號、名字、城數 (左下角)
    var cnt = {};
    w.owner.forEach(function (f) { cnt[f] = (cnt[f] || 0) + 1; });
    var live = Object.keys(F).filter(function (f) { return cnt[f]; }).sort(function (a, b) { return a === 'player' ? -1 : b === 'player' ? 1 : cnt[b] - cnt[a]; });
    var cols2 = live.length > 9 ? 2 : 1, rowsL = Math.ceil(live.length / cols2), lw = 104, lx = 8, ly = MH - 12 - rowsL * 19;
    g.fillStyle = 'rgba(20,16,12,0.74)'; g.fillRect(lx, ly - 6, cols2 * lw + 8, rowsL * 19 + 10);
    live.forEach(function (f, k) {
      var cx = lx + 6 + Math.floor(k / rowsL) * lw, cy = ly + (k % rowsL) * 19, col = F[f].color;
      g.fillStyle = '#1a120c'; g.fillRect(cx, cy, 18, 16);
      g.fillStyle = col; g.fillRect(cx + 1, cy + 1, 16, 14);
      g.fillStyle = inkOn(col); g.font = 'bold 12px "Microsoft JhengHei", "Noto Sans TC", sans-serif'; g.textAlign = 'center';
      g.fillText(flagCh(f), cx + 9, cy + 13);
      g.textAlign = 'left'; g.font = '12px "Microsoft JhengHei", "Noto Sans TC", sans-serif';
      g.fillStyle = f === 'player' ? '#ffe070' : '#f0e6d0';
      g.fillText((f === 'player' ? (ui.name || '我軍') : F[f].name) + ' ' + cnt[f], cx + 23, cy + 13);
    });
    // 標題列
    g.fillStyle = 'rgba(20,16,12,0.8)'; g.fillRect(8, 8, 220, 46);
    g.fillStyle = '#f0d890'; g.font = 'bold 16px "Microsoft JhengHei", sans-serif'; g.textAlign = 'left';
    g.fillText(monthText(w.turn), 18, 28);
    g.fillStyle = '#d8ccb0'; g.font = '13px "Microsoft JhengHei", sans-serif';
    g.fillText('領地 ' + owned(w) + ' / ' + NODES.length + ' 座城', 18, 47);
  }
  // 勢力名大字：同一勢力相連的城算一塊，寫在那一塊的中間 (兩座城以上才寫；勢力圖每塊都寫)
  function regionLabels(g, w, pol) {
    var seen = {};
    NODES.forEach(function (n, i) {
      if (seen[i]) return;
      var f = w.owner[i], grp = [i], k = 0; seen[i] = 1;
      while (k < grp.length) { ADJ[grp[k++]].forEach(function (j) { if (!seen[j] && w.owner[j] === f) { seen[j] = 1; grp.push(j); } }); }
      if (grp.length < (pol ? 1 : 2)) return;
      var sx = 0, sy = 0; grp.forEach(function (j) { sx += px(NODES[j][2]); sy += py(NODES[j][3]); });
      var cx = sx / grp.length, cy = sy / grp.length + (grp.length === 1 ? -26 : -14);
      var name = f === 'player' ? '我軍' : F[f].name, fs = Math.min(pol ? 30 : 24, (pol ? 15 : 13) + grp.length * 2);
      g.font = 'bold ' + fs + 'px "Microsoft JhengHei", "Noto Sans TC", sans-serif'; g.textAlign = 'center';
      g.globalAlpha = pol ? 0.95 : 0.72; g.lineJoin = 'round';
      g.lineWidth = 5; g.strokeStyle = 'rgba(20,12,8,0.85)'; g.strokeText(name, cx, cy);
      var col = F[f].color, r = parseInt(col.substr(1, 2), 16), gg = parseInt(col.substr(3, 2), 16), b = parseInt(col.substr(5, 2), 16);
      g.fillStyle = 'rgb(' + Math.min(255, r + 70) + ',' + Math.min(255, gg + 70) + ',' + Math.min(255, b + 70) + ')';   // 勢力色調亮，深色描邊上看得清楚
      g.fillText(name, cx, cy);
      g.globalAlpha = 1;
    });
  }
  function at(w, x, y) {
    var best = -1, bd = 24 * 24;
    NODES.forEach(function (n, i) { var dx = x - px(n[2]), dy = y - (py(n[3]) - 2); if (dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; } });
    CAMPS.forEach(function (c, k) { var dx = x - px(c[2]), dy = y - (py(c[3]) - 2); if (dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = CAMP0 + k; } });
    SITES.forEach(function (c, k) { var dx = x - px(c[2]), dy = y - py(c[3]); if (dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = SITE0 + k; } });
    return best;
  }

  S.FACTIONS = F;
  S.World = {
    W: MW, H: MH, NODES: NODES, ADJ: ADJ, BYID: BYID, FACTIONS: F, CAMPS: CAMPS, CAMP_KINDS: CAMP_KINDS, CAMP0: CAMP0,
    SITES: SITES, SITE_KINDS: SITE_KINDS, SITE0: SITE0, siteOpen: siteOpen, siteNear: siteNear, siteTier: siteTier, siteVisited: siteVisited, siteStage: siteStage,
    BAL: BAL, FORT_HOLD: FORT_HOLD, FORT_UPKEEP: FORT_UPKEEP,
    SIG: SIG, defeated: defeated, sigText: sigText, officer: officer,
    fix: fix, campStage: campStage, campCleared: campCleared, campOpen: campOpen, campNear: campNear, campTier: campTier, seeded: seeded,
    officers: officers, officerPreset: officerPreset, army: army, TRAITS: TRAITS, cityTrait: cityTrait,
    STRENGTH: STRENGTH, GROWTH: GROWTH, GROWTH_KEYS: GROWTH_KEYS, STARTS: STARTS,
    create: create, owned: owned, alive: alive, stage: stage, capture: capture, tick: tick, defender: defender, say: say,
    monthText: monthText, draw: draw, at: at,
    node: function (i) { var n = NODES[i]; return { id: n[0], name: n[1], tier: n[4], kind: n[6], x: px(n[2]), y: py(n[3]) }; }
  };
})(window.Sango);
