// 小橘 · 桌宠渲染进程：状态机 + 键鼠反馈 + 溜达/重力 + 气泡对话 + 养成/天气联动
(async function () {
  const $ = (s) => document.querySelector(s);
  const api = window.juju;
  let cfg = await api.getConfig();
  const assets = await api.getAssets();
  const M = await api.getManifest();
  let L = (await api.i18n()).locale;
  let rs = await api.raising();
  let weather = await api.weather();
  let scr = await api.screenInfo();

  const now = () => Date.now();
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const petName = () => cfg.name || L.defaultName;
  const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : k === 'name' ? petName() : m));
  const line = (k, vars) => fill(pick((L.lines && L.lines[k]) || ['…']), vars);
  const zh = () => L.meta.lang === 'zh-CN';
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  // ---------- 尺寸 / 字体 / 名字 ----------
  const petEl = $('#pet'), bodyEl = $('#body');
  const stage = new ChromaStage($('#layerA'));
  const FONTS = { yozai: '"Yozai Medium"', xiaolai: '"Xiaolai SC"', kuaile: '"ZCOOL KuaiLe"', wenkai: '"LXGW WenKai Screen"' };
  function applyLook() {
    document.documentElement.style.setProperty('--body-font', (FONTS[cfg.font] || FONTS.yozai) + ', "Microsoft YaHei UI", "PingFang SC", sans-serif');
    document.querySelector('.name-tag').textContent = petName();
    $('#chatInput').placeholder = zh() ? `和${petName()}说点什么…（↑ 找回上一句）` : `Say something to ${petName()}… (↑ last message)`;
    document.documentElement.lang = L.meta.lang;
  }
  function applySize() {
    document.documentElement.style.setProperty('--S', cfg.size + 'px');
    const px = Math.round(cfg.size * Math.min(2, window.devicePixelRatio || 1));
    stage.canvas.width = px; stage.canvas.height = Math.round(px * 4 / 3);   // 3:4，头顶留出跳跃空间
  }
  applyLook(); applySize();
  const replay = (cls) => { bodyEl.classList.remove(cls); void bodyEl.offsetWidth; bodyEl.classList.add(cls); };

  // ---------- 素材 / 画面 ----------
  const media = {};
  function mediaFor(state) {
    if (media[state]) return media[state];
    const a = assets[state] || {};
    let el;
    if (a.mp4) { el = document.createElement('video'); el.src = a.mp4; el.muted = true; el.loop = true; el.playsInline = true; el.preload = 'auto'; watchFrames(el); }
    else if (a.png) { el = new Image(); el.src = a.png; }
    else if (state !== 'idle') return mediaFor('idle');
    else return null;
    media[state] = el;
    return el;
  }
  const has = (state) => !!(assets[state] && (assets[state].mp4 || assets[state].png));
  const ONCE = new Set(Object.keys(M.states).filter((k) => M.states[k].once));
  function clipMs(state) {
    const el = mediaFor(state);
    if (el && el.tagName === 'VIDEO' && isFinite(el.duration) && el.duration > 0.5) return el.duration * 1000 - 40;
    return 3900;
  }
  // curEl 当前画面，nextEl 正在淡入的画面；新画面真正解码出帧后才开始过渡
  let shown = null, curEl = null, nextEl = null, blendT0 = 0, blendDur = 140, pendingToken = 0;
  const pauseIfIdle = (el) => { if (el && el.tagName === 'VIDEO' && el !== curEl && el !== nextEl) el.pause(); };
  // 只在视频真正出新帧时重画：任何刷新率的显示器上都是精确的 60fps（视频本身是 60fps），
  // 也不会在 144Hz 屏上被节流成 48fps，或者每帧白白上传重复的纹理
  let dirty = true;
  function watchFrames(el) {
    if (!el.requestVideoFrameCallback) { el.addEventListener('timeupdate', () => (dirty = true)); return; }
    const cb = () => { if (el === curEl || el === nextEl) dirty = true; el.requestVideoFrameCallback(cb); };
    el.requestVideoFrameCallback(cb);
  }
  const hasRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  let drawnW = 0;
  window.__curMedia = () => curEl;   // 冒烟测试用来测帧率
  // 表情切换：两段画面在 shader 里交叉淡化。过渡途中又要切换时，先把屏幕上的混合画面存成快照，
  // 从快照继续淡到新画面——任何时候打断都不会“跳一下”
  const BLEND_MS = 240;
  const blendProgress = () => (nextEl ? Math.min(1, (performance.now() - blendT0) / blendDur) : 0);
  function beginBlend(el, dur) {
    dirty = true;
    if (nextEl) {
      if (el === nextEl) return;                              // 已经在往它过渡
      if (blendProgress() > 0.02) {
        const was = [curEl, nextEl];
        curEl = stage.snapshot(); nextEl = el;
        blendT0 = performance.now(); blendDur = dur;
        was.forEach(pauseIfIdle);
        return;
      }
      const n = nextEl; nextEl = null; pauseIfIdle(n);        // 刚开始就被打断：直接换目标
    }
    if (el === curEl) return;
    if (!curEl || !ChromaStage.ready(curEl)) { const old = curEl; curEl = el; pauseIfIdle(old); return; }
    nextEl = el; blendT0 = performance.now(); blendDur = dur;
  }
  function show(state, loop, opts = {}) {
    const el = mediaFor(state);
    if (!el) return;
    if (el.tagName === 'VIDEO') el.loop = loop === undefined ? !ONCE.has(state) : loop;
    if (shown === state) { if (el.tagName === 'VIDEO' && el.loop && el.paused) el.play().catch(() => {}); return; }
    shown = state;
    const token = ++pendingToken;
    if (el === curEl || el === nextEl) { beginBlend(el, opts.dur || BLEND_MS); return; }
    if (el.tagName === 'VIDEO') {
      try { el.currentTime = opts.time != null ? opts.time : 0; } catch (e) { /* 还没加载 */ }
      const p = el.play(); if (p) p.catch(() => {});
    }
    const t0 = now();
    (function wait() {
      if (token !== pendingToken) return;
      if (ChromaStage.ready(el) || now() - t0 > 1500) beginBlend(el, opts.dur || BLEND_MS);
      else requestAnimationFrame(wait);
    })();
  }
  // 渲染循环：跟随显示器刷新；有新视频帧或正在做表情过渡时才画，窗口隐藏时暂停
  (function loop() {
    requestAnimationFrame(loop);
    if (document.hidden) return;
    if (stage.canvas.width !== drawnW) { drawnW = stage.canvas.width; dirty = true; }   // 改尺寸会清空画布
    if (!dirty && !nextEl && hasRVFC) return;
    dirty = false;
    window.__draws = (window.__draws || 0) + 1;
    let t = 0;
    if (nextEl) {
      t = (performance.now() - blendT0) / blendDur;
      if (t >= 1) { const old = curEl; curEl = nextEl; nextEl = null; t = 0; pauseIfIdle(old); }
    }
    stage.draw(curEl, nextEl, t * t * t * (t * (6 * t - 15) + 10));   // smootherstep：起止都更柔
  })(0);
  document.addEventListener('visibilitychange', () => {
    for (const el of [curEl, nextEl]) if (el && el.tagName === 'VIDEO') { if (document.hidden) el.pause(); else el.play().catch(() => {}); }
  });
  setTimeout(() => {
    const order = ['typing', 'click', 'talk', 'think', 'search', 'poke', 'drag', 'walk', ...Object.keys(M.states)];
    let i = 0;
    (function next() { if (i >= order.length) return; const el = mediaFor(order[i++]); if (el && el.load && el.readyState === 0) el.load(); setTimeout(next, 120); })();
  }, 800);

  // ---------- 状态机 ----------
  let cur = { state: 'idle', pri: 0, until: 0 };
  let ai = null, aiEmo = null, aiMsg = 0;      // ai: null | 'think' | 'search' | 'talk'
  let dragging = false, falling = false, walking = null;
  let lastActivity = now(), sleeping = false, activeSince = now(), lastCare = now();
  let lastKey = 0, keyTimes = [], rushUntil = 0, clickingUntil = 0;
  const sessionStart = now();

  function play(state, ms, pri, text) {
    if (!has(state) && state !== 'idle') state = 'idle';
    if (now() < cur.until && pri < cur.pri) return false;
    if (ONCE.has(state)) ms = clipMs(state);
    // 同一个单次动作再来一遍：先拍快照，再从头播放并淡入，避免倒带“跳帧”
    if (shown === state && ONCE.has(state)) {
      const el = mediaFor(state);
      if (el && el.tagName === 'VIDEO') {
        if (el === curEl && !nextEl && ChromaStage.ready(el)) { curEl = stage.snapshot(); nextEl = el; blendT0 = performance.now(); blendDur = 200; dirty = true; }
        try { el.currentTime = 0; } catch (e) { /* 忽略 */ }
        el.play().catch(() => {});
      }
    }
    if (state !== cur.state && pri >= 30 && !dragging && !walking && !falling) {
      const lay = stage.canvas; lay.classList.remove('swap'); void lay.offsetWidth; lay.classList.add('swap');
    }
    cur = { state, pri, until: now() + ms };
    show(state);
    if (text) say(text);
    return true;
  }
  const emoState = (emo) => (emo && M.emotions[emo]) || 'talk';
  function baseState() {
    if (dragging || falling) return 'drag';
    if (walking) return 'walk';
    if (ai === 'think') return 'think';
    if (ai === 'search') return has('search') ? 'search' : 'look';
    if (ai === 'talk') { const s = emoState(aiEmo); return s === 'think' ? 'talk' : s; }
    if (now() - lastKey < 1500 && cfg.reactKeyboard) return now() < rushUntil ? 'rush' : 'typing';
    if (now() < clickingUntil && cfg.reactMouse) return 'click';
    if (sleeping) return 'sleep';
    return 'idle';
  }
  function setSleeping(v) { if (sleeping !== v) { sleeping = v; api.setSleeping(v); } }
  setInterval(() => {
    const sleepAfter = rs.needs && rs.needs.tired ? 2 * 60000 : 5 * 60000;   // 精力很低时更容易睡着
    if (!sleeping && now() - lastActivity > sleepAfter && !ai && !dragging && !walking) {
      setSleeping(true); play('yawn', 3500, 20, line('sleep'));
    }
    // 保护：AI 状态 90 秒没有任何消息就复位，绝不让她一直卡在“思考中”
    if (ai && now() - lastAiEvent > 90000) { ai = null; animHide(thinkEl, 'leaving', 300); cur.until = 0; }
    if (now() >= cur.until) { cur = { state: baseState(), pri: 0, until: 0 }; show(cur.state, true); }
  }, 120);
  function activity() {
    if (now() - lastActivity > 5 * 60000) activeSince = now();
    lastActivity = now();
    if (sleeping) { setSleeping(false); play('wave', 2800, 50, line('welcome')); }
  }

  // ---------- 气泡 ----------
  const sayEl = $('#say'), sayText = sayEl.querySelector('.say-text');
  const thinkEl = $('#think'), thinkText = thinkEl.querySelector('.think-text'), thinkTitle = thinkEl.querySelector('.think-title');
  let target = '', typed = 0, typeTimer = null, hideTimer = null, sayHover = false, sayDone = true, holdMs = 4000, userScrolled = false;
  // 气泡滚动：没有滚动条，滚轮或按住鼠标上下拖动查看
  const atBottom = () => sayText.scrollHeight - sayText.scrollTop - sayText.clientHeight < 6;
  sayText.addEventListener('wheel', () => setTimeout(() => (userScrolled = !atBottom()), 30), { passive: true });
  let dragScroll = null;
  sayText.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || sayText.scrollHeight <= sayText.clientHeight) return;
    dragScroll = { y: e.clientY, top: sayText.scrollTop };
    sayText.classList.add('dragging');
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragScroll) return;
    sayText.scrollTop = dragScroll.top - (e.clientY - dragScroll.y);
    userScrolled = !atBottom();
  });
  window.addEventListener('mouseup', () => { if (dragScroll) { dragScroll = null; sayText.classList.remove('dragging'); } });
  function animShow(el) {
    clearTimeout(el._leaveTimer);
    el.classList.remove('leaving', 'fading', 'entering');
    el.hidden = false; void el.offsetWidth;
    el.classList.add('entering');
  }
  function animHide(el, cls = 'leaving', ms = 280) {
    if (el.hidden || el.classList.contains(cls)) return;
    el.classList.remove('entering');
    el.classList.add(cls);
    clearTimeout(el._leaveTimer);
    el._leaveTimer = setTimeout(() => { el.hidden = true; el.classList.remove(cls); }, ms);
  }
  function openBubble(mode) {
    clearTimeout(hideTimer);
    animHide(thinkEl, 'leaving', 300);
    clearTimeout(sayEl._leaveTimer);
    sayEl.className = 'say ' + mode + ' typing';
    sayText.textContent = ''; target = ''; typed = 0; sayDone = false; userScrolled = false;
    animShow(sayEl);
    if (!typeTimer) typeTimer = setInterval(typeStep, 30);
  }
  function typeStep() {
    if (typed < target.length) {
      const n = target.length - typed > 60 ? 3 : 1;
      sayText.textContent = target.slice(0, typed + n); typed += n;
      if (!userScrolled) sayText.scrollTop = sayText.scrollHeight;
      return;
    }
    if (sayDone) {
      clearInterval(typeTimer); typeTimer = null; sayEl.classList.remove('typing');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(function h() { if (sayHover) { hideTimer = setTimeout(h, 800); return; } animHide(sayEl, 'leaving', 260); }, holdMs);
    }
  }
  function finishBubble(hold) { sayDone = true; holdMs = hold || Math.max(4000, target.length * 260); }
  function say(text, hold, force) {
    if (ai && !force) return;
    openBubble('mini'); target = text; finishBubble(hold || Math.max(2600, text.length * 220));
  }
  // 事件台词（成就 / 升级 / 提醒确认）不能盖掉正在看的回答：等回答气泡消失、AI 空闲后再说
  const sayQueue = [];
  function sayLater(text, hold) {
    sayQueue.push({ text, hold, t: now() });
    if (sayQueue.length === 1) (function pump() {
      if (!sayQueue.length) return;
      const busy = ai || (!sayEl.hidden && !sayEl.classList.contains('leaving'));   // 任何气泡还在显示（回答、报错）都先等着
      if (busy && now() - sayQueue[0].t < 60000) { setTimeout(pump, 400); return; }
      const it = sayQueue.shift();
      say(it.text, it.hold, true);
      if (sayQueue.length) setTimeout(pump, (it.hold || 3000) + 400);
    })();
  }
  sayEl.addEventListener('mouseenter', () => (sayHover = true));
  sayEl.addEventListener('mouseleave', () => (sayHover = false));
  function showThink(title) {
    clearTimeout(hideTimer);
    animHide(sayEl, 'leaving', 260);
    thinkText.textContent = '';
    thinkTitle.textContent = title || fill(pick(L.fillers));
    animShow(thinkEl);
  }

  // ---------- AI 对话 ----------
  let full = '', gotContent = false, reasonBuf = '', lastUserMsg = '';
  // 情绪标签（[emo:happy] / [happy] / [开心]）在气泡里显示成 emoji；还没写完的标签先藏起来
  const KNOWN_EMO = Object.keys(M.emotions);
  const cleanText = (s, partial = true) => JujuTags.display(s, KNOWN_EMO, partial);
  function activitySummary() {
    const mins = Math.round((now() - sessionStart) / 60000);
    const work = Math.round((now() - activeSince) / 60000);
    const recent = keyTimes.filter((t) => now() - t < 60000).length;
    if (zh()) {
      const p = [`已经陪主人 ${mins} 分钟`, `主人已连续使用电脑约 ${work} 分钟`, recent > 120 ? '这一分钟在飞快地打字' : recent > 20 ? '正在打字工作' : '这会儿没怎么打字'];
      if (sleeping) p.push('你刚刚在打瞌睡');
      return p.join('，') + '。';
    }
    const p = [`you've kept them company for ${mins} min`, `they've been at the computer for about ${work} min`, recent > 120 ? 'typing very fast right now' : recent > 20 ? 'typing / working' : 'not typing much'];
    if (sleeping) p.push('you were napping');
    return p.join(', ') + '.';
  }
  function ask(text, kind) {
    if (!text) return;
    if (kind !== 'proactive') lastUserMsg = text;
    stopWalk();
    ai = 'think'; aiEmo = null; full = ''; gotContent = false; reasonBuf = ''; lastAiEvent = now();
    cur.until = 0; show('think'); showThink();
    api.chat({ text, kind: kind || 'user', activity: activitySummary() });
  }
  let lastAiEvent = 0;
  api.onChat((ev) => {
    lastAiEvent = now();
    if (ev.type === 'start') { aiMsg = ev.id; return; }
    if (ev.id !== aiMsg) return;                          // 旧消息的残余事件
    if (ev.type === 'reasoning') {
      if (ai !== 'think') return;
      reasonBuf = (reasonBuf + ev.text).slice(-140);
      thinkText.textContent = reasonBuf.replace(/\s+/g, ' ').slice(-56);
    } else if (ev.type === 'searching') {
      ai = 'search'; full = ''; gotContent = false; aiEmo = null;
      cur.until = 0; show(baseState());
      showThink(fill(L.searching));
      thinkText.textContent = ev.query;
    } else if (ev.type === 'emotion') {
      aiEmo = ev.emotion;
      if (ai === 'talk') { cur.until = 0; show(baseState()); }
    } else if (ev.type === 'delta') {
      full += ev.text;
      if (!gotContent) {
        if (!cleanText(full)) return;                     // 第一个字到了再从思考切到说话
        gotContent = true; ai = 'talk'; cur.until = 0; show(baseState());
        openBubble('answer');
      }
      target = cleanText(full);
    } else if (ev.type === 'replace') {
      full = ev.text;
      if (!gotContent) { gotContent = true; ai = 'talk'; openBubble('answer'); }
      typed = 0; sayText.textContent = ''; target = ev.text;
    } else if (ev.type === 'done') {
      if (!gotContent) { gotContent = true; ai = 'talk'; openBubble('answer'); }
      target = cleanText(full, false).trim() || '……';
      finishBubble();
      const msg = aiMsg;
      const wait = setInterval(() => {
        if (msg !== aiMsg) { clearInterval(wait); return; }
        if (typed < target.length) return;
        clearInterval(wait);
        ai = null;
        const s = emoState(aiEmo);
        if (s !== 'talk' && s !== 'think') play(s, 3000, 45);
      }, 100);
    } else if (ev.type === 'reminders') {
      const r = ev.items[0];
      if (r) sayLater((zh() ? '记下啦：' : 'Noted: ') + `${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })} · ${r.text}`, 3500);
    } else if (ev.type === 'error') {
      ai = null; animHide(thinkEl, 'leaving', 300);
      play('sob', 3200, 45); say(ev.message, 6000, true);
    }
  });

  // ---------- 对话框 ----------
  const chatForm = $('#chat'), chatInput = $('#chatInput'), chatBtn = $('#chatBtn');
  const refreshScreen = async () => { scr = await api.screenInfo(); };
  setInterval(refreshScreen, 5000);
  const grounded = () => scr && Math.abs(window.screenY - scr.groundY) < 8;
  const moveTo = (x, y) => api.moveWindow(x, y);
  let lifted = 0;
  function glide(toY, ms = 220) {
    const x = window.screenX, y0 = window.screenY, t0 = performance.now();
    (function step(t) {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      moveTo(x, Math.round(y0 + (toY - y0) * e));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  let chatIdleTimer = null, chatHover = false;
  function touchChat() {
    clearTimeout(chatIdleTimer);
    chatIdleTimer = setTimeout(function chk() {
      if (chatForm.hidden) return;
      if (chatInput.value.trim() || ai || chatHover) { chatIdleTimer = setTimeout(chk, 3000); return; }
      closeChat('fade');
    }, 10000);
  }
  async function openChat() {
    const wasHidden = chatForm.hidden || chatForm.classList.contains('leaving') || chatForm.classList.contains('fading');
    if (wasHidden) animShow(chatForm);
    animHide(chatBtn, 'leaving', 200); stopWalk();
    setTimeout(() => chatInput.focus(), 60);
    touchChat();
    await refreshScreen();
    if (!scr || dragging || lifted) return;
    const over = window.screenY + window.innerHeight - (scr.wa.y + scr.wa.height) + 6;
    if (over > 0) { lifted = over; glide(window.screenY - over); }
  }
  function closeChat(mode) {
    clearTimeout(chatIdleTimer);
    chatInput.blur();
    const fade = mode === 'fade';
    animHide(chatForm, fade ? 'fading' : 'leaving', fade ? 800 : 300);
    setTimeout(() => { if (chatForm.hidden) chatInput.value = ''; }, fade ? 820 : 320);
    if (lifted && !dragging) { const l = lifted; setTimeout(() => glide(window.screenY + l), fade ? 500 : 150); }
    lifted = 0;
  }
  chatBtn.addEventListener('click', (e) => { e.stopPropagation(); openChat(); });
  sayEl.addEventListener('dblclick', openChat);
  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = chatInput.value.trim();
    if (!t) return;
    chatInput.value = '';
    chatForm.classList.remove('entering'); void chatForm.offsetWidth; chatForm.classList.add('entering');
    touchChat();
    ask(t);
  });
  chatInput.addEventListener('keydown', (e) => {
    touchChat();
    if (e.isComposing) return;                       // 输入法选字中，不处理
    if (e.key === 'Escape') closeChat();
    if (e.key === 'ArrowUp' && !chatInput.value && lastUserMsg) { chatInput.value = lastUserMsg; e.preventDefault(); }
  });
  chatInput.addEventListener('focus', touchChat);
  chatInput.addEventListener('input', touchChat);
  chatForm.addEventListener('mouseenter', () => { chatHover = true; touchChat(); });
  chatForm.addEventListener('mouseleave', () => { chatHover = false; touchChat(); });
  api.onOpenChat(openChat);

  // ---------- 重力 / 溜达 ----------
  function fall() {
    if (!cfg.gravity || !scr) return false;
    const startY = window.screenY, gy = scr.groundY;
    if (gy - startY < 12) return false;
    falling = true; petEl.classList.add('air');
    let y = startY, vy = 0, last = performance.now();
    const x = window.screenX;
    play('drag', 1e9, 100);
    (function step(t) {
      const dt = Math.min(0.033, Math.max(0, (t - last) / 1000)); last = t;
      vy += 2600 * dt; y += vy * dt;
      if (y >= gy) {
        moveTo(x, gy); falling = false; petEl.classList.remove('air'); api.moved();
        cur.until = 0; replay('land');
        if (gy - startY > 450) play('derp', 3200, 60, line('fallHigh'));
        else play('happy', 1300, 60, line('land'));
        return;
      }
      moveTo(x, Math.round(y));
      requestAnimationFrame(step);
    })(last);
    return true;
  }
  function stopWalk() { if (walking) { walking = null; petEl.classList.remove('flip'); api.moved(); } }
  function startWalk() {
    if (!scr || (cfg.gravity && !grounded()) || dragging || ai || !chatForm.hidden) return false;
    const petLeft = (scr.bounds.width - cfg.size) / 2;
    const minX = scr.wa.x - petLeft + 4, maxX = scr.wa.x + scr.wa.width - petLeft - cfg.size - 4;
    let dir = Math.random() < 0.5 ? -1 : 1;
    const x0 = window.screenX;
    if (x0 + dir * 150 < minX || x0 + dir * 150 > maxX) dir = -dir;
    const goal = Math.max(minX, Math.min(maxX, x0 + dir * rand(120, 380)));
    if (Math.abs(goal - x0) < 40) return false;
    walking = { dir, goal };
    petEl.classList.toggle('flip', dir < 0);
    cur = { state: 'walk', pri: 15, until: now() + 60000 };
    show('walk');
    if (Math.random() < 0.3) say(line('walk'));
    let x = x0, last = performance.now(), lastReal = x0, stuckSince = 0;
    const walkT0 = last;
    const y = window.screenY;
    (function step(t) {
      if (!walking) return;
      if (cur.state !== 'walk') { stopWalk(); return; }
      if (Math.abs(window.screenX - lastReal) < 1) { if (!stuckSince) stuckSince = t; else if (t - stuckSince > 600) { stopWalk(); cur.until = 0; return; } }
      else { lastReal = window.screenX; stuckSince = 0; }
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
      const ramp = Math.min(1, (t - walkT0) / 350) * Math.min(1, Math.max(0.3, Math.abs(goal - x) / 45));   // 起步加速、到点减速
      x += dir * 62 * ramp * dt;
      if ((dir > 0 && x >= goal) || (dir < 0 && x <= goal)) {
        moveTo(Math.round(goal), y); stopWalk(); cur.until = 0;
        if (goal <= minX + 1 || goal >= maxX - 1) say(line('edge'));
        return;
      }
      moveTo(Math.round(x), y);
      requestAnimationFrame(step);
    })(last);
    return true;
  }

  // ---------- 鼠标：命中测试 / 戳 / 摸头 / 拖拽 ----------
  let ignoring = true;
  function setIgnore(v) { if (v !== ignoring) { ignoring = v; api.setIgnore(v); } }
  function petPoint(e) {
    const r = petEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom };
  }
  // 读 GPU 像素比较贵：40ms 内同一位置直接复用结果
  let hitCache = { t: 0, x: -1, y: -1, v: false };
  function onPet(e) {
    const p = petPoint(e);
    if (!p.inside) return false;
    const t = performance.now();
    if (t - hitCache.t < 40 && Math.abs(e.clientX - hitCache.x) < 3 && Math.abs(e.clientY - hitCache.y) < 3) return hitCache.v;
    const k = stage.canvas.width / p.w;
    const x = petEl.classList.contains('flip') ? p.w - p.x : p.x;
    const v = stage.alphaAt(x * k, p.y * k) > 0.15;
    hitCache = { t, x: e.clientX, y: e.clientY, v };
    return v;
  }
  let chatBtnTimer = null, patMoves = [], lastPatX = null, patDir = 0, patUntil = 0, patCd = 0;
  let down = null, clickTimer = null, clickCount = 0, pokes = [];
  document.addEventListener('mousemove', (e) => {
    const uiHit = e.target.closest && e.target.closest('#say, #think, #chat, #chatBtn');
    const hitPet = onPet(e);
    setIgnore(!(uiHit || hitPet || down || dragScroll));
    if (hitPet && cfg.reactTouch) {
      if (chatForm.hidden && (chatBtn.hidden || chatBtn.classList.contains('leaving'))) animShow(chatBtn);
      clearTimeout(chatBtnTimer); chatBtnTimer = setTimeout(() => animHide(chatBtn, 'leaving', 200), 2200);
    }
    if (down) {
      const dx = e.screenX - down.sx, dy = e.screenY - down.sy;
      if (!dragging && Math.hypot(dx, dy) > 5) {
        dragging = true; lifted = 0; stopWalk(); activity(); petEl.classList.add('air');
        play('drag', 1e9, 100, cfg.reactTouch ? line('drag') : null);
      }
      if (dragging) moveTo(down.wx + dx, down.wy + dy);
      return;
    }
    if (hitPet && cfg.reactTouch) {
      const p = petPoint(e);
      if (p.y < p.h * 0.55) {
        if (lastPatX !== null) { const d = Math.sign(e.clientX - lastPatX); if (d && d !== patDir) { patMoves.push(now()); patDir = d; } }
        lastPatX = e.clientX;
        patMoves = patMoves.filter((t) => now() - t < 1400);
        if (patMoves.length >= 4) {
          stopWalk();
          if (now() > patUntil) say(line('pat'), 3000);
          if (now() > patCd) { api.interact('pat'); patCd = now() + 20000; }
          patUntil = now() + 2500;
          play('pat', 1600, 60);
          activity();
        }
      }
    } else lastPatX = null;
  });
  document.addEventListener('mouseleave', () => { if (!down) setIgnore(true); });
  petEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !onPet(e) || falling) return;
    down = { sx: e.screenX, sy: e.screenY, wx: window.screenX, wy: window.screenY };
    setIgnore(false);
  });
  window.addEventListener('mouseup', async () => {
    if (!down) return;
    const wasDrag = dragging;
    down = null;
    if (wasDrag) {
      dragging = false; petEl.classList.remove('air'); api.moved();
      await refreshScreen();
      if (fall()) return;
      cur.until = 0; replay('land');
      play('happy', 1200, 60, line('land'));
      return;
    }
    if (!cfg.reactTouch) return;
    clickCount++;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => {
      activity(); stopWalk();
      if (clickCount >= 2) {
        replay('spin');
        play('happy', 1800, 60, line('happy'));
        api.interact('play');
      } else {
        pokes = pokes.filter((t) => now() - t < 8000); pokes.push(now());
        replay('bounce');
        api.interact('poke');
        const n = pokes.length;
        if (n >= 5) { pokes = []; api.interact('annoyed'); play('angry', 2800, 60, line('pokeAngry')); }
        else if (n === 3) play('meh', 2600, 60, line('pokeMeh'));
        else if (Math.random() < 0.25) play('bleh', 2200, 60, line('pokeBleh'));
        else play('poke', 1500, 60, line('poke'));
      }
      clickCount = 0;
    }, 240);
  });
  petEl.addEventListener('contextmenu', (e) => { e.preventDefault(); api.showMenu(); });

  // ---------- 全局鼠标 / 键盘 ----------
  let mHist = [], dizzyUntil = 0;
  api.onMouse(({ x, y }) => {
    activity();
    if (!cfg.reactMouse || dragging || falling) return;
    const t = now();
    mHist.push({ x, y, t }); mHist = mHist.filter((p) => t - p.t < 1000);
    let path = 0, flips = 0, dir = 0;
    for (let i = 1; i < mHist.length; i++) {
      const dx = mHist[i].x - mHist[i - 1].x; path += Math.hypot(dx, mHist[i].y - mHist[i - 1].y);
      const d = Math.sign(dx); if (Math.abs(dx) > 8 && d !== dir) { if (dir) flips++; dir = d; }
    }
    if (flips >= 6 && path > 2400 && t > dizzyUntil) { dizzyUntil = t + 12000; mHist = []; stopWalk(); play('dizzy', 2800, 60, line('dizzy')); }
  });
  api.onActivity(activity);
  // 玩家有输入时，打断低优先级的闲置小动作（看书、坐凳子等），马上回应打字 / 点击
  const interruptIdle = () => { if (now() < cur.until && cur.pri <= 12) cur.until = 0; };
  let clickTimes = [], lastSquish = 0, frenzyCd = 0;
  api.onClick(() => {
    activity();
    if (!cfg.reactMouse || dragging || falling || !ignoring) return;   // 点的是她自己或气泡，交给戳戳逻辑
    const t = now();
    clickTimes.push(t); clickTimes = clickTimes.filter((k) => t - k < 2500);
    if (t - lastSquish > 220 && !walking) { lastSquish = t; replay('squish'); }
    if (clickTimes.length >= 2) { stopWalk(); interruptIdle(); clickingUntil = t + 1600; }
    if (clickTimes.length >= 10 && t > frenzyCd) { frenzyCd = t + 60000; say(line('clickFrenzy'), 2600); }
  });
  let bsCount = 0, bsStage = 0, comboCd = 0, altTabs = [], undos = [];
  api.onKb((ev) => {
    activity();
    if (!cfg.reactKeyboard || (document.hasFocus() && document.activeElement === chatInput)) return;   // 正在对话框里打字时不重复反应
    const t = now();
    if (ev.type === 'key') {
      stopWalk(); interruptIdle();
      lastKey = t; bsCount = 0; bsStage = 0;
      keyTimes.push(t); keyTimes = keyTimes.filter((k) => t - k < 60000);
      const last5 = keyTimes.filter((k) => t - k < 5000).length;
      if (last5 > 30 && t > rushUntil + 60000) { rushUntil = t + 6000; say(line('rush'), 2500); }
      else if (last5 > 30) rushUntil = Math.max(rushUntil, t + 1500);
    } else if (ev.type === 'backspace') {
      stopWalk(); interruptIdle();
      lastKey = t; bsCount++;
      if (bsCount >= 30 && bsStage < 2) { bsStage = 2; play('sob', 3200, 35, line('bigDelete')); }
      else if (bsCount >= 8 && bsStage < 1) { bsStage = 1; play('backspace', 2600, 30, line('backspace')); }
    } else if (ev.type === 'combo') {
      if (ev.name === 'alttab') {
        altTabs = altTabs.filter((k) => t - k < 10000); altTabs.push(t);
        if (altTabs.length >= 4 && t > comboCd) { altTabs = []; comboCd = t + 5000; play('meh', 2600, 30, line('alttab')); }
        return;
      }
      if (ev.name === 'undo') {
        undos = undos.filter((k) => t - k < 6000); undos.push(t);
        if (undos.length >= 5) { undos = []; comboCd = t + 4000; play('shock', 2600, 35, line('undoSpam')); return; }
      }
      if (t < comboCd) return;
      comboCd = t + 4000;
      const st = { save: 'smug', copy: 'talk', paste: 'talk', undo: 'surprise', screenshot: 'happy' }[ev.name] || 'talk';
      play(st, 1900, 30, line(ev.name));
    }
  });

  // ---------- 随机小动作：受养成状态和天气影响 ----------
  let nextIdleAct = now() + rand(20000, 40000), lastNeedLine = 0;
  const LONG_ACTS = ['sit', 'read', 'game', 'music', 'umbrella', 'fan', 'scarf', 'water'];
  setInterval(() => {
    const t = now();
    if (cfg.care && !ai && !sleeping && t - activeSince > 50 * 60000 && t - lastCare > 50 * 60000 && t - lastActivity < 60000) {
      lastCare = t;
      play('derp', 3500, 50, line('longWork'));
      setTimeout(() => play('stretch', 4000, 50), 3600);
      return;
    }
    if (!cfg.idleActions || ai || sleeping || dragging || falling || walking) return;
    if (t < nextIdleAct || t < cur.until || baseState() !== 'idle') return;
    nextIdleAct = t + rand(25000, 65000);
    const n = rs.needs || {};
    // 饿了 / 累了 / 不开心：偶尔撒娇提醒（每 10 分钟最多一次）
    if (t - lastNeedLine > 10 * 60000) {
      const need = n.starving ? ['sad', 'starving'] : n.hungry ? ['drool', 'hungry'] : n.tired ? ['yawn', 'tired'] : n.sad ? ['meh', 'lowMood'] : null;
      if (need) { lastNeedLine = t; play(need[0], 3000, 12, line(need[1])); return; }
    }
    const h = new Date().getHours(), late = h >= 22 || h < 7;
    const wc = weather && weather.cond;
    const pool = [
      ['walk', cfg.wander && (!cfg.gravity || grounded()) ? 7 : 0], ['look', 1.5], ['hum', 1.5], ['sit', 1.2], ['read', 1.2], ['water', 0.8],
      ['game', 0.8], ['music', 1], ['stretch', 1], ['drink', 1], ['yawn', late ? 2.5 : 0.4], ['sneeze', wc === 'cold' ? 1.5 : 0.4],
      ['smug', 0.3], ['bleh', 0.3],
      ['umbrella', wc === 'rain' || wc === 'snow' ? 4 : 0], ['fan', wc === 'hot' ? 4 : 0], ['scarf', wc === 'cold' || wc === 'snow' ? 4 : 0]
    ].filter(([k, w]) => w > 0 && (k === 'walk' || has(k)));
    let r = Math.random() * pool.reduce((s, p) => s + p[1], 0), act = 'look';
    for (const [k, w] of pool) { if ((r -= w) <= 0) { act = k; break; } }
    if (act === 'walk') { if (startWalk()) return; act = 'look'; }
    if (['game', 'music', 'read'].includes(act)) api.interact('play');
    const weatherLine = { umbrella: 'rain', fan: 'hot', scarf: 'cold' }[act];
    play(act, LONG_ACTS.includes(act) ? 6000 : 4200, 10, Math.random() < 0.45 ? line(weatherLine || act) : null);
  }, 1000);

  // ---------- 投喂 / 养成事件 / 表演 / 提醒 ----------
  api.onFeed(({ anim, line: lk }) => { stopWalk(); activity(); cur.until = 0; play(anim, 4200, 70, line(lk)); });
  api.onFeedFail(({ item, reason }) => {
    if (reason === 'full') play('derp', 3000, 70, line('full'));
    else if (reason === 'noItem') say(line('noItem', { item: (L.items[item] || {}).name || item }), 3500);
  });
  api.onRaising((v) => { rs = v; });
  api.onRaisingEvent((ev) => {
    // 动作立刻做（AI 说话时跳过），台词排队
    if (ev.type === 'levelUp') { if (!ai) play('cheer', 4000, 75); sayLater(line('levelUp', { lv: ev.level }), 3500); }
    else if (ev.type === 'achievement') {
      const a = L.achievements[ev.id];
      sayLater(line('achievement', { title: a ? a[0] : ev.id }), 3000);
    }
  });
  api.onCheckin(({ coins, streak }) => play('cheer', 3000, 70, line('checkin', { coins, streak })));
  api.onPerform((s) => { stopWalk(); play(s, 6000, 70); });
  api.onReminder((text) => {
    stopWalk(); activity();
    const st = /水|喝|茶|咖啡|water|drink|tea|coffee/i.test(text) ? 'drink' : 'cheer';
    cur.until = 0; play(st, 5000, 80);
    say(line('remind', { t: text }), 12000, true);
  });
  api.onBack(() => setTimeout(() => play('wave', 2800, 40, line('fullscreenBack')), 800));
  api.onWeather((w) => { weather = w; });

  // ---------- 报时 / 作息 ----------
  let lastHour = new Date().getHours();
  setInterval(() => {
    const h = new Date().getHours();
    if (h === lastHour) return;
    lastHour = h;
    if (!cfg.chime || ai || sleeping) return;
    if (h === 9) play('stretch', 4000, 50, line('morning'));
    else if (h === 12) play('slurp', 4200, 50, line('noon'));
    else if (h >= 23 || h < 3) play('yawn', 4000, 50, line('night'));
    else play('wave', 3000, 50, line('chime', { h }));
  }, 20000);

  // ---------- 主动搭话 ----------
  let lastProactive = now(), nextGap = rand(25, 45) * 60000;
  setInterval(() => {
    if (!cfg.proactive || !cfg.hasKey || ai || sleeping || dragging || falling || !chatForm.hidden) return;
    if (now() - lastProactive < nextGap || now() - lastActivity > 60000) return;
    lastProactive = now(); nextGap = rand(25, 45) * 60000;
    const recent = keyTimes.filter((t) => now() - t < 60000).length;
    const hint = recent > 60
      ? (zh() ? '主人好像很忙，可以给一句简短的鼓励，或提醒喝水、休息眼睛。' : 'They seem busy; give a short encouragement or remind them to drink water / rest their eyes.')
      : (zh() ? '可以随便聊点轻松有趣的、关心一下主人，或者搞怪一下。' : 'Chat about something light and fun, check on them, or be playful.');
    ask(`${activitySummary()} ${hint}`, 'proactive');
  }, 60000);

  // ---------- 配置 / 语言 / 素材热更新 ----------
  api.onConfig((c) => { const sz = c.size !== cfg.size; cfg = c; applyLook(); if (sz) { applySize(); setTimeout(refreshScreen, 300); } });
  api.onI18n(({ locale }) => { L = locale; applyLook(); });

  // ---------- 测试入口：冒烟测试读取状态 ----------
  window.__dbg = () => ({ shown, cur: cur.state, ai, walking: !!walking, ignoring, sleeping, chatOpen: !chatForm.hidden });
  window.__tryWalk = () => startWalk();

  // ---------- 开场 ----------
  show('idle');
  setTimeout(() => {
    if (!cfg.hasKey) { play('think', 3500, 50, zh() ? `你好呀，我是${petName()}！右键我打开设置，选一家 AI 服务就能聊天啦～` : `Hi, I'm ${petName()}! Right-click me to open Settings and pick an AI service so we can chat~`); return; }
    const h = new Date().getHours();
    let text = h < 11 ? line('morning') : zh() ? (h < 18 ? '我来啦！鼠标移到我身上，点小气泡就能聊天哦～' : '晚上好～今天辛苦啦！') : (h < 18 ? "I'm here! Hover over me and click the bubble to chat~" : 'Good evening~ you worked hard today!');
    if (rs.checkin && rs.checkin.last !== today()) text += zh() ? '（今天还没签到哦）' : " (Don't forget today's check-in!)";
    play('wave', 3000, 50, text);
  }, 600);
})();
