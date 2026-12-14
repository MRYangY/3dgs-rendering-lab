'use strict';
const {scene,sample,mul,add,dot,size,center,focal} = Gaussian;
const $ = id => document.getElementById(id);
const presets = {
  shape:[.92,.36,.48,12,-20,32],
  ball:[.65,.65,.65,0,0,0],
  flat:[1,.85,.09,20,45,15]
};
const defaults = {yaw:-42,pitch:18,distance:6.6,opacity:.92,
  rays:true,box:true,lines:true,grid:false};
let state, px, py, zh = false;
const groups = [
  ['Scale · σ','缩放 · σ', ...['x','y','z'].map(k=>['s'+k,k.toUpperCase(),null,.05,1.5,.01])],
  ['Rotation','旋转', ...['x','y','z'].map(k=>['r'+k,k.toUpperCase(),null,-180,180,1])],
  ['Camera & opacity','相机与不透明度',['yaw','Yaw','方位角',-180,180,1],
   ['pitch','Pitch','俯仰角',-85,85,1],['distance','Distance','距离',3,10,.1],
   ['opacity','Opacity','不透明度',0,1,.01]]
];
const fields = groups.flatMap(g=>g.slice(2));
function controls(){
  $('ranges').innerHTML = groups.map(([en,cn,...items]) =>
    `<div><h3>${zh?cn:en}</h3>`+items.map(([id,name,ch,min,max,step]) =>
    `<label class="range"><span>${zh&&ch?ch:name}</span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}"><output id="${id}Val"></output></label>`).join('')+'</div>').join('');
  $('checks').innerHTML = [['rays','Frustum','投影连线'],['box','Bounds','包围盒'],
    ['lines','Contours','等高线'],['grid','Pixel grid','像素网格']].map(([id,en,cn]) =>
    `<label><input type="checkbox" id="${id}">${zh?cn:en}</label>`).join('');
  for(const el of document.querySelectorAll('input')) el.oninput=()=>{
    state[el.id]=el.type==='checkbox'?el.checked:+el.value;
    draw();
  };
}
function preset(key){
  presets[key].forEach((v,i)=>state[fields[i][0]]=v);
  draw();
}
for(const key of Object.keys(presets)) $(key).onclick=()=>preset(key);
function reset(){
  state={...defaults};
  px=98; py=71;
  preset('shape');
}
$('reset').onclick=reset;
$('lang').onclick=()=>{
  zh=!zh;
  document.documentElement.lang=zh?'zh-CN':'en';
  for(const el of document.querySelectorAll('[data-zh]')){
    el.dataset.en ??= el.textContent;
    el.textContent=zh?el.dataset.zh:el.dataset.en;
  }
  $('lang').textContent=zh?'EN':'中文';
  controls(); draw();
};
function context(id,units){
  const canvas=$(id);
  const n=Math.round(canvas.clientWidth*devicePixelRatio);
  if(canvas.width!==n) canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d');
  ctx.setTransform(n/units,0,0,n/units,0,0);
  ctx.clearRect(0,0,units,units);
  return ctx;
}
function worldView({axes,back,right,down}){
  const ctx=context('world',460);
  const eye=mul(back,state.distance);
  // Fixed external observer. Frame the origin and orbiting camera together.
  const U=[.8,0,-.6], V=[.24,-Math.sqrt(.84),.32];
  const extent=dir=>3*Math.hypot(...axes.map(axis=>dot(dir,axis)));
  const span=dir=>Math.max(extent(dir),Math.abs(dot(dir,eye)))+extent(dir);
  const scale=390/Math.max(span(U),span(V),4);
  const shift=dir=>Math.sign(dot(dir,eye))*Math.max(0,Math.abs(dot(dir,eye))-extent(dir))/2;
  const origin=add(mul(U,shift(U)),mul(V,shift(V)));
  const project=p=>[230+scale*(dot(U,p)-dot(U,origin)),230+scale*(dot(V,p)-dot(V,origin))];
  function path(points,color,width=1,fill){
    ctx.beginPath();
    points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...project(p)));
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  for(let i=-12;i<=12;i++){
    path([[i,-1.6,-12],[i,-1.6,12]],'#8abcc51c');
    path([[-12,-1.6,i],[12,-1.6,i]],'#8abcc51c');
  }
  const zero=[0,0,0], mint='#76ddce';
  if(state.rays){
    const plane=mul(back,state.distance*.68);
    const r=state.distance*.32*center/focal;
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
      add(plane,add(mul(right,r*x),mul(down,r*y))));
    path([...corners,corners[0]],mint,1.4,'#65e9d21c');
    for(const p of corners) path([eye,p],'#76ddceac');
    ctx.setLineDash([5,4]);
    path([eye,zero],mint);
    ctx.setLineDash([]);
  }
  // Parametric surface, sorted back to front along the observer direction.
  const surface=(a,b)=>add(mul(axes[2],Math.sin(b)),
    add(mul(axes[0],Math.cos(a)*Math.cos(b)),mul(axes[1],Math.sin(a)*Math.cos(b))));
  // Show the same 3σ extent as the outer screen contour.
  const circle=fn=>Array.from({length:65},(_,k)=>mul(fn(k*Math.PI/32),3));
  for(let i=0;i<10;i++){
    path(circle(b=>surface(i*Math.PI/10,b)),'#ffc28666',.85);
  }
  for(let j=-4;j<=4;j++){
    path(circle(a=>surface(a,j*Math.PI/10)),'#ffc28666',.85);
  }
  const faces=[], step=Math.PI/16;
  for(let j=-8;j<8;j++) for(let i=0;i<32;i++){
    const a=i*step,b=j*step;
    const p=surface(a+step/2,b+step/2);
    faces.push({depth:dot(p,[.55,.4,.733]),light:dot(p,[-.15,.9,.42]),
      points:[surface(a,b),surface(a+step,b),surface(a+step,b+step),surface(a,b+step),surface(a,b)]});
  }
  for(const f of faces){
    const light=Math.min(78,Math.max(25,50+36*f.light));
    path(f.points,'#ffdfaf85',.65,`hsla(29,92%,${light}%,.76)`);
  }
  ctx.font='bold 13px Consolas,monospace';
  for(const [i,color] of ['#ff9480',mint,'#84baff'].entries()){
    const axis=zero.slice();axis[i]=1.65;
    path([zero,axis],color,1.6);
    const [x,y]=project(axis);
    ctx.fillStyle=color;ctx.fillText('XYZ'[i],x+4,y-3);
  }
  const [x,y]=project(eye);
  ctx.fillStyle=mint;ctx.beginPath();ctx.arc(x,y,5,0,2*Math.PI);ctx.fill();
  ctx.fillText(zh?'相机':'CAM',x-12,y-12);
}
const buffer=document.createElement('canvas');
buffer.width=buffer.height=size;
const raster=buffer.getContext('2d');
const map=raster.createImageData(size,size);
const palette=[[15,21,27],[22,59,78],[39,128,146],[93,203,181],[255,186,109],[255,247,195]];
function screenView(g){
  const ctx=context('screenView',size);
  let k=0;
  for(let y=-center;y<=center;y++) for(let x=-center;x<=center;x++){
    const t=5*sample(g,x,y,state.opacity).alpha;
    const i=Math.min(4,Math.floor(t));
    for(let c=0;c<3;c++) map.data[k++]=palette[i][c]+(t-i)*(palette[i+1][c]-palette[i][c]);
    map.data[k++]=255;
  }
  raster.putImageData(map,0,0);
  ctx.imageSmoothingEnabled=false;ctx.drawImage(buffer,0,0);
  if(state.grid){
    ctx.beginPath();
    for(let i=1;i<size;i++){
      ctx.moveTo(0,i);ctx.lineTo(size,i);ctx.moveTo(i,0);ctx.lineTo(i,size);
    }
    ctx.strokeStyle='#a0cce34d';ctx.lineWidth=.15;ctx.stroke();
  }
  ctx.translate(size/2,size/2);
  ctx.lineWidth=.36;
  if(state.lines) for(let i=1;i<=3;i++){
    ctx.beginPath();ctx.ellipse(0,0,i*g.major,i*g.minor,g.angle,0,2*Math.PI);
    ctx.strokeStyle='#dcfff2ad';ctx.stroke();
  }
  if(state.box){
    const w=3*Math.sqrt(g.xx), h=3*Math.sqrt(g.yy);
    ctx.setLineDash([2,1.6]);ctx.strokeStyle='#ffc286';
    ctx.strokeRect(-w,-h,2*w,2*h);ctx.setLineDash([]);
  }
  const dx=px-center,dy=py-center;
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(dx,dy);
  ctx.strokeStyle='#ffffffa0';ctx.stroke();
  ctx.translate(dx,dy);
  ctx.beginPath();ctx.arc(0,0,3.1,0,2*Math.PI);
  ctx.rect(-.5,-.5,1,1);
  ctx.lineWidth=1;ctx.strokeStyle='#111315';ctx.stroke();
  ctx.lineWidth=.45;ctx.strokeStyle='white';ctx.stroke();
  ctx.resetTransform();
  const unit=ctx.canvas.width/460;
  ctx.scale(unit,unit);
  if(py>143 && px<64) ctx.translate(0,-411);
  const ramp=ctx.createLinearGradient(46,0,142,0);
  palette.forEach((rgb,i)=>ramp.addColorStop(i/5,'rgb('+rgb.join(',')+')'));
  ctx.fillStyle='#101519e0';ctx.fillRect(10,421,156,29);
  ctx.fillStyle=ramp;ctx.fillRect(46,432,96,7);
  ctx.fillStyle='#e4ebec';ctx.font='13px monospace';
  ctx.fillText('α 0',16,440);ctx.fillText('1',148,440);
  const {q,weight,alpha}=sample(g,dx,dy,state.opacity);
  const fmt=n=>n.toFixed(2).padStart(8);
  $('matrix').textContent=fmt(g.xx)+fmt(g.xy)+'\n'+fmt(g.xy)+fmt(g.yy);
  $('pixel').textContent=`(${px}, ${py})`;
  $('offset').textContent=`d = (${dx}, ${dy})`;
  $('quad').textContent='dᵀ Σ₂ᴅ⁻¹ d = '+q.toFixed(4);
  $('product').textContent=`${state.opacity.toFixed(2)} × exp(−${(q/2).toFixed(4)})`;
  const decimal=n=>n>0&&n<.0001?n.toExponential(2):n.toFixed(4);
  $('result').textContent=`w = ${decimal(weight)}  ·  α = ${decimal(alpha)}`;
}
function draw(){
  for(const [id,,,,,step] of fields){
    $(id).value=state[id];
    $(id+'Val').textContent=step===1?state[id]+'°':state[id].toFixed(2);
  }
  for(const el of $('checks').querySelectorAll('input')) el.checked=state[el.id];
  for(const [key,values] of Object.entries(presets))
    $(key).setAttribute('aria-pressed',values.every((v,i)=>state[fields[i][0]]===v));
  const g=scene(state);
  worldView(g);screenView(g);
}
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
function orbit(x,y){
  state.yaw=((state.yaw+x+180)%360+360)%360-180;
  state.pitch=clamp(state.pitch+y,-85,85);
  draw();
}
function pick(x,y){
  px=clamp(x,0,size-1);py=clamp(y,0,size-1);
  screenView(scene(state));
}
for(const canvas of document.querySelectorAll('canvas')){
  const world=canvas.id==='world';
  let start;
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    start=[e.clientX,e.clientY];
    if(!world) canvas.onpointermove(e);
  };
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId)) return;
    if(world){
      const dx=Math.round((e.clientX-start[0])/2),dy=Math.round((e.clientY-start[1])/2);
      start[0]+=2*dx;start[1]+=2*dy;
      orbit(dx,-dy);
    }else{
      const rect=canvas.getBoundingClientRect();
      pick(Math.floor((e.clientX-rect.left)*size/rect.width),Math.floor((e.clientY-rect.top)*size/rect.height));
    }
  };
  canvas.onkeydown=e=>{
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!dir)return;
    e.preventDefault();
    const [x,y]=dir;
    if(world) orbit(x*4,-y*4); else pick(px+x,py+y);
  };
}
$('world').addEventListener('wheel',e=>{
  e.preventDefault();
  state.distance=clamp(Math.round(state.distance*10)+Math.sign(e.deltaY)*2,30,100)/10;
  draw();
},{passive:false});
controls();reset();
window.addEventListener('resize',draw);
