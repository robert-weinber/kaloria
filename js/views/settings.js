// Beállítások: célok (+ kalkulátor), étkezések, szinkron, mentés/visszatöltés.
import * as db from '../db.js';
import { h, fmt, num, inVal, download, today, setKids } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, chips, field, numInput, confirmSheet } from '../ui.js';
import { render } from '../app.js';
import { getSettings, saveSettings, exportJSON, importJSON, DEFAULT_MEALS } from '../model.js';
import { ACTIVITY, ADJUST, suggestGoals } from '../nutrition.js';
import * as sync from '../sync.js';
import { topbar, googleLogin } from './common.js';
import { CONFIG, isPro } from '../config.js';
import { latestWeight } from './weight.js';

export const APP_VERSION = '1.1.0';

function goalsCard(s) {
  const ins = {
    kcal: numInput(inVal(s.goals.kcal), { 'aria-label': 'Kalória cél' }),
    protein: numInput(inVal(s.goals.protein), { 'aria-label': 'Fehérje cél' }),
    carbs: numInput(inVal(s.goals.carbs), { 'aria-label': 'Szénhidrát cél' }),
    fat: numInput(inVal(s.goals.fat), { 'aria-label': 'Zsír cél' }),
  };
  const info = h('p', { class: 'hint' });
  const upd = () => {
    const p = num(ins.protein.value) || 0, c = num(ins.carbs.value) || 0, f = num(ins.fat.value) || 0;
    const k = num(ins.kcal.value) || 0;
    const mk = p * 4 + c * 4 + f * 9;
    info.textContent = `A makrók együtt ${fmt(mk)} kcal` + (k ? ` (${fmt(mk - k)} eltérés a kalóriacéltól)` : '') +
      (mk ? ` · arány F ${fmt(p * 400 / mk)}% / Sz ${fmt(c * 400 / mk)}% / Zs ${fmt(f * 900 / mk)}%` : '');
  };
  Object.values(ins).forEach(i => i.addEventListener('input', upd));
  upd();
  const save = async () => {
    const g = {};
    for (const k in ins) {
      const v = num(ins[k].value);
      if (v == null || v < 0) { toast('Minden célt adj meg számként.'); ins[k].focus(); return; }
      g[k] = Math.round(v);
    }
    await saveSettings({ goals: g });
    toast('Célok mentve');
  };
  return h('section', { class: 'card stack' },
    h('h2', {}, 'Napi célok'),
    field('Energia (kcal)', ins.kcal),
    h('div', { class: 'grid3' }, field('Fehérje (g)', ins.protein), field('Szénhidrát (g)', ins.carbs), field('Zsír (g)', ins.fat)),
    info,
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => openCalculator(s) }, 'Kalkulátor'),
      h('button', { class: 'btn primary', onclick: save }, icon('check'), 'Mentés')));
}

function openCalculator(s) {
  const p = { ...s.profile, weight: latestWeight() || s.profile.weight || 75 };
  const ageIn = numInput(inVal(p.age), { 'aria-label': 'Életkor' });
  const hIn = numInput(inVal(p.height), { 'aria-label': 'Magasság' });
  const wIn = numInput(inVal(p.weight), { 'aria-label': 'Testsúly' });
  const actSel = h('select', { class: 'input' }, ACTIVITY.map(a => h('option', { value: a.value, selected: a.value === p.activity }, a.label)));
  const adjSel = h('select', { class: 'input' }, ADJUST.map(a => h('option', { value: a.value, selected: a.value === p.adjust }, a.label)));
  const out = h('div');
  let result = null;
  const calc = () => {
    const q = { sex: p.sex, age: num(ageIn.value), height: num(hIn.value), weight: num(wIn.value), activity: Number(actSel.value), adjust: Number(adjSel.value) };
    if (!q.age || !q.height || !q.weight) { out.replaceChildren(h('p', { class: 'hint' }, 'Töltsd ki az adatokat.')); result = null; return; }
    result = { q, g: suggestGoals(q) };
    const g = result.g;
    out.replaceChildren(h('dl', { class: 'totals', style: 'margin-top:12px' },
      h('dt', {}, 'Alapanyagcsere (BMR)'), h('dd', {}, `${fmt(g.bmr)} kcal`),
      h('dt', {}, 'Napi energiaigény (TDEE)'), h('dd', {}, `${fmt(g.tdee)} kcal`),
      h('dt', {}, 'Javasolt cél'), h('dd', {}, `${fmt(g.kcal)} kcal`),
      h('dt', {}, 'Fehérje (1,8 g/ttkg)'), h('dd', {}, `${fmt(g.protein)} g`),
      h('dt', {}, 'Zsír (28%)'), h('dd', {}, `${fmt(g.fat)} g`),
      h('dt', {}, 'Szénhidrát (a maradék)'), h('dd', {}, `${fmt(g.carbs)} g`)),
    h('p', { class: 'hint' }, 'Mifflin–St Jeor képlet alapján, tájékoztató jellegű becslés.'));
  };
  [ageIn, hIn, wIn].forEach(i => i.addEventListener('input', calc));
  [actSel, adjSel].forEach(i => i.addEventListener('change', calc));
  const sh = openSheet({
    title: 'Célkalkulátor',
    full: true,
    body: [h('div', { class: 'stack' },
      chips([{ value: 'm', label: 'Férfi' }, { value: 'f', label: 'Nő' }], p.sex, v => { p.sex = v; calc(); }),
      h('div', { class: 'grid3' }, field('Kor (év)', ageIn), field('Magasság (cm)', hIn), field('Súly (kg)', wIn)),
      field('Aktivitás', actSel),
      field('Cél', adjSel)), out],
    footer: [h('button', {
      class: 'btn primary block',
      onclick: async () => {
        if (!result) { toast('Töltsd ki az adatokat.'); return; }
        const { q, g } = result;
        await saveSettings({ goals: { kcal: g.kcal, protein: g.protein, carbs: g.carbs, fat: g.fat }, profile: { sex: q.sex, age: q.age, height: q.height, activity: q.activity, adjust: q.adjust } });
        sh.close();
        render(true);
        toast('Új célok beállítva');
      },
    }, icon('check'), 'Átvétel célnak')],
  });
  calc();
}

function mealsCard(s) {
  const ins = s.meals.map((m, i) => h('input', { class: 'input', value: m, placeholder: DEFAULT_MEALS[i], 'aria-label': `${i + 1}. étkezés neve` }));
  return h('section', { class: 'card stack' },
    h('h2', {}, 'Étkezések'),
    ...ins,
    h('button', {
      class: 'btn', onclick: async () => { await saveSettings({ meals: ins.map((x, i) => x.value.trim() || DEFAULT_MEALS[i]) }); toast('Étkezések mentve'); },
    }, icon('check'), 'Nevek mentése'));
}

let syncChoice = 'gdrive';

function syncCard() {
  const cfg = sync.getConfig();
  const st = sync.getState();
  if (cfg) {
    const drive = cfg.provider === 'gdrive';
    const statusText = { ok: 'Rendben', syncing: 'Szinkronizálás…', error: 'Hiba', offline: 'Nincs kapcsolat', idle: 'Várakozik', off: 'Kikapcsolva', auth: 'Bejelentkezés szükséges' };
    const stEl = h('p', { class: 'small', style: 'margin:0' });
    const actionBtn = h('button', { class: 'btn primary' });
    const drawSt = x => {
      setKids(stEl,
        h('b', {}, statusText[x.status] || x.status),
        x.lastSync ? ` · utoljára: ${new Date(x.lastSync).toLocaleString('hu-HU', { dateStyle: 'short', timeStyle: 'short' })}` : '',
        x.error ? [h('br'), h('span', { class: 'danger-text' }, x.error)] : null,
        x.status === 'auth' ? [h('br'), h('span', { class: 'muted' }, 'A Google-hozzáférés kb. óránként lejár; egy koppintással megújul.')] : null);
      if (x.status === 'auth') { setKids(actionBtn, icon('sync'), 'Bejelentkezés'); actionBtn.onclick = googleLogin; }
      else { setKids(actionBtn, icon('sync'), 'Szinkron most'); actionBtn.onclick = () => sync.syncNow(); }
    };
    drawSt(st);
    const off = sync.onState(x => { if (!stEl.isConnected) { off(); return; } drawSt(x); });
    return h('section', { class: 'card stack' },
      h('h2', {}, drive ? 'Szinkron (Google Drive)' : 'Szinkron (GitHub)'),
      h('p', { class: 'small', style: 'margin:0' }, drive
        ? ['Fiók: ', h('b', {}, cfg.email || 'Google-fiók'), h('br'), h('span', { class: 'muted' }, 'Az adatok a Drive-od rejtett alkalmazásmappájában vannak.')]
        : ['Repó: ', h('b', {}, cfg.repo)]),
      stEl,
      h('div', { class: 'btns' },
        h('button', {
          class: 'btn', onclick: async () => {
            const where = drive ? 'a Google Drive-on' : 'a repóban';
            if (await confirmSheet({ title: 'Szinkron leválasztása', message: `Ezen az eszközön megszűnik a kapcsolat, a helyi adatok megmaradnak. A ${where} lévő adatokhoz nem nyúl.`, ok: 'Leválasztás', danger: true })) {
              sync.setConfig(null); render(true); toast('Szinkron leválasztva');
            }
          },
        }, 'Leválasztás'),
        actionBtn));
  }

  const seg = h('div', { class: 'seg', role: 'group', style: 'margin:0' },
    [['gdrive', 'Google Drive'], ['github', 'GitHub']].map(([k, l]) =>
      h('button', { 'aria-pressed': String(syncChoice === k), onclick: () => { syncChoice = k; render(true); } }, l, k === 'gdrive' ? [' ', h('span', { class: 'badge accent' }, 'Pro')] : null)));

  if (syncChoice === 'gdrive') {
    const ready = !!CONFIG.googleClientId;
    return h('section', { class: 'card stack' },
      h('h2', {}, 'Szinkron'),
      seg,
      h('p', { class: 'small muted', style: 'margin:0' }, 'Bejelentkezel a Google-fiókoddal, és az app a saját Google Drive-od rejtett alkalmazásmappájába menti az adatokat. Más fájljaidhoz nem fér hozzá, és senki más nem látja. Minden eszközön jelentkezz be ugyanazzal a fiókkal.'),
      !ready ? h('p', { class: 'note warn' }, 'Ehhez a telepítéshez még nincs beállítva Google kliensazonosító (js/config.js). A lépéseket a README írja le.') : null,
      !isPro() ? h('p', { class: 'note' }, 'Ez Pro funkció.') : null,
      h('button', {
        class: 'btn primary', disabled: !ready || !isPro(),
        onclick: () => { sync.setConfig({ provider: 'gdrive' }); googleLogin(); },
      }, icon('sync'), 'Kapcsolódás Google-fiókkal'));
  }

  const repoIn = h('input', { class: 'input', placeholder: 'felhasznalonev/kaloria-adatok', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const tokIn = h('input', { class: 'input', type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' });
  const msg = h('div');
  const connect = async () => {
    const repo = repoIn.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    const token = tokIn.value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { toast('A repó formátuma: felhasználónév/repónév'); return; }
    if (!token) { toast('Add meg a tokent.'); return; }
    setKids(msg, h('p', { class: 'hint' }, 'Kapcsolódás…'));
    try {
      const res = await sync.testConfig({ repo, token });
      if (res.warning && !(await confirmSheet({ title: 'Nyilvános repó', message: res.warning + ' Folytatod?', ok: 'Folytatás', danger: true }))) { setKids(msg); return; }
      sync.setConfig({ provider: 'github', repo, token });
      toast('Kapcsolódva, szinkronizálás…');
      render(true);
      await sync.syncNow();
      const s2 = sync.getState();
      toast(s2.status === 'ok' ? 'Szinkron kész' : (s2.error || 'Szinkron sikertelen'));
    } catch (e) {
      setKids(msg, h('p', { class: 'note warn' }, e.message || String(e)));
    }
  };
  return h('section', { class: 'card stack' },
    h('h2', {}, 'Szinkron'),
    seg,
    h('p', { class: 'small muted', style: 'margin:0' }, 'Az app egy privát GitHub-repóba menti az adatokat. A token csak ezen az eszközön tárolódik. A beállítás lépéseit a README írja le.'),
    field('Privát repó', repoIn),
    field('Hozzáférési token (fine-grained, Contents: Read and write)', tokIn),
    msg,
    h('button', { class: 'btn primary', onclick: connect }, icon('sync'), 'Kapcsolódás'));
}

function dataCard() {
  const file = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true,
    onchange: async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const n = await importJSON(await f.text());
        toast(n ? `Visszatöltve: ${n} tétel frissült` : 'Nem volt új adat a fájlban');
      } catch (err) {
        toast(err.message);
      }
    },
  });
  const storage = h('p', { class: 'hint' });
  (async () => {
    try {
      const persisted = await navigator.storage?.persisted?.();
      const est = await navigator.storage?.estimate?.();
      storage.textContent = `Helyi tárolás: ${persisted ? 'tartós (a böngésző nem törli magától)' : 'nem tartós – telepítsd az appot a kezdőképernyőre, és ments rendszeresen'}` +
        (est?.usage != null ? ` · ${fmt(est.usage / 1024 / 1024, 1)} MB használatban` : '');
    } catch { /* nem támogatott */ }
  })();
  const counts = ['foods', 'recipes', 'cooks', 'entries', 'weights'].map(k => db.list(k).length);
  return h('section', { class: 'card stack' },
    h('h2', {}, 'Adatok'),
    h('p', { class: 'small muted', style: 'margin:0' }, `${counts[0]} étel · ${counts[1]} recept · ${counts[2]} főzés · ${counts[3]} naplóbejegyzés · ${counts[4]} súlymérés`),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { download(`kaloria-mentes-${today()}.json`, exportJSON()); toast('Mentés letöltve'); } }, 'Mentés fájlba'),
      h('button', { class: 'btn', onclick: () => file.click() }, 'Visszatöltés')),
    h('p', { class: 'hint' }, 'A visszatöltés összefésül: a fájl és az eszköz adataiból tételenként a frissebb változat marad meg. Ami a mentés óta új, megmarad; ami azóta törölve lett, törölve marad. Új vagy kiürült telefonon mindent visszaállít.'),
    storage, file);
}

export function renderSettings() {
  const s = getSettings();
  return h('div', {},
    topbar('Beállítások'),
    goalsCard(s),
    mealsCard(s),
    syncCard(),
    dataCard(),
    h('section', { class: 'card small muted' },
      h('p', { style: 'margin-top:0' }, `Kalória v${APP_VERSION} · minden adat ezen az eszközön marad, és ha beállítod, a saját Google Drive-odban vagy GitHub-repódban.`),
      h('p', { style: 'margin-bottom:0' }, 'A termékadatok forrása az ', h('a', { href: 'https://world.openfoodfacts.org', target: '_blank', rel: 'noopener' }, 'Open Food Facts'),
        ' (ODbL licenc). Az alapanyagok átlagos tápértékek, szerkeszthetők.')));
}
