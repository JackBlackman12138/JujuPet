(async function () {
  const api = window.juju;
  const $ = (id) => document.getElementById(id);
  const { t } = I18N;
  const cfg = await api.getConfig();
  I18N.set((await api.i18n()).locale, cfg.name);
  let rs = await api.raising();
  const ICON = { orange: '🍊', candy: '🍬', cocoa: '🍫', noodle: '🍜', coffee: '☕', cake: '🍰' };
  const BARS = [['satiety', '#FFB86B'], ['mood', '#FF8FA3'], ['energy', '#7FCBEB'], ['affection', '#F56D8C']];
  const dayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const itemName = (k) => I18N.fill((I18N.locale.items[k] || {}).name || k);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  let toastTimer = null;
  function toast(msg) { const x = $('toast'); x.textContent = msg; x.hidden = false; x.style.animation = 'none'; void x.offsetWidth; x.style.animation = ''; clearTimeout(toastTimer); toastTimer = setTimeout(() => (x.hidden = true), 2200); }

  function itemCard(k, mode) {
    const it = rs.items[k], loc = I18N.locale.items[k] || {};
    const card = el('div', 'item');
    card.append(el('div', 'ico', ICON[k] || '🎁'), el('div', 'nm', itemName(k)), el('div', 'ds', I18N.fill(loc.desc || '')), el('div', 'ef', t('ui.effect', { s: it.satiety, m: it.mood, e: it.energy })));
    const btn = el('button', mode === 'bag' ? 'primary' : 'ghost');
    btn.type = 'button';
    if (mode === 'bag') {
      card.append(el('div', 'hint', t('ui.owned', { n: rs.inventory[k] || 0 })));
      btn.textContent = t('ui.feedBtn');
      btn.addEventListener('click', async () => {
        const r = await api.feed(k);
        if (!r.ok && r.reason === 'full') toast(I18N.fill(I18N.locale.lines.full[0]));
      });
    } else {
      const locked = rs.level < it.lv;
      if (locked) card.classList.add('locked');
      card.append(el('div', 'hint', locked ? t('ui.lockedLv', { lv: it.lv }) : t('ui.owned', { n: rs.inventory[k] || 0 })));
      btn.textContent = `${t('ui.buyBtn')} · ${t('ui.price', { n: it.price })}`;
      btn.disabled = locked;
      btn.addEventListener('click', async () => {
        const r = await api.buy(k);
        if (!r.ok) toast(r.reason === 'coins' ? t('ui.notEnough') : t('ui.lockedLv', { lv: it.lv }));
        else toast(`${ICON[k]} ${itemName(k)} +1`);
      });
    }
    card.append(btn);
    return card;
  }

  let lastCoins = null;
  function render() {
    I18N.apply();
    $('title').textContent = t('ui.statusTitle');
    document.title = t('ui.statusTitle');
    $('lv').textContent = 'Lv.' + rs.level;
    $('xpFill').style.width = Math.min(100, (rs.xp / rs.xpToNext) * 100) + '%';
    $('xpText').textContent = `${t('ui.xp')} ${Math.floor(rs.xp)}/${rs.xpToNext}`;
    $('coins').textContent = rs.coins;
    $('coins').parentElement.title = t('ui.coins');
    if (lastCoins !== null && rs.coins > lastCoins) { const c = $('coins').parentElement; c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
    lastCoins = rs.coins;

    const bars = $('bars'); bars.textContent = '';
    for (const [k, color] of BARS) {
      const v = Math.round(rs[k]);
      const row = el('div', 'bar' + (v < 30 ? ' low' : ''));
      const track = el('div', 'track'), fill = el('div', 'fill');
      fill.style.width = v + '%'; fill.style.background = color;
      track.append(fill);
      row.append(el('span', '', t('ui.' + k)), track, el('span', 'num', String(v)));
      bars.append(row);
    }
    const done = rs.checkin.last === dayStr();
    $('checkinBtn').textContent = done ? t('ui.checkedIn') : t('ui.checkin');
    $('checkinBtn').disabled = done;
    $('streak').textContent = t('ui.streak', { n: rs.checkin.streak || 0 });
    const td = rs.today.date === dayStr() ? rs.today : { chats: 0, pats: 0, feeds: 0, minutes: 0 };
    $('today').textContent = t('ui.todayStats', { chats: td.chats, pats: td.pats, feeds: td.feeds, mins: Math.round(td.minutes) });
    const n = rs.needs, lines = I18N.locale.lines;
    const need = n.starving ? lines.starving : n.hungry ? lines.hungry : n.tired ? lines.tired : n.sad ? lines.lowMood : null;
    $('needs').hidden = !need;
    if (need) $('needs').textContent = I18N.fill(need[0]);

    const bag = $('bag'); bag.textContent = '';
    const owned = rs.itemOrder.filter((k) => rs.inventory[k] > 0);
    if (!owned.length) bag.append(el('div', 'empty', t('ui.bagEmpty')));
    owned.forEach((k) => bag.append(itemCard(k, 'bag')));
    const shop = $('shop'); shop.textContent = '';
    rs.itemOrder.forEach((k) => shop.append(itemCard(k, 'shop')));

    const achs = $('achs'); achs.textContent = '';
    let got = 0;
    for (const id of rs.achievementIds) {
      const on = !!rs.achievements[id]; if (on) got++;
      const [title, desc] = I18N.locale.achievements[id] || [id, ''];
      const a = el('div', 'ach' + (on ? ' on' : ''));
      const txt = el('div');
      txt.append(el('div', 't', title), el('div', 'd', on ? desc : `${t('ui.achLocked')} · ${desc}`));
      a.append(el('div', 'medal'), txt);
      achs.append(a);
    }
    $('achCount').textContent = `${got} / ${rs.achievementIds.length}`;
  }
  async function renderDiary() {
    const m = await api.getMemory();
    $('memTitle').textContent = t('ui.memoryTitle');
    $('memText').textContent = m.summary || t('ui.diaryEmpty');
  }

  function selectTab(tab) {
    document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x.dataset.tab === tab));
    document.querySelectorAll('section').forEach((s) => (s.hidden = s.dataset.panel !== tab));
    if (tab === 'diary') renderDiary();
  }
  document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
  $('checkinBtn').addEventListener('click', async () => {
    const r = await api.checkin();
    if (r.ok) toast(I18N.fill(I18N.locale.lines.checkin[0], { coins: r.coins, streak: r.streak }));
  });

  api.onRaising((v) => { rs = v; render(); });
  api.onRaisingEvent((ev) => {
    if (ev.type === 'levelUp') toast(`Lv.${ev.level}!`);
    else if (ev.type === 'achievement') { const a = I18N.locale.achievements[ev.id]; toast('🏅 ' + (a ? a[0] : ev.id)); }
  });
  api.onStatusTab(selectTab);
  api.onI18n(({ locale }) => { I18N.set(locale, cfg.name); render(); });
  render();
})();
