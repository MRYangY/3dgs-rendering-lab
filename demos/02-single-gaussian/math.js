const Gaussian = (() => {
  const {sin,cos,exp} = Math;
  const dot = (a,b) => a.reduce((sum,v,i) => sum + v*b[i], 0);
  const mul = (a,k) => a.map(v => v*k);
  const add = (a,b) => a.map((v,i) => v+b[i]);
  const rad = degrees => degrees*Math.PI/180;
  const size = 161, center = 80, focal = size/(2*Math.tan(rad(25)));

  function scene({sx,sy,sz,rx,ry,rz,yaw,pitch,distance}) {
    const [a,b,c,h,v] = [rx,ry,rz,yaw,pitch].map(rad);
    // Columns of Rz Ry Rx S, the three semi-axes at one standard deviation.
    const axes = [[sx,0,0],[0,sy,0],[0,0,sz]].map(([x,y,z]) => {
      [y,z] = [cos(a)*y-sin(a)*z,sin(a)*y+cos(a)*z];
      [x,z] = [cos(b)*x+sin(b)*z,-sin(b)*x+cos(b)*z];
      return [cos(c)*x-sin(c)*y,sin(c)*x+cos(c)*y,z];
    });
    const back = [sin(h)*cos(v),sin(v),cos(h)*cos(v)];
    const right = [cos(h),0,-sin(h)];
    const down = [sin(h)*sin(v),-cos(v),cos(h)*sin(v)];
    // The mean lies on the optical axis, so J's depth column vanishes.
    const row = dir => axes.map(axis => dot(dir,axis)*focal/distance);
    const u = row(right), w = row(down);
    const xx = dot(u,u), xy = dot(u,w), yy = dot(w,w);
    const det = xx*yy-xy*xy;
    const gap = Math.hypot(xx-yy,2*xy);
    return {axes,back,right,down,xx,xy,yy,
      angle: Math.atan2(2*xy,xx-yy)/2,
      major: Math.sqrt((xx+yy+gap)/2), minor: Math.sqrt((xx+yy-gap)/2),
      A:yy/det, B:-xy/det, C:xx/det};
  }
  function sample({A,B,C},x,y,opacity) {
    const q = A*x*x+2*B*x*y+C*y*y;
    const weight = exp(-q/2);
    return {q,weight,alpha:weight*opacity};
  }
  return {dot,mul,add,scene,sample,size,center,focal};
})();
if (typeof module !== 'undefined') module.exports = Gaussian;
