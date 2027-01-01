import {SCOPES,buildRows,readPayload,seoulDate} from './forecast.mjs';
import {drawPoster,drawBackground} from './draw.mjs';
import {buildHwpx} from './hwpx.mjs';
import {forecastBandModel} from './band-model.mjs';
import {createBandPanel} from '../band-panel.mjs';
const BASE='https://fnpsaypaxpxyyqmrqwai.supabase.co',KEY='sb_publishable_o-xN5hfZL6zWqrSGfilJDw_YJNhNEOx',PATH='/B554035/tmr-forecastnew/get_tmr_forecastnew';
const $=id=>document.getElementById(id);
let data=null,rows=[],image=null;
$('date').value=$('date').max=seoulDate(1);

async function cached(date,columns){
 const q=new URLSearchParams({path:'eq.'+PATH,'params->>ilja':'eq.'+date.replaceAll('-',''),'params->>pageNo':'eq.1','params->>numOfRows':'eq.20000',select:columns,order:'fetchedAt.desc',limit:'1'});
 const res=await fetch(`${BASE}/rest/v1/external_api_cache?${q}`,{headers:{apikey:KEY},cache:'no-store'});
 if(!res.ok)throw Error('저장된 예보를 읽지 못했습니다. 잠시 후 다시 시도해 주세요.');
 return (await res.json())[0];
}
async function load(date){
 if(date===seoulDate(1)){
  const q=new URLSearchParams({dataType:'JSON',ilja:date.replaceAll('-',''),numOfRows:'20000',pageNo:'1'});
  await fetch(`${BASE}/functions/v1/ferry-api${PATH}?${q}`).then(r=>r.arrayBuffer()).catch(()=>{});
 }
 const row=await cached(date,'payload,fetchedAt');
 if(!row)throw Error(date===seoulDate(1)?'내일 운항예보가 아직 없습니다. 보통 오전 11시 이후에 올라옵니다.':'이 날짜의 저장된 예보가 없습니다.');
 return {date,items:readPayload(row.payload,date),fetchedAt:row.fetchedAt};
}
const stamp=v=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v));
const lock=v=>{$('save').disabled=$('save-hwp').disabled=v;};
const model=()=>({rows,date:data.date,showDate:$('show-date').checked});
// 화면에는 사용자가 고르는 말을, 그림에는 공단 양식의 '운항'을 쓴다.
const STATES=[['운항','정상(운항)'],['일부운항','일부운항'],['검토','검토'],['결항','결항'],['-','-']];
const edits=new Map();
// 밴드 문구: 그림과 같은 rows로 만든다
const picks=new Map();
const band=createBandPanel({kind:'tomorrow',getModel:()=>data&&rows.length?forecastBandModel(rows,data,picks):null,supabaseUrl:BASE,supabaseKey:KEY});
$('band').append(band.root);
function edit(row,field,value){
 row[field]=value;edits.set(row.key,{...edits.get(row.key),[field]:value});
 draw();showStatus();band.refresh();
}
function stateSelect(row,field){
 const el=document.createElement('select');
 for(const [value,label] of row[field]==='확인'?[['확인','확인 필요'],...STATES]:STATES)el.add(new Option(label,value));
 el.value=row[field];
 el.setAttribute('aria-label',`${row.ship} ${field==='am'?'오전':'오후'} 상태`);
 el.addEventListener('change',()=>edit(row,field,el.value));return el;
}
function noteInput(row){
 const el=document.createElement('textarea');
 el.value=row.note;if(row.noReason)el.placeholder='API에 결항 사유 없음';el.setAttribute('aria-label',row.ship+' 비고');
 el.addEventListener('input',()=>edit(row,'note',el.value.trim()));return el;
}
function draw(){
 const {X,top,HEAD,heights}=drawPoster($('poster'),image,model()),{width,height}=$('poster');
 let y=top+HEAD;
 [...$('cells').children].forEach((el,i)=>{
  const r=Math.floor(i/3),c=3+i%3;
  el.style.left=X[c]/width*100+'%';el.style.width=(X[c+1]-X[c])/width*100+'%';el.style.top=y/height*100+'%';el.style.height=heights[r]/height*100+'%';
  if(c===5)y+=heights[r];
 });
}
function editor(){
 $('cells').replaceChildren(...rows.flatMap(r=>[stateSelect(r,'am'),stateSelect(r,'pm'),noteInput(r)]));
}
function showStatus(){
 const missing=rows.filter(r=>r.noReason&&!r.note).length,check=rows.filter(r=>r.am==='확인'||r.pm==='확인').length;
 $('status').textContent=`${data.date} 예보 · ${stamp(data.fetchedAt)} 수집 · ${rows.length}척`+(missing?` · 결항 사유가 API에 없는 선박 ${missing}척`:'')+(check?` · 상태 확인 필요 ${check}척`:'')+(edits.size?` · 직접 수정한 선박 ${edits.size}척`:'');
}
function build(){
 rows=buildRows(data.items,$('scope').value);
 for(const r of rows)Object.assign(r,edits.get(r.key));
 const ok=rows.length>0;$('result').hidden=!ok;lock(!ok);
 if(!ok){$('status').textContent='이 지역의 예보가 없습니다.';return;}
 editor();draw();showStatus();band.refresh();
}
addEventListener('beforeunload',e=>{if(edits.size)e.preventDefault();});
$('load').addEventListener('click',async()=>{
 if(edits.size&&!confirm('직접 수정한 내용이 사라집니다. 다시 불러올까요?'))return;
 $('load').disabled=true;lock(true);$('status').className='';$('status').textContent='운항예보를 불러오는 중입니다…';
 try{
  if(!image){const img=new Image();img.src='background.webp';await img.decode();image=img;}
  data=await load($('date').value);edits.clear();picks.clear();build();
 }catch(e){data=null;$('result').hidden=true;$('status').className='error';$('status').textContent=e.message;}
 finally{$('load').disabled=false;}
});
$('date').addEventListener('change',()=>{data=null;$('result').hidden=true;lock(true);$('status').textContent='불러오기를 눌러 주세요.';});
$('scope').addEventListener('change',()=>data&&build());
$('show-date').addEventListener('change',()=>data&&draw());
function download(blob,ext){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`내일의운항예보_${SCOPES[$('scope').value].label}_${data.date}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
const png=canvas=>new Promise(done=>canvas.toBlob(done,'image/png'));
$('save').addEventListener('click',async()=>download(await png($('poster')),'png'));
$('save-hwp').addEventListener('click',async()=>{
 try{
  const res=await fetch('hwpx-template.json');if(!res.ok)throw Error();
  const template=await res.json(),page=document.createElement('canvas');drawBackground(page,image);
  const background=new Uint8Array(await(await png(page)).arrayBuffer());
  download(buildHwpx(template,background,page.getContext('2d'),model()),'hwpx');
 }catch(e){console.error(e);$('status').className='error';$('status').textContent='한글 파일을 만들지 못했습니다. 새로고침 후 다시 시도해 주세요.';}
});
