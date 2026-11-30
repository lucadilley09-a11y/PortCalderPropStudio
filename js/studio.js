'use strict';
(function(){
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], canvas=$('#view'), error=$('#error');
const lowPowerDevice=(navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4);
let engine;try{engine=new GE.Engine(canvas,{stats:false,antialias:false,maxPixelRatio:1,renderScale:lowPowerDevice?0.66:0.82,shadowMapSize:512,shadows:false,maxPointLights:4,adaptiveResolution:true});engine.input.pointerLockEnabled=false;}catch(e){error.style.display='block';error.textContent='Unable to initialize WebGL2. '+e.message;return;}
const {scene,camera,renderer}=engine,{Geometry,Material,MeshNode,Node}=GE;
const mats={ground:new Material({color:0x59616a,roughness:.92}),default:new Material({color:0xa5a8ad,roughness:.72,metallic:.05}),wood:new Material({color:0x805b3d,roughness:.9}),metal:new Material({color:0x343b43,roughness:.34,metallic:.82}),glass:new Material({color:0x6c9db4,roughness:.16,metallic:.15})};
const meshCache={};function mesh(type){if(!meshCache[type]){let g;switch(type){case'box':g=Geometry.box(1,1,1);break;case'sphere':g=Geometry.sphere(1,24,16);break;case'cylinder':g=Geometry.cylinder(.5,.5,1,20);break;case'cone':g=Geometry.cone(.5,1,20);break;case'plane':g=Geometry.plane(1,1);break;case'torus':g=Geometry.torus(.65,.18,24,10);break;default:g=Geometry.box(1,1,1);}meshCache[type]=renderer.createMesh(g);}return meshCache[type];}
const objects=[];let selected=null,materialEditActive=false,tool='select',cameraMode='free',yaw=0,pitch=-.12,avatar={x:0,z:5},keys={},drag=null,history=[],future=[],dirty=false,editRevision=0,spawnIndex=0;
function spawnPosition(){const i=spawnIndex++,col=i%4,row=Math.floor(i/4);const fx=-Math.sin(yaw),fz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);const distance=4+row*2.2,side=(col-1.5)*2.2;const bx=cameraMode==='free'?camera.position[0]:avatar.x,bz=cameraMode==='free'?camera.position[2]:avatar.z;return [bx+fx*distance+rx*side,.5,bz+fz*distance+rz*side];}
function add(type,name,opts={}){const n=new MeshNode(mesh(type),opts.material||mats.default,name||type);n.static=true;n._studioType=type;n._studioColor=opts.color||'#a5a8ad';n._studioEuler=[0,0,0];n._pcGroup=null;n.setPosition(...(opts.position||spawnPosition())).setScale(...(opts.scale||[1,1,1]));scene.add(n);objects.push(n);select(n);mark();return n;}
function addProp(kind){
 if(['bollard','barrier','trashcan','planter','pallet','sign'].includes(kind)){
  const root=new Node(({bollard:'Street bollard',barrier:'Road barrier',trashcan:'Public bin',planter:'Concrete planter',pallet:'Wooden pallet',sign:'Street sign'})[kind]);
  root.static=true;root._studioPickRadius=kind==='barrier'?1.5:kind==='sign'?1.8:1.1;
  const at=spawnPosition();root.setPosition(at[0],0,at[2]);scene.add(root);objects.push(root);root._studioType='group';
  const parts={
   bollard:[['cylinder','Post',[0,.48,0],[.22,.96,.22],mats.metal],['cylinder','Cap',[0,.98,0],[.24,.12,.24],mats.metal]],
   barrier:[['box','Barrier body',[0,.48,0],[2.1,.72,.48],mats.metal],['box','Reflector left',[-.55,.5,-.246],[.22,.42,.025],mats.glass],['box','Reflector right',[.55,.5,-.246],[.22,.42,.025],mats.glass],['box','Foot left',[-.72,.08,0],[.42,.16,.72],mats.metal],['box','Foot right',[.72,.08,0],[.42,.16,.72],mats.metal]],
   trashcan:[['cylinder','Bin body',[0,.55,0],[.72,1.1,.72],mats.metal],['cylinder','Bin lid',[0,1.12,0],[.78,.12,.78],mats.metal]],
   planter:[['box','Planter body',[0,.38,0],[1.25,.76,1.25],mats.metal],['box','Soil',[0,.78,0],[1.08,.06,1.08],mats.wood],['sphere','Shrub',[0,1.05,0],[.48,.38,.48],new Material({color:0x55765a,roughness:.96})]],
   pallet:[['box','Top board 1',[-.42,.18,-.38],[.18,.12,1.05],mats.wood],['box','Top board 2',[0,.18,-.38],[.18,.12,1.05],mats.wood],['box','Top board 3',[.42,.18,-.38],[.18,.12,1.05],mats.wood],['box','Runner 1',[-.42,.07,0],[.16,.14,1.18],mats.metal],['box','Runner 2',[0,.07,0],[.16,.14,1.18],mats.wood],['box','Runner 3',[.42,.07,0],[.16,.14,1.18],mats.metal]],
   sign:[['cylinder','Post',[0,1.05,0],[.09,2.1,.09],mats.metal],['box','Sign panel',[0,1.72,-.04],[1.05,.72,.12],mats.metal],['box','Sign face',[0,1.72,-.108],[.88,.55,.025],mats.glass]]
  }[kind];
  parts.forEach(p=>{const o=new MeshNode(mesh(p[0]),p[4],p[1]);o.static=true;o.setPosition(...p[2]).setScale(...p[3]);root.add(o);});
  select(root);mark();return root;
 }
 if(kind==='crate'){const n=add('box','Wooden crate',{material:mats.wood,color:'#805b3d',scale:[1,1,1]});return n;}
{const n=add('box','Wooden crate',{material:mats.wood,color:'#805b3d',scale:[1,1,1]});return n;}if(kind==='bench'){const root=new Node('Park bench');root.static=true;root._studioPickRadius=1.2;const at=spawnPosition();root.setPosition(at[0],0,at[2]);scene.add(root);objects.push(root);root._studioType='group';const parts=[['box','Seat',[0,.55,0],[1.8,.12,.55],mats.wood],['box','Backrest',[0,1.05,-.22],[1.8,.8,.12],mats.wood],['box','Leg left',[-.72,.25,0],[.12,.5,.48],mats.metal],['box','Leg right',[.72,.25,0],[.12,.5,.48],mats.metal]];parts.forEach(p=>{const o=new MeshNode(mesh(p[0]),p[4],p[1]);o.static=true;o.setPosition(...p[2]).setScale(...p[3]);root.add(o);});select(root);mark();return root;}if(kind==='streetlight'){const root=new Node('Streetlight');root.static=true;root._studioPickRadius=3.2;const at=spawnPosition();root.setPosition(at[0],0,at[2]);scene.add(root);objects.push(root);root._studioType='group';[[.1,3.1,.1,[.12,6.2,.12],mats.metal],[.55,6.05,.1,[1.1,.12,.12],mats.metal],[1.05,5.9,.1,[.32,.28,.32],mats.glass]].forEach((p,i)=>{const o=new MeshNode(mesh('box'),p[4],['Pole','Arm','Lamp'][i]);o.static=true;o.setPosition(p[0],p[1],p[2]).setScale(...p[3]);root.add(o);});select(root);mark();}}
// Quiet starter workshop: neutral floor, soft lighting, and a small scale reference.
const floor=new MeshNode(renderer.createMesh(Geometry.plane(80,80,1,1)),mats.ground,'Workshop floor');floor.static=true;floor.setPosition(0,-.035,0);floor.castShadow=false;scene.add(floor);
scene.setTimeOfDay(16.5);scene.env.fogDensity=.0012;scene.env.exposure=1.08;
const starter=add('box','Starter cube',{position:[0,.5,0],scale:[1,1,1]});
const sample=add('cylinder','Sample cylinder',{position:[2,.5,0],scale:[.75,1,.75]});
const sphere=add('sphere','Sample sphere',{position:[-2,.65,0],scale:[1.3,1.3,1.3]});
// Low-poly workshop character: shared materials keep draw calls predictable.
const avatarRoot=new Node('Workshop character');avatarRoot.static=true;scene.add(avatarRoot);
const avatarMats={shirt:new Material({color:0x344d65,roughness:.86}),pants:new Material({color:0x303b49,roughness:.9}),skin:new Material({color:0xc69a78,roughness:.9}),hair:new Material({color:0x252a30,roughness:.95}),boots:new Material({color:0x20252a,roughness:.8}),trim:new Material({color:0x9aafbe,roughness:.72})};
const avatarParts={};
function avatarPart(key,type,material,name,pos,scale){const part=new MeshNode(mesh(type),material,name);part.static=true;part.setPosition(...pos).setScale(...scale);avatarRoot.add(part);avatarParts[key]=part;return part;}
avatarPart('torso','box',avatarMats.shirt,'Jacket',[0,1.12,0],[.72,.88,.38]);
avatarPart('collar','box',avatarMats.trim,'Collar',[0,1.57,-.005],[.34,.12,.395]);
avatarPart('pelvis','box',avatarMats.pants,'Trousers',[0,.54,0],[.62,.36,.34]);
avatarPart('head','sphere',avatarMats.skin,'Head',[0,1.91,0],[.31,.37,.29]);
avatarPart('hair','sphere',avatarMats.hair,'Hair',[0,2.12,.015],[.32,.19,.30]);
avatarPart('leftArm','cylinder',avatarMats.shirt,'Left sleeve',[-.47,1.08,0],[.16,.48,.16]);
avatarPart('rightArm','cylinder',avatarMats.shirt,'Right sleeve',[.47,1.08,0],[.16,.48,.16]);
avatarPart('leftHand','sphere',avatarMats.skin,'Left hand',[-.48,.57,-.005],[.14,.14,.14]);
avatarPart('rightHand','sphere',avatarMats.skin,'Right hand',[.48,.57,-.005],[.14,.14,.14]);
avatarPart('leftLeg','cylinder',avatarMats.pants,'Left leg',[-.19,.20,0],[.18,.43,.18]);
avatarPart('rightLeg','cylinder',avatarMats.pants,'Right leg',[.19,.20,0],[.18,.43,.18]);
avatarPart('leftBoot','box',avatarMats.boots,'Left boot',[-.19,.055,-.08],[.27,.15,.39]);
avatarPart('rightBoot','box',avatarMats.boots,'Right boot',[.19,.055,-.08],[.27,.15,.39]);
avatarPart('leftEye','sphere',avatarMats.hair,'Left eye',[-.105,1.95,-.267],[.035,.045,.018]);
avatarPart('rightEye','sphere',avatarMats.hair,'Right eye',[.105,1.95,-.267],[.035,.045,.018]);
function select(n){materialEditActive=false;selected=n;$('#noSelection').hidden=!!n;$('#propertyContent').hidden=!n;$('#selectedName').textContent=n?n.name:'Nothing selected';if(n){$('#objectName').value=n.name;const p=n.position,r=n._studioEuler||[0,0,0],s=n.scale;[['position',p],['rotation',r],['scale',s]].forEach(([key,v])=>$$(`[data-transform="${key}"]`).forEach(el=>el.value=key==='rotation'?(v[Number(el.dataset.axis)]*180/Math.PI).toFixed(1):v[Number(el.dataset.axis)].toFixed(2)));const canEditMaterial=!!n.isMesh;['#color','#roughness','#metallic'].forEach(id=>{const field=$(id).closest('.field');if(field)field.hidden=!canEditMaterial;});const c=n._studioColor||'#a5a8ad';$('#color').value=c;$('#roughness').value=n.material?.roughness??.72;$('#metallic').value=n.material?.metallic??.05;$('#roughOut').value=Number($('#roughness').value).toFixed(2);$('#metalOut').value=Number($('#metallic').value).toFixed(2);}renderTree();}
function mark(){dirty=true;editRevision++;$('#saveState').textContent='Unsaved changes';$('#objectCount').textContent=objects.length+' objects';renderTree();}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),1800);}
function renderTree(){
 const tree=$('#objectTree');tree.innerHTML='';
 objects.forEach(o=>{
  const row=document.createElement('div');row.className='tree-row';
  const b=document.createElement('button');b.type='button';b.className='tree-select'+(o===selected?' selected':'');
  b.textContent=(o._studioType==='group'?'▱ ':'◇ ')+(o.name||'Object');b.title='Select '+(o.name||'Object');b.onclick=()=>select(o);
  const vis=document.createElement('button');vis.type='button';vis.className='tree-action';vis.textContent=o.visible===false?'○':'◉';vis.title=o.visible===false?'Show object':'Hide object';vis.setAttribute('aria-pressed',String(o.visible!==false));
  vis.onclick=e=>{e.stopPropagation();checkpoint();o.visible=o.visible===false;o.markDirty();if(!o.visible&&selected===o)select(null);mark();};
  const lock=document.createElement('button');lock.type='button';lock.className='tree-action lock'+(o._pcLocked?' is-locked':'');lock.textContent=o._pcLocked?'◆':'◇';lock.title=o._pcLocked?'Unlock object':'Lock object';lock.setAttribute('aria-pressed',String(!!o._pcLocked));
  lock.onclick=e=>{e.stopPropagation();checkpoint();o._pcLocked=!o._pcLocked;mark();};
  row.append(b,vis,lock);tree.appendChild(row);
 });
}
function screenPoint(n){const rect=canvas.getBoundingClientRect();const dx=n.position[0]-camera.position[0],dy=n.position[1]-camera.position[1],dz=n.position[2]-camera.position[2],cp=Math.cos(camera.pitch),fx=-Math.sin(camera.yaw)*cp,fy=Math.sin(camera.pitch),fz=-Math.cos(camera.yaw)*cp;const depth=dx*fx+dy*fy+dz*fz;if(depth<=.1)return null;const rx=Math.cos(camera.yaw),rz=-Math.sin(camera.yaw);const right=dx*rx+dz*rz;const up=dx*(Math.sin(camera.pitch)*Math.sin(camera.yaw))+dy*Math.cos(camera.pitch)+dz*(Math.sin(camera.pitch)*Math.cos(camera.yaw));const tan=Math.tan(camera.fov/2);return{x:rect.left+(right/(depth*tan*camera.aspect)+1)*.5*rect.width,y:rect.top+(1-up/(depth*tan))*.5*rect.height,depth};}
function pick(x,y){
 const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;
 const nx=((x-rect.left)/rect.width)*2-1,ny=1-((y-rect.top)/rect.height)*2;
 const sy=Math.sin(camera.yaw),cy=Math.cos(camera.yaw),sp=Math.sin(camera.pitch),cp=Math.cos(camera.pitch),tan=Math.tan(camera.fov*.5),aspect=rect.width/rect.height;
 const forward=[-sy*cp,sp,-cy*cp],right=[cy,0,-sy],up=[sy*sp,cp,cy*sp];
 const direction=forward.map((v,i)=>v+right[i]*nx*tan*aspect+up[i]*ny*tan),length=Math.hypot(...direction);
 for(let i=0;i<3;i++)direction[i]/=length||1;
 let best=null,bestDistance=Infinity,bestScreen=Infinity;
 const focal=rect.height/(2*tan),px=x-rect.left,py=y-rect.top;
 for(const n of objects){
  if(!n||n.visible===false||n._pcLocked)continue;
  const scale=n.scale?Math.max(Math.abs(n.scale[0]),Math.abs(n.scale[1]),Math.abs(n.scale[2])):1;
  const radius=Math.max(.22,(n.mesh?n.mesh.radius*scale:(n._studioPickRadius||.35))*1.2);
  const ox=camera.position[0]-n.position[0],oy=camera.position[1]-n.position[1],oz=camera.position[2]-n.position[2];
  const b=ox*direction[0]+oy*direction[1]+oz*direction[2],c=ox*ox+oy*oy+oz*oz-radius*radius,disc=b*b-c;
  if(disc>=0){const root=Math.sqrt(disc);let distance=-b-root;if(distance<camera.near)distance=-b+root;if(distance>=camera.near&&distance<=camera.far&&distance<bestDistance){best=n;bestDistance=distance;}}
  const dx=n.position[0]-camera.position[0],dy=n.position[1]-camera.position[1],dz=n.position[2]-camera.position[2],depth=dx*forward[0]+dy*forward[1]+dz*forward[2];
  if(depth<=camera.near)continue;
  const sx=rect.width*.5+(dx*right[0]+dy*right[1]+dz*right[2])*focal/depth,sy2=rect.height*.5-(dx*up[0]+dy*up[1]+dz*up[2])*focal/depth;
  const screenRadius=Math.max(12,Math.min(110,focal*radius/depth)),dist=Math.hypot(px-sx,py-sy2);
  if(dist<=screenRadius*1.18&&dist/screenRadius<bestScreen){bestScreen=dist/screenRadius;if(!best||depth<bestDistance){best=n;bestDistance=depth;}}
 }
 return best;
}
function cameraUpdate(){if(cameraMode==='first'){camera.position[0]=avatar.x;camera.position[1]=1.65+(avatar.y||0);camera.position[2]=avatar.z;}camera.yaw=yaw;camera.pitch=pitch;avatarRoot.visible=cameraMode==='first';if(avatarParts.head)avatarParts.head.visible=cameraMode!=='first';if(avatarParts.hair)avatarParts.hair.visible=cameraMode!=='first';if(avatarParts.leftEye)avatarParts.leftEye.visible=cameraMode!=='first';if(avatarParts.rightEye)avatarParts.rightEye.visible=cameraMode!=='first';if(Math.abs(avatarRoot.position[0]-avatar.x)>1e-4||Math.abs(avatarRoot.position[1]-(avatar.y||0))>1e-4||Math.abs(avatarRoot.position[2]-avatar.z)>1e-4)avatarRoot.setPosition(avatar.x,avatar.y||0,avatar.z);if(avatarRoot._studioYaw!==yaw){avatarRoot.setRotation(0,yaw,0);avatarRoot._studioYaw=yaw;}}
function setCamera(mode){if(!['first','free'].includes(mode))return;if(mode==='free'&&cameraMode!=='free'){camera.position[0]=avatar.x;camera.position[1]=2;camera.position[2]=avatar.z;}cameraMode=mode;$('[data-camera]').forEach(b=>b.classList.toggle('active',b.dataset.camera===mode));cameraUpdate();toast(mode==='first'?'First-person view':'Free camera');}
function setTool(t){tool=t;$$('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));$('#modeLabel').textContent=t[0].toUpperCase()+t.slice(1)+' mode';canvas.style.cursor=t==='select'?'default':'crosshair';}
function snapshot(){return objects.map(o=>({name:o.name,type:o._studioType||'box',position:Array.from(o.position),rotation:Array.from(o._studioEuler||[0,0,0]),scale:Array.from(o.scale),groupId:o._pcGroup||null,visible:o.visible!==false,locked:!!o._pcLocked,color:o._studioColor||'#a5a8ad',roughness:o.material?.roughness??.72,metallic:o.material?.metallic??.05}));}
function checkpoint(){history.push(JSON.stringify(snapshot()));if(history.length>40)history.shift();future.length=0;}
function rotationFromSaved(value){
 const r=Array.isArray(value)?value:[0,0,0];
 if(r.length<4)return [Number(r[0])||0,Number(r[1])||0,Number(r[2])||0];
 const x=Number(r[0])||0,y=Number(r[1])||0,z=Number(r[2])||0,w=Number(r[3])||1;
 const m12=2*(y*z-x*w),m02=2*(x*z+y*w),m22=1-2*(x*x+y*y),m10=2*(x*y+z*w),m11=1-2*(x*x+z*z);
 return [Math.asin(Math.max(-1,Math.min(1,-m12))),Math.atan2(m02,m22),Math.atan2(m10,m11)];
}
function restore(data){objects.slice().forEach(o=>{if(o.parent)o.parent.remove(o);else scene.remove(o);});objects.length=0;data.forEach(d=>{let n;if(d.type==='group'){const kind=/streetlight/i.test(d.name)?'streetlight':'bench';n=addProp(kind);n.setPosition(...d.position).setScale(...(d.scale||[1,1,1]));}else{n=add(d.type,d.name,{position:d.position,scale:d.scale});}n.name=d.name;const savedRotation=rotationFromSaved(d.rotation);n.setRotation(...savedRotation);n._studioEuler=savedRotation.slice();n._pcGroup=d.groupId||null;n._studioColor=d.color;n.visible=d.visible!==false;n._pcLocked=!!d.locked;n.markDirty();if(d.color&&n.isMesh){n.material=new Material({color:parseInt(d.color.slice(1),16),roughness:d.roughness,metallic:d.metallic});} });select(null);mark();}
function save(){const data={format:'pcps-project',version:3,name:'Untitled Prop Project',objects:snapshot()};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='port-calder-prop-project.pcps';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);if(db)try{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(data.objects,'autosave');}catch(_){}dirty=false;$('#saveState').textContent='Project exported';toast('Project saved to your computer');}
function addAndCheckpoint(fn){checkpoint();fn();}
$$('[data-shape]').forEach(b=>b.onclick=()=>{const t=b.dataset.shape;addAndCheckpoint(()=>add(t,t==='torus'?'Ring':t[0].toUpperCase()+t.slice(1)));});$$('[data-prop]').forEach(b=>b.onclick=()=>addAndCheckpoint(()=>addProp(b.dataset.prop)));
$$('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));$$('[data-camera]').forEach(b=>b.onclick=()=>setCamera(b.dataset.camera));
$$('[data-transform]').forEach(el=>el.addEventListener('change',()=>{if(!selected)return;checkpoint();const key=el.dataset.transform,axis=+el.dataset.axis;let v=Number(el.value);if(!Number.isFinite(v))return;if(window.PCPS&&window.PCPS.snapValue)v=window.PCPS.snapValue(v,key);if(key==='scale')v=Math.max(.05,v);if(key==='rotation'){const e=(selected._studioEuler||[0,0,0]).slice();e[axis]=v*Math.PI/180;selected.setRotation(...e);selected._studioEuler=e;}else{const arr=Array.from(selected[key]);arr[axis]=v;selected[key].set?selected[key].set(arr):selected[key]=arr;selected.markDirty();}syncInspector();mark();}));
$('#objectName').onchange=e=>{if(selected){checkpoint();selected.name=e.target.value||'Object';$('#selectedName').textContent=selected.name;mark();}};
function applyMaterial(){if(!selected||!selected.isMesh)return;if(!materialEditActive){checkpoint();materialEditActive=true;}const color=$('#color').value;selected._studioColor=color;selected.material=new Material({color:parseInt(color.slice(1),16),roughness:+$('#roughness').value,metallic:+$('#metallic').value});mark();}
$('#color').oninput=applyMaterial;$('#roughness').oninput=()=>{$('#roughOut').value=(+$('#roughness').value).toFixed(2);applyMaterial();};$('#metallic').oninput=()=>{$('#metalOut').value=(+$('#metallic').value).toFixed(2);applyMaterial();};['#color','#roughness','#metallic'].forEach(id=>$(id).addEventListener('change',()=>{materialEditActive=false;}));
$('#duplicate').onclick=()=>{if(!selected)return;checkpoint();const src=selected,rot=(src._studioEuler||[0,0,0]).slice(),pos=[src.position[0]+1,src.position[1],src.position[2]],scale=Array.from(src.scale);let n;if(src._studioType==='group'){n=addProp(/streetlight/i.test(src.name)?'streetlight':'bench');n.setPosition(...pos).setScale(...scale);n.name=src.name+' copy';select(n);}else{const color=src._studioColor||'#a5a8ad',material=src.material||new Material({color:parseInt(color.slice(1),16),roughness:.72,metallic:.05});n=add(src._studioType||'box',src.name+' copy',{material,position:pos,scale,color});}n.setRotation(...rot);n._studioEuler=rot.slice();mark();};$('#delete').onclick=()=>{if(!selected)return;checkpoint();if(selected.parent)selected.parent.remove(selected);else scene.remove(selected);objects.splice(objects.indexOf(selected),1);select(null);mark();};
$('#save').onclick=save;$('#export').onclick=save;$('#undo').onclick=()=>{if(!history.length)return;future.push(JSON.stringify(snapshot()));restore(JSON.parse(history.pop()));toast('Undo');};$('#redo').onclick=()=>{if(!future.length)return;history.push(JSON.stringify(snapshot()));restore(JSON.parse(future.pop()));toast('Redo');};
$('#assetSearch').oninput=e=>{const q=e.target.value.toLowerCase();$$('[data-shape],[data-prop]').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(q));};
$$('[data-tab]').forEach(b=>b.onclick=()=>{$$('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));$('#createPane').hidden=b.dataset.tab!=='create';$('#libraryPane').hidden=b.dataset.tab!=='library';});
$$('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).classList.add('collapsed'));$('#toggleLeft').onclick=()=>$('#assets').classList.toggle('collapsed');$('#toggleRight').onclick=()=>$('#inspector').classList.toggle('collapsed');$('#toggleHierarchy').onclick=()=>$('#hierarchy').hidden=!$('#hierarchy').hidden;$('#closeHierarchy').onclick=()=>$('#hierarchy').hidden=true;$('#toggleStats').onclick=()=>engine.toggleStats();
canvas.addEventListener('pointerdown',e=>{if(e.button===2){drag={kind:'look',x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;}if(e.button!==0)return;if(tool==='select'){const n=pick(e.clientX,e.clientY);select(n);if(n&&n._pcLocked)toast('Object is locked · unlock it in the hierarchy');if(n){drag={kind:'object',x:e.clientX,y:e.clientY,start:Array.from(n.position)};canvas.setPointerCapture(e.pointerId);}}else if(selected&&!selected._pcLocked){drag={kind:'transform',x:e.clientX,y:e.clientY,start:Array.from(selected.position)};canvas.setPointerCapture(e.pointerId);}});
canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(drag.kind==='look'){yaw-=dx*.004;pitch=Math.max(-1.25,Math.min(1.1,pitch-dy*.003));cameraUpdate();drag.x=e.clientX;drag.y=e.clientY;}else if(drag.kind==='transform'&&selected){const factor=.012*Math.max(1,camera.position[1]/4);checkpointOnce();if(tool==='move'){const snap=v=>window.PCPS&&window.PCPS.snapValue?window.PCPS.snapValue(v,'position'):v;selected.setPosition(snap(drag.start[0]+dx*factor),Math.max(.05,snap(drag.start[1]-dy*factor)),snap(drag.start[2]));}else if(tool==='rotate'){const e=(selected._studioEuler||[0,0,0]).slice();e[1]+=dx*.01;const deg=window.PCPS&&window.PCPS.snapValue?window.PCPS.snapValue(e[1]*180/Math.PI,'rotation'):e[1]*180/Math.PI;e[1]=deg*Math.PI/180;selected.setRotation(...e);selected._studioEuler=e;}else if(tool==='scale'){const s=Array.from(drag.start);const f=Math.max(.05,1+dx*.01);selected.setScale(Math.max(.05,s[0]*f),Math.max(.05,s[1]*f),Math.max(.05,s[2]*f));}syncInspector();mark();}});
let dragCheckpoint=false;function checkpointOnce(){if(!dragCheckpoint){checkpoint();dragCheckpoint=true;}}canvas.addEventListener('pointerup',()=>{drag=null;dragCheckpoint=false;});canvas.addEventListener('pointercancel',()=>{drag=null;dragCheckpoint=false;});canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('keydown',e=>{keys[e.code]=true;if(['Space','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault();const k=e.key.toLowerCase(),isField=e.target.matches('input,textarea,select,[contenteditable="true"]');if(isField&&!((e.ctrlKey||e.metaKey)&&k==='s'))return;if(e.altKey){if(k==='1')setTool('select');if(k==='2')setTool('move');if(k==='3')setTool('rotate');if(k==='4')setTool('scale');}if(k==='escape')drag=null;if((e.ctrlKey||e.metaKey)&&k==='s'){e.preventDefault();save();}if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();$('#undo').click();}if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();$('#redo').click();}if(k==='delete'||k==='backspace'){if(selected)$('#delete').click();}});window.addEventListener('keyup',e=>keys[e.code]=false);
function syncInspector(){if(!selected)return;[['position',selected.position],['rotation',selected._studioEuler||[0,0,0]],['scale',selected.scale]].forEach(([key,v])=>$$(`[data-transform="${key}"]`).forEach(el=>el.value=key==='rotation'?(v[+el.dataset.axis]*180/Math.PI).toFixed(1):v[+el.dataset.axis].toFixed(2)));}
engine.onUpdate=(dt)=>{const speed=keys.ShiftLeft||keys.ShiftRight?9:4;const f=(keys.KeyW?1:0)-(keys.KeyS?1:0),r=(keys.KeyD?1:0)-(keys.KeyA?1:0);if(cameraMode==='free'){const sy=Math.sin(yaw),cy=Math.cos(yaw),len=Math.hypot(f,r);if(f||r){camera.position[0]+=(-sy*f+cy*r)/len*speed*dt;camera.position[2]+=(-cy*f-sy*r)/len*speed*dt;}if(keys.Space)camera.position[1]+=speed*dt;if(keys.ControlLeft||keys.KeyC)camera.position[1]-=speed*dt;camera.yaw=yaw;camera.pitch=pitch;}else{if(f||r){const sy=Math.sin(yaw),cy=Math.cos(yaw),len=Math.hypot(f,r);avatar.x+=(-sy*f+cy*r)/len*speed*dt;avatar.z+=(-cy*f-sy*r)/len*speed*dt;}cameraUpdate();}};
// Load a project file by dropping a .pcps JSON document into the workspace.
canvas.addEventListener('dragover',e=>e.preventDefault());canvas.addEventListener('drop',async e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(d.format!=='pcps-project'||!Array.isArray(d.objects))throw Error('Not a Prop Studio project');checkpoint();restore(d.objects);toast('Project loaded');}catch(err){toast('Could not load that project file');}});
// Browser-native project persistence: autosave a compact scene snapshot in IndexedDB when available.
let db=null;try{const startupRevision=editRevision,req=indexedDB.open('PortCalderPropStudio',1);req.onupgradeneeded=()=>req.result.createObjectStore('projects');req.onsuccess=()=>{db=req.result;try{const tx=db.transaction('projects','readonly'),get=tx.objectStore('projects').get('autosave');get.onsuccess=()=>{if(Array.isArray(get.result)&&!dirty&&editRevision===startupRevision){restore(get.result);dirty=false;$('#saveState').textContent='Recovered local autosave';toast('Recovered local autosave');}};}catch(_){}};}catch(_){}
setInterval(()=>{if(!dirty||!db)return;const revision=editRevision;try{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(snapshot(),'autosave');tx.oncomplete=()=>{if(editRevision===revision){dirty=false;$('#saveState').textContent='Autosaved locally';}};tx.onerror=()=>toast('Local autosave failed; use Save project');tx.onabort=()=>toast('Local autosave was interrupted; use Save project');}catch(_){toast('Local autosave unavailable; use Save project');}},12000);
camera.position.set([0,4,9]);camera.lookAt(0,0,0);yaw=camera.yaw;pitch=camera.pitch;cameraUpdate();setTool('select');select(starter);window.PCPS={engine,scene,camera,renderer,objects,avatar,avatarRoot,avatarParts,lowPowerDevice,getSelected:()=>selected,select,pick,mark,checkpoint,snapshot,renderTree,syncInspector,cameraUpdate,setCamera,setTool,getCameraMode:()=>cameraMode,getTool:()=>tool,setOrientation:(nextYaw,nextPitch)=>{yaw=nextYaw;pitch=nextPitch;cameraUpdate();},add,spawnPosition};engine.start();
})();
