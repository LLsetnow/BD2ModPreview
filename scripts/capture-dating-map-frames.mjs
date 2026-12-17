import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const root=path.resolve(process.env.BD2_ASSET_ROOT??'../Brown-Dust-2-Asset','spine-4.2','illust','illust_dating')
const output=path.resolve(process.env.BD2_VISUAL_QA??path.join(os.tmpdir(),'bd2-dating-visual-review'))
const captures=path.join(output,'frames')
fs.mkdirSync(captures,{recursive:true})
const selected=process.argv[2] ? new Set(process.argv[2].split(',').map(Number)) : null
const work=fs.readdirSync(output).filter(f=>/^illust_dating\d+-pixels\.json$/.test(f)).map(f=>JSON.parse(fs.readFileSync(path.join(output,f),'utf8'))).flat().filter(r=>r.world&&(!selected||selected.has(Number(r.scene.slice(13)))))
if(!work.length) throw Error('No projected point files')
const jobs=[]
for(const rows of Object.values(Object.groupBy(work,r=>JSON.stringify([r.scene,r.group,r.tool,r.skeleton,r.idle,r.skin,r.frame])))){
  const f=rows[0]
  jobs.push({file:f.scene+'-g'+f.group+'-t'+f.tool+'-f'+jobs.length+'.png',skeleton:f.skeleton,skin:f.skin,idle:f.idle,frame:f.frame,
    points:rows.map(r=>({key:r.key,id:r.id,world:r.world}))})
}
const filename='.bd2-visual-review-'+process.pid+'.html'
const jobsByFile=new Map(jobs.map(j=>[j.file,j]))
const client=String.raw`
import * as S from '@esotericsoftware/spine-player'
const jobs=await fetch('/__bd2_frames').then(r=>r.json());
const cv=document.querySelector('#gl'), out=document.querySelector('#image');
const gl=cv.getContext('webgl',{alpha:false,preserveDrawingBuffer:true,antialias:true});
const renderer=new S.SceneRenderer(cv,gl)
const ctx=out.getContext('2d');
const cache=new Map();
async function prepare(name){
  if(!cache.has(name)){
    for(const v of cache.values())v.manager.dispose();
    cache.clear();
    const stem='/__bd2_asset/'+name+'/'+name;
    const manager=new S.AssetManager(renderer.context);
    manager.loadTextureAtlas(stem+'.atlas');
    await manager.loadAll();
    const atlas=manager.get(stem+'.atlas');
    const bytes=await fetch(stem+'.skel').then(r=>r.arrayBuffer())
    const data=new S.SkeletonBinary(new S.AtlasAttachmentLoader(atlas)).readSkeletonData(new Uint8Array(bytes));
    cache.set(name,{manager,data});
  }
  return cache.get(name);
}
let passed=0;
for(const job of jobs){
  try {
    const asset=await prepare(job.skeleton);
    const sk=new S.Skeleton(asset.data);
    if(job.skin&&asset.data.findSkin(job.skin))sk.setSkinByName(job.skin);
    sk.setToSetupPose();
    const state=new S.AnimationState(new S.AnimationStateData(asset.data));
    const idle=state.setAnimation(0,job.idle,true);
    idle.trackTime=job.frame.idleTime??0;
    if(job.frame.animation){
      const entry=state.setAnimation(1,job.frame.animation,false);
      entry.trackTime=job.frame.time;
    }
    state.apply(sk);
    sk.updateWorldTransform(S.Physics.pose);
    const xs=job.points.map(p=>p.world[0]),ys=job.points.map(p=>p.world[1]);
    const bounds=sk.getBoundsRect();
    const x=(Math.max(...xs)+Math.min(...xs))/2,y=(Math.max(...ys)+Math.min(...ys))/2;
    renderer.camera.position.set(x,y,0);
    renderer.camera.zoom=Math.max((Math.max(...xs)-Math.min(...xs)+800)/cv.width,(Math.max(...ys)-Math.min(...ys)+800)/cv.height,0.85);
    gl.viewport(0,0,cv.width,cv.height);
    gl.clearColor(0.18,0.18,0.22,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    renderer.begin();
    renderer.drawSkeleton(sk);
    renderer.end();
    ctx.drawImage(cv,0,0);
    ctx.fillStyle='#161821';
    ctx.fillRect(0,0,cv.width,27);
    ctx.fillStyle='#fff';
    ctx.font='13px sans-serif';
    ctx.fillText(job.file+' | '+(job.frame.animation||job.idle)+' @ '+(job.frame.idleTime??job.frame.time)+'s',10,18);
    const overlay=[];
    for(const p of job.points){
      const v=renderer.camera.worldToScreen(new S.Vector3(p.world[0],p.world[1],0),cv.width,cv.height);
      const y=out.height-v.y;
      overlay.push({key:p.key,x:Number(v.x.toFixed(1)),y:Number(y.toFixed(1))});
      ctx.beginPath();
      ctx.arc(v.x,y,7,0,Math.PI*2);
      ctx.strokeStyle='#73ffbc';ctx.lineWidth=2;ctx.stroke();
      ctx.lineWidth=3;ctx.strokeStyle='#15151a';ctx.strokeText(String(p.id),v.x+9,y-8);
      ctx.fillStyle='#fff';ctx.fillText(String(p.id),v.x+9,y-8);
    }
    const blob=await new Promise(r=>out.toBlob(r));
    if(!blob)throw Error('screenshot encoding failed');
    await fetch('/__bd2_save/'+job.file,{method:'POST',body:blob,headers:{'x-points':JSON.stringify(overlay)}}).then(r=>{if(!r.ok)throw Error('screenshot write failed')});
    passed++;
  } catch(e){await fetch('/__bd2_error',{method:'POST',body:job.file+' '+e.stack});}
}
await fetch('/__bd2_finish',{method:'POST',body:String(passed)});
`
let server,browser;
const overlays={}
let resolveDone,rejectDone;
const done=new Promise((resolve,reject)=>{resolveDone=resolve;rejectDone=reject})
try{
 fs.writeFileSync(filename,'<canvas id="gl" width="800" height="650"></canvas><canvas id="image" width="800" height="650"></canvas><script type="module" src="/@id/bd2-visual-capture"></script>',{flag:'wx'})
 server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{host:'127.0.0.1',port:0,open:false,ws:false},plugins:[{
  name:'bd2-visual-review',
  resolveId(id){ if(id==='bd2-visual-capture') return '\0'+id },
  load(id){ if(id==='\0bd2-visual-capture') return client },
  configureServer(s){s.middlewares.use((req,res,next)=>{
   const url=new URL(req.url,'http://localhost')
   if(url.pathname==='/__bd2_frames'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(jobs));return}
   const asset=url.pathname.match(/^\/__bd2_asset\/(illust_dating\d+(?:_\d+)?)\/(illust_dating[0-9_]+\.(?:skel|atlas|png))$/);
   if(asset){
    const file=path.join(root,asset[1],asset[2]);
    if(!fs.existsSync(file)){res.statusCode=404;res.end();return}
    if(asset[2].endsWith('.png'))res.setHeader('Content-Type','image/png')
    fs.createReadStream(file).pipe(res);return
   }
   const name=url.pathname.split('/').at(-1)
   if(req.method==='POST'&&jobsByFile.has(name)){
    const chunks=[];req.on('data',b=>chunks.push(b));req.on('end',()=>{
     const blob=Buffer.concat(chunks);
     if(blob.length<2000||blob.readUInt32BE(0)!==0x89504e47){res.statusCode=422;res.end();return}
     fs.writeFileSync(path.join(captures,name),blob);
     for(const p of JSON.parse(req.headers['x-points']??'[]')) overlays[p.key]={file:name,x:p.x,y:p.y};
     res.end('ok');
    });return
   }
   if(req.method==='POST'&&['/__bd2_finish','/__bd2_error'].includes(url.pathname)){
    let body=''; req.on('data',b=>body+=b);req.on('end',()=>{res.end('ok'); if(url.pathname.endsWith('finish'))resolveDone(Number(body));else console.warn(body)});return
   }
   next();
  })}
 }]})
 await server.listen();
 const edge=process.env.EDGE_PATH??path.join(process.env['ProgramFiles(x86)']??'','Microsoft/Edge/Application/msedge.exe')
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'bd2-map-render-'))
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/'+filename
 browser=spawn(edge,['--headless=new','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+profile,url],{windowsHide:true,stdio:'ignore'})
 const timer=setTimeout(()=>rejectDone(Error('screenshot render timed out')),360000)
 let passing;
 try{passing=await done;}finally{clearTimeout(timer)}
 const index=selected?'shots-'+[...selected].join('-')+'.json':'shots-index.json'
 fs.writeFileSync(path.join(output,index),JSON.stringify(overlays))
 console.log(JSON.stringify({frames:passing,total:jobs.length,points:Object.keys(overlays).length,index:path.join(output,index)}))
}finally{
 browser?.kill()
 if(server)await server.close()
 if(fs.existsSync(filename))fs.unlinkSync(filename)
}
