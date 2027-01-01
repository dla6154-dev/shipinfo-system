// 밴드 게시 문구: 그림에 쓰는 최종 상태(모델)만 받아 조건문과 문자열로 만든다. 화면·통신 코드는 band-panel.mjs에 있다.
// 모델: { kind, date:'YYYY-MM-DD', asOf:ms, vessels:[{ region:'진도'|'목포', ship, route, shortened, memo, voyages:[{ id, time, port, status, reason, runs, cut }] }] }
//   status: normal 정상 · review 검토 · control 통제 · stop 비운항 · check 상태 불명
//   runs: 한쪽 편만 통제된 항차처럼 일부라도 운항하는지
const DAY = ['일', '월', '화', '수', '목', '금', '토'];
const TAGS = '#여객선운항정보 #진도운항관리센터 #한국해양교통안전공단 #진도여객선 #기상정보';
const uniq = (list) => [...new Set(list.filter(Boolean))];

const ymd = (date) => { const [y, m, d] = date.split('-').map(Number); return { y, m, d, w: DAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] }; };
export const kst = (ms) => { const t = new Date(ms + 9 * 3600e3).toISOString(); return { date: t.slice(0, 10), time: t.slice(11, 16), hour: Number(t.slice(11, 13)) }; };
const dateDots = (date) => { const { y, m, d, w } = ymd(date); return `${y}. ${m}. ${d}.(${w})`; };
const stampDots = (ms) => { const t = kst(ms); return `${dateDots(t.date)} ${t.time}`; };
// 조사: 마지막 글자의 받침으로 고른다
const tail = (word) => { const code = String(word).replace(/[^가-힣]+$/, '').slice(-1).charCodeAt(0) - 0xac00; return code >= 0 && code < 11172 ? code % 28 : 0; };
const euro = (word) => word + (tail(word) && tail(word) !== 8 ? '으로' : '로');

// 항로는 항상 '/'로 적는다 (율목-진도 → 율목/진도)
export const slashRoute = (value) => String(value || '').replace(/([가-힣\d)])\s*[-~–↔→]\s*(?=[가-힣])/g, '$1/');
// 그림의 이름 그대로 쓰고, 번호로 끝나는 배만 '호'를 붙인다 (한림페리11 → 한림페리11호)
export const shipLabel = (name) => String(name || '').replace(/(\d)$/, '$1호');
const at = (v) => [v.time, v.port && `${v.port} 출항`].filter(Boolean).join(' ');

const byStatus = (vessel, status) => vessel.voyages.filter((v) => v.status === status);
const running = (vessel) => vessel.voyages.some((v) => v.runs);
// 비운항을 뺀 예정 항차가 모두 통제인지
const wholeControl = (vessel, list = byStatus(vessel, 'control')) => list.length > 0 && !list.some((v) => v.runs)
  && vessel.voyages.every((v) => v.status === 'stop' || list.includes(v));
const reasonsOf = (list) => uniq(list.map((v) => v.reason)).join(', ');

// 비운항 한 척: 전부면 사유만, 일부면 시각과 출항지를 적는다
function stopLine(vessel) {
  const list = byStatus(vessel, 'stop'), reason = reasonsOf(list);
  const body = list.length === vessel.voyages.length && !list.some((v) => v.runs) ? reason || '전 항차 비운항' : `${list.map(at).join(', ')}${reason ? ` - ${reason}` : ''}`;
  return `${shipLabel(vessel.ship)}(${slashRoute(vessel.route)}): ${body}`;
}
const isLastOnly = (vessels) => vessels.every((vessel) => {
  const list = byStatus(vessel, 'review');
  const last = vessel.voyages.filter((v) => v.status !== 'stop').at(-1);
  return list.length === 1 && list[0] === last;
});
const section = (title, lines, after = '') => lines.length ? [title, ...lines, after].filter(Boolean).join('\n') : '';
const join = (parts) => parts.filter(Boolean).join('\n\n');
// 기상 때문에 비운항인 항차는 게시글에서 결항으로 적는다 (비운항 구역에는 검사·정비 같은 사유만 남긴다)
const asPosted = (model) => ({ ...model, vessels: model.vessels.map((v) => ({ ...v, voyages: v.voyages.map((x) => x.status === 'stop' && /기상|풍랑|너울|시계|안개|태풍/.test(x.reason) ? { ...x, status: 'control' } : x) })) });
const regionOf = (model, region) => model.vessels.filter((v) => v.region === region && v.voyages.length);

// 통제 사유: 풍랑특보는 주의보·경보를 한데 묶고 나머지는 사유 그대로 쓴다
const STORM = /^풍랑(주의보|경보)$/;
function causeText(reasons, sea) {
  const storm = ['풍랑주의보', '풍랑경보'].filter((r) => reasons.includes(r));
  return [storm.length && sea(storm.length > 1 ? '풍랑주의보 및 경보' : storm[0]), ...reasons.filter((r) => !STORM.test(r))].filter(Boolean).join(', ');
}
// 결항 선박을 '전 항차/일부 항차'와 사유로 묶고, 묶음 안에서는 항로별로 한 줄씩 적는다
function cancelGroups(vessels, line) {
  const groups = new Map();
  for (const vessel of vessels) {
    const list = byStatus(vessel, 'control');
    if (!list.length) continue;
    const reasons = uniq(list.map((v) => v.reason)), whole = wholeControl(vessel, list);
    const key = `${whole}|${reasons.every((r) => STORM.test(r)) ? '풍랑' : reasons.join()}`;
    const g = groups.get(key) || { whole, reasons: [], ships: 0, routes: new Map() };
    g.reasons = uniq([...g.reasons, ...reasons]); g.ships += 1;
    const route = slashRoute(vessel.route);
    g.routes.set(route, [...(g.routes.get(route) || []), shipLabel(vessel.ship) + (whole ? '' : `(${list.map(at).join(', ')})`)]);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.whole - a.whole)
    .map((g) => ({ ...g, scope: `${g.routes.size}항로 ${g.ships}척 ${g.whole ? '전' : '일부'} 항차`, lines: [...g.routes].map(([route, names]) => line(route, names.join(', '))) }));
}
// 목포 관할 항로는 진도 집계에 넣지 않고, 결항이 있을 때만 따로 적는다
const mokpoSection = (model, line) => section('🔴 목포 관할 항로 결항', cancelGroups(regionOf(model, '목포'), line).flatMap((g) => g.lines));

// ── 기상: 단축운항·변경 안내의 특보에만 쓴다. 기상 전망은 직원이 직접 적는다 ──
const kstDigitsMs = (v) => { const s = String(v); return Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10) || 0, +s.slice(10, 12) || 0) - 9 * 3600e3; };

// 우리 항로 해역에 내려진 풍랑특보
export function seaWarnings(weather, now) {
  const zones = new Set((weather?.routes?.routes || []).flatMap((r) => r.zones || []));
  return (weather?.warnings?.entries || []).flatMap((e) => e.warnings || [])
    .filter((w) => w.warningType === '풍랑' && zones.has(w.regionCode))
    .map((w) => {
      const start = kstDigitsMs(w.effectiveAt);
      return { name: w.regionName, kind: `풍랑${/경/.test(w.level) ? '경보' : '주의보'}`, state: /해제/.test(w.command) ? 'lift' : start > now ? 'soon' : 'on', start, end: String(w.endTimeText || '').trim() };
    });
}
// 예비특보는 특보 자료에 없고 기상청 해설의 '풍랑 예비특보' 줄에만 있다
export function preliminary(weather) {
  const line = (weather?.comment?.lines || []).find((l) => /풍랑\s*예비특보/.test(l)) || '';
  const body = line.split(/예비특보\s*:/)[1]?.trim() || '';
  return /서해남부|남해서부/.test(body) ? body : '';
}
// ── 1. 오늘의 운항 ──
export function buildTodayBandText(model, weather, now = Date.now()) {
  model = asPosted(model);
  const jindo = regionOf(model, '진도');
  const { y, m, d, w } = ymd(model.date);
  const going = jindo.filter(running);
  const review = jindo.filter((v) => byStatus(v, 'review').length);
  const reviewTitle = isLastOnly(review) ? '마지막 항차 운항 검토' : '운항 검토';
  const cancel = cancelGroups(jindo, (route, names) => `- ${route} ${names}`);
  const cut = jindo.filter((v) => v.shortened);
  const sea = seaWarnings(weather, now).filter((x) => x.state !== 'lift');
  const pre = preliminary(weather);
  const cutReason = sea.length ? `${uniq(sea.map((x) => x.name)).join(', ')} ${uniq(sea.map((x) => x.kind)).join('·')}에 따른 단축운항` : pre ? '풍랑 예비특보에 따른 단축운항' : '';
  const note = [
    review.length ? `${isLastOnly(review) ? '마지막 항차' : '검토 대상 항차'} 이용객께서는 운항 여부를 반드시 확인하시기 바랍니다.` : '',
    cancel.length || review.length || cut.length ? '추후 기상상황에 따른 운항 변동사항은 밴드를 통해 안내드리겠습니다.' : ''].filter(Boolean);
  const closing = '세부 운항현황은 아래 이미지를 참고하시기 바랍니다.\n오늘도 안전운항을 기원합니다.';
  return join([
    `[${y}년 ${m}월 ${d}일(${w})] 여객선 운항정보`,
    going.length && section('🟢 운항', [`- ${uniq(going.map((v) => v.route)).length}항로 ${going.length}척 운항 예정`]),
    section(`🟡 ${reviewTitle}`, review.map((v) => `- ${shipLabel(v.ship)}: ${byStatus(v, 'review').map(at).join(', ')}`), '* 추후 운항 여부 결정 후 밴드에 안내드리겠습니다.'),
    section('🔴 결항', cancel.flatMap((g) => { const cause = causeText(g.reasons, (r) => `서해남부 해상 ${r} 발효`); return [`${cause ? `${cause}에 따른 ` : ''}${g.scope} 통제`, ...g.lines]; })),
    section('⚪ 비운항', jindo.filter((v) => byStatus(v, 'stop').length).map((v) => `- ${stopLine(v)}`)),
    section('🟠 단축운항', cut.length ? [cutReason, ...cut.map((v) => `- ${shipLabel(v.ship)}: ${v.shortened} 구간`)].filter(Boolean) : []),
    mokpoSection(model, (route, names) => `- ${route} ${names}`),
    note.length ? section('🌊 운항 특이사항', [...note, closing]) : closing,
    `#오늘의운항 ${TAGS}`
  ]);
}

// ── 2. 내일의 운항예보 ──
export function buildTomorrowBandText(model, weather, now = Date.now()) {
  model = asPosted(model);
  const jindo = regionOf(model, '진도');
  const { y, m, d, w } = ymd(model.date);
  const review = jindo.filter((v) => byStatus(v, 'review').length);
  const cancel = cancelGroups(jindo, (route, names) => `${route}: ${names}`);
  const going = jindo.filter(running);
  const cause = causeText(uniq(cancel.flatMap((g) => g.reasons)), (r) => `서해남부 해상의 ${r}에 따른 기상악화`);
  const day = `내일(${d}일)은`;
  const sea = [
    cancel.length && `${day} ${cause ? `${euro(cause)} ` : ''}${going.length ? '일부 ' : ''}여객선 운항을 통제할 예정입니다.`,
    review.length && `${cancel.length ? '' : `${day} `}기상상황에 따라 ${isLastOnly(review) ? '마지막 항차' : '아래 검토 항차'} 운항이 통제될 수 있으니 이용객께서는 참고하시기 바랍니다.`
  ].filter(Boolean).join('\n');
  const memo = jindo.filter((v) => v.memo);
  return join([
    `${y}.${m}.${d}.(${w}) 진도권역 내일의 운항예보\n(기준일자: ${dateDots(kst(model.asOf).date)})${sea && `\n🌊 해상기상 전망\n${sea}`}`,
    going.length && section('🟢 운항', [`• ${uniq(going.map((v) => v.route)).length}항로 ${going.length}척 운항 예정`]),
    section(`🟡 ${isLastOnly(review) ? '마지막 항차 운항 검토' : '운항 검토'}`, review.map((v) => `• ${shipLabel(v.ship)}: ${byStatus(v, 'review').map(at).join(', ')}`), '추후 운항 결정사항은 별도 게시하겠습니다.'),
    ...cancel.map((g) => section(`🔴 결항(${g.scope}${cancel.some((x) => x !== g && x.reasons.join() !== g.reasons.join()) && g.reasons.length ? `, ${g.reasons.join('·')}` : ''})`, g.lines)),
    section('⚪ 비운항', jindo.filter((v) => byStatus(v, 'stop').length).map((v) => `• ${stopLine(v)}`)),
    section('🟠 운항 변경', memo.map((v) => `• ${shipLabel(v.ship)}: ${slashRoute(v.memo)}`)),
    mokpoSection(model, (route, names) => `${route}: ${names}`),
    `내일의 운항예보는 당일 기상상황, 기상특보 발효 및 해제 시점, 선박·선사 사정 등에 따라 변동될 수 있으므로 여객선 이용 전 운항정보를 반드시 확인하시기 바랍니다.\n#내일의운항예보 ${TAGS}`
  ]);
}

// ── 3. 운항현황 변경 안내 ──
// 게시 기준본: 복사할 때의 상태만 적어 둔다
export const snapshot = (model, at) => ({
  date: model.date, at,
  voyages: Object.fromEntries(model.vessels.flatMap((v) => v.voyages.map((x) => [x.id, { ship: v.ship, status: x.status, reason: x.reason || '', time: x.time, port: x.port, cut: x.cut || '' }])))
});
// 기준본과 달라진 항차. 시각만 바뀐 항차는 사라진 항차와 짝지어 '시간 변경'으로 본다.
export function diffVoyages(model, base) {
  const changes = new Map();
  if (!base || base.date !== model.date) return changes;
  for (const vessel of model.vessels) {
    const now = new Set(vessel.voyages.map((v) => v.id));
    const gone = Object.entries(base.voyages).filter(([id, v]) => v.ship === vessel.ship && !now.has(id)).map(([, v]) => v);
    for (const v of vessel.voyages) {
      const old = base.voyages[v.id];
      if (!old) { const i = gone.findIndex((g) => g.port === v.port); changes.set(v.id, { from: i < 0 ? null : gone.splice(i, 1)[0] }); }
      else if (old.status !== v.status || old.reason !== (v.reason || '') || old.cut !== (v.cut || '')) changes.set(v.id, { from: old });
    }
  }
  return changes;
}
export function buildChangeBandText(model, weather, ids, changes = new Map(), now = Date.now()) {
  const pick = (vessel, status) => vessel.voyages.filter((v) => ids.has(v.id) && v.status === status);
  const block = (region, status, title, endings = '') => {
    const found = regionOf(model, region).map((vessel) => ({ vessel, list: pick(vessel, status) })).filter((x) => x.list.length);
    if (!found.length) return '';
    const isWhole = ({ vessel, list }) => status === 'control' && wholeControl(vessel, list);
    const allWhole = found.every(isWhole);
    const routes = new Map();
    for (const x of found) {
      const key = slashRoute(x.vessel.route);
      const name = shipLabel(x.vessel.ship) + (allWhole ? '' : isWhole(x) ? '(전 항차)' : `(${x.list.map(at).join(', ')})`);
      routes.set(key, [...(routes.get(key) || []), name]);
    }
    const scope = status !== 'control' ? '' : allWhole ? '(전 항차)' : '(해당 항차)';
    return section(`■ ${title}${region === '진도' ? scope : ''}`, [...routes].map(([route, names]) => `- ${route} ${names.join(', ')}`), endings);
  };
  const resumed = (v) => changes.get(v.id)?.from?.status === 'control';
  const split = (region, test) => ({ ...model, vessels: model.vessels.filter((v) => v.region === region).map((v) => ({ ...v, voyages: v.voyages.map((x) => x.status === 'normal' && !test(x) ? { ...x, status: 'skip' } : x) })) });
  const normal = (region, title, test) => { const m = split(region, test); const lines = m.vessels.flatMap((v) => { const list = v.voyages.filter((x) => ids.has(x.id) && x.status === 'normal'); return list.length ? [`- ${slashRoute(v.route)} ${shipLabel(v.ship)}(${list.map(at).join(', ')})`] : []; }); return section(`■ ${title}`, lines); };
  const timed = (v) => changes.get(v.id)?.from && changes.get(v.id).from.time !== v.time;
  const special = model.vessels.filter((v) => v.region === '진도').flatMap((vessel) => vessel.voyages.filter((v) => ids.has(v.id)).flatMap((v) => {
    const head = `- ${slashRoute(vessel.route)} ${shipLabel(vessel.ship)}`;
    return [v.cut && `${head}(${v.cut} 구간 단축운항)`, timed(v) && `${head}(${v.port} 출항 ${changes.get(v.id).from.time} → ${v.time} 시간 변경)`].filter(Boolean);
  }));
  const plain = (v) => !v.cut && !timed(v) && !resumed(v);
  const body = [
    block('진도', 'control', '운항 통제'),
    block('진도', 'review', '운항 검토', '추후 운항 결정사항은 별도 게시하겠습니다.'),
    normal('진도', '운항 재개', (v) => resumed(v)),
    normal('진도', '정상 운항', plain),
    block('진도', 'stop', '비운항'),
    section('■ 운항 특이사항', special),
    block('목포', 'control', '목포 관할 항로 운항 통제'),
    normal('목포', '목포 관할 항로 정상 운항', () => true)
  ].filter(Boolean);
  if (!body.length) return '';
  const reasons = uniq(model.vessels.flatMap((v) => pick(v, 'control').map((x) => x.reason)));
  const sea = seaWarnings(weather, now).filter((x) => x.state === 'on');
  const storm = reasons.length && reasons.every((r) => STORM.test(r));
  const hasControl = model.vessels.some((v) => pick(v, 'control').length);
  const intro = !hasControl ? '아래와 같이 여객선 운항사항이 변경되어 안내드립니다.'
    : `${storm && sea.length ? '서해남부 해상에 발효 중인 풍랑특보로 인해 ' : reasons.length ? `${euro(reasons.join(', '))} 인해 ` : ''}아래와 같이 여객선 운항을 통제합니다.`;
  return join(['(운항정보)', `${stampDots(model.asOf)} 기준`, intro, ...body, '추후 기상상황에 따른 운항 변동사항은 별도 게시하겠습니다.', '#운항정보']);
}

// 게시 전에 직원이 확인해야 할 것
export function checkModel(model, weather, now = Date.now()) {
  const list = [...(model.notes || [])];
  const expected = kst(now + (model.kind === 'today' ? 0 : 86400e3)).date;
  if (model.date !== expected) list.push(`${dateDots(model.date)} 자료입니다. ${model.kind === 'today' ? '오늘' : '내일'} 날짜가 아닙니다.`);
  const age = now - model.asOf;
  if (model.kind === 'today' ? age > 30 * 60e3 : age > 12 * 3600e3) list.push(`운항 자료가 ${stampDots(model.asOf)}에 받은 것입니다. 다시 조회해 주세요.`);
  for (const v of model.vessels) {
    if (!v.voyages.length) list.push(`${shipLabel(v.ship)}: 항차 자료가 없어 문구에 넣지 않았습니다.`);
    if (byStatus(v, 'check').length) list.push(`${shipLabel(v.ship)}: 운항 상태를 알 수 없는 항차가 있습니다. (${byStatus(v, 'check').map(at).join(', ')})`);
    if (v.voyages.some((x) => ['control', 'stop'].includes(x.status) && !x.reason)) list.push(`${shipLabel(v.ship)}: 결항 사유가 없습니다.`);
  }
  // 내일 예보 문구에는 특보 자료를 쓰지 않는다
  if (model.kind === 'tomorrow') return list;
  if (!weather) list.push('특보 자료를 읽지 못했습니다.');
  else {
    const made = Date.parse(weather.warnings?.meta?.generatedAt || '');
    if (!(now - made < 60 * 60e3) || weather.warnings?.meta?.stale) list.push('특보 자료가 최신이 아닐 수 있습니다.');
  }
  return list;
}
