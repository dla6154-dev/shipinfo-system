import {layout,dateLabel} from './draw.mjs';
const HU=59528/1086; // 그림 1px에 해당하는 한글 단위(1/7200인치)
const enc=new TextEncoder();
const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const TABLE=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n;});
function crc32(b){let c=~0;for(const x of b)c=TABLE[(c^x)&255]^(c>>>8);return ~c>>>0;}
function zip(files){
 const parts=[],central=[];let offset=0;
 for(const [name,body] of files){
  const n=enc.encode(name),data=typeof body==='string'?enc.encode(body):body,h=new DataView(new ArrayBuffer(30));
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(12,0x21,true);h.setUint32(14,crc32(data),true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,n.length,true);
  const c=new Uint8Array(46),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);c.set(new Uint8Array(h.buffer,4,26),6);v.setUint32(42,offset,true);
  parts.push(new Uint8Array(h.buffer),n,data);central.push(c,n);offset+=30+n.length+data.length;
 }
 const size=central.reduce((a,b)=>a+b.length,0),e=new DataView(new ArrayBuffer(22));
 e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,offset,true);
 return new Blob([...parts,...central,e.buffer],{type:'application/hwp+zip'});
}
// 표가 한 쪽을 넘으면 글자가 잘리지 않는 높이까지 행을 줄인다.
export function fitPage(heights,notes,room=1005){
 const total=heights.reduce((a,b)=>a+b,0);if(total<=room)return heights;
 const least=notes.map(n=>Math.max(18.6,n.length*16.2+1)),floor=least.reduce((a,b)=>a+b,0);
 const keep=Math.max(0,(room-floor)/(total-floor));
 return heights.map((h,i)=>least[i]+(h-least[i])*keep);
}
export function buildHwpx(template,background,ctx,{rows,date,showDate}){
 const {ids}=template,{X,HEAD,notes,heights:natural}=layout(ctx,rows,showDate),heights=fitPage(natural,notes);
 const x=X.map(v=>Math.round(v*HU)),size=v=>Math.round(v*HU);
 const p=(text,char,inner='')=>`<hp:p id="0" paraPrIDRef="${ids.para}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${inner}<hp:run charPrIDRef="${ids['char:'+char]}">${text?`<hp:t>${esc(text)}</hp:t>`:''}</hp:run></hp:p>`;
 const cell=(col,row,span,h,fill,text,char='body')=>`<hp:tc name="" header="${row?0:1}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${ids['fill:'+fill]}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${String(text).split('\n').map(s=>p(s,char)).join('')}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="1" rowSpan="${span}"/><hp:cellSz width="${x[col+1]-x[col]}" height="${size(h)}"/><hp:cellMargin left="140" right="140" top="0" bottom="0"/></hp:tc>`;
 const tr=[['지역','항로명','여객선명','오전','오후','비      고'].map((s,i)=>cell(i,0,1,HEAD,'head',s,'head')).join('')];
 const sum=(from,count)=>heights.slice(from,from+count).reduce((a,b)=>a+b,0);
 rows.forEach((r,i)=>{
  let s='';
  if(rows[i-1]?.region!==r.region){let n=1;while(rows[i+n]?.region===r.region)n++;s+=cell(0,i+1,n,sum(i,n),'white',r.region);}
  if(rows[i-1]?.routeCode!==r.routeCode){let n=1;while(rows[i+n]?.routeCode===r.routeCode)n++;s+=cell(1,i+1,n,sum(i,n),'white',r.route);}
  tr.push(s+cell(2,i+1,1,heights[i],'white',r.ship)+cell(3,i+1,1,heights[i],r.am,r.am)+cell(4,i+1,1,heights[i],r.pm,r.pm)+cell(5,i+1,1,heights[i],'white',r.note,'note'));
 });
 const total=size(HEAD)+heights.reduce((a,h)=>a+size(h),0);
 const table=`<hp:run charPrIDRef="${ids['char:tiny']}"><hp:tbl id="1277504325" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length+1}" colCnt="6" cellSpacing="0" borderFillIDRef="3" noAdjust="0"><hp:sz width="${x[6]-x[0]}" widthRelTo="ABSOLUTE" height="${total}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PAPER" vertAlign="TOP" horzAlign="LEFT" vertOffset="600" horzOffset="${x[0]}"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="140" right="140" top="0" bottom="0"/>${tr.map(s=>`<hp:tr>${s}</hp:tr>`).join('')}</hp:tbl><hp:t/></hp:run>`;
 const section=template.secStart+p(showDate?dateLabel(date):'',showDate?'date':'tiny',`<hp:run charPrIDRef="0">${template.secPr}</hp:run>`)+p('','tiny',table)+'</hs:sec>';
 return zip([['mimetype','application/hwp+zip'],...Object.entries(template.files),['Contents/section0.xml',section],['BinData/image1.png',background]]);
}
