import * as THREE from 'three';

// Laminate the alpha-tested outline. Only its perimeter becomes edge geometry.
export function paperThickness(canvas, width, height, thickness) {
  const sample = document.createElement('canvas');
  sample.width = 240;
  sample.height = Math.round(sample.width * canvas.height / canvas.width);
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
  const { data } = ctx.getImageData(0, 0, sample.width, sample.height);
  const solid = (x, y) => x >= 0 && y >= 0 && x < sample.width && y < sample.height && data[(y * sample.width + x) * 4 + 3] >= 122;
  const vertices = [];
  function strip(ax, ay, bx, by) {
    const a = [(ax / sample.width - .5) * width, (.5 - ay / sample.height) * height];
    const b = [(bx / sample.width - .5) * width, (.5 - by / sample.height) * height];
    vertices.push(...a, 0, ...b, 0, ...a, -thickness, ...b, 0, ...b, -thickness, ...a, -thickness);
  }
  for (let y = 0; y < sample.height; y++) {
    for (let x = 0; x < sample.width; x++) {
      if (!solid(x, y)) continue;
      if (!solid(x - 1, y)) strip(x, y, x, y + 1);
      if (!solid(x + 1, y)) strip(x + 1, y + 1, x + 1, y);
      if (!solid(x, y - 1)) strip(x + 1, y, x, y);
      if (!solid(x, y + 1)) strip(x, y + 1, x + 1, y + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Source and receiver are parallel sibling cards. Clip the soft local shadow
// to the receiving silhouette so it cannot darken empty sky or fill a rectangle.
export function shadePaperLayer(receiver, source, { offsetX = .042, offsetY = -.055, blur = .022, opacity = .32 } = {}) {
  const original = receiver.material.map.image;
  const paint = document.createElement('canvas');
  paint.width = original.width;
  paint.height = original.height;
  const shadow = document.createElement('canvas');
  shadow.width = paint.width;
  shadow.height = paint.height;
  const ctx = shadow.getContext('2d');
  const px = paint.width / receiver.geometry.parameters.width;
  const py = paint.height / receiver.geometry.parameters.height;
  const w = source.geometry.parameters.width * px;
  const h = source.geometry.parameters.height * py;
  ctx.filter = 'blur(' + (blur * px) + 'px)';
  ctx.drawImage(source.material.map.image,
    paint.width / 2 + (source.position.x - receiver.position.x + offsetX) * px - w / 2,
    paint.height / 2 - (source.position.y - receiver.position.y + offsetY) * py - h / 2, w, h);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(49,29,32,' + opacity + ')';
  ctx.fillRect(0, 0, paint.width, paint.height);
  const surface = paint.getContext('2d');
  surface.drawImage(original, 0, 0);
  surface.globalCompositeOperation = 'source-atop';
  surface.drawImage(shadow, 0, 0);
  receiver.material.map.image = paint;
  receiver.material.map.needsUpdate = true;
}

export function addPaperEdge(card, thickness, color = '#d4b995') {
  const { width, height } = card.geometry.parameters;
  const canvas = card.material.map.image;
  const edge = new THREE.Mesh(paperThickness(canvas, width, height, thickness),
    new THREE.MeshStandardMaterial({ color, roughness: .96, side: THREE.DoubleSide }));
  card.add(edge);
  return edge;
}
