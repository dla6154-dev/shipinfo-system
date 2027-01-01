import {inScope,shipRecord,routeAliases,routeCodeAt,shipCodeAt} from './ferry-identity.mjs';
const text=v=>String(v??'').trim();
const unique=a=>[...new Set(a)];
// 공단 '내일의 운항예보' 시안의 선박 표시 순서
const ORDER=['F168','F151','F135','F170','F17','F130','F125','F46','F103','F161','F146','F163','F53','F166','F64','F165','F28','F102','F44','F157','F101','F67','F97','F167','F162','F119','F98','F158','F122','F26','F105','F127','F140','F155','F143','F152'];
const TIMED_ROUTES=new Set(['F01','F02','F05','F50']);
const SPARE=/^(예비선|운휴선)$/;
export const SCOPES={
 mokpo:{label:'목포',match:r=>inScope(r,'mokpo',r.ilja)},
 jindo:{label:'진도',match:r=>inScope(r,'jindo',r.ilja)},
};

export function seoulDate(offset=0,now=Date.now()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(now+offset*86400000));
}
export function tripState(r){
 const on=k=>text(r[k]).toUpperCase()==='Y';
 if(on('cancelyn')||on('outyn'))return '결항';
 if(on('examyn'))return '검토';
 return on('uhyn')?'운항':'확인';
}
export function halfState(trips){
 if(!trips.length)return '-';
 const states=unique(trips.map(tripState));
 if(states.includes('확인'))return '확인';
 if(states.length===1)return states[0];
 return states.includes('검토')?'검토':'일부운항';
}
export function reasonParts(r){
 const control=text(r.tjsunm),stop=text(r.busunm),memo=text(r.bigo);
 if(control)return ['통제',control];
 if(stop)return ['비운항',stop==='기타'?memo||'기타':stop.startsWith('휴항')?'휴항':stop];
 return memo?['',memo]:null;
}
function joinReasons(trips){
 const groups=new Map();
 for(const p of trips.map(reasonParts).filter(Boolean)){if(!groups.has(p[0]))groups.set(p[0],new Set());groups.get(p[0]).add(p[1]);}
 return [...groups].map(([kind,set])=>(kind?kind+'-':'')+[...set].join('/')).join(', ');
}
const clock=r=>text(r.chtm).slice(0,2)+':'+text(r.chtm).slice(2);
// 정오 전에 출항해도 운항 대부분이 오후인 선박: 이 시각부터 오후로 집계한다. (API에는 도착 시각이 없음)
const PM_FROM={F155:'1100'};
export const isAm=r=>text(r.chtm)<(PM_FROM[text(r.ygcd)]||'1200');
export function buildNote(trips){
 const withReason=trips.filter(reasonParts);
 const timed=TIMED_ROUTES.has(routeAliases(text(trips[0].mhcd))[0]);
 if(withReason.length===trips.length)return joinReasons(trips);
 if(timed){
  const items=trips.map(r=>{const p=reasonParts(r);return `${clock(r)} ${text(r.chjcnm)}${p?' '+p[1]:''}`;});
  return items.join(withReason.length?'\n':', ');
 }
 const lines=[];
 for(const [label,half] of [['오전',trips.filter(isAm)],['오후',trips.filter(r=>!isAm(r))]]){
  const stopped=half.filter(reasonParts);if(!stopped.length)continue;
  const scope=stopped.length===half.length?label:stopped.length<=2?stopped.map(clock).join(', '):`${label} ${stopped.length}편`;
  lines.push(`${scope} ${joinReasons(stopped)}`);
 }
 return lines.join('\n');
}
// 전환일 전후로 API가 반대쪽 코드를 보내도 선박이 사라지지 않게 운항일 기준 코드로 맞춘다. 같은 배가 두 코드로 함께 오면 기준 코드 자료만 쓴다.
export function normalizeCodes(items){
 const list=items.map(r=>{
  const mhcd=routeCodeAt(r.mhcd,r.ilja),ygcd=shipCodeAt(r.ygcd,r.ilja);
  return {key:mhcd+'|'+ygcd,native:mhcd===text(r.mhcd)&&ygcd===text(r.ygcd),row:{...r,mhcd,ygcd}};
 });
 const native=new Set(list.filter(x=>x.native).map(x=>x.key));
 return list.filter(x=>x.native||!native.has(x.key)).map(x=>x.row);
}
// 진도권역 그림 아래에 '목포' 칸으로 함께 싣는 항로 (목포-율목: 진도 섬들을 거쳐 간다)
const JINDO_EXTRA_ROUTES=new Set(['F05']);
export function buildRows(items,scope='mokpo'){
 const rows=scopeRows(items,scope);
 // 진도 예보가 아직 없으면 목포 항로만 따로 보여 주지 않는다.
 if(scope!=='jindo'||!rows.length)return rows;
 return [...rows,...scopeRows(items,'mokpo').filter(r=>JINDO_EXTRA_ROUTES.has(r.routeCode))];
}
function scopeRows(items,scope){
 const groups=new Map();
 for(const r of normalizeCodes(items)){
  if(!SCOPES[scope].match(r))continue;
  const key=text(r.mhcd)+'|'+text(r.ygcd);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
 }
 const rows=[...groups].map(([key,trips])=>{
  trips.sort((a,b)=>text(a.chtm).localeCompare(text(b.chtm)));
  const first=trips[0];
  return {key,trips,region:SCOPES[scope].label,routeCode:text(first.mhcd),shipCode:text(first.ygcd),route:text(first.mhcdnm),ship:text(first.ygnm),
   am:halfState(trips.filter(isAm)),pm:halfState(trips.filter(r=>!isAm(r))),note:buildNote(trips),
   noReason:trips.some(r=>tripState(r)==='결항'&&!reasonParts(r)),
   spare:trips.every(r=>SPARE.test(text(r.bigo)))};
 }).filter(r=>!r.spare);
 const rank=r=>{const i=ORDER.indexOf(shipRecord(r)?.old||r.shipCode);return i<0?999:i;};
 const routeRank=new Map();
 for(const r of rows)routeRank.set(r.routeCode,Math.min(routeRank.get(r.routeCode)??9999,rank(r)));
 return rows.sort((a,b)=>routeRank.get(a.routeCode)-routeRank.get(b.routeCode)||a.routeCode.localeCompare(b.routeCode)||rank(a)-rank(b)||a.ship.localeCompare(b.ship,'ko'));
}
export function readPayload(payload,date){
 const body=(payload?.response||payload)?.body,list=body?.dataList,day=date.replaceAll('-','');
 if(!Array.isArray(list)||!list.length)throw Error('API에 이 날짜의 운항예보가 아직 없습니다.');
 if(list.some(r=>text(r.ilja)!==day))throw Error('API가 다른 날짜의 자료를 보냈습니다. 잠시 후 다시 시도해 주세요.');
 if(Number(body.totalCount)!==list.length)throw Error('API 자료가 일부만 수신되었습니다. 다시 불러와 주세요.');
 return list;
}
