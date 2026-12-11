import * as THREE from 'three';
import { mulberry32 } from './diorama_kit.js';

const ink = '#503830';
const edge = '#fbefcf';

function paint(w,h,draw,seed) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');
  ctx.lineJoin='round';ctx.lineCap='round';
  draw(ctx);
  const image=ctx.getImageData(0,0,w,h);
  const random=mulberry32(seed);
  for(let i=0;i<image.data.length;i+=4) {
    if(image.data[i+3]===0)continue;
    const variation=(random()-.5)*10;
    image.data[i]+=variation;image.data[i+1]+=variation;image.data[i+2]+=variation;
  }
  ctx.putImageData(image,0,0);
  return canvas;
}

function trace(ctx,outline,color,width=0,stroke=ink) {
  const path=new Path2D(outline);
  if(width) {
    ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke(path);
  }
  ctx.fillStyle=color;ctx.fill(path);
}

function cut(ctx,outline,color,rimWidth=24) {
  const path=new Path2D(outline);
  ctx.lineWidth=rimWidth;ctx.strokeStyle=edge;ctx.stroke(path);
  ctx.lineWidth=8;ctx.strokeStyle=ink;ctx.stroke(path);
  ctx.fillStyle=color;ctx.fill(path);
}

function board(parent,c,w,h,x,y,z,lit=.0) {
  const map = new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=8;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({
    map,alphaTest:.47,side:THREE.DoubleSide,roughness:.92,metalness:0,
    ...(lit?{emissive:'#ffe4b0',emissiveMap:map,emissiveIntensity:lit}:{}),
  }));
  mesh.customDepthMaterial=new THREE.MeshDepthMaterial({
    map,alphaTest:.47,side:THREE.DoubleSide,depthPacking:THREE.RGBADepthPacking,
  });
  mesh.position.set(x,y,z);
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.isCutout=true;
  parent.add(mesh);
  return mesh;
}

function treeTrunk() {
  return paint(320,500,g=>{
    cut(g,'M69 468 Q102 395 112 340 L117 211 97 144 145 105 190 137 203 222 251 191 265 225 203 275 Q197 366 242 454 Q183 485 69 468Z','#a57454',24);
    trace(g,'M99 442 Q132 404 143 296 L146 210 166 229 157 332 Q145 413 125 444Z','#d29a69');
    trace(g,'M188 434 Q173 398 181 319 L189 280 191 375 217 449Z','#795443');
    trace(g,'M139 388 Q181 366 189 389 Q165 381 144 400Z','#785342');
    trace(g,'M147 291 Q177 258 195 270 Q174 270 153 303Z','#785342');
  },302);
}

function treeCrown(i, rear=false, wideRim=true) {
  const palettes=[
    ['#698654','#98a56b','#486348','#aeb978'],
    ['#799053','#a6af6f','#59764e','#b8bd7c'],
    ['#bd967a','#d1ac8f','#996e60','#e0bda0'],
  ];
  const [base,highlight,shade,speck]=palettes[i%3];
  return paint(680,540,g=>{
    const silhouette='M63 310 Q33 263 84 211 Q59 153 127 119 Q151 60 232 60 Q292 19 368 59 Q447 39 493 99 Q563 104 579 166 Q645 204 620 267 Q654 315 610 356 Q623 423 564 445 Q525 498 450 479 Q380 521 306 481 Q243 509 184 464 Q105 475 83 400 Q34 378 63 310Z';
    cut(g,silhouette,rear?shade:base,wideRim?30:17);
    if(rear)return;
    trace(g,'M90 243 Q123 206 163 221 Q161 160 215 143 Q251 82 328 91 Q381 63 429 97 Q362 105 335 136 Q262 128 235 175 Q182 180 182 228 Q123 223 101 266Z',highlight);
    trace(g,'M99 350 Q151 407 223 390 Q283 451 347 422 Q405 461 474 410 Q535 437 591 378 Q564 443 507 452 Q479 483 443 469 Q377 501 310 461 Q241 489 184 447 Q115 454 99 350Z',shade);
    trace(g,'M224 247 Q285 197 351 218 Q395 179 464 205 Q505 211 528 251 Q482 223 448 232 Q400 215 359 258 Q308 229 269 262Z',highlight);
    const r=mulberry32(i+703);
    for(let j=0;j<36;j++){
      const x=130+r()*415,y=125+r()*254,a=5+r()*14;
      trace(g,'M'+x+' '+y+' q'+a+' -9 '+(a*1.7)+' 2 q-'+a+' 8 -'+(a*1.7)+' -2Z',j%2?speck:shade);
    }
  },700+i+(rear?50:0));
}

function offshoot(i,thin) {
  const hues=['#9eaa70','#7c955f','#ccab89'];
  return paint(420,285,g=>{
    const outline='M34 158 Q20 108 81 90 Q104 37 177 59 Q227 24 278 64 Q348 64 358 112 Q409 145 370 192 Q343 238 271 222 Q201 264 143 224 Q63 240 34 158Z';
    cut(g,outline,hues[i%3],thin?16:23);
    trace(g,'M70 135 Q104 100 152 101 Q182 65 236 77 Q268 65 302 96 Q227 87 183 123 Q123 115 78 152Z','#d1c88e');
    trace(g,'M61 178 Q133 212 179 191 Q243 227 305 185 Q336 193 363 176 Q334 219 271 210 Q203 246 143 213 Q91 224 61 178Z','#697b53');
  },940+i);
}

function houseStructure() {
  return paint(740,620,g=>{
    cut(g,'M89 291 L351 102 649 285 653 569 100 581Z','#dbc197',24);
    trace(g,'M109 315 351 151 384 178 137 340 129 555 109 558Z','#edd3a9');
    trace(g,'M609 297 644 285 651 564 613 569Z','#ae8965');
    trace(g,'M119 374 635 362 639 369 117 383Z','#bd9a72');
    trace(g,'M118 438 639 425 637 434 115 446Z','#bd9a72');
    trace(g,'M113 502 641 489 636 499 112 513Z','#bd9a72');
    cut(g,'M296 572 L298 432 Q320 373 370 380 Q420 376 444 426 L445 569Z','#a67755',16);
    trace(g,'M321 556 V442 Q328 411 349 413 L346 554Z','#c4936a');
    trace(g,'M405 464 q18 -14 26 3 q-6 9 -26 6Z','#f2c67d',5);
    for(const x of [157,487]){
      cut(g,'M'+x+' 351 l98 -2 1 101 -99 3Z','#886052',16);
      trace(g,'M'+(x+10)+' 361 h77 v78 h-77Z','#f4ca83',3);
      trace(g,'M'+(x+45)+' 361 h8 v78 h-8Z M'+(x+10)+' 396 h77 v7 h-77Z','#9f7057');
    }
  },412);
}

function houseRoof() {
  return paint(740,620,g=>{
    cut(g,'M35 290 L127 215 165 187 247 112 345 47 386 69 448 111 489 148 562 187 627 224 695 279 657 323 591 277 522 241 474 211 416 168 350 126 270 180 205 237 160 260 89 322Z','#a86456',23);
    trace(g,'M100 278 188 216 253 159 342 91 387 114 445 152 489 189 561 222 612 259 556 237 487 211 438 169 379 136 346 120 267 177 209 229 142 266Z','#cc8e75');
    trace(g,'M81 302 155 253 207 226 272 165 349 113 420 154 487 205 568 247 656 299 649 309 590 266 522 229 471 200 415 156 350 121 270 174 203 229 161 256 90 310Z','#814b45');
    trace(g,'M480 139 480 89 516 86 520 168Z','#b48266',6);
    trace(g,'M466 90 529 85 529 100 467 104Z','#d2a77e',6);
  },413);
}

function grass(palette,flower=false) {
  return paint(300,360,g=>{
    cut(g,'M120 330 Q119 273 60 226 L11 195 Q58 179 109 225 Q102 176 54 125 Q109 126 139 222 Q127 149 145 78 Q168 145 166 211 Q179 125 231 133 Q199 168 190 225 Q225 193 279 201 Q214 247 166 332Z',palette,19);
    trace(g,'M144 313 148 153 159 219 157 311Z','#bcc587');
    trace(g,'M126 310 Q100 252 51 211 L93 232 Q121 261 135 313Z','#a5b17a');
    if(flower){
      trace(g,'M166 269 Q190 186 190 111 L202 110 Q201 207 175 275Z','#617c4d',4);
      cut(g,'M171 103 Q147 82 171 67 Q175 44 198 61 Q217 44 230 68 Q252 76 238 94 Q237 120 215 114 Q185 133 171 103Z','#e7b194',18);
      trace(g,'M185 87 Q196 68 215 82 Q221 98 201 103 Q185 106 185 87Z','#c98b55',3);
    }
  },827);
}

export function stylePaperProps(scene, trees, cottage, amount) {
  const layer=amount==='layer';
  // All visible lobes and trunk meshes are replaced with flat die-cut planes.
  for (const [i,tree] of trees.entries()) {
    const trunk = tree.group.children[0];
    const scale = tree.crown.position.y / 1.9;
    tree.crown.clear();
    tree.group.clear();
    tree.group.rotation.y = (i%2===0?-.15:.16);
    board(tree.group,treeTrunk(),1.1*scale,2.20*scale,0,1.01*scale,.02,.09);
    tree.group.add(tree.crown);
    tree.crown.position.y=1.9*scale;
    const hue=(i===3||i===4)?2:i%2;
    if(layer) {
      const rear=board(tree.crown,treeCrown(hue,true,false),2.88*scale,2.21*scale,
        .075*scale,.39*scale,-.12*scale,.12);
      rear.rotation.z=-.065;
    }
    const front=board(tree.crown,treeCrown(hue,false,!layer),2.83*scale,2.20*scale,
      0,.36*scale,.10*scale,.18);
    front.rotation.z=i%2?.04:-.06;
    if(layer) {
      for(const [j,x,y] of [[0,-.52,.27],[1,.46,.13],[2,.25,.66]]) {
        const piece=board(tree.crown,offshoot(hue,true),.94*scale,.65*scale,
          x*scale,y*scale,(.156+j*.016)*scale,.18);
        piece.rotation.z=(j-1)*.13;
      }
    }
    if(trunk) trunk.visible=false;
  }

  const home=cottage.group;
  for(const child of home.children)if(child.isMesh)child.visible=false;
  home.rotation.y=.11;
  board(home,houseStructure(),2.87,2.46,0,1.20,.87,.29);
  board(home,houseRoof(),2.87,2.46,0,1.20,.95,.20);

  const positions=[
    [-2.00,2.4,.43],[-2.36,2.73,.54],[-1.55,1.38,.40],[-1.88,.90,.29],
    [1.42,.71,.36],[1.73,1.47,.36],[2.12,2.32,.43],[2.34,2.69,.55],
    [-1.42,-.12,.27],[1.58,-.33,.31],[1.91,.47,.34],[-2.1,1.75,.36],
  ];
  const greens=['#728c55','#91a665','#72936e'];
  for(const [i,[x,z,size]] of positions.entries()){
    if(layer&&i%5===0){
      const back=board(scene,grass('#5f8057'),size*.65,size*.86,x-.09,size*.35,z-.075,.14);
      back.rotation.y=.21;
    }
    const mesh=board(scene,grass(greens[i%3],i===2||i===8),size*.78,size,x,size*.43,z,.19);
    mesh.rotation.y=(i%3-1)*.25;
    mesh.rotation.z=(i%3-1)*.10;
  }
}
export { paint, trace, cut, board, treeTrunk, treeCrown, offshoot, grass };
