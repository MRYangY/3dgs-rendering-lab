const model = createScene().samples;
const palette = [[255,88,69],[59,151,255],[51,238,176],[255,190,66],[177,117,255]];
function layers(count) {
  return Array.from({length:count}, (_,i)=>{
    const a = .65 + i*2.4, c = Math.cos(a), s = Math.sin(a);
    return {
      position:[-.42*c,.42*s,.68-1.36*i/(count-1)],
      tangentU:[c,s,0], tangentV:[-s,c,0], normal:[0,0,1],
      sigma:[.78,.42,.31], color:palette[i%palette.length]
    };
  });
}

function renderCamera(size,yaw,pitch) {
  return createCamera(yaw*Math.PI/180,pitch*Math.PI/180,5,size,size);
}
function project(samples, size, yaw, pitch, order) {
  const camera = renderCamera(size,yaw,pitch);
  const list = samples.map((sample,i)=>{
    const g = projectGaussian(sample,camera);
    const c = Math.cos(g.angle), s = Math.sin(g.angle);
    return {...g,id:i+1,u:c/g.major,v:s/g.major,w:-s/g.minor,h:c/g.minor};
  });
  if(order==='depth') list.sort((a,b)=>a.z-b.z);
  if(order==='reverse') list.sort(farToNear);
  return list;
}
