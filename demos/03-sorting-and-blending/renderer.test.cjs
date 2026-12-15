const test=require('node:test');
const assert=require('node:assert/strict');
const source=['../01-beyond-triangles/src/scene.js','scene.js','renderer.js']
  .map(file=>require('node:fs').readFileSync(require('node:path').join(__dirname,file),'utf8')).join('\n');
const {layers,model,project,inspect,render}=require('node:vm').runInNewContext(
  source+'\n({layers,model,project,inspect,render})');
test('orbit swaps depth, reversing changes RGB but preserves residual T',()=>{
  const run=(yaw,order)=>inspect(project(layers(2),51,yaw,0,order),25,25,.8,0);
  const a=run(0,'depth'), b=run(0,'reverse');
  assert.notDeepEqual(a.rgb,b.rgb);
  assert.equal(a.rows[1].t,b.rows[1].t);
  assert.equal(run(180,'depth').rows[0].id,2);
  assert.equal(run(180,'fixed').rows[0].id,1);
});
test('inspector reproduces every pixel, including cutoff and background',()=>{
  for(const samples of [layers(12),model]) {
    const list=project(samples,31,25,8,'depth');
    let previous=Infinity;
    for(const cutoff of [0,.1]) {
      const {pixels,steps}=render(list,31,.85,cutoff);
      assert.ok(steps<previous);
      previous=steps;
      let total=0;
      for(let i=0;i<961;i++) {
        const {rgb,rows}=inspect(list,i%31,Math.floor(i/31),.85,cutoff);
        total+=rows.length-1;
        assert.ok(Math.abs(rows.reduce((s,r)=>s+r.weight,0)-1)<1e-12);
        assert.deepEqual([...rgb],[...pixels.slice(i*4,i*4+3)]);
      }
      assert.equal(total,steps);
    }
  }
});
