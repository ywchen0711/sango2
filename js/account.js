/*
 * 帳號登入與進度儲存
 *   登入：進度存在 Supabase 的 saves 表 (設定見 js/supabase-config.js)
 *   未登入：以訪客身分遊玩，進度存在這台裝置的瀏覽器 (localStorage)
 * 給 js/campaign.js 用的介面：S.store.ready / load() / save(profile)，登入狀態改變時呼叫 S.store.onChange()
 */
(function (S) {
  'use strict';

  var bar = document.getElementById('account');
  var cfg = window.SANGO_SUPABASE || {};
  var GUEST_KEY = 'sango2-guest-profile';
  var VERSION = 2;                // 進度格式版本 (舊版的自由對戰存檔不相容)

  var client = null, user = null;
  var writing = Promise.resolve();
  var readyResolve;

  // ---- 5 個存檔欄位：訪客各存一個 localStorage 鍵；登入時 5 欄一起存在帳號的那一筆資料 ({ slots: [...] }) ----
  var SLOTS = 5, SLOT_KEY = 'sango2.slot';
  var slot = 0;
  try { slot = Math.max(0, Math.min(SLOTS - 1, Number(localStorage.getItem(SLOT_KEY)) || 0)); } catch (e) { /* 無痕模式 */ }
  var cloudBox = null;            // 雲端的 { slots: [...] } (讀過一次就快取)

  var store = S.store = {
    SLOTS: SLOTS,
    ready: new Promise(function (r) { readyResolve = r; }),
    onChange: null,
    isCloud: function () { return !!user; },
    slot: function () { return slot; },
    setSlot: function (n) {
      slot = Math.max(0, Math.min(SLOTS - 1, n | 0));
      try { localStorage.setItem(SLOT_KEY, String(slot)); } catch (e) { /* 無痕模式 */ }
    },
    // 5 個欄位的進度 (沒有就是 null)，給存檔選單顯示摘要
    list: function () {
      if (!user) return Promise.resolve(range().map(function (n) { return loadGuest(n); }));
      return fetchBox().then(function (box) { return range().map(function (n) { return valid(box.slots[n]); }); });
    },
    load: function () { return user ? loadCloud() : Promise.resolve(loadGuest(slot)); },
    save: function (profile, n) {
      if (profile) profile.version = VERSION;
      var at = n == null ? slot : n;
      return user ? saveCloud(profile, at) : Promise.resolve(saveGuest(profile, at));
    }
  };
  function range() { var a = []; for (var i = 0; i < SLOTS; i++) a.push(i); return a; }

  function valid(p) { return p && p.version === VERSION && p.general ? p : null; }

  // ======================= 訪客 (localStorage) =======================
  function guestKey(n) { return n ? GUEST_KEY + '-' + n : GUEST_KEY; }   // 第 1 欄沿用舊的鍵，舊存檔直接出現在第 1 欄
  function loadGuest(n) {
    try { return valid(JSON.parse(localStorage.getItem(guestKey(n || 0)))); } catch (e) { return null; }
  }
  function saveGuest(profile, n) {
    try {
      if (profile) localStorage.setItem(guestKey(n || 0), JSON.stringify(profile));
      else localStorage.removeItem(guestKey(n || 0));
    } catch (e) { message(S.t('瀏覽器無法儲存進度'), true); }
  }

  // ======================= Supabase =======================
  // 帳號的那一筆資料：新格式 { slots: [...] }；舊格式 (只有一份進度) 放進第 1 欄
  function fetchBox() {
    if (cloudBox) return Promise.resolve(cloudBox);
    return client.from('saves').select('data').eq('user_id', user.id).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      var d = r.data && r.data.data;
      cloudBox = d && Array.isArray(d.slots) ? { slots: d.slots.slice(0, SLOTS) } : { slots: [valid(d) || null] };
      while (cloudBox.slots.length < SLOTS) cloudBox.slots.push(null);
      return cloudBox;
    });
  }
  function loadCloud() {
    return fetchBox().then(function (box) {
      var p = valid(box.slots[slot]);
      if (p) return p;
      if (box.slots.some(valid)) return null;
      // 帳號裡還沒有任何進度：把這台裝置第 1 欄的訪客進度帶進來
      var guest = loadGuest(0);
      if (!guest || slot !== 0) return null;
      return saveCloud(guest, 0).then(function () {
        saveGuest(null, 0);
        message(S.t('已把訪客進度存到帳號'));
        return guest;
      });
    });
  }

  function saveCloud(profile, n) {
    if (!cloudBox) return fetchBox().then(function () { return saveCloud(profile, n); });
    cloudBox.slots[n == null ? slot : n] = profile || null;
    var row = { user_id: user.id, data: { slots: cloudBox.slots }, updated_at: new Date().toISOString() };
    // 依序寫入，避免兩次寫入互相覆蓋
    writing = writing.then(function () {
      return client.from('saves').upsert(row).then(function (r) { if (r.error) throw r.error; });
    });
    return writing.catch(function (err) {
      writing = Promise.resolve();
      message(S.t('儲存失敗：') + errText(err), true);
      throw err;
    });
  }

  // Supabase 的英文錯誤訊息翻成中文
  function errText(err) {
    var m = (err && err.message) || String(err);
    if (/Invalid login credentials/i.test(m)) return S.t('Email 或密碼錯誤');
    if (/already registered|already been registered/i.test(m)) return S.t('這個 email 已經註冊過');
    if (/Email not confirmed/i.test(m)) return S.t('請先到信箱點確認連結');
    if (/Password should be at least/i.test(m)) return S.t('密碼至少需要 6 個字元');
    if (/invalid/i.test(m) && /email/i.test(m)) return S.t('Email 格式不正確');
    if (/Failed to fetch|NetworkError/i.test(m)) return S.t('無法連線 Supabase');
    if (/rate limit/i.test(m)) return S.t('嘗試次數太多，請稍後再試');
    return m;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  // ======================= 畫面 =======================
  function renderLoggedOut(msg, isError) {
    bar.innerHTML =
      '<form class="login">' +
        '<input name="email" type="email" placeholder="Email" autocomplete="username" required>' +
        S.t('<input name="password" type="password" placeholder="密碼（至少 6 字）" autocomplete="current-password" minlength="6" required>') +
        S.t('<button type="submit" data-act="login">登入</button>') +
        S.t('<button type="submit" data-act="register">註冊</button>') +
        '<span class="acc-msg"></span>' +
      '</form>';
    message(msg || S.t('訪客模式：進度只存在這台裝置，登入後可存到雲端、換裝置繼續玩'), isError);
    var form = bar.querySelector('form');
    var act = 'login';
    Array.prototype.forEach.call(form.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () { act = b.dataset.act; });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var creds = { email: form.email.value.trim(), password: form.password.value };
      message(act === 'login' ? S.t('登入中…') : S.t('註冊中…'));
      var req = act === 'login' ? client.auth.signInWithPassword(creds) : client.auth.signUp(creds);
      req.then(function (r) {
        if (r.error) throw r.error;
        if (!r.data.session) { message(S.t('註冊成功！請到信箱點確認連結後再登入')); return; }
        setUser(r.data.session.user, act === 'register' ? S.t('註冊成功！') : '');
      }).catch(function (err) { message(errText(err), true); });
    });
  }

  function renderLoggedIn(msg) {
    var name = (user.email || '').split('@')[0];
    bar.innerHTML =
      '<span class="acc-user" title="' + esc(user.email || '') + '">👤 ' + esc(name) + '</span>' +
      S.t('<span class="acc-note">進度自動存到雲端</span>') +
      S.t('<button data-act="logout">登出</button>') +
      '<span class="acc-msg"></span>';
    message(msg || '');
    bar.querySelector('[data-act=logout]').addEventListener('click', function () { client.auth.signOut(); });
  }

  function message(text, isError) {
    var el = bar.querySelector('.acc-msg');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('error', !!isError);
  }

  function setUser(u, msg) {
    user = u; cloudBox = null;   // 換帳號：重新讀雲端的存檔欄位
    if (u) renderLoggedIn(msg); else renderLoggedOut(msg);
    if (store.onChange) store.onChange();
  }

  // ======================= 啟動 =======================
  if (!window.supabase || !cfg.url || /YOUR-/.test(cfg.url + cfg.key)) {
    bar.innerHTML = '<span class="acc-msg">進度自動存在這台裝置的瀏覽器</span>';
    readyResolve();
    return;
  }
  client = window.supabase.createClient(cfg.url, cfg.key);
  client.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT' && user) setUser(null, S.t('已登出，切換為訪客模式'));
  });
  client.auth.getSession().then(function (r) {
    var session = r.data && r.data.session;
    user = session ? session.user : null;
    if (user) renderLoggedIn(); else renderLoggedOut();
  }, function () { renderLoggedOut(); }).then(readyResolve);
})(window.Sango);
