// 그림에 쓰는 줄(rows: API + 직원이 고친 값)을 밴드 문구용 모델로 바꾼다.
import {buildNote,halfState,isAm,reasonParts,tripState} from './forecast.mjs';
const text=v=>String(v??'').trim();
const HALF={am:'오전',pm:'오후'};
const STATUS={운항:'normal',검토:'review',확인:'check'};
function leg(r){
 const state=tripState(r),part=reasonParts(r);
 const status=state==='결항'?(text(r.cancelyn).toUpperCase()==='Y'?'control':'stop'):STATUS[state];
 return {time:text(r.chtm).slice(0,2)+':'+text(r.chtm).slice(2),port:text(r.chjcnm),half:isAm(r)?'am':'pm',status,reason:status==='control'||status==='stop'?part?.[1]||'':''};
}
// 편도 두 번(갔다 오기)은 1항차, 출발지로 돌아오는 순환은 1번이 1항차
function pairLegs(trips){
 const out=[];
 for(let i=0;i<trips.length;i++){
  const stops=text(trips[i].gicdName).split(','),next=trips[i+1],circular=stops.length>1&&stops[0]===stops.at(-1);
  const pair=!circular&&next&&text(next.chjcnm)!==text(trips[i].chjcnm);
  out.push(pair?[leg(trips[i]),leg(next)]:[leg(trips[i])]);if(pair)i++;
 }
 return out;
}
// picks: 오전·오후 단위로만 고친 칸에서 직원이 고른 항차 (Map: 항차 id → 켬/끔)
export function forecastBandModel(rows,data,picks){
 const notes=[],choices=[];
 const vessels=rows.map(row=>{
  const groups=pairLegs(row.trips),edited={},noteEdited=row.note!==buildNote(row.trips);
  const kind=/^비운항/.test(row.note)?'stop':'control',typed=row.note.replace(/^(통제|비운항)-/,'');
  for(const h of ['am','pm'])if(row[h]!==halfState(row.trips.filter(r=>isAm(r)===(h==='am'))))edited[h]=row[h];
  for(const [h,value] of Object.entries(edited)){
   const own=groups.filter(g=>g[0].half===h);
   // 이 시간대에 출발하는 항차가 없으면 돌아오는 편에만 적용한다
   const targets=own.length?own:groups.flatMap(g=>g.filter(l=>l.half===h)).map(l=>[l]);
   if(!targets.length&&value!=='-'){groups.push([{time:HALF[h],port:'',half:h,status:STATUS[value]||(value==='결항'?kind:'check'),reason:value==='결항'?typed:''}]);continue;}
   for(const g of targets){
    const id=row.key+'|'+g[0].time,some=value==='검토'||value==='일부운항';
    const on=some?picks.get(id)??(value==='검토'):true;
    if(some&&own.length>1||value==='일부운항')choices.push({ship:row.ship,time:g[0].time,port:g[0].port,label:value==='검토'?'검토':'결항',checked:on,set:v=>picks.set(id,v)});
    for(const l of g){
     l.status=value==='-'?'gone':value==='결항'||value==='일부운항'&&on?(l.status==='stop'?'stop':kind):value==='검토'&&on?'review':value==='확인'?'check':'normal';
     if(l.status!=='control'&&l.status!=='stop')l.reason='';else if(!l.reason)l.reason=typed;
    }
   }
   if(value==='일부운항'&&!targets.some(g=>g[0].status==='control'||g[0].status==='stop'))notes.push(`${row.ship}: ${HALF[h]} 일부운항입니다. 결항하는 항차를 골라 주세요.`);
  }
  // API가 오후 전체를 검토로 보내기도 하므로(마지막 항차만 검토인 날도) 검토가 여럿이면 게시할 항차를 고르게 한다
  const reviewing=groups.filter(g=>!(g[0].half in edited)&&g.some(l=>l.status==='review'));
  if(reviewing.length>1)for(const g of reviewing){
   const id=row.key+'|'+g[0].time,on=picks.get(id)??true,shown=g.find(l=>l.status==='review');
   choices.push({ship:row.ship,time:shown.time,port:shown.port,label:'검토',checked:on,set:v=>picks.set(id,v)});
   if(!on)for(const l of g)if(l.status==='review')l.status='normal';
  }
  const voyages=groups.map(g=>g.filter(l=>l.status!=='gone')).filter(g=>g.length).map(g=>{
   // 한쪽 편만 다르면 그 편의 시각과 출항지를 적는다
   const show=['control','stop','review','check'].map(s=>g.find(l=>l.status===s)).find(Boolean)||g[0];
   return {id:row.key+'|'+g[0].time,time:show.time,port:show.port,status:show.status,reason:noteEdited&&show.reason?typed:show.reason,runs:g.some(l=>l.status==='normal'||l.status==='review')};
  });
  const live=voyages.some(v=>v.runs);
  if(live&&voyages.every(v=>v.status==='normal')&&/통제|결항/.test(row.note))notes.push(`${row.ship}: 운항으로 고쳤는데 비고에 '${row.note}'이(가) 남아 있습니다.`);
  return {region:row.region,ship:row.ship.replace(/호$/,''),route:row.route,memo:live&&/단축|변경|증선|증회/.test(row.note)?typed:'',voyages};
 });
 return {kind:'tomorrow',date:data.date,asOf:Date.parse(data.fetchedAt),vessels,notes,picks:choices};
}
