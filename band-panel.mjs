// 밴드 게시 문구 미리보기·수정·복사 화면. 오늘의 운항(index.html)과 내일의 운항예보(forecast/)가 같이 쓴다.
import { buildTodayBandText, buildTomorrowBandText, buildChangeBandText, checkModel, diffVoyages, snapshot, shipLabel, kst } from './band-text.mjs';

const WEATHER_IDS = { warnings: 'kma-warning-snapshot', comment: 'wb-weather-comment', routes: 'wb-route-config-jindo-center' };
const WEATHER_MAX_AGE_MS = 5 * 60e3;
const CSS = `
.band-box{max-width:640px;margin-top:12px;padding:14px;border:1px solid #cbd8e2;border-radius:14px;background:#fff;color:#1d2b36;font-size:14px;line-height:1.5}
.band-box[hidden],.band-box [hidden]{display:none!important}
.band-box button{height:auto;min-height:42px;padding:8px 14px;border:1px solid #9fb3c2;border-radius:10px;background:#fff;color:#04468c;font:inherit;font-weight:700;cursor:pointer}
.band-box button[aria-pressed=true],.band-box button.band-main{background:#04468c;border-color:#04468c;color:#fff}
.band-box .band-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
.band-box .band-row>button{flex:1 1 130px}
.band-box textarea{display:block;box-sizing:border-box;width:100%;min-height:300px;padding:12px;border:1px solid #9fb3c2;border-radius:10px;background:#f7fafc;color:#1d2b36;font:inherit;font-size:16px;line-height:1.55;resize:vertical}
.band-box .band-warn{margin:0 0 10px;padding:10px 12px 10px 28px;border-radius:10px;background:#fff4d6;color:#6b4a00}
.band-box .band-stale{margin:0 0 10px;padding:10px 12px;border-radius:10px;background:#ffe3e0;color:#8c1d18;font-weight:700}
.band-box .band-pick{margin:0 0 10px;padding:10px 12px;border:1px solid #cbd8e2;border-radius:10px}
.band-box .band-pick label{display:flex;align-items:center;gap:8px;min-height:36px;font-size:14px;color:#1d2b36}
.band-box .band-pick input{width:18px;height:18px}
.band-box p{margin:0 0 8px}.band-box .band-say{min-height:21px;margin:8px 0 0;font-weight:700}`;

const LABEL = { normal: '정상', review: '검토', control: '통제', stop: '비운항', check: '확인 필요' };
const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

async function copyText(textarea) {
  try { await navigator.clipboard.writeText(textarea.value); return true; } catch { /* 아래 방법으로 다시 시도 */ }
  textarea.focus(); textarea.select();
  return document.execCommand('copy');
}

// getModel()은 그림에 쓴 최종 상태를 돌려준다 (자료가 없으면 null)
export function createBandPanel({ kind, getModel, supabaseUrl, supabaseKey, baseKey = '' }) {
  if (!document.getElementById('band-panel-css')) document.head.append(make('style', { id: 'band-panel-css', textContent: CSS }));
  const state = { open: false, mode: 'regular', edited: false, made: '', weather: null, weatherAt: 0, loading: null, touched: new Map() };
  const button = (text, onclick, className = '') => make('button', { type: 'button', textContent: text, onclick, className });
  const preview = button('밴드 문구 미리보기', () => { state.open = !state.open; render(); if (state.open) loadWeather(); });
  const copy = button('밴드 문구 복사', onCopy, 'band-main');
  const regular = button(kind === 'today' ? '오늘의 운항' : '', () => setMode('regular'));
  const change = button('운항현황 변경 안내', () => setMode('change'));
  const modes = make('div', { className: 'band-row', hidden: kind !== 'today' }, regular, change);
  const warn = make('ul', { className: 'band-warn' });
  const pick = make('div', { className: 'band-pick' });
  const stale = make('p', { className: 'band-stale', textContent: '운항 상태나 특보 자료가 바뀌었습니다. 고친 문구는 그대로 두었으니 확인하거나 다시 만들어 주세요.' });
  const text = make('textarea', { spellcheck: false, oninput: () => { state.edited = true; render(); } });
  text.setAttribute('aria-label', '밴드 게시 문구');
  const again = button('문구 다시 만들기', () => {
    if (state.edited && !confirm('직접 고친 문구가 사라집니다. 다시 만들까요?')) return;
    state.edited = false; render();
  });
  const say = make('p', { className: 'band-say' });
  say.setAttribute('role', 'status');
  const body = make('div', {}, modes, warn, pick, stale, text, make('div', { className: 'band-row', style: 'margin:10px 0 0' }, again));
  const root = make('div', { className: 'band-box' }, make('div', { className: 'band-row' }, preview, copy), body, say);

  const readBase = () => { try { return JSON.parse(localStorage.getItem(baseKey)); } catch { return null; } };
  function setMode(mode) {
    if (state.mode === mode) return;
    if (state.edited && !confirm('직접 고친 문구가 사라집니다. 바꿀까요?')) return;
    state.mode = mode; state.edited = false; say.textContent = ''; render();
  }
  // 변경 안내에 넣을 항차: 기준본과 다른 항차를 미리 고르고, 직원이 누른 것을 우선한다
  function changeIds(model, changes) {
    return new Set(model.vessels.flatMap((v) => v.voyages).map((v) => v.id).filter((id) => state.touched.get(id) ?? changes.has(id)));
  }
  function build(model) {
    if (kind === 'tomorrow') return buildTomorrowBandText(model, state.weather);
    if (state.mode === 'regular') return buildTodayBandText(model, state.weather);
    const changes = diffVoyages(model, readBase());
    return buildChangeBandText(model, state.weather, changeIds(model, changes), changes);
  }
  function renderPick(model) {
    pick.hidden = false;
    if (kind === 'tomorrow') {
      pick.hidden = !model.picks?.length;
      pick.replaceChildren(make('p', { textContent: '그림은 오전·오후로만 나뉘어 있어 항차를 골라야 합니다.' }), ...(model.picks || []).map((p) => box(`${shipLabel(p.ship)} ${p.time} ${p.port} 출항 ${p.label}`, p.checked, (on) => { p.set(on); render(); })));
      return;
    }
    if (state.mode !== 'change') { pick.hidden = true; return; }
    const base = readBase(), changes = diffVoyages(model, base), ids = changeIds(model, changes);
    const info = base?.date === model.date ? `${kst(base.at).time}에 복사한 문구와 비교해 달라진 항차를 골라 두었습니다.` : '이 기기에서 오늘 복사한 문구가 없어 비교할 수 없습니다. 바뀐 항차를 직접 골라 주세요.';
    pick.replaceChildren(make('p', { textContent: info }), ...model.vessels.flatMap((v) => v.voyages.map((x) => box(`${shipLabel(v.ship)} ${x.time} ${x.port} 출항 · ${LABEL[x.status]}${x.cut ? ` · ${x.cut} 단축` : ''}`, ids.has(x.id), (on) => { state.touched.set(x.id, on); render(); }))));
  }
  function box(label, checked, onchange) {
    const input = make('input', { type: 'checkbox', checked });
    input.onchange = () => onchange(input.checked);
    return make('label', {}, input, label);
  }
  function render() {
    const model = getModel();
    root.hidden = !model;
    if (!model) return;
    preview.textContent = state.open ? '밴드 문구 닫기' : '밴드 문구 미리보기';
    preview.setAttribute('aria-expanded', state.open);
    body.hidden = !state.open;
    regular.setAttribute('aria-pressed', state.mode === 'regular');
    change.setAttribute('aria-pressed', state.mode === 'change');
    const warnings = state.loading ? ['특보 자료를 불러오는 중입니다.'] : checkModel(model, state.weather);
    warn.hidden = !warnings.length;
    warn.replaceChildren(...warnings.map((textContent) => make('li', { textContent })));
    renderPick(model);
    const fresh = build(model);
    if (!state.edited) { state.made = fresh; text.value = fresh; }
    stale.hidden = !(state.edited && fresh !== state.made);
    text.placeholder = state.mode === 'change' ? '바뀐 항차가 없습니다. 위에서 항차를 고르면 문구가 만들어집니다.' : '';
  }
  async function loadWeather() {
    if (state.loading || Date.now() - state.weatherAt < WEATHER_MAX_AGE_MS) return state.loading;
    state.loading = (async () => {
      try {
        const res = await fetch(`${supabaseUrl}/rest/v1/external_api_cache?id=in.(${Object.values(WEATHER_IDS).join(',')})&select=id,payload`, { headers: { apikey: supabaseKey }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`기상 자료 ${res.status}`);
        const rows = await res.json();
        state.weather = Object.fromEntries(Object.entries(WEATHER_IDS).map(([key, id]) => [key, rows.find((r) => r.id === id)?.payload]));
        state.weatherAt = Date.now();
      } catch (error) { console.error('[band]', error); state.weather = null; }
      state.loading = null;
      render();
    })();
    render();
    return state.loading;
  }
  async function onCopy() {
    say.textContent = '';
    // 아직 보지 않은 문구는 먼저 펼쳐 보여 주고 복사한다
    const waiting = loadWeather();
    if (!state.open) { state.open = true; render(); }
    if (waiting) await waiting;
    const model = getModel();
    if (!model || !text.value.trim()) { say.textContent = '복사할 문구가 없습니다.'; return; }
    const ok = await copyText(text);
    say.style.color = ok ? '#0b6b3a' : '#b3261e';
    say.textContent = ok ? '밴드 문구를 복사했습니다.' : '복사하지 못했습니다. 문구를 길게 눌러 직접 복사해 주세요.';
    if (ok && baseKey) {
      try { localStorage.setItem(baseKey, JSON.stringify(snapshot(model, Date.now()))); } catch { /* 저장 공간이 없으면 비교만 못 한다 */ }
      state.touched.clear();
    }
  }
  // 자료가 바뀌면 부른다. 창이 열려 있으면 기상 자료도 오래됐을 때만 다시 읽는다.
  return { root, refresh() { render(); if (state.open && getModel()) loadWeather(); } };
}
