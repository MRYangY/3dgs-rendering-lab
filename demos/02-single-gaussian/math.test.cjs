const test = require('node:test');
const assert = require('node:assert/strict');
const {scene,sample,focal} = require('./math.js');
const base = {sx:1,sy:.5,sz:.3,rx:0,ry:0,rz:0,yaw:0,pitch:0,distance:6};
function close(a,b){assert.ok(Math.abs(a-b)<1e-8, `${a} vs ${b}`)}
test('on-axis scale and inverse distance',()=>{
  const g=scene(base);
  close(g.major,focal/6);
  close(g.minor,focal/12);
  close(scene({...base,distance:3}).xx,4*g.xx);
  close(scene({...base,yaw:90}).xx,.09*g.xx);
});
test('isotropic covariance is invariant under both rotations',()=>{
  const g=scene({...base,sy:1,sz:1,rx:34,ry:48,rz:66,yaw:-123,pitch:50});
  close(g.xx,g.yy);close(g.xy,0);close(g.major,focal/6);
});
test('screen y points down, contours match the inverse quadratic form',()=>{
  const g=scene({...base,rz:45});
  close(g.angle,-Math.PI/4);
  for(const i of [1,2,3]){
    const t=i*g.major/Math.sqrt(2);
    close(sample(g,t,-t,1).weight,Math.exp(-i*i/2));
  }
  close(sample(g,0,0,.73).alpha,.73);
  close(sample(g,1,1,0).alpha,0);
});
test('extreme disc orientations remain positive definite',()=>{
  for(let yaw=-180;yaw<=180;yaw+=5){
    const g=scene({...base,yaw,pitch:85,sy:1.5,sz:.05,ry:63});
    assert.ok(g.minor>0 && g.xx*g.yy>g.xy*g.xy);
    close(g.xx*g.A+g.xy*g.B,1);
    close(g.xy*g.A+g.yy*g.B,0);
  }
});
