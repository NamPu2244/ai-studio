import * as THREE from 'three';
import { board, cut, paint, trace } from './paper-cutouts.js';
import { makeMatteMat, mulberry32 } from './diorama_kit.js';

export const PAPER_WEATHER_PROFILES=Object.freeze({
  rain:Object.freeze({lean:.083,wind:.19,leaves:0,flag:.49}),
  breeze:Object.freeze({lean:.078,wind:.18,leaves:3,flag:.43}),
  gust:Object.freeze({lean:.248,wind:.72,leaves:16,flag:.92}),
  leaves:Object.freeze({lean:.119,wind:.32,leaves:30,flag:.57}),
});


// Compose one still weather state. Call on a fresh scene, once; the scene owns allocated meshes.
export function installPaperWeather(scene, {camera, trees=[], grass=[], mode='breeze', materials={}, time=.74, windStrength, windDirection=1, rainDensity, leafCount} = {}) {
  const direction=windDirection<0?-1:1;
  const kraft=materials.kraft || makeMatteMat('#a87a50','#c09361','#7f5c40',91);
  const rawEdge=materials.rawEdge || makeMatteMat('#c7a983','#dbc5a2','#997b5b',92);
  function pos(mesh,x,y,z,parent=scene) {
    mesh.position.set(x,y,z);
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function box(parent,w,h,d,x,y,z,mat,edge) {
    return pos(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),[edge,edge,edge,edge,mat,mat]),x,y,z,parent);
  }
function atmosphereCard(canvas,w,h,x,y,z,opacity,mode) {
  const mesh=board(scene,canvas,w,h,x,y,z);
  const map=mesh.material.map;
  mesh.material.dispose();
  mesh.material=new THREE.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,alphaTest:.025,side:THREE.DoubleSide,
    opacity,fog:mode!=='near',
  });
  mesh.castShadow=false;mesh.receiveShadow=false;
  return mesh;
}

function weatherFlag(profile,t) {
  const pivot=new THREE.Group();
  pivot.position.set(-3.34,.025,.80);
  scene.add(pivot);
  box(pivot,.071,1.78,.068,0,.88,0,kraft,rawEdge);
  const fabric=paint(460,255,g=>{
    const shape='M37 74 Q134 34 209 76 Q299 118 411 49 L391 135 429 178 Q306 233 215 170 Q130 125 43 175Z';
    cut(g,shape,'#b57b54',17);
    trace(g,'M46 85 Q128 55 203 96 Q301 150 392 74 L382 93 Q294 160 202 115 Q130 77 46 115Z','#d7a86b');
    trace(g,'M78 122 L104 95 L133 106 L110 134Z','#e6c79a');
  },1913);
  const ribbon=board(pivot,fabric,.78,.432,.36,1.47,.03,.08);
  ribbon.rotation.z=-.45+profile.flag*.51+Math.sin(t*1.7)*profile.wind*.09;
  ribbon.rotation.y=.1+Math.sin(t*2.4)*profile.wind*.22;
  ribbon.position.y=1.53+profile.flag*.10;
  if(profile.flag<.5){ribbon.position.x=.305;ribbon.rotation.z-=.13;}
  if (direction<0) {
    ribbon.position.x *= -1;
    ribbon.rotation.z *= -1;
    ribbon.scale.x *= -1;
  }
}

function airborneLeaf(warm,i) {
  const hues=warm?
    [['#bd7850','#e3b36f'],['#a95348','#cd8057'],['#d2aa62','#e7c783'],['#8c8654','#b0a96a']]:
    [['#759364','#9bb17d'],['#8f935b','#b7b875'],['#b08456','#d0a56e']];
  const [base,vein]=hues[i%hues.length];
  return paint(190,105,g=>{
    const leaf='M9 77 Q33 51 51 34 Q94 9 170 22 Q175 53 152 72 Q119 95 63 88 Q39 85 9 77Z';
    cut(g,leaf,base,11);
    trace(g,'M28 77 Q80 52 158 28 L155 35 Q87 59 51 78Z',vein);
    trace(g,'M71 59 83 41 94 36 83 57Z M111 46 126 33 136 31 121 44Z',vein);
  },1017+i);
}

function windLeaves(count,falling,gust,t) {
  const variants=Array.from({length:4},(_,i)=>airborneLeaf(falling,i));
  const r=mulberry32(26221);
  const keys=falling?
    [[-4.3,2.95,.4],[-3.0,2.40,1.2],[-2.0,1.83,1.3],[-.72,2.72,-1.0],[1.1,2.38,1.0],[2.17,1.46,1.7],[3.0,2.7,-.8],[3.6,1.2,.95]]:
    [[-3.7,1.44,1.25],[-.87,1.86,2.15],[2.81,1.52,1.66],[3.77,1.85,.66]];
  const palette=falling?4:3;
  for(let i=0;i<count;i++){
    const pinned=keys[i%keys.length];
    const start=i<keys.length ? pinned : [
      (r()-.5)*8.7,.35+r()*(falling?2.7:2.2),r()*5.7-2.8,
    ];
    const wobble=(Math.sin(t*.74)*.14)*((i%3)-1);
    const x=direction*(start[0]+wobble+((gust?1.06:.18)*t*.19));
    const y=start[1]+Math.sin(t*1.1+i*.9)*.12;
    const z=start[2];
    const scale=(i<keys.length?.285:.126+r()*.24)*(falling?1.02:.82);
    const leaf=board(scene,variants[i%palette],scale,scale*.55,x,y,z,.08);
    leaf.castShadow=false;
    leaf.rotation.set(-.14+Math.sin(i*7.1+t)*.7, .30+Math.cos(i*1.88+t)*.63,
      (falling?-i*.70:(i%3-1)*.46)+Math.sin(t*2.1+i)*.26);
  }
}

function rings(count, gust, t) {
  const r=mulberry32(831);
  for(let i=0;i<count;i++){
    const x=(r()-.5)*2.75,z=.95+r()*4.7;
    const phase=(.19+t*.59+r())%1;
    const radius=.047+phase*(gust?.22:.16);
    const ring=pos(new THREE.Mesh(new THREE.RingGeometry(radius*.94,radius,28),
      new THREE.MeshBasicMaterial({color:'#dce6dc',transparent:true,opacity:(1-phase)*.53,side:THREE.DoubleSide,depthWrite:false})),
      x,-.043+((i%3)*.001),z);
    ring.rotation.x=-Math.PI/2;ring.scale.y=gust?.69:.92;
    ring.castShadow=false;
  }
}

function curtainTexture(seed,drops,tilt) {
  const r=mulberry32(seed);
  return paint(940,870,g=>{
    for(let i=0;i<drops;i++){
      const x=16+r()*902,y=15+r()*795,l=12+r()*46;
      const sweep=tilt*l;
      g.strokeStyle=i%5===0?'#dbe8e0':'#c4dbe1';
      g.globalAlpha=.18+r()*.43;
      g.lineWidth=.9+r()*2.1;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+sweep,y+l);g.stroke();
    }
    g.globalAlpha=1;
  },seed+111);
}

function renderRain(t,rainScale) {
  const sheets=[
    {x:-.32,y:2.2,z:-2.35,w:12.7,h:7.05,d:135,alpha:.56},
    {x:-.20,y:2.02,z:1.35,w:11.45,h:6.6,d:145,alpha:.68},
    {x:.2,y:2.03,z:3.6,w:9.2,h:5.9,d:83,alpha:.58},
  ];
  for(const [i,s] of sheets.entries()){
    const sheet=atmosphereCard(curtainTexture(1880+i,Math.round(s.d*rainScale),.30*direction),s.w,s.h,s.x+.10*t*direction,s.y,s.z,s.alpha,'near');
    sheet.rotation.y=camera.rotation.y*.34;
    sheet.renderOrder=5+i;
  }
  rings(Math.round(34*rainScale),false,t);
  const r=mulberry32(481);
  for(let i=0;i<Math.round(15*rainScale);i++){
    const x=(r()-.5)*2.7,y=-.02,z=.96+r()*4.8;
    const v=pos(new THREE.Mesh(new THREE.SphereGeometry(.014+r()*.012,8,5),
      new THREE.MeshBasicMaterial({color:'#d7e4e5',transparent:true,opacity:.38+r()*.27})),x,y,z);
    v.scale.y=1.55;v.castShadow=false;
  }
}

function waterRuffles(t,gust) {
  const r=mulberry32(784);
  const alpha=gust?.32:.18;
  for(let i=0;i<(gust?21:7);i++){
    const x=(r()-.5)*2.74,z=.7+r()*6;
    const line=pos(new THREE.Mesh(new THREE.PlaneGeometry((gust?.22:.13)+r()*.31,.016+r()*.013),
      new THREE.MeshBasicMaterial({color:gust?'#d4e2df':'#ccdfdc',transparent:true,opacity:alpha*(.44+r()*.5),depthWrite:false})),
      x,-.039,z+.047*Math.sin(t+i));
    line.rotation.x=-Math.PI/2;
    line.rotation.z=-.07;
    line.castShadow=false;
  }
}

function applyBridgeWeather(t) {
  const base=PAPER_WEATHER_PROFILES[mode] || PAPER_WEATHER_PROFILES.breeze;
  const force=Number.isFinite(windStrength)?Math.max(0,windStrength):base.wind;
  const ratio=force/base.wind;
  const p={...base,wind:force,lean:base.lean*ratio,flag:Math.min(1,base.flag*ratio)};
  const rain=Number.isFinite(rainDensity)?Math.min(2,Math.max(0,rainDensity)):(mode==='rain'?1:0);
  const count=Number.isFinite(leafCount)?Math.max(0,Math.min(80,Math.trunc(leafCount))):p.leaves;
  for (const [i,group] of trees.entries()) {
    const influence=.77+.21*Math.sin(2.4*i);
    group.rotation.z=-direction*p.lean*influence+Math.sin(t*2.17+i)*p.wind*.033;
  }
  for(const [i,{card,x,y,z,angle}] of grass.entries()){
    const lean=p.lean*1.86+Math.sin(t*2.6+i)*p.wind*.14;
    card.rotation.z=angle-lean*direction;
    card.position.set(x+Math.sin(lean)*y*direction,Math.cos(lean)*y,z);
  }
  weatherFlag(p,t);
  if(rain>0)renderRain(t,rain);
  else waterRuffles(t,mode==='gust');
  if(count>0)windLeaves(count,mode==='leaves',mode==='gust',t);
}


  applyBridgeWeather(time);
}
