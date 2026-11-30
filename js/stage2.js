'use strict';
(function(){
 const A=window.PCPS;if(!A)return;const $=s=>document.querySelector(s),canvas=$('#view');
 let snap=true,step=.25,angle=15,selection=A.getSelected()?[A.getSelected()]:[],groupId=1,locked=false,speed=12,phase=0,playerY=0,vy=0;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const snapValue=(v,k)=>snap&&Number.isFinite(v)?Math.round(v/(k==='rotation'?angle:step))*(k==='rotation'?angle:step):v;A.snapValue=snapValue;
 const tools=document.createElement('div');tools.id='stage2-tools';tools.innerHTML='<span class="pc-tools-label">EDIT</span><label class="pc-check"><input id="pc-snap" type="checkbox" checked> Snap</label><select id="pc-grid" aria-label="Grid step"><option value=".1">0.1</option><option value=".25" selected>0.25</option><option value=".5">0.5</option><option value="1">1</option></select><i></i><button id="pc-group">Group</button><button id="pc-ungroup">Ungroup</button><i></i><select id="pc-quality" aria-label="Graphics quality"><option value="auto">Auto</option><option value="performance">Performance</option><option value="balanced">Balanced</option><option value="quality">Quality</option></select><button id="pc-lock" hidden>Lock mouse</button><small id="pc-count">1 selected</small>';document.body.append(tools);
 const gizmo=document.createElement('div');gizmo.id='pc-transform-gizmo';gizmo.innerHTML='<div class="pc-axis-line" data-axis="x"><span></span><button data-axis="x">X</button></div><div class="pc-axis-line" data-axis="y"><span></span><button data-axis="y">Y</button></div><div class="pc-axis-line" data-axis="z"><span></span><button data-axis="z">Z</button></div>';document.body.append(gizmo);
 const lines={};gizmo.querySelectorAll('.pc-axis-line').forEach(e=>lines[e.dataset.axis]=e);
 const axes={x:[1,0,0],y:[0,1,0],z:[0,0,1]};
 function setSel(nodes,active){selection=[...new Set(nodes.filter(n=>n&&A.objects.includes(n)))];const current=active&&selection.includes(active)?active:(selection.at(-1)||null);A.select(current);$('#pc-count').textContent=selection.length+' selected';$('#pc-group').disabled=selection.length<2;$('#pc-ungroup').disabled=!selection.some(n=>n._pcGroup);}
 function members(n){return n&&n._pcGroup?A.objects.filter(x=>x._pcGroup===n._pcGroup):[n];}
 canvas.addEventListener('pointerdown',e=>{if(e.button!==0||!e.shiftKey)return;const n=A.pick(e.clientX,e.clientY);if(!n)return;e.preventDefault();e.stopImmediatePropagation();const m=members(n);if(m.every(x=>selection.includes(x)))setSel(selection.filter(x=>!m.includes(x)),n);else setSel([...selection,...m],n);},true);
 $('#pc-group').onclick=()=>{if(selection.length<2)return;A.checkpoint();let id;do{id='pc-group-'+groupId++;}while(A.objects.some(n=>n._pcGroup===id));selection.forEach(n=>n._pcGroup=id);A.mark();setSel(selection);};
 $('#pc-ungroup').onclick=()=>{const ids=new Set(selection.map(n=>n._pcGroup).filter(Boolean));if(!ids.size)return;A.checkpoint();A.objects.forEach(n=>{if(ids.has(n._pcGroup))n._pcGroup=null;});A.mark();setSel(selection);};
 $('#pc-snap').onchange=e=>snap=e.target.checked;$('#pc-grid').onchange=e=>step=+e.target.value||.25;
 $('#pc-quality').onchange=e=>{const v=e.target.value,r=A.renderer;if(v==='auto'){A.engine.adaptiveResolution=true;r.renderScale=A.lowPowerDevice?.66:.82;}else{A.engine.adaptiveResolution=false;r.renderScale={performance:.56,balanced:.74,quality:.92}[v];}r.resize();};
 function cameraBasis(){const c=A.camera,sy=Math.sin(c.yaw),cy=Math.cos(c.yaw),sp=Math.sin(c.pitch),cp=Math.cos(c.pitch);return{forward:[-sy*cp,sp,-cy*cp],right:[cy,0,-sy],up:[sy*sp,cp,cy*sp]};}
 function project(p){const c=A.camera,rect=canvas.getBoundingClientRect(),d=[p[0]-c.position[0],p[1]-c.position[1],p[2]-c.position[2]],b=cameraBasis(),dot=(a,v)=>a[0]*v[0]+a[1]*v[1]+a[2]*v[2],depth=dot(d,b.forward);if(depth<.2)return null;const focal=rect.height/(2*Math.tan(c.fov/2));return{x:rect.left+rect.width/2+dot(d,b.right)*focal/depth,y:rect.top+rect.height/2-dot(d,b.up)*focal/depth,depth};}
 let gd=null;
 function drawGizmo(){
  const mode=A.getTool();
  if(!selection.length||!['move','rotate','scale'].includes(mode)){gizmo.style.display='none';return;}
  const pivot=[0,0,0];
  selection.forEach(n=>{pivot[0]+=n.position[0];pivot[1]+=n.position[1];pivot[2]+=n.position[2];});
  pivot.forEach((_,i)=>pivot[i]/=selection.length);
  const origin=project(pivot),rect=canvas.getBoundingClientRect();
  if(!origin||origin.depth>60){gizmo.style.display='none';return;}
  const pad=72,anchorX=clamp(origin.x,rect.left+pad,rect.right-pad),anchorY=clamp(origin.y,rect.top+pad,rect.bottom-pad);
  gizmo.style.display='block';gizmo.style.left=anchorX+'px';gizmo.style.top=anchorY+'px';
  const basis=cameraBasis(),cameraDelta=[pivot[0]-A.camera.position[0],pivot[1]-A.camera.position[1],pivot[2]-A.camera.position[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const depth=origin.depth,rightDepth=dot(cameraDelta,basis.right),upDepth=dot(cameraDelta,basis.up),focal=rect.height/(2*Math.tan(A.camera.fov/2)),axisLength=54;
  Object.keys(axes).forEach(key=>{
    const axis=axes[key],el=lines[key],axisDepth=dot(axis,basis.forward);
    const pxPerUnitX=focal*(dot(axis,basis.right)*depth-rightDepth*axisDepth)/(depth*depth);
    const pxPerUnitY=-focal*(dot(axis,basis.up)*depth-upDepth*axisDepth)/(depth*depth);
    const pxPerUnit=Math.hypot(pxPerUnitX,pxPerUnitY);
    if(!Number.isFinite(pxPerUnit)||pxPerUnit<3.5){el.style.display='none';return;}
    const sx=pxPerUnitX/pxPerUnit,sy=pxPerUnitY/pxPerUnit;
    el.style.display='block';el.style.width=axisLength+'px';el.style.transform='rotate('+Math.atan2(sy,sx)+'rad)';
    el.querySelector('button').style.left=axisLength+'px';
    el.dataset.dx=String(sx);el.dataset.dy=String(sy);el.dataset.pixelsPerUnit=String(pxPerUnit);
  });
 }
 gizmo.querySelectorAll('button').forEach(b=>b.onpointerdown=e=>{const el=lines[b.dataset.axis];if(el.style.display==='none')return;e.preventDefault();e.stopPropagation();const dx=+el.dataset.dx,dy=+el.dataset.dy,ppu=+el.dataset.pixelsPerUnit;if(!Number.isFinite(ppu)||ppu<3.5)return;gd={axis:b.dataset.axis,mode:A.getTool(),x:e.clientX,y:e.clientY,nx:dx,ny:dy,pixelsPerUnit:ppu,nodes:selection.slice(),before:selection.map(n=>({p:Array.from(n.position),s:Array.from(n.scale),r:(n._studioEuler||[0,0,0]).slice()}))};A.checkpoint();try{b.setPointerCapture(e.pointerId);}catch(_){}});
 window.addEventListener('pointermove',e=>{if(!gd)return;const d=gd,px=(e.clientX-d.x)*d.nx+(e.clientY-d.y)*d.ny,amount=px/d.pixelsPerUnit,i={x:0,y:1,z:2}[d.axis];d.nodes.forEach((n,j)=>{const b=d.before[j];if(d.mode==='move'){const p=b.p.slice();p[i]=snapValue(p[i]+amount,'position');n.setPosition(...p);}else if(d.mode==='rotate'){const r=b.r.slice();r[i]=snapValue(r[i]*180/Math.PI+px*.7,'rotation')*Math.PI/180;n.setRotation(...r);n._studioEuler=r;}else{const s=b.s.slice();s[i]=Math.max(.05,b.s[i]*(1+px/100));n.setScale(...s);}});A.syncInspector();A.mark();});
 window.addEventListener('pointerup',()=>gd=null);window.addEventListener('pointercancel',()=>gd=null);
 const lock=$('#pc-lock');function lockState(){locked=document.pointerLockElement===canvas;lock.hidden=A.getCameraMode()!=='first';lock.textContent=locked?'Mouse locked · Esc':'Lock mouse';}
 lock.onclick=()=>{if(locked)document.exitPointerLock();else try{const result=canvas.requestPointerLock();if(result&&result.catch)result.catch(()=>{});}catch(_){}};
 document.addEventListener('pointerlockchange',lockState);
 window.addEventListener('mousemove',e=>{if(!locked||A.getCameraMode()!=='first')return;const nextYaw=A.camera.yaw-e.movementX*.0024,nextPitch=clamp(A.camera.pitch-e.movementY*.0024,-1.48,1.48);A.setOrientation(nextYaw,nextPitch);});
 window.addEventListener('keydown',e=>{if(e.code==='Escape'&&locked)document.exitPointerLock();});
 canvas.addEventListener('wheel',e=>{if(A.getCameraMode()==='free')speed=clamp(speed*Math.pow(1.0012,-e.deltaY),2,180);},{passive:true});
 const held=new Set(),pressed=new Set();function typing(){return /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');}
 window.addEventListener('keydown',e=>{if(!typing()){held.add(e.code);if(!e.repeat)pressed.add(e.code);}});window.addEventListener('keyup',e=>{held.delete(e.code);pressed.delete(e.code);});window.addEventListener('blur',()=>held.clear());
 function animate(moving,dt){const p=A.avatarParts;if(!p)return;phase=moving?phase+dt*8.5:phase*(1-Math.min(1,dt*7));const swing=moving?Math.sin(phase)*.48:0;p.leftArm.setRotation(swing,0,-.04);p.rightArm.setRotation(-swing,0,.04);p.leftLeg.setRotation(-swing*.82,0,0);p.rightLeg.setRotation(swing*.82,0,0);}
 A.engine.onUpdate=dt=>{const active=A.getSelected();if(active&&A.objects.includes(active)&&!selection.includes(active))setSel(members(active),active);else if((!active||!A.objects.includes(active))&&selection.length)setSel([]);else if(selection.some(n=>!A.objects.includes(n)))setSel(selection.filter(n=>A.objects.includes(n)));const mode=A.getCameraMode(),fast=held.has('ShiftLeft')||held.has('ShiftRight'),f=(held.has('KeyW')?1:0)-(held.has('KeyS')?1:0),r=(held.has('KeyD')?1:0)-(held.has('KeyA')?1:0),yaw=A.camera.yaw;if(mode==='free'){let x=-Math.sin(yaw)*f+Math.cos(yaw)*r,z=-Math.cos(yaw)*f-Math.sin(yaw)*r,y=(held.has('Space')?1:0)-(held.has('KeyC')||held.has('ControlLeft')?1:0),l=Math.hypot(x,y,z);if(l){const s=speed*(fast?3:1)*dt/l;A.camera.position[0]+=x*s;A.camera.position[1]+=y*s;A.camera.position[2]+=z*s;A.cameraUpdate();}}else{let x=-Math.sin(yaw)*f+Math.cos(yaw)*r,z=-Math.cos(yaw)*f-Math.sin(yaw)*r,l=Math.hypot(x,z),moving=l>0;if(l){const s=(fast?7.2:4.8)*dt/l;A.avatar.x+=x*s;A.avatar.z+=z*s;}if(mode==='first'&&pressed.has('Space')&&playerY<=0.001)vy=6.4;vy-=19.5*dt;playerY=Math.max(0,playerY+vy*dt);if(!playerY&&vy<0)vy=0;A.avatar.y=playerY;A.cameraUpdate();animate(moving,dt);}drawGizmo();pressed.clear();};
 document.querySelectorAll('[data-camera]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.camera==='first')setTimeout(()=>{lock.hidden=false;},0);else{if(locked)document.exitPointerLock();lock.hidden=true;}}));
 setSel(selection);lockState();
})();