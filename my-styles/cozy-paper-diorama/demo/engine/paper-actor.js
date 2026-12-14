import * as THREE from 'three';
import { board, paint, trace } from './paper-cutouts.js';
import { paperThickness } from './paper-depth.js';
import { createPaperArms } from './paper-arm.js';

const width = 400;
const height = 470;
const paperInk = '#473027';
const stock = '#ddc4a0';

export const PAPER_BODY = Object.freeze({
  skin: stock, ink: paperInk, face: false, coat: null, scarf: null, boots: null, hat: null, hair: null, prop: null,
});

export const PAPER_CAST = Object.freeze({
  keeper: Object.freeze({
    ...PAPER_BODY, face: true, skin: '#f5d9b5', coat: '#537b61', scarf: '#bb5743', boots: '#69412f',
    hair: '#78462f', hat: 'wizard', hatColor: '#5b7951', prop: 'staff',
  }),
  traveler: Object.freeze({
    ...PAPER_BODY, face: true, skin: '#efcfb5', coat: '#50688f', scarf: '#ca9e4f', boots: '#55382f',
    hair: '#57382b', hat: 'beret', hatColor: '#a45149', prop: 'book',
  }),
});

const poseCards = ['front', 'glance', 'profile', 'left-profile', 'back', 'step-a', 'step-b'];
const expressions = ['happy', 'calm', 'worried', 'surprised'];
const stockProps = new Set(['staff', 'book', 'bag', 'coffee']);
const anatomicalHeading = { profile:Math.PI/2, 'left-profile':-Math.PI/2, back:Math.PI, 'step-a':Math.PI/2, 'step-b':Math.PI/2 };

function paintRestingArms(g, look, side, rear, step) {
  const held = stockProps.has(look.prop) && !rear;
  const palm = (x,y) => trace(g,`M${x} ${y-14} a14 14 0 1 1 0 28 a14 14 0 1 1 0 -28Z`,look.skin,5,look.ink);
  const sleeve = path => trace(g,path,look.coat ?? look.skin,5,look.ink);
  if (side) {
    if (held) {
      const x = 260+step*6;
      sleeve(`M187 310 Q185 294 200 292 Q213 291 223 307 L${x} 330 L${x-12} 350 Q200 339 187 310Z`);
      palm(x,342);
    } else {
      sleeve('M210 292 Q226 289 230 303 Q234 325 237 357 L213 362 Q207 336 203 315 Q200 301 210 292Z');
      palm(225,368);
    }
    return;
  }
  sleeve('M129 292 Q147 289 148 309 Q147 337 132 364 L108 360 Q112 335 115 312 Q118 296 129 292Z');
  palm(117,368);
  if (held) {
    sleeve('M254 292 Q269 290 276 304 L292 331 L272 352 Q256 334 246 317 Q240 299 254 292Z');
    palm(288,342);
  } else {
    sleeve('M268 292 Q280 296 283 312 Q286 335 291 360 L268 364 Q253 337 251 310 Q250 289 268 292Z');
    palm(283,369);
  }
}

function fullCutout(look, pose) {
  const rear = pose === 'back';
  const side = !['front', 'glance', 'back'].includes(pose);
  const step = pose === 'step-a' ? 1 : pose === 'step-b' ? -1 : 0;
  const near = side ? 203 + step * 47 : 231;
  const far = side ? 177 - step * 48 : 167;
  const { ink, skin: tone } = look;
  const artwork = paint(width, height, g => {
    const piece = (path, color, line = 5) => trace(g, path, color, line, ink);
    const shoe = (x, y, color) => piece('M' + (x - 16) + ' ' + (y - 16) +
      ' Q' + (x + 2) + ' ' + (y - 25) + ' ' + (x + 20) + ' ' + (y - 15) +
      ' Q' + (x + 33) + ' ' + (y + 1) + ' ' + (x + 9) + ' ' + y +
      ' H' + (x - 12) + ' Q' + (x - 26) + ' ' + (y - 4) + ' ' + (x - 16) + ' ' + (y - 16) + 'Z', color);
    if (look.prop === 'staff') {
      const x = side ? 282 : 309;
      const grip = side ? 248 + step * 6 : 275;
      piece('M' + (grip - 5) + ' 414 L' + (grip - 3) + ' 316 Q' + grip + ' 270 ' + (x + 1) + ' 222 L' +
        (x + 10) + ' 223 Q' + (grip + 10) + ' 269 ' + (grip + 7) + ' 316 L' + (grip + 6) +
        ' 414 q-5 7 -11 0Z', '#986748');
      piece('M' + (x + 5) + ' 233 C' + (x - 39) + ' 233 ' + (x - 35) + ' 172 ' + x +
        ' 177 C' + (x + 34) + ' 175 ' + (x + 42) + ' 225 ' + (x + 5) + ' 233Z', '#d69e56');
      piece('M' + x + ' 187 q-28 1 -21 22 q6 18 25 15 q24 -5 21 -21 q-3 -17 -25 -16Z', '#ffdc91', 4);
      piece('M' + (x - 5) + ' 197 q7 -7 15 1 q5 7 -2 15 q-10 6 -16 -2Z', '#fff2be', 0);
    }
    if (look.prop === 'book') {
      const x = side ? 242 : 261;
      piece('M' + x + ' 321 l47 -5 q8 1 8 9 l-2 35 -48 6Z', '#88534a');
      piece('M' + (x + 11) + ' 330 l29 -3 -2 25 -28 5Z', '#f4d7aa', 3);
    }
    if (step) {
      g.lineCap = 'round';
      for (const [hip, foot, lifted] of [[170, far, step === 1], [207, near, step === -1]]) {
        g.beginPath();
        g.moveTo(hip, 375);
        g.quadraticCurveTo((hip + foot) / 2, 399, foot, lifted ? 405 : 415);
        g.lineWidth = 19; g.strokeStyle = ink; g.stroke();
        g.lineWidth = 10; g.strokeStyle = look.boots ?? stock; g.stroke();
      }
    }
    if (look.prop === 'bag' || look.prop === 'coffee') {
      const x = side ? 246 + step * 6 : 274;
      g.save();
      g.translate(x, 340);
      if (look.prop === 'bag') {
        piece('M-8 -3 Q-7 -30 11 -27 Q21 -26 23 -5 L16 -4 Q14 -19 7 -19 Q0 -18 -1 -4Z', '#ae7a52', 4);
        piece('M-14 -7 Q5 -13 27 -8 L32 23 Q30 31 20 32 H-6 Q-14 30 -16 24Z', '#c39160');
        piece('M-12 -3 Q6 -7 26 -3 L27 8 Q8 14 -12 7Z', '#e1b582', 3);
      } else {
        piece('M17 -2 Q40 -14 40 7 Q40 22 19 20 L19 14 Q32 15 32 7 Q32 0 18 4Z', '#b88562', 4);
        piece('M-10 -8 Q6 -14 23 -8 L19 23 Q10 32 -4 24Z', '#d2a278', 4);
        piece('M-10 -8 Q6 -14 23 -8 Q11 -1 -10 -8Z', '#866047', 3);
      }
      g.restore();
    }
    shoe(far, 425 - (step === 1 ? 10 : 0), look.boots ?? '#c8ae89');
    shoe(near, 425 - (step === -1 ? 10 : 0), look.boots ?? stock);
    const torso = side ? 'M161 270 Q130 317 137 383 Q181 408 235 401 Q252 360 234 294 L225 270Z'
      : 'M151 266 Q118 303 120 381 Q127 405 201 411 Q273 405 281 382 Q282 305 246 266Z';
    piece(torso, look.coat ?? stock, 6);
    if (look.coat && !rear) {
      piece(side ? 'M217 292 L233 306 Q251 352 230 402 L207 404 Q221 343 209 302Z'
        : 'M173 291 Q169 350 170 403 Q202 413 235 403 Q232 339 225 291Z', '#eee0bf');
      piece(side ? 'M151 301 Q135 335 146 378 L166 386 L179 301Z'
        : 'M140 318 Q121 367 138 389 L164 397 L164 324Z', side ? '#352b2834' : '#3d2f2b29', 0);
      for (const y of [343, 370]) {
        const x = side ? 222 : 198;
        piece('M' + x + ' ' + (y - 7) + ' a7 7 0 1 1 -.1 0Z', '#e2b258', 4);
      }
    }
    if (rear && look.coat) {
      piece('M153 315 Q187 329 244 314 L253 385 Q216 401 170 395Z', '#33251f38',0);
      piece('M201 305 L201 395', 'transparent', 3);
    }
    if (look.scarf) {
      piece(side ? 'M143 272 Q176 260 234 268 Q249 285 233 299 Q188 316 147 294Z'
        : 'M132 269 Q195 254 260 268 Q275 283 260 296 Q196 318 137 298Z', look.scarf, 6);
      piece(rear ? 'M155 290 Q164 303 149 347 L130 331 L137 300Z'
        : side ? 'M188 295 Q209 308 204 342 Q188 344 178 327 L175 299Z'
          : 'M219 295 Q242 314 239 351 Q223 353 213 339 L204 302Z', look.scarf);
    }
    if (!look.detachedHands) paintRestingArms(g,look,side,rear,step);
    const head = side ? 'M119 178 Q112 116 177 102 Q240 89 262 151 Q267 177 272 186 L287 201 Q290 211 269 215 Q266 249 223 265 Q148 287 125 233 Q113 205 119 178Z'
      : 'M103 183 Q103 116 169 102 Q221 86 267 118 Q298 139 296 193 Q293 270 201 279 Q112 273 103 183Z';
    piece(head, tone, 7);
    if (look.hair) piece(side ? 'M119 173 Q109 113 168 101 Q226 82 256 131 L264 159 Q242 163 225 145 Q199 179 154 173 L135 210 Q119 211 119 173Z'
      : 'M101 171 Q100 109 165 99 Q222 82 272 121 Q296 137 298 175 Q276 184 252 153 Q229 185 198 153 Q172 183 143 157 Q127 176 101 171Z', look.hair, 6);
    if (rear && look.hair) {
      piece('M104 169 Q113 135 180 128 Q274 118 295 178 L291 221 Q286 259 259 271 Q252 259 241 274 Q226 261 216 275 Q193 262 183 274 Q177 265 160 272 Q125 254 111 218Z',look.hair,6);
      piece('M122 184 Q149 228 154 247 Q169 228 158 190Z','#ffe3ad24',0);
      piece('M203 176 Q222 230 210 254 Q239 238 230 190Z','#ffe3ad24',0);
    }
    if (side && look.face) piece('M145 190 Q127 176 124 201 Q127 221 150 214 Q155 205 145 190Z', tone, 4);
    if (look.hat === 'wizard') {
      piece(side ? 'M109 138 Q131 54 194 48 Q253 42 278 104 Q259 97 244 121 Q289 117 304 137 Q312 157 263 163 Q166 173 114 157 Q96 153 109 138Z'
        : 'M105 132 Q117 65 175 48 Q249 28 271 95 Q249 88 239 121 Q302 119 310 141 Q309 165 249 167 Q138 176 93 152 Q79 142 105 132Z', look.hatColor ?? '#5b7951', 7);
      piece(side ? 'M123 128 Q192 138 248 120 L246 137 Q184 153 120 145Z'
        : 'M114 123 Q190 139 242 118 L239 138 Q179 156 112 142Z', '#bd7544');
      if (!rear) piece(side ? 'M215 126 l19 -4 v17 l-19 4Z' : 'M163 129 l24 2 -1 20 -24 -1Z', '#e7b65d', 4);
    } else if (look.hat === 'beret') {
      piece(side ? 'M112 143 Q108 93 169 77 Q211 66 250 98 Q268 112 265 134 Q190 124 112 143Z'
        : 'M97 141 Q99 94 171 77 Q236 62 276 99 Q291 112 286 139 Q204 119 97 141Z', look.hatColor ?? '#5b7951', 7);
      piece(side ? 'M229 106 q14 -10 24 -1 q-4 9 -18 9Z' : 'M236 106 q17 -11 30 -2 q-6 13 -19 13Z', '#e5b657', 4);
    }
  }, 3902);
  const rim = document.createElement('canvas');
  rim.width = width;
  rim.height = height;
  const ctx = rim.getContext('2d');
  for (let i = 0; i < 24; i++) {
    const angle = i / 24 * Math.PI * 2;
    ctx.drawImage(artwork, Math.cos(angle) * 7, Math.sin(angle) * 7);
  }
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#fcf5e7';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(artwork, 0, 0);
  const grain = ctx.getImageData(0, 0, width, height);
  let seed = 104729;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (grain.data[i + 3] < 230) continue;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const mottling = 2.2 * Math.sin(.11 * x + .21 * y) * Math.sin(.17 * x - .19 * y);
      const fiber = (seed / 4294967296 - .5) * 13 + mottling;
      for (let c = 0; c < 3; c++) grain.data[i + c] += fiber;
    }
  }
  ctx.putImageData(grain, 0, 0);
  return rim;
}

function faceCard(base, look, pose, expression, mouthOpen) {
  const side = pose !== 'front' && pose !== 'glance';
  const worried = expression === 'worried';
  const surprised = expression === 'surprised';
  const glance = pose === 'glance' ? 10 : 0;
  const eyes = side ? [241] : [169, 230];
  const face = document.createElement('canvas');
  face.width = width;
  face.height = height;
  const g = face.getContext('2d');
  g.drawImage(base, 0, 0);
  g.lineCap = 'round';
  for (const x of eyes) {
    g.fillStyle = '#d97867';
    g.globalAlpha = .52;
    g.beginPath(); g.ellipse(x - (side ? 14 : 0), 225, 16, 9, -.1, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = g.strokeStyle = look.ink;
    g.beginPath(); g.ellipse(x + glance, 202, surprised ? 11 : 10, surprised ? 15 : expression === 'calm' ? 10 : 13, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff5e9';
    g.beginPath(); g.arc(x + glance + 3, 197, 3.7, 0, Math.PI * 2); g.fill();
    if (worried || surprised) {
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(x + glance - 10, surprised ? 181 : 187);
      g.quadraticCurveTo(x + glance, worried ? 178 : 174, x + glance + 10, 182); g.stroke();
    }
  }
  const x = side ? 255 : 200;
  const y = side ? 232 : 239;
  g.strokeStyle = look.ink;
  g.lineWidth = 4.4;
  g.beginPath();
  if (mouthOpen || surprised) {
    g.ellipse(x, y, side ? 5 : 8, mouthOpen ? 8 : 6, 0, 0, Math.PI * 2);
    g.fillStyle = '#b76858'; g.fill();
  } else {
    g.moveTo(x - 8, y);
    g.quadraticCurveTo(x, y + (worried ? -8 : expression === 'calm' ? 3 : 10), x + 8, y);
  }
  g.stroke();
  return face;
}

// Render reference views and runtime cards from the same immutable look recipe.
function mirrorCard(original) {
  const flipped = document.createElement('canvas');
  flipped.width = width; flipped.height = height;
  const ctx = flipped.getContext('2d');
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(original, 0, 0);
  return flipped;
}

export function drawPaperActorCard(look = PAPER_BODY, pose = 'front', { blank = false, expression = 'happy', mouthOpen = false } = {}) {
  const actorLook = blank ? PAPER_BODY : { ...PAPER_BODY, ...look };
  const modelPose = pose === 'left-profile' ? 'profile' : pose;
  const base = fullCutout(actorLook, modelPose);
  const art = actorLook.face && pose !== 'back' ? faceCard(base, actorLook, modelPose, expression, mouthOpen) : base;
  return pose === 'left-profile' ? mirrorCard(art) : art;
}

// Build all cards once; update accepts a sample from samplePaperActing.
export function createPaperActor(scene, look, { scale = 1, x = 0, y = 0, z = 0, camera } = {}) {
  const actorLook = { ...PAPER_BODY, ...look };
  const group = new THREE.Group();
  const turn = new THREE.Group();
  const roll = new THREE.Group();
  group.add(turn); turn.add(roll);
  group.position.set(x, y, z);
  scene?.add(group);
  const poseArms = camera && !actorLook.detachedHands && !stockProps.has(actorLook.prop)
    ? createPaperArms(group,actorLook,scale) : null;
  if (poseArms) actorLook.detachedHands = true;
  const w = 1.62 * scale;
  const h = w * height / width;
  const thickness = .022 * scale;
  const deck = new Map();
  const kraft = new THREE.MeshStandardMaterial({ color: '#d9bc94', roughness: .96, side: THREE.DoubleSide });
  for (const pose of poseCards) {
    const modelPose = pose === 'left-profile' ? 'profile' : pose;
    const base = fullCutout(actorLook, modelPose);
    const silhouette = pose === 'left-profile' ? mirrorCard(base) : base;
    const card = board(roll, silhouette, w, h, 0, h * (426 / height - .5), 0);
    const edge = new THREE.Mesh(paperThickness(silhouette, w, h, thickness), kraft);
    card.add(edge);
    const faces = {};
    for (const expression of expressions) {
      faces[expression] = [false, true].map(mouthOpen => {
        if (!actorLook.face || pose === 'back') return card.material.map;
        const face = faceCard(base, actorLook, modelPose, expression, mouthOpen);
        const tex = new THREE.CanvasTexture(pose === 'left-profile' ? mirrorCard(face) : face);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        return tex;
      });
    }
    card.visible = pose === 'front';
    deck.set(pose, { card, faces });
  }
  let shown = deck.get('front').card;
  const actor = {
    group,
    update(t, { pose = 'front', turnY = 0, expression = 'happy', speaking = false, heading = 0, contacts } = {}) {
      const { card, faces } = deck.get(pose) || deck.get('front');
      shown.visible = false;
      card.visible = true;
      shown = card;
      const mouth = speaking && Math.sin(t * 17.5) > -.12 ? 1 : 0;
      const tex = (faces[expression] || faces.happy)[mouth];
      card.material.map = tex;
      card.customDepthMaterial.map = tex;
      turn.rotation.y = heading + turnY;
      roll.rotation.z = .012 * Math.sin(t * 2.4) + (speaking ? .007 * Math.sin(t * 8.1) : 0);
      poseArms?.(camera,turn.rotation.y,turnY,anatomicalHeading[pose] ?? 0,contacts);
    },
  };
  if (poseArms) actor.update(0);
  return actor;
}
