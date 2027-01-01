// Code domains are deliberately separate. Never pass port codes to these maps.
export const CUTOVER='2027-01-01';
export const ROUTES=Object.freeze({F11:'R01',F44:'R02',F30:'R03',F51:'R04',F14:'R05',F50:'R06'});
export const SHIPS=Object.freeze([
 {old:'F53',next:'R01',number:'MPR176208',names:['새섬두레호','새섬두레']},
 {old:'F166',next:'R02',number:'MPR266206',names:['새섬관매','새섬관매호']},
 {old:'F122',next:'R03',number:'MPR186202',names:['가사페리호','가사페리']},
 {old:'F101',next:'R04',number:'MPR156213',names:['한림페리11호','한림페리11']},
 {old:'F152',next:'R05',number:'MPR035439',names:['해진고속카페리']},
 {old:'F64',next:'R06',number:'MPR085311',names:['섬사랑9호','섬사랑9']},
 // The route R06 is confirmed; Santa Monica's new vessel code is not.
 {old:'F143',next:null,number:'MPR226204',names:['산타모니카']},
]);
const text=v=>String(v??'').trim();
export const seoulDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
export const afterCutover=date=>text(date).replaceAll('-','')>='20270101';
export const nameKey=v=>text(v).replace(/\s/g,'').replace(/호$/,'');
export const routeAliases=code=>{const c=text(code),old=Object.keys(ROUTES).find(k=>k===c||ROUTES[k]===c);return old?[old,ROUTES[old]]:[c];};
export const isJindoRoute=code=>routeAliases(code).length===2;
export const routeCodeAt=(code,date)=>{const a=routeAliases(code);return a.length===2?a[afterCutover(date)?1:0]:text(code);};
export function shipRecord(row){
 if(typeof row==='string')return SHIPS.find(s=>s.old===row||s.next===row);
 const number=text(row?.vsl_no||row?.vesselNumber);
 if(number)return SHIPS.find(s=>s.number===number); // An explicit conflicting number must not match by name/code.
 const code=text(row?.psnshp_cd||row?.shipCode||row?.ygcd);
 if(code){const known=SHIPS.find(s=>s.old===code||s.next===code);if(known)return known;}
 const name=nameKey(row?.psnshp_nm||row?.ship||row?.ygnm||row?.name);
 return name?SHIPS.find(s=>s.names.some(n=>nameKey(n)===name)):undefined;
}
export function shipCodeAt(code,date){const s=shipRecord(text(code));return s?.next?(afterCutover(date)?s.next:s.old):text(code);}
export function shipAliases(code){const s=shipRecord(text(code));return s?[s.old,s.next].filter(Boolean):[text(code)];}
export function shipIdentity(row){
 const s=shipRecord(row);if(s)return 'vsl:'+s.number;
 const number=text(row?.vsl_no||row?.vesselNumber);if(number)return 'vsl:'+number;
 return 'code:'+text(row?.psnshp_cd||row?.shipCode||row?.ygcd||row);
}
export function sameShip(a,b){
 const an=text(a?.vsl_no||a?.vesselNumber),bn=text(b?.vsl_no||b?.vesselNumber);
 if(an&&bn)return an===bn;
 const ar=shipRecord(a),br=shipRecord(b);
 if(an&&br&&an!==br.number||bn&&ar&&bn!==ar.number)return false;
 const ac=text(a?.psnshp_cd||a?.shipCode||a?.ygcd),bc=text(b?.psnshp_cd||b?.shipCode||b?.ygcd);
 if(ac&&bc&&(ac===bc||shipRecord(a)&&shipRecord(a)===shipRecord(b)))return true;
 if(ar&&ar===br)return true;
 const aName=nameKey(a?.psnshp_nm||a?.ship||a?.ygnm||a?.name),bName=nameKey(b?.psnshp_nm||b?.ship||b?.ygnm||b?.name);
 return !!aName&&aName===bName&&(!ac||!bc);
}
export function centerForRoute(code,date){
 if(afterCutover(date)&&(text(code).startsWith('R')||isJindoRoute(code)))return '진도';
 return text(code).startsWith('F')||isJindoRoute(code)?'목포':'';
}
export function screenScope(screen){
 const name=text(screen?.name||screen?.center_name);
 return name.includes('진도')?'jindo':name.includes('목포')?'mokpo':'';
}
export function routesForDate(routes,date,scope=''){
 const result=new Map();
 for(const r of routes){
  if(afterCutover(date)&&scope==='mokpo'&&(isJindoRoute(r.licenseCode)||text(r.licenseCode).startsWith('R')))continue;
  const next={...r,licenseCode:routeCodeAt(r.licenseCode,date)};
  result.set(JSON.stringify([next.licenseCode,next.navigationCode]),next);
 }
 return [...result.values()];
}
export const screenForDate=(screen,date)=>({...screen,routes:routesForDate(screen.routes||[],date,screenScope(screen))});
export function inScope(row,scope,date){
 const code=text(row.mhcd||row.lcns_seawy_cd||row.licenseCode),region=text(row.jbnm),branch=text(row.jbcd);
 const vessel=shipRecord(row),jindo=isJindoRoute(code)||!!vessel;
 const shipCode=text(row.ygcd||row.psnshp_cd||row.shipCode);
 if(isJindoRoute(code)&&code!==routeCodeAt(code,date))return false;
 if(vessel?.next&&shipCode&&shipCode!==shipCodeAt(vessel.old,date))return false;
 if(scope==='jindo')return jindo||afterCutover(date)&&(code.startsWith('R')||branch==='R'||region==='진도');
 if(scope==='mokpo')return !(afterCutover(date)&&(jindo||code.startsWith('R')||branch==='R'||region==='진도'))&&(region==='목포'||code.startsWith('F')||!code);
 return true;
}
export function specificationFor(row,specs){
 const code=text(row?.psnshp_cd||row?.shipCode||row?.ygcd),record=shipRecord(row),keys=[...new Set([...shipAliases(code),record?.old,record?.next].filter(k=>k&&k!==code))].concat(code),result={};
 for(const key of keys)for(const [field,value] of Object.entries(specs[key]||{}))if(value!==null&&value!==undefined&&value!=='')result[field]=value;
 return result;
}
export function customCellKey(row,cells={}){
 const current=JSON.stringify([String(row.licenseCode),String(row.shipCode)]);
 if(Object.hasOwn(cells,current))return current;
 if(!afterCutover(row.date||seoulDate()))return current;
 const legacy=JSON.stringify([routeAliases(row.licenseCode)[0],shipRecord(row)?.old||shipAliases(row.shipCode)[0]]);
 return Object.hasOwn(cells,legacy)?legacy:current;
}
