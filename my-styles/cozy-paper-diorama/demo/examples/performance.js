import * as THREE from 'three';
import { actorChoices, camera } from './scenes.js';
import { drawCozyLine } from '../engine/paper-performance.js';
import { samplePaperActing, updatePaperActor } from '../engine/paper-acting.js';

const drawScene = window.render;
window.READY = false;
const overlay = document.createElement('canvas');
overlay.id = 'paper-overlay';
overlay.width = innerWidth;
overlay.height = innerHeight;
document.body.appendChild(overlay);
const ctx = overlay.getContext('2d');

const cues = [
  { at: 0, pose: 'front', speaking: true },
  { at: 2.90, pose: 'glance', expression: 'calm' },
  { at: 3.30, pose: 'walk', turnSeconds: .40, stepSeconds: .24, expression: 'calm' },
  { at: 4.76, pose: 'profile', expression: 'worried' },
  { at: 5.02, pose: 'front', turnSeconds: .38, expression: 'worried' },
  { at: 5.70, pose: 'front', expression: 'surprised' },
];
const listenerCues = [{at:0,pose:'glance',expression:'calm'},{at:4.70,pose:'glance',expression:'worried'}];
const dialogue = {start:0,end:2.9,voiceStart:.18,voiceEnd:2.6,visual:'[actor:hero]',speaker:'clone-him',voice:'เดี๋ยวฉันไปดูเอง'};
const narration = {start:5.72,end:7.45,voiceStart:5.83,voiceEnd:7.10,visual:'[narrator]',speaker:'clone-him',voice:'แต่ประตูเปิดอยู่ก่อนแล้ว'};
const project = new THREE.Vector3();
const cardsOnly = new URLSearchParams(location.search).get('captions') === '0';
window.DUR = 7.5;
window.EV = [];
let boxes = [];
window.TEXTS = () => boxes;
window.PAPER_POSE = t => samplePaperActing(t, cues);
window.render = t => {
  for (const [id, { actor, x, z }] of actorChoices) {
    const hero = id === 'hero';
    const distance = hero ? .79 * THREE.MathUtils.smoothstep(t, 3.70, 4.76) : 0;
    actor.group.position.x = x + distance;
    const heading = Math.atan2(camera.position.x - actor.group.position.x, camera.position.z - z);
    updatePaperActor(actor, t, { id, heading, shot: t < dialogue.end ? dialogue : null, cues: hero ? cues : listenerCues });
  }
  drawScene(t);
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  boxes = cardsOnly ? [] : [drawCozyLine(ctx, t < 3.5 ? dialogue : narration, t, {
    actorAnchor(id) {
      const target = actorChoices.get(id);
      if (!target) return null;
      project.copy(target.actor.group.position);
      project.y += target.scale * 1.40;
      project.project(camera);
      return { x:(project.x * .5 + .5) * overlay.width, y:(.5 - project.y * .5) * overlay.height };
    },
  })].filter(Boolean);
};

await document.fonts.load('600 27px "IBM Plex Sans Thai"', dialogue.voice);
window.render(0);
window.READY = true;
