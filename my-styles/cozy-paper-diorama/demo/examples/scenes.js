import { installPaperWeather } from '../engine/paper-weather.js';
import * as THREE from 'three';
import { createChibiActor } from '../engine/chibi_actor.js';
import { addFloatingMotes, createMoodRig, makeMatteMat, mulberry32 } from '../engine/diorama_kit.js';
import { makeCozyPost } from '../engine/paper-post.js';
import { createPaperActor, PAPER_CAST } from '../engine/paper-actor.js';
import { shadePaperLayer, addPaperEdge } from '../engine/paper-depth.js';
import { paint, trace, cut, board, treeTrunk, treeCrown, offshoot, grass } from '../engine/paper-cutouts.js';

const W=innerWidth,H=innerHeight;
const scene=new THREE.Scene();
const choice=new URLSearchParams(location.search).get('scene') || 'market';
const params = new URLSearchParams(location.search);
const weatherMode = params.get('weather');
const referenceEdition = params.get('edition') === 'reference';
const acting = params.get('view') === 'performance' || (!params.has('view') && !params.has('scene') && !params.has('weather') && !referenceEdition);
const deeperPaper = !referenceEdition && params.get('depth') !== 'classic';
const actorChoices = new Map();
const weatherTrees=[];
const weatherGrass=[];

const camera=new THREE.PerspectiveCamera(33,W/H,.2,85);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(1);
renderer.setSize(W,H);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.outputColorSpace=THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const post=makeCozyPost(renderer,scene,camera,W,H,{ssaa:1.35,ao:true,aoRadius:.48,tiltAmt:2.4,tiltW:.20,tiltF:.30,grainAmt:.009});
const rig=createMoodRig(scene,renderer,post);
const moods={market:'dawn',bridge:'mist',tea:'night'};
rig.apply(weatherMode==='rain'?'storm':moods[choice]);
scene.fog.density = weatherMode==='rain'?.028:choice==='market'?.013:choice==='bridge'?.019:.023;
post.vig.uniforms.sat.value *= choice==='bridge'?1.09:1.05;
if (choice==='market') rig.key.intensity *= 1.11;

rig.hemi.intensity *= 1.05;
rig.frontFill.intensity *= choice==='tea'?1.28:.92;
post.bloom.strength *= choice==='tea'?.67:.43;
post.vig.uniforms.halation.value *= .53;
post.vig.uniforms.amt.value *= .68;
const tint={
 market:{field:['#8b9a63','#aeb482','#617450'],hills:['#82916b','#9ea47b','#5f765c'],path:['#c5a083','#dfbf96','#aa896e']},
 bridge:{field:['#668072','#8da08c','#4c655f'],hills:['#789388','#8da1a0','#536e71'],path:['#ad9d8e','#c8ba9e','#84766c']},
 tea:{field:['#b8bdc4','#d7d5cf','#838fa2'],hills:['#9baaba','#c3c4c5','#687b9b'],path:['#bdb4b0','#e2d5c6','#8b8f9f']},
}[choice];

let seed=154;
function matte(colors,wrinkles=false) {
  return makeMatteMat(...colors,++seed,{streaks:wrinkles,bumpScale:wrinkles?.031:.019});
}
const fieldMat=matte(tint.field);
const pathMat=matte(tint.path);
const hillMat=matte(tint.hills);
const kraft = matte(['#a87a50','#c09361','#7f5c40'],true);
const rawEdge=matte(['#c7a983','#dbc5a2','#997b5b'],true);
const darkKraft=matte(['#7b5241','#9c6e52','#563d39'],true);
const offWhite=matte(['#ecdab6','#fff2cf','#bca382']);
const indigo=matte(['#405879','#68849b','#314459']);
const rust=matte(['#a75246','#cc7c58','#763d40']);
const gold=matte(['#bd904a','#e1b770','#997241']);
const snow=matte(['#dad5ca','#f3ecde','#a2aabf']);
const palette=[matte(['#bc6653','#e99463','#9a4844']),matte(['#d7a144','#f3bf5e','#9d7546']),
               matte(['#7e934e','#a7b163','#55663b']),matte(['#ae7965','#c38866','#895850'])];

function pos(mesh,x,y,z,parent=scene) {
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function box(parent,w,h,d,x,y,z,mat,edge=null) {
  return pos(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),
    edge?[edge,edge,edge,edge,mat,mat]:mat),x,y,z,parent);
}
function strip(parent,a,b,w,t,mat,edge=rawEdge) {
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),dir=end.clone().sub(start);
  const center=start.clone().addScaledVector(dir,.5);
  const panel=box(parent,w,dir.length(),t,center.x,center.y,center.z,mat,edge);
  panel.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());
  return panel;
}

function bulge(x,z,rx,ry,rz,mat=hillMat) {
  const v=pos(new THREE.Mesh(new THREE.SphereGeometry(1,28,20),mat),x,-ry*.53,z);
  v.scale.set(rx,ry,rz);return v;
}

function terrain(w,d,x,z) {
  const floor=pos(new THREE.Mesh(new THREE.PlaneGeometry(w,d,24,36),fieldMat),x,-.022,z);
  floor.rotation.x=-Math.PI/2;floor.castShadow=false;
  return floor;
}

function irregularPath(xs) {
  const outline = new THREE.Shape(xs.map(([x,z])=>new THREE.Vector2(x,-z)));
  const mesh = pos(new THREE.Mesh(new THREE.ShapeGeometry(outline),pathMat),0,-.004,0);
  mesh.rotation.x=-Math.PI/2;mesh.castShadow=false;
}

function papershape(variant=0,rim=true) {
  return paint(515,575,g=>{
    const silhouette='M49 519 77 436 43 430 100 356 68 346 123 278 90 265 155 191 125 183 194 109 253 37 309 114 375 179 343 193 408 266 378 281 435 350 401 364 465 428 433 439 469 520 294 516 286 560 225 560 218 519Z';
    const bases=['#4b726e','#647861','#577e87'];
    if(rim)cut(g,silhouette,bases[variant%3],20);
    else trace(g,silhouette,bases[variant%3]);
    trace(g,'M120 237 244 80 278 99 301 151 338 172 287 172 244 159 221 184 181 184Z',choice==='tea'?'#ced4d3':'#77987e');
    trace(g,'M85 340 151 278 195 272 226 222 319 234 373 267 355 275 300 260 266 283 226 275 190 298 147 302Z',choice==='tea'?'#e4e5db':'#8ba28a');
    trace(g,'M81 428 145 371 216 370 250 337 343 352 404 393 382 416 331 401 274 414 234 391 188 411 138 402Z',choice==='tea'?'#b9cdcc':'#6f9787');
    trace(g,'M221 523 227 556 285 554 286 522Z','#8a6756');
  },730+variant);
}

function tree(x,z,s,kind=0,y=0) {
  const group=new THREE.Group();group.position.set(x,y,z);group.rotation.y=.15+Math.sin(x*3)*.19;
  scene.add(group);
  weatherTrees.push(group);
  if(choice==='tea'||kind===4){
    const b=board(group,papershape(Math.abs(Math.round(x))%3),s*2.08,s*2.72,0,s*1.30,.03,.09);
    b.rotation.z=.027*Math.sin(x);
    const back=board(group,papershape(0,false),s*1.89,s*2.71,.1,s*1.30,-.105,.04);
    if (deeperPaper) {
      b.rotation.z = 0;
      back.position.x += .067 * s;
      shadePaperLayer(back,b,{offsetX:.058*s,offsetY:-.12*s,blur:.038*s,opacity:.46});
      addPaperEdge(b,.025*s);
    } else back.rotation.z=-.05;
  }else{
    const trunk=board(group,treeTrunk(),.88*s,1.72*s,0,.78*s,0,.08);
    const rear=board(group,treeCrown(kind,true,false),s*2.26,s*1.74,.03,s*1.92,-.08,.04);
    const crown=board(group,treeCrown(kind,false,true),s*2.16,s*1.68,0,s*1.9,.05,.08);
    const leaves=board(group,offshoot(kind,true),s*.77,s*.55,-.30*s,s*1.92,.10,.09);
    if (deeperPaper) {
      rear.position.z -= .02 * s;
      leaves.position.z += .045 * s;
      shadePaperLayer(rear,crown,{offsetX:.052*s,offsetY:-.085*s,blur:.025*s,opacity:.43});
      shadePaperLayer(crown,leaves,{offsetX:.047*s,offsetY:-.075*s,blur:.023*s,opacity:.46});
      shadePaperLayer(trunk,crown,{offsetX:.055*s,offsetY:-.103*s,blur:.037*s,opacity:.36});
      addPaperEdge(crown,.024*s);
      addPaperEdge(leaves,.014*s);
    }
  }
  return group;
}

function grasses(points, snowy=false){
  const colors=snowy?['#688274','#748b7c','#6d8386']:['#68814d','#809063','#749168'];
  for(const [i,[x,z,size]] of points.entries()) {
    const g=board(scene,grass(colors[i%3],i%5===1&&!snowy),size*.8,size,x,size*.41,z,.07);
    g.rotation.y=Math.sin(i*2.1)*.36;g.rotation.z=Math.sin(i*7)*.12;
    weatherGrass.push({card:g,x,y:size*.41,z,angle:g.rotation.z});
  }
}

function person(x,z,variant,opts={}) {
  const lead=variant==='lead';
  if (!referenceEdition) {
    const scale = opts.scale || 1.09;
    const look = lead ? PAPER_CAST.keeper : PAPER_CAST.traveler;
    const actorLook = { ...look, prop: acting && lead ? null : opts.prop ?? look.prop };
    const actor = createPaperActor(scene, actorLook,{x, y:(opts.y || 0) + .044, z, scale, camera});
    if (!acting) actor.update(.41,{heading:opts.yaw ?? .22, expression:opts.face === 'curious' ? 'surprised' : opts.face});
    const base=pos(new THREE.Mesh(new THREE.CylinderGeometry(.285,.30,.048,26),[rawEdge,kraft,darkKraft]),0,-.02,0,actor.group);
    base.scale.z = .70;
    actorChoices.set(lead ? 'hero' : 'traveler', { actor, x, z, scale });
    return actor;
  }
  const actor=createChibiActor(scene,{
    x,z,scale:opts.scale||1.09,rimWidth:9,
    hatStyle:lead?'wizard':'beret',hatColor:lead?'#58826e':'#b96e5c',
    capeColor:lead?'#649078':'#6b80a3',scarfColor:lead?'#de7658':'#d8b061',
    hairColor:lead?'#754635':'#5f4136',prop:opts.prop|| (lead?'lanternStaff':'book'),
    carryLight:lead&&opts.light!==false,expression:opts.face||'happy',
  });
  actor.group.position.y=(opts.y||0)+.02;
  actor.group.rotation.y=opts.yaw??.22;
  actor.update(.41,{facing:opts.facing||1,walk:0,lanternMult:opts.light===false?.05:choice==='tea'?1.65:choice==='bridge'?.92:.66});
  const foot=pos(new THREE.Mesh(new THREE.CylinderGeometry(.285,.30,.048,26),[rawEdge,kraft,darkKraft]),x,(opts.y||0)+.019,z);
  foot.scale.z=.70;
  return actor;
}

function groundPatches(style){
  if(style==='market'){
    terrain(50,50,0,0);
    irregularPath([[-5.8,5.5],[-5.4,1],[-4.3,-2.7],[-1.8,-4.2],[1.9,-4.5],[4.8,-2.8],[5.7,1.5],[5.5,6.0]]);
    bulge(-6.8,-2.2,3.4,.95,3.7);
    bulge(6.8,-2.7,3.8,1.0,4.3);
    bulge(0,-10,7.8,2.0,5.2);
  }else if(style==='bridge'){
    terrain(19,48,-11.1,0);terrain(19,48,11.1,0);
    irregularPath([[-8,2.4],[-6,1.2],[-4,.94],[-1.53,.88],[-1.53,-.31],[-4,-.76],[-7,-.38]]);
    irregularPath([[1.53,.9],[4.2,1.2],[5.5,2.4],[7.4,2.7],[7.5,1.50],[4.8,-.31],[1.53,-.42]]);
    bulge(-5.8,-4.4,4,1.05,4.4);
    bulge(6.2,-5.4,4,1.30,4.6);
    bulge(-5.0,5.8,3.0,.79,3.4);
    bulge(5.1,5.8,2.9,.62,3.6);
  }else{
    terrain(50,50,0,0);
    irregularPath([[-2.9,8],[-2.4,3],[-1.59,.65],[-.61,-2.0],[2.55,-2.5],[3.7,-1.0],[2.68,2.1],[2.86,6.9]]);
    bulge(-4.3,3.2,2.5,.68,2.8);bulge(4.4,2.18,2.45,.75,3.5);
    bulge(-5.0,-4.1,6.3,2.2,4.9);bulge(6.0,-5.8,5.4,1.7,4.0);
  }
}

function wallSurface(snowy=false, small=false) {
  return paint(940,765,g=>{
    const pale=snowy?'#cda88d':small?'#d2b087':'#e5c69b';
    const body='M74 692 L72 324 452 114 849 324 854 702Z';
    cut(g,body,pale,26);
    const line=snowy?'#ab857c':'#bb956e';
    for(let i=0;i<7;i++){const y=349+i*52;trace(g,'M88 '+y+' l753 -10 0 12 -751 9Z',line);}
    cut(g,'M377 701 377 490 Q399 418 474 420 Q554 420 580 488 L579 700Z','#a37662',16);
    trace(g,'M405 685 407 493 Q419 463 450 465 L452 684Z','#c08c6d');
    trace(g,'M518 534 Q540 518 553 537 Q542 555 521 548Z','#e2aa69',4);
    for(const [x,y] of [[150,432],[645,429]]){
      cut(g,'M'+x+' '+y+' l146 -4 2 131 -148 4Z','#965f52',12);
      trace(g,'M'+(x+13)+' '+(y+12)+' h120 v101 h-120Z',snowy?'#fbce86':'#efc88b',3);
      trace(g,'M'+(x+66)+' '+(y+11)+' h10 v105 h-10Z M'+(x+12)+' '+(y+56)+' h122 v9 h-122Z','#996a57');
    }
    if(snowy){
      cut(g,'M622 254 L776 253 779 359 618 354Z','#65796f',12);
      trace(g,'M653 296 715 295 724 304 714 324 699 333 672 330 660 317Z','#f0d8a9');
      trace(g,'M712 303 Q745 291 743 312 Q737 328 711 322 L714 315 Q732 322 734 309Z','#f0d8a9');
      trace(g,'M682 287 Q671 277 687 264 Q683 277 697 284Z','#f0d8a9');
    }
    const r=mulberry32(890);
    for(let i=0;i<55;i++){
      const x=109+r()*702,y=331+r()*64,w=9+r()*28;
      trace(g,'M'+x+' '+y+' l'+w+' -3 -8 6Z','#e2c69f70');
    }
  },snowy?772:771);
}

function roofSurface(snowy=false) {
  return paint(940,765,g=>{
    cut(g,'M31 346 149 252 286 172 442 63 493 79 640 184 797 264 900 341 855 383 740 314 603 244 458 150 333 236 194 317 91 389Z','#af6053',20);
    trace(g,'M68 343 189 257 301 192 446 102 609 202 760 285 868 348 842 364 726 299 589 224 448 137 307 221 184 290 94 363Z','#c6866e');
    trace(g,'M792 286 852 316 862 345 788 303Z','#875253');
    if(snowy) {
      cut(g,'M61 336 Q115 279 192 237 L287 171 442 64 495 81 642 179 797 259 873 321 Q835 311 799 309 Q764 315 744 299 L720 281 682 276 640 253 590 231 572 210 540 204 496 177 471 163 441 152 401 184 370 183 334 209 309 214 282 245 243 256 218 276 188 279 154 303 129 311 114 332 90 332Z','#e7e2d6',15);
      trace(g,'M130 288 261 196 442 80 505 105 457 100 412 134 364 154 321 182 285 195 217 249 181 258Z','#faf1dc');
    }
  },840);
}

function house(x,z,s,{snowy=false,yaw=.0,mini=false}={}) {
  const home=new THREE.Group();
  home.position.set(x,0,z);home.scale.setScalar(s);home.rotation.y=yaw;scene.add(home);
  box(home,3.58,1.83,1.76,0,.93,-.37,matte(['#9f7d6c','#c09a7d','#785f60']),rawEdge);
  // The two sloping roof boards have real thickness behind the forward cut-out.
  const panel1=box(home,2.39,.075,2.24,-1.02,2.01,-.31,snowy?snow:rust,rawEdge);
  const panel2=box(home,2.39,.075,2.24,1.02,2.01,-.31,snowy?snow:rust,rawEdge);
  panel1.rotation.z=.43;panel2.rotation.z=-.43;
  const wall=board(home,wallSurface(snowy,mini),4.8,3.32,0,1.52,.57,snowy?.24:.10);
  const roof=board(home,roofSurface(snowy),4.8,3.32,0,1.52,deeperPaper?.73:.64,snowy?.10:.065);
  if (deeperPaper) {
    shadePaperLayer(wall,roof,{offsetX:.035,offsetY:-.118,blur:.033,opacity:.48});
    addPaperEdge(roof,.036);
  }
  if(snowy){
    const light=new THREE.PointLight('#ffb970',5.5,5.3,1.8);
    light.position.set(.34,1.19,1.09);home.add(light);
    const trim=box(home,.92,.065,1.0,.06,.009,1.11,kraft,rawEdge);
    trim.rotation.y=.035;
  }
  return home;
}

function basket(parent,x,y,z,scale=1,kind=0) {
  const g=new THREE.Group();g.position.set(x,y,z);g.scale.setScalar(scale);parent.add(g);
  const base=pos(new THREE.Mesh(new THREE.CylinderGeometry(.33,.25,.26,9,1,true),[kraft,rawEdge,darkKraft]),0,.13,0,g);
  base.material.side=THREE.DoubleSide;
  for(let b=0;b<3;b++) {
    const hoop=pos(new THREE.Mesh(new THREE.CylinderGeometry(.306+b*.013,.30+b*.013,.042,9,1,true),b===1?darkKraft:rawEdge),
      0,.089+b*.069,0,g);
    hoop.material.side=THREE.DoubleSide;
  }
  for(let i=0;i<7;i++){
    const col=i%3, row=Math.floor(i/3);
    const fruit=pos(new THREE.Mesh(new THREE.IcosahedronGeometry(.091,0),palette[(i+kind)%4]),
      (col-1)*.148,.257+.037*(i%2),(row-1)*.132,g);
    fruit.rotation.set(.23*i,.32*i,.46*i);
  }
}

function crate(parent,x,y,z,s=1) {
  const g=new THREE.Group();g.position.set(x,y,z);g.scale.setScalar(s);parent.add(g);
  box(g,.59,.31,.47,0,.153,0,darkKraft,rawEdge);
  for(let i=0;i<3;i++)box(g,.622,.079,.034,0,.065+i*.096,.246,kraft,rawEdge);
  box(g,.055,.31,.042,-.25,.16,.26,gold,rawEdge);
  box(g,.055,.31,.042,.25,.16,.26,gold,rawEdge);
  return g;
}

function stall(x,z,yaw,awning) {
  const booth=new THREE.Group();
  booth.position.set(x,0,z);booth.rotation.y=yaw;scene.add(booth);
  box(booth,2.38,.69,1.18,0,.43,0,kraft,rawEdge);
  box(booth,2.66,.08,1.45,0,.82,.04,rawEdge);
  for(let i=0;i<8;i++)box(booth,.29,.65,.044,-1.02+i*.292,.43,.62,i%2?kraft:gold,rawEdge);
  for(const px of [-1.18,1.18]) {
    box(booth,.102,2.28,.11,px,1.15,.54,kraft,rawEdge);
    box(booth,.102,2.36,.11,px,1.18,-.57,kraft,rawEdge);
  }
  for(let i=0;i<9;i++){
    const x0=-1.25+i*.312;
    strip(booth,[x0,2.54,-.10],[x0,2.18,.91],.314,.026,i%2?offWhite:awning);
    strip(booth,[x0,2.54,-.10],[x0,2.20,-.86],.314,.026,i%2?offWhite:awning);
    const valance=paint(160,110,g=>{
      trace(g,'M3 2 H157 V58 Q136 96 80 99 Q31 94 3 61Z',i%2?'#ead7b4':awning===rust?'#af5d50':'#618d86','#e7c293',4);
    },108+i);
    board(booth,valance,.313,.237,x0,2.08,.907,.06);
  }
  for(let i=0;i<3;i++)basket(booth,-.84+i*.81,.86,.16,.91,i);
  crate(booth,-1.69,0,.42,.80);
  crate(booth,-1.58,.25,.38,.62);
}

function bunting() {
  const poles=[new THREE.Vector3(-4.4,3.19,-2.54),new THREE.Vector3(3.8,2.96,-2.86)];
  const curve=new THREE.QuadraticBezierCurve3(poles[0],new THREE.Vector3(-.15,2.01,-2.63),poles[1]);
  pos(new THREE.Mesh(new THREE.TubeGeometry(curve,26,.012,5,false),darkKraft),0,0,0);
  for(let i=0;i<13;i++) {
    const p=curve.getPoint((i+.3)/13);
    const c=paint(125,150,g=>{
      const colors=['#aa5f59','#c9a456','#657f8c','#7b8f61','#dbb395'];
      trace(g,'M11 9 H116 L94 107 53 137 22 90Z',colors[i%colors.length],'#e1bb86',5);
    },811+i);
    const flag=board(scene,c,.33,.37,p.x,p.y-.164,p.z,.06);
    flag.rotation.z=(i-6)*.037;flag.rotation.y=Math.sin(i*3)*.20;
  }
}

function facetLantern(x,y,z,scale=.95,snowy=false) {
  const g=new THREE.Group();g.position.set(x,y,z);g.scale.setScalar(scale);scene.add(g);
  const ready = new THREE.MeshStandardMaterial({color:'#ffdb97',emissive:'#ffc168',emissiveIntensity:.63,roughness:.94,side:THREE.DoubleSide});
  const lamp=pos(new THREE.Mesh(new THREE.CylinderGeometry(.245,.20,.35,4,1,true),ready),0,0,0,g);
  lamp.rotation.y=Math.PI/4;lamp.castShadow=false;
  const lid=pos(new THREE.Mesh(new THREE.ConeGeometry(.35,.21,4),indigo),0,.28,0,g);
  lid.rotation.y=Math.PI/4;lid.castShadow=false;
  const tail=pos(new THREE.Mesh(new THREE.CylinderGeometry(.235,.145,.114,4),darkKraft),0,-.24,0,g);
  tail.rotation.y=Math.PI/4;tail.castShadow=false;
  for(const bx of [-.166,.166])for(const bz of [-.163,.163]){
    const beam=box(g,.028,.389,.032,bx,-.01,bz,kraft,rawEdge);
    beam.castShadow=false;
  }
  const light=new THREE.PointLight('#ffd099',snowy?2.7:1.17,4.0,1.75);
  light.position.set(0,-.14,.23);g.add(light);
  return g;
}

function wetSurface() {
  const canvas=paint(600,1280,g=>{
    const g0=g.createLinearGradient(0,0,600,0);
    g0.addColorStop(0,'#648f8c');g0.addColorStop(.18,'#458087');g0.addColorStop(.53,'#6d9ba0');g0.addColorStop(.84,'#417987');g0.addColorStop(1,'#85a89c');
    g.fillStyle=g0;g.fillRect(0,0,600,1280);
    const r=mulberry32(624);
    for(let i=0;i<180;i++){
      const y=r()*1280,x=24+r()*494,w=9+r()*101;
      trace(g,'M'+x+' '+y+' q'+w+' -7 '+(w*1.3)+' -1 l-'+(w*.65)+' 4Z',
        ['#c0d1c650','#b4d7de77','#6a9fa7b0','#315d6877'][i%4]);
    }
  },623);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;
  const mat=new THREE.MeshStandardMaterial({map:tex,metalness:.09,roughness:.57,color:'#e0e5dd'});
  const water=pos(new THREE.Mesh(new THREE.PlaneGeometry(3.15,28),mat),0,-.055,-2);
  water.rotation.x=-Math.PI/2;water.castShadow=false;
  const edgeM=matte(['#93ad99','#bfd1bc','#688c80']);
  for(const side of [-1,1]){
    for(let i=0;i<9;i++) {
      const z=-7.0+i*1.7;
      const bank=pos(new THREE.Mesh(new THREE.PlaneGeometry(.17+(i%2)*.11,1.48),edgeM),
        side*(1.55+.033*Math.cos(i)), -.037,z);
      bank.rotation.x=-Math.PI/2;bank.rotation.z=(i%3-1)*.08;bank.castShadow=false;
    }
  }
}

const bridgeHeight=x=>.15+.59*(1-(Math.min(2.66,Math.abs(x))/2.66)**2);
function bridge() {
  const z=.25;
  for(let i=0;i<19;i++) {
    const x=-2.53+i*.281;
    const y=bridgeHeight(x), after=bridgeHeight(x+.11);
    const plank=box(scene,.273,.079,1.82,x,y,z+(i%3-1)*.022,i%4===0?gold:kraft,rawEdge);
    plank.rotation.z=Math.atan2(after-y,.11);
  }
  for(const side of [-1,1]) {
    const railZ=z+side*.89;
    for(let i=0;i<12;i++){
      const a=-2.62+i*.437,b=a+.44;
      strip(scene,[a,bridgeHeight(a)+.62,railZ],[b,bridgeHeight(b)+.62,railZ],.092,.083,kraft);
      strip(scene,[a,bridgeHeight(a)-.025,railZ],[b,bridgeHeight(b)-.025,railZ],.106,.095,darkKraft);
    }
    for(const x of [-2.49,-1.25,0,1.25,2.49]){
      const y=bridgeHeight(x);
      box(scene,.12,.72,.135,x,y+.312,railZ,kraft,rawEdge);
      box(scene,.149,.055,.154,x,y+.70,railZ,gold,rawEdge);
    }
  }
}

function stones(points){
  for(const [i,[x,z,s]] of points.entries()){
    const mesh=pos(new THREE.Mesh(new THREE.CylinderGeometry(s*.44,s*.46,.063,7),i%2?snow:matte(['#a59592','#bbb3a9','#7f7b80'])),x,.021,z);
    mesh.scale.z=.67;mesh.rotation.y=i*.26;
  }
}

function snowfall(){
  const r=mulberry32(2216);
  const posData=[];
  for(let i=0;i<150;i++)posData.push((r()-.5)*18,.32+r()*6.5,(r()-.67)*14);
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(posData,3));
  const canvas=paint(64,64,g=>{
    const grad=g.createRadialGradient(32,32,0,32,32,30);
    grad.addColorStop(0,'#fbf3e7');grad.addColorStop(.36,'#e7e4dbce');grad.addColorStop(1,'#c9e1eb00');
    g.fillStyle=grad;g.fillRect(0,0,64,64);
  },572);
  const tex=new THREE.CanvasTexture(canvas);
  scene.add(new THREE.Points(geo,new THREE.PointsMaterial({map:tex,size:.071,depthWrite:false,transparent:true,opacity:.83,color:'#edf2ec'})));
}

let focus;
groundPatches(choice);
if(choice==='market'){
  camera.position.set(2.80,2.90,10.4);camera.lookAt(-.12,1.22,-.35);
  tree(-5.76,-2.6,1.15,0);tree(5.68,-3.63,1.18,0);
  tree(-4.5,-5.8,1.27,2);tree(3.52,-6.09,1.05,1);
  tree(-1.5,-7.25,.79,2);tree(1.1,-8.3,1.16,0);
  house(-.30,-5.85,.65,{yaw:-.10,mini:true});
  stall(-3.01,-.75,.22,rust);
  stall(3.12,-1.32,-.21,matte(['#63908a','#84aba2','#47746d']));
  bunting();
  tree(-5.16,2.30,1.05,0);
  const flags=board(scene,offshoot(0,true),2.25,1.52,4.55,.61,3.21,.07);
  flags.rotation.z=-.19;

  const hero=person(-.26,1.01,'lead',{prop:'bag',light:false,yaw:.35,face:'curious',scale:1.21});
  person(acting ? 1.58 : 1.13,-.22,'guest',{prop:'book',yaw:.21,facing:-1,scale:1.06});
  basket(scene,-1.42,.01,1.94,.94,1);
  crate(scene,3.30,.01,1.38,.79);
  grasses([[-3.61,2.54,.46],[-2.7,2.91,.31],[2.52,2.64,.40],[3.56,1.67,.35],[-3.92,-1.56,.29],[4.12,-2.03,.34]]);
  focus=new THREE.Vector3(hero.group.position.x,.91,.60);
  const motes=addFloatingMotes(scene,56,{height:3,size:.089,opacity:.55,color:'#f9ddac'});motes.update(1.1);
}else if(choice==='bridge'){
  camera.position.set(4.08,2.98,9.85);camera.lookAt(.08,1.05,-.26);
  wetSurface();
  // An overlapping downstream bank keeps the open water's far edge behind the miniature terrain.
  bulge(-2.0,-21.2,5.1,1.25,6.9);
  bulge(2.25,-19.8,3.65,1.30,5.55);
  bulge(1.20,-16.98,1.85,.72,2.63);
  tree(.86,-15.4,.98,4); tree(2.65,-17.4,1.19,4);tree(-2.19,-14.7,.98,0);
  const rearSun = paint(340,340,g=>{
    trace(g,'M170 30 A140 140 0 1 1 169.9 30Z','#efdfae','#fbf0cc',8);
  },216);
  const sun=board(scene,rearSun,2.45,2.45,-2.4,4.13,-12.1,.75);
  sun.castShadow=false;sun.receiveShadow=false;
  if (weatherMode==='rain') sun.visible=false;

  tree(-4.71,-1.7,1.13,0);tree(4.63,-2.06,1.18,1);
  tree(-3.1,-5.35,1.14,4);tree(3.70,-5.53,1.33,4);
  tree(-5.9,-6.34,1.38,1);tree(5.30,-7.29,.97,0);tree(-3.1,-9.9,1.18,4);
  bridge();
  const foliage=board(scene,offshoot(0,true),2.22,1.53,-2.6,.32,4.28,.08);
  foliage.rotation.z=.17;

  person(-1.34,.42,'guest',{prop:'bag',yaw:.28,face:'curious',scale:1.0,y:bridgeHeight(-1.34)+.043});
  person(.38,.44,'lead',{yaw:.30,face:'happy',scale:1.13,y:bridgeHeight(.38)+.043});
  facetLantern(-2.91,.34,.88,.65);
  facetLantern(2.91,.34,-.46,.65);
  grasses([[-2.01,2.67,.58],[-2.41,2.2,.34],[1.93,2.72,.48],[2.32,2.35,.34],
    [-1.97,-2.15,.43],[2.02,-2.42,.51],[-3.52,1.51,.32],[3.5,1.32,.34]]);
  stones([[-2.52,1.60,.54],[-2.88,1.69,.32],[1.89,1.32,.49],[2.24,1.48,.34],[2.10,-1.70,.33],[-1.98,-1.29,.38]]);
  focus=new THREE.Vector3(-.09,1.28,.35);
}else{
  camera.position.set(2.94,2.69,10.4);camera.lookAt(.22,1.39,-.57);
  tree(-5.07,-.87,1.30);tree(5.48,-1.63,1.45);
  tree(-3.53,-3.22,1.17);tree(4.4,-3.15,1.14);
  tree(-5.08,-6.18,1.35);tree(5.82,-6.15,1.46);tree(-.35,-7.45,1.36);
  const tea=house(.61,-2.19,1.27,{snowy:true,yaw:.12});
  const postL=box(tea,.075,2.36,.09,-2.11,1.18,.58,darkKraft,rawEdge);
  const postR=box(tea,.075,2.35,.09,2.11,1.18,.58,darkKraft,rawEdge);
  box(tea,4.48,.074,.085,0,2.22,.72,kraft,rawEdge);
  for(const [x,z] of [[-1.68,-.96],[3.10,-1.20]]){
    facetLantern(x,1.76,z,.85,true);
    box(scene,.065,.32,.063,x,2.06,z,darkKraft,rawEdge);
  }
  person(-.89,.91,'lead',{yaw:.35,scale:1.18,face:'calm'});
  person(1.29,-.14,'guest',{prop:'coffee',yaw:.13,facing:-1,scale:1.05});
  basket(scene,3.32,.01,.64,.78,3);
  crate(scene,-2.46,.009,-.34,.71);
  grasses([[-2.3,1.84,.37],[2.85,1.84,.36],[-2.98,2.42,.32],[3.41,2.51,.40],[-.4,3.51,.26]],true);
  stones([[-.04,1.92,.52],[.26,2.75,.45],[-.12,3.67,.53],[.15,.98,.37]]);
  snowfall();
  const lunar=paint(350,350,g=>{
    cut(g,'M215 35 Q79 12 40 148 Q16 258 113 306 Q181 344 253 292 Q160 304 113 234 Q70 172 111 108 Q146 54 215 35Z','#e9dec0',11);
    trace(g,'M107 259 Q130 281 170 290 Q141 297 115 281Z','#c4b790');
  },179);
  const moon=board(scene,lunar,2.12,2.12,-3.30,4.8,-10.4,.8);
  moon.castShadow=false;moon.receiveShadow=false;
  const edgeSpruce=board(scene,papershape(1),2.80,3.66,-3.9,1.64,2.57,.11);
  edgeSpruce.rotation.y=.09;

  focus=new THREE.Vector3(.28,1.03,.28);
}
function skyPosition(u,v,distance) {
  const origin = new THREE.Vector3(0,0,-distance);
  const wide = Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*distance*2;
  origin.x=(u-.5)*wide*camera.aspect;
  origin.y=(.5-v)*wide;
  return camera.localToWorld(origin);
}

function skyCard(canvas,u,v,frameWidth,aspect,depth) {
  const p=skyPosition(u,v,depth);
  const mesh=board(scene,canvas,frameWidth,frameWidth/aspect,p.x,p.y,p.z);
  mesh.material=new THREE.MeshBasicMaterial({
    map:mesh.material.map,alphaTest:.16,transparent:false,side:THREE.DoubleSide,fog:false,
  });
  mesh.quaternion.copy(camera.quaternion);
  mesh.castShadow=false;
  mesh.receiveShadow=false;
  return mesh;
}

function cloudPaper(theme,variant,rear) {
  const palettes={
    dawn:['#e5b9ad','#f2cdb5','#c9979d','#f0c6b0'],
    rain:['#aabcc4','#d5dbd8','#9eb1bd','#c2cbd0'],
    night:['#304666','#405777','#243a5b','#374e70'],
  };
  const [low,high,shadow,mid]=palettes[theme];
  const outlines=[
    'M27 130 Q16 108 64 103 Q91 93 123 99 Q116 66 169 60 Q191 24 239 36 Q272 17 306 45 Q352 46 365 78 Q411 70 432 95 Q480 95 497 110 Q532 126 508 141 Q486 151 444 147 L76 147 Q36 146 27 130Z',
    'M18 125 Q37 112 83 109 Q108 82 170 89 Q194 58 244 65 Q271 38 311 57 Q328 32 376 49 Q410 52 421 83 Q460 76 485 101 L526 119 Q552 138 515 149 L67 151 Q27 147 18 125Z',
    'M25 127 Q53 108 102 109 Q120 89 170 89 Q201 75 235 89 Q254 68 293 76 Q339 70 365 97 Q411 88 442 105 Q492 101 523 130 Q514 149 460 149 L79 148 Q31 149 25 127Z',
  ];
  return paint(560,182,g=>{
    const contour=outlines[variant%outlines.length];
    trace(g,contour,rear?shadow:mid,rear?6:5,rear?low:high);
    if(rear)return;
    trace(g,'M65 126 Q112 112 150 112 Q177 95 208 96 Q235 73 287 82 Q324 56 357 73 Q384 73 401 101 Q435 91 466 112 Q411 104 387 122 Q356 99 313 107 Q268 96 243 122 Q220 110 193 123 Q139 114 109 132Z',high);
    trace(g,'M74 135 Q156 139 198 129 Q255 138 296 126 Q337 139 387 124 Q434 136 481 127 L470 141 109 142Z',low);
  },1190+variant+Number(rear)*5);
}

function skyCloud(theme,u,v,fraction,variant,depth) {
  const wide=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*depth*2*camera.aspect;
  skyCard(cloudPaper(theme,variant,true),u+.003,v+.009,wide*fraction*1.009,3.08,depth+.14);
  skyCard(cloudPaper(theme,variant,false),u,v,wide*fraction,3.08,depth);
}

function birdCanvas() {
  return paint(140,85,g=>{
    trace(g,'M9 46 Q28 31 49 35 Q64 36 73 49 Q89 24 114 27 L132 33 Q107 34 92 48 L74 63 61 50 Q40 41 9 46Z','#795d67');
  },1223);
}

function starCanvas(accent) {
  return paint(80,80,g=>{
    trace(g,'M40 7 49 29 72 39 49 47 41 73 32 48 8 40 32 31Z',accent);
  },1224);
}

function placeSkyProps() {
  const clouds={
    market:[[.16,.119,.26,1,24],[.51,.091,.17,2,27],[.84,.147,.27,0,23]],
    bridge:weatherMode==='rain'?[[.17,.103,.42,2,26],[.776,.12,.48,1,25],[.42,.094,.25,0,27]]:[[.151,.108,.28,2,26],[.813,.160,.31,1,25],[.375,.086,.17,2,29]],
    tea:[[.157,.195,.24,2,26],[.790,.172,.30,1,25],[.934,.093,.149,2,29]],
  };
  const theme=weatherMode==='rain'?'night':{market:'dawn',bridge:'rain',tea:'night'}[choice];
  for(const c of clouds[choice])skyCloud(theme,...c);
  if(choice==='market') {
    const b=birdCanvas();
    for(const [u,v,scale,zRot] of [[.588,.172,1.0,.10],[.635,.145,.80,-.14],[.674,.157,.58,.12]]) {
      const s=skyCard(b,u,v,scale*.61,1.65,22);
      s.rotateZ(zRot);
    }
  }
  if(choice==='tea') {
    const star=starCanvas('#d8c79a'),blue=starCanvas('#9cb3c5');
    for(const [u,v,size,i] of [[.086,.094,.16,1],[.186,.066,.18,0],[.265,.112,.11,1],
      [.337,.073,.12,0],[.570,.061,.16,0],[.621,.128,.10,1],[.694,.067,.18,1],
      [.755,.103,.09,0],[.883,.070,.15,1],[.967,.161,.09,0],[.329,.185,.10,1]]) {
      skyCard(i?blue:star,u,v,size,1,27);
    }
  }
}


camera.updateMatrixWorld();
placeSkyProps();
if (weatherMode) installPaperWeather(scene,{ mode:weatherMode,camera,trees:weatherTrees,grass:weatherGrass,materials:{kraft,rawEdge},time:.74 });
post.focusOn(focus,2.9);
window.DUR=1;
export { actorChoices, camera };
window.render=()=>post.composer.render();
window.render(0);
window.READY=true;
