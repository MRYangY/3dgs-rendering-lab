const $=s=>document.querySelector(s);
const canvas=$('.view canvas'), size=canvas.width;
let zh=false, x=200, y=200, list, drag, samples, selectedRows;
const settings=[
  ['count','Layers','层数',2,32,1,8],
  ['opacity','Peak opacity','峰值不透明度',0,1,.01,.78],
  ['yaw','Yaw °','水平角 °',-180,180,1,0],
  ['pitch','Pitch °','俯仰角 °',-85,85,1,0],
  ['cutoff','Stop below T','终止阈值',0,.2,.0001,0]
];
for(const [id,en,cn,min,max,step,value] of settings) {
  $('#ranges').insertAdjacentHTML('beforeend',`<div><label for="${id}"><span data-zh="${cn}">${en}</span><output></output></label>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></div>`);
}
const val=id=>Number($('#'+id).value);
const chip=c=>`<em style="background:rgb(${c})"></em>`;
function updatePixel() {
  const {rows,rgb}=inspect(list,x,y,val('opacity'),val('cutoff'));
  selectedRows=rows;
  refreshWorld();
  const full=inspect(list,x,y,val('opacity'),0);
  const error=Math.max(...rgb.map((v,i)=>Math.abs(v-full.rgb[i])));
  $('#marker').style.left=(x+.5)/size*100+'%';
  $('#marker').style.top=(y+.5)/size*100+'%';
  $('#coord').textContent=`(${x}, ${y})`;
  $('#result').innerHTML=chip(rgb)+'RGB ('+rgb.join(', ')+')';
  $('#reference').textContent=(zh?'合成次数 ':'Steps ')+(rows.length-1)+' / '+(full.rows.length-1)+
    (zh?' · 完整 RGB ':' · Full RGB ')+full.rgb.join(', ')+' · max |Δ| '+error;
  $('#bar').innerHTML=rows.map(r=>`<span title="${r.id} · ${r.weight.toFixed(5)}" style="width:${100*r.weight}%;background:rgb(${r.color})"></span>`).join('');
  $('tbody').innerHTML=rows.map(r=>`<tr><td title="RGB ${r.color}">${chip(r.color)}${r.id}</td>
    <td>${r.z?.toFixed(2)??'–'}</td><td>${r.a.toFixed(3)}</td><td>${r.weight.toFixed(4)}</td>
    <td>${r.t.toFixed(4)}</td><td>${r.delta.map(v=>v.toFixed(1)).join(' ')}</td></tr>`).join('');
}
function draw() {
  $('#count').parentElement.hidden=val('scene')!==8;
  for(const [id] of settings) {
    const input=$('#'+id);
    input.parentElement.querySelector('output').value=input.value;
  }
  samples=val('scene')===0?model:layers(val('scene')===2?2:val('count'));
  list=project(samples,size,val('yaw'),val('pitch'),$('#order').value);
  const {pixels,steps}=render(list,size,val('opacity'),val('cutoff'));
  canvas.getContext('2d').putImageData(new ImageData(pixels,size),0,0);
  $('#stats').textContent=list.length+' G · '+steps.toLocaleString()+(zh?' 次合成':' blends');
  updatePixel();
}
$('aside').oninput=draw;
$('#reset').onclick=()=>{
  worldView.reset();
  for(const input of document.querySelectorAll('input')) input.value=input.defaultValue;
  $('#scene').value='8';
  $('#order').value='depth';
  x=y=200;
  draw();
};
$('#lang').onclick=()=>{
  zh=!zh;
  document.documentElement.lang=zh?'zh-CN':'en';
  $('#lang').textContent=zh?'EN':'中文';
  for(const el of document.querySelectorAll('[data-zh]')) {
    el.dataset.en??=el.textContent;
    el.textContent=zh?el.dataset.zh:el.dataset.en;
  }
  draw();
};
canvas.onpointerdown=e=>{
  if(!e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,yaw:val('yaw'),pitch:val('pitch')};
};
canvas.onpointermove=e=>{
  if(!drag||!e.isPrimary) return;
  const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
  if(!drag.moved && Math.hypot(dx,dy)<4) return;
  drag.moved=true;
  $('#yaw').value=((drag.yaw+dx*.6+540)%360)-180;
  $('#pitch').value=drag.pitch+dy*.5;
  draw();
};
canvas.onpointerup=e=>{
  if(!drag||!e.isPrimary) return;
  if(!drag.moved) {
    const rect=canvas.getBoundingClientRect();
    x=clamp(Math.floor((e.clientX-rect.left)*size/rect.width),0,size-1);
    y=clamp(Math.floor((e.clientY-rect.top)*size/rect.height),0,size-1);
    updatePixel();
  }
  drag=null;
};
canvas.onpointercancel=()=>drag=null;
function refreshWorld(highlight) {
  worldView.paint(samples,renderCamera(size,val('yaw'),val('pitch')),x,y,selectedRows,highlight,zh);
}
const worldView=makeWorldView($('#world'),()=>refreshWorld());
$('#in').onclick=()=>worldView.magnify(1.4);
$('#out').onclick=()=>worldView.magnify(1/1.4);
$('#home').onclick=()=>{worldView.reset(); refreshWorld();};
$('tbody').onpointerover=e=>refreshWorld(selectedRows[e.target.closest('tr')?.sectionRowIndex]?.id);
$('tbody').onpointerleave=()=>refreshWorld();
draw();
