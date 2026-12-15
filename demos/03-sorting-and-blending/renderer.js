const background = [13,19,27];

function alphaAt(g,x,y,opacity) {
  const dx=x+.5-g.x, dy=y+.5-g.y;
  const q=(dx*g.u+dy*g.v)**2+(dx*g.w+dy*g.h)**2;
  return q>9 ? 0 : opacity*Math.exp(-q/2);
}

// Splat into an RGB + remaining transmittance buffer.
function render(list,size,opacity,cutoff) {
  const buf=new Float64Array(size*size*4);
  for(let i=3;i<buf.length;i+=4) buf[i]=1;
  let steps=0;
  for(const g of list) {
    const r=3*g.major;
    const xmax=Math.min(size,Math.ceil(g.x+r)), ymax=Math.min(size,Math.ceil(g.y+r));
    for(let y=Math.max(0,Math.floor(g.y-r));y<ymax;y++) {
      for(let x=Math.max(0,Math.floor(g.x-r));x<xmax;x++) {
        const i=4*(x+y*size), t=buf[i+3];
        if(t<cutoff) continue;
        const a=alphaAt(g,x,y,opacity);
        if(!a) continue;
        steps++;
        for(let k=0;k<3;k++) buf[i+k]+=t*a*g.color[k];
        buf[i+3]=t*(1-a);
      }
    }
  }
  const pixels=new Uint8ClampedArray(buf.length);
  for(let i=0;i<buf.length;i+=4) {
    for(let k=0;k<3;k++) pixels[i+k]=Math.round(buf[i+k]+buf[i+3]*background[k]);
    pixels[i+3]=255;
  }
  return {pixels,steps};
}

function inspect(list,x,y,opacity,cutoff) {
  const rows=[], rgb=[0,0,0];
  let t=1;
  function add(g,a) {
    const weight=t*a;
    const delta=g.color.map((c,k)=>{
      rgb[k]+=weight*c;
      return weight*c;
    });
    t*=1-a;
    rows.push({...g,a,weight,t,delta});
  }
  for(const g of list) {
    if(t<cutoff) break;
    const a=alphaAt(g,x,y,opacity);
    if(a) add(g,a);
  }
  add({id:'BG',color:background},1);
  return {rows,rgb:rgb.map(Math.round)};
}
