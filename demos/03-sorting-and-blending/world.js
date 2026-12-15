function makeWorldView(surface, redraw) {
  const ctx=surface.getContext('2d');
  let yaw,pitch,start,zoom;
  function reset(){yaw=1.12; pitch=.42; zoom=1;}
  function magnify(factor){zoom=clamp(zoom*factor,1,3); redraw();}
  reset();
  surface.onpointerdown=e=>{
    if(!e.isPrimary) return;
    surface.setPointerCapture(e.pointerId);
    start={yaw,pitch,x:e.clientX,y:e.clientY};
  };
  surface.onpointermove=e=>{
    if(!start||!e.isPrimary) return;
    yaw=start.yaw+(start.x-e.clientX)*.012;
    pitch=clamp(start.pitch+(e.clientY-start.y)*.012,-1.55,1.55);
    redraw();
  };
  surface.onlostpointercapture=()=>{start=null;};

  function paint(samples,cam,x,y,rows,highlight,zh) {
    const eye=createCamera(yaw,pitch,10,450,450);
    const origin=cam.backward.map(v=>5*v);
    // Invert the render camera's perspective projection at a given view depth.
    function ray(u,v,d) {
      return origin.map((o,i)=>o+d*(-cam.backward[i]+
        (u-cam.width/2)*cam.right[i]/cam.focal-(v-cam.height/2)*cam.up[i]/cam.focal));
    }
    const basis=p=>[dot(p,eye.right),-dot(p,eye.up)];
    const [ox,oy]=basis(origin);
    const scale=370*zoom/(2+Math.max(2.2,Math.abs(ox),Math.abs(oy)));
    const cx=225-clamp(ox*scale,-180,180)*.34/zoom;
    const cy=225-clamp(oy*scale,-180,180)*.34/zoom;
    function point(p) {
      const [u,v]=basis(p);
      return [cx+scale*u,cy+scale*v];
    }
    function line(a,b,color,width=1) {
      ctx.beginPath();
      ctx.moveTo(...a); ctx.lineTo(...b);
      ctx.strokeStyle=color; ctx.lineWidth=width; ctx.stroke();
    }
    function disk(p,r,color) {
      ctx.fillStyle=color;
      ctx.beginPath(); ctx.arc(...p,r,0,tau); ctx.fill();
    }
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,450,450);
    ctx.font='bold 13px Consolas, monospace';
    ctx.textAlign='center'; ctx.textBaseline='middle';
    for(let i=-5;i<=5;i++) {
      const c=i?'#ffffff0d':'#ffffff26';
      line(point([i/2,-1.65,-2.5]),point([i/2,-1.65,2.5]),c);
      line(point([-2.5,-1.65,i/2]),point([2.5,-1.65,i/2]),c);
    }
    const camera=point(origin);
    const frame=[[0,0],[cam.width,0],[cam.width,cam.height],[0,cam.height]]
      .map(([u,v])=>point(ray(u,v,1.35)));
    frame.forEach((p,i)=>{
      line(camera,p,'#76ddce99');
      line(p,frame[(i+1)%4],'#76ddce');
    });
    const hits=new Set(rows.map(r=>r.id));
    const objects=samples.map((g,i)=>({g,id:i+1,p:point(g.position),z:dot(g.position,eye.backward)}))
      .sort((a,b)=>a.z-b.z);
    for(const {g,id,p} of objects) {
      const active=id===highlight;
      const color=active?'255,255,255':g.color.join(',');
      const axes=[g.tangentU,g.tangentV,g.normal].map((axis,i)=>
        basis(axis).map(n=>n*g.sigma[i]*scale));
      // Each principal circle becomes an ellipse under orthographic projection.
      ctx.beginPath();
      for(let i=0;i<3;i++) {
        ctx.setTransform(2,0,0,2,0,0);
        ctx.transform(...axes[i],...axes[(i+1)%3],...p);
        ctx.moveTo(1,0); ctx.arc(0,0,1,0,tau);
      }
      ctx.setTransform(2,0,0,2,0,0);
      ctx.lineWidth=active?2:1;
      ctx.strokeStyle='rgba('+color+','+(active?1:hits.has(id)?.74:.24)+')';
      ctx.stroke();
      disk(p,active?6:samples.length>32?1.7:3,'rgb('+color+')');
    }
    const end=point(ray(x+.5,y+.5,6.8));
    line(camera,end,'#ffc286',1.8);
    disk(camera,6,'#76ddce');
    disk(point(ray(x+.5,y+.5,1.35)),3,'#ffc286');
    ctx.fillStyle='#76ddce';
    if(camera.every(n=>n>=0&&n<=450))
      ctx.fillText(zh?'相机':'CAM',clamp(camera[0],24,426),camera[1]<35?camera[1]+20:camera[1]-18);

    // Separate callouts into two columns so overlapping centers stay legible.
    const labels=objects.filter(o=>samples.length<=10||o.id===highlight||
      rows.slice(0,6).some(r=>r.id===o.id));
    for(const side of [-1,1]) {
      const group=labels.filter(o=>(o.p[0]<cx?-1:1)===side).sort((a,b)=>a.p[1]-b.p[1]);
      let last=15;
      group.forEach(({g,p,id},i)=>{
        const u=clamp(cx+side*1.65*scale,24,426);
        const v=clamp(p[1],last,430-26*(group.length-i-1));
        last=v+26;
        const color=id===highlight?'white':'rgb('+g.color+')';
        line(p,[u,v],color);
        disk([u,v],id>99?15:11,color);
        ctx.fillStyle='#101519'; ctx.fillText(id,u,v);
      });
    }
    ['X','Y','Z'].forEach((name,i)=>{
      const [u,v]=basis([0,1,2].map(j=>+(i===j)));
      const color=['#ff8277','#76ddce','#80baff'][i];
      line([42,406],[42+24*u,406+24*v],color,2);
      ctx.fillStyle=color; ctx.fillText(name,42+33*u,406+33*v);
    });
  }
  return {paint,reset,magnify};
}
