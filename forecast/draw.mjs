const FONT='"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
const COLORS={'운항':'#c1ffc1','결항':'#ffdfd0','검토':'#ffffb3','-':'#dbe9ff','일부운항':'#c3c0e4','확인':'#e3e7ea'};
const W=1086,H=1536,X=[78,140,357,616,709,802,1009],HEAD=26,BOTTOM=1480;
export function dateLabel(date){
 const d=new Date(date+'T00:00:00Z');
 return `${d.getUTCFullYear()}년 ${d.getUTCMonth()+1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]})`;
}
const font=(size,bold)=>`${bold?700:400} ${size}px ${FONT}`;
export function layout(ctx,rows,showDate){
 const top=showDate?462:430;
 const wrap=(value,width,size)=>{
  ctx.font=font(size);const out=[];
  for(const part of String(value).split('\n')){let line='';for(const word of part.match(/[^ /]*[ /]?/g)){if(line&&ctx.measureText((line+word).trimEnd()).width>width){out.push(line.trimEnd());line='';}for(const c of word){if(line&&ctx.measureText(line+c).width>width&&c!==' '){out.push(line);line='';}line+=c;}}out.push(line.trimEnd());}
  return out;
 };
 const notes=rows.map(r=>r.note?wrap(r.note,X[6]-X[5]-10,16):[]);
 const need=notes.map(n=>Math.max(24,n.length*19+4));
 const spare=BOTTOM-top-HEAD-need.reduce((a,b)=>a+b,0);
 const extra=Math.max(0,Math.min(24,spare/rows.length)),heights=need.map(h=>h+extra);
 const end=top+HEAD+heights.reduce((a,b)=>a+b,0);
 return {X,HEAD,top,notes,heights,end};
}
export function drawBackground(canvas,image,height=H){
 const ctx=canvas.getContext('2d');canvas.width=W;canvas.height=height;
 ctx.drawImage(image,0,0,W,520,0,0,W,520);
 ctx.drawImage(image,30,520,1,960,0,520,W,height-520);
 ctx.font=font(14);ctx.fillStyle='#1f7fa8';ctx.textAlign='right';ctx.textBaseline='middle';
 ctx.fillText('주소 : (30100) 세종특별자치시 아름서길 27(아름동)  Tel : 044-330-2679  Fax : 044-330-2387',W-6,height-32);
 ctx.fillText('Copyright ⓒ 2021 Komsa. All rights Reserved.',W-6,height-13);
}
export function drawPoster(canvas,image,{rows,date,showDate}){
 const ctx=canvas.getContext('2d'),{X,HEAD,top,notes,heights,end}=layout(ctx,rows,showDate);
 drawBackground(canvas,image,Math.round(Math.max(H,end+60)));
 const label=(s,x,y,size,o={})=>{ctx.font=font(size,o.bold);ctx.fillStyle=o.color||'#111';ctx.textAlign=o.align||'center';ctx.textBaseline='middle';ctx.fillText(s,x,y,o.max);};
 const cell=(a,b,y,h,fill,lines,size)=>{
  ctx.fillStyle=fill;ctx.fillRect(X[a],y,X[b]-X[a],h);ctx.strokeStyle='#222';ctx.lineWidth=1.2;ctx.strokeRect(X[a],y,X[b]-X[a],h);
  lines.forEach((s,i)=>label(s,(X[a]+X[b])/2,y+h/2+1+(i-(lines.length-1)/2)*19,size,{max:X[b]-X[a]-6}));
 };
 if(showDate)label(dateLabel(date),W/2,435,25,{bold:true,color:'#074a89'});
 ['지역','항로명','여객선명','오전','오후','비      고'].forEach((s,i)=>{cell(i,i+1,top,HEAD,'#04468c',[]);label(s,(X[i]+X[i+1])/2,top+HEAD/2+1,18,{color:'#fff'});});
 let y=top+HEAD;
 rows.forEach((r,i)=>{
  const h=heights[i];
  if(rows[i-1]?.region!==r.region){let span=h;for(let j=i+1;rows[j]?.region===r.region;j++)span+=heights[j];cell(0,1,y,span,'#fff',[r.region],19);}
  if(rows[i-1]?.routeCode!==r.routeCode){let span=h;for(let j=i+1;rows[j]?.routeCode===r.routeCode;j++)span+=heights[j];cell(1,2,y,span,'#fff',[r.route],18);}
  cell(2,3,y,h,'#fff',[r.ship],18);cell(3,4,y,h,COLORS[r.am],[r.am],18);cell(4,5,y,h,COLORS[r.pm],[r.pm],18);cell(5,6,y,h,'#fff',notes[i],16);
  y+=h;
 });
 return {X,HEAD,top,heights};
}
