import { drawPaperActorCard, PAPER_BODY, PAPER_CAST } from '../engine/paper-actor.js';

const canvas = document.createElement('canvas');
canvas.width = innerWidth;
canvas.height = innerHeight;
document.body.appendChild(canvas);
const ctx = canvas.getContext('2d');
const sheet = [
  { name:'Blank base', look:PAPER_BODY },
  { name:'Lantern keeper', look:PAPER_CAST.keeper },
  { name:'Traveler', look:PAPER_CAST.traveler },
].map(entry => ({
  name:entry.name,
  cards:['front','profile'].map(pose => drawPaperActorCard(entry.look, pose)),
}));

function render() {
  const width = 1600;
  const height = 900;
  const fit = Math.min(canvas.width / width, canvas.height / height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#aca79d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(fit, 0, 0, fit, (canvas.width - width * fit) / 2, (canvas.height - height * fit) / 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#2e2926';
  ctx.font = '600 42px Georgia';
  ctx.fillText('Cozy Paper Diorama 2.5D', 66, 93);
  ctx.font = '22px system-ui';
  ctx.fillText('Full-body paper actor reference', 69, 130);
  for (const [i, entry] of sheet.entries()) {
    const x = 68 + i * 496;
    ctx.fillStyle = '#4d4741';
    ctx.fillRect(x, 185, 432, 1);
    ctx.font = '600 23px system-ui';
    ctx.fillText(entry.name, x, 225);
    for (const [j, card] of entry.cards.entries()) {
      const cx = x + j * 217;
      ctx.save();
      ctx.shadowColor = '#33261f5c';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 7;
      // Crop shared empty margin around the card and retain the identical foot baseline.
      ctx.drawImage(card, 64, 22, 290, 424, cx - 4, 262, 218, 319);
      ctx.restore();
      ctx.fillStyle = '#433c35';
      ctx.font = '19px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(j === 0 ? 'Front' : 'Right profile', cx + 102, 633);
      ctx.textAlign = 'left';
    }
  }
  ctx.fillStyle = '#62564c';
  ctx.font = '19px system-ui';
  ctx.fillText('Blank stock, painted grain and a warm-white die-cut edge', 70, 755);
  ctx.strokeStyle = '#877d71';
  ctx.strokeRect(770, 696, 549, 125);
  ctx.save();
  ctx.beginPath();
  ctx.rect(772, 698, 545, 121);
  ctx.clip();
  ctx.drawImage(sheet[1].cards[0], 223, 39, 65, 57, 833, 696, 310, 188);
  ctx.restore();
  ctx.fillStyle = '#413932';
  ctx.fillText('Edge and grain close-up', 770, 858);
}

window.DUR = 1;
window.render = render;
render();
window.READY = true;
