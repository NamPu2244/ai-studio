import * as THREE from 'three';
import { board, paint, cut, trace } from './paper-cutouts.js';
import { addPaperEdge } from './paper-depth.js';

const sleeveSteps = 28;
const up = new THREE.Vector3(0, 1, 0);
const forward = new THREE.Vector3(0, 0, 1);
const restPoses = {
  left: { shoulder:[.373,.694,.095], reaching:[.275,.765,.039], elbow:[.421,.522,.137], hand:[.453,.321,.139] },
  right:{ shoulder:[-.373,.694,.095], reaching:[-.275,.756,.035], elbow:[-.426,.511,.128], hand:[-.448,.309,.120] },
};

function drawPalm(look) {
  return paint(150,150,g=>{
    cut(g,'M75 24 A51 51 0 1 1 75 126 A51 51 0 1 1 75 24Z',look.skin,13);
  },482);
}

function sleeveArt(look) {
  return paint(160,260,g=>{
    cut(g,'M35 49 Q38 16 62 13 Q95 7 113 21 Q126 32 125 51 L119 236 Q114 246 48 246 L35 229Z',look.coat ?? look.skin,13);
    trace(g,'M42 190 L117 187 L118 234 Q102 241 47 238Z','#291e2540');
    trace(g,'M56 42 Q55 103 58 174 L64 177 Q63 99 67 38Z','#fff1da25');
    trace(g,'M44 188 Q75 190 116 185','transparent',3,'#291e255e');
  },134);
}

function makeSleeve(scene,look) {
  const sleeve=board(scene,sleeveArt(look),1,1,0,0,0,.13);
  sleeve.geometry.dispose();
  const geometry=new THREE.BufferGeometry();
  const uv=[];
  const indices=[];
  for(let i=0;i<=sleeveSteps;i++) {
    const v=1-i/sleeveSteps;
    uv.push(0,v,1,v);
    if(i<sleeveSteps) {
      const a=i*2;
      indices.push(a,a+2,a+1,a+1,a+2,a+3);
    }
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(uv.length/2*3),3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  sleeve.geometry=geometry;
  sleeve.frustumCulled=false;
  return sleeve;
}

function createPaperArm(scene, look) {
  const sleeve=makeSleeve(scene,look);
  const hand=board(scene,drawPalm(look),.23,.23,0,0,0,.04);
  addPaperEdge(hand,.008);
  return {sleeve,hand};
}

function poseSleeve(sleeve, shoulder, elbow, wrist, view, camera, reach) {
  const positions=sleeve.geometry.attributes.position;
  const start=shoulder.clone();
  start.y+=.042;
  // Seat the sleeve behind the coat edge at the shoulder and bring it forward toward the cuff.
  start.addScaledVector(view,THREE.MathUtils.lerp(-.018,-.048,reach));
  const end=wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(),.054);
  end.addScaledVector(view,-.034);
  // Advance along the sleeve so a bent elbow cannot fold the cutout back on itself.
  const along=end.clone().sub(start);
  along.addScaledVector(view,-along.dot(view)).normalize();
  const bend=elbow.clone().sub(start);
  bend.addScaledVector(along,-bend.dot(along));
  const upper=start.clone().lerp(end,.29).addScaledVector(bend,1.04);
  const lower=start.clone().lerp(end,.70).addScaledVector(bend,1.04);
  const points=new THREE.CubicBezierCurve3(start,upper,lower,end).getPoints(sleeveSteps);
  for(let i=0;i<points.length;i++) {
    const p=points[i];
    const axis=points[Math.min(i+1,sleeveSteps)].clone().sub(points[Math.max(i-1,0)]).normalize();
    const side=axis.clone().cross(view);
    if(side.lengthSq()<.001) side.set(1,0,0).applyQuaternion(camera.quaternion);
    side.normalize().multiplyScalar(THREE.MathUtils.lerp(.130,.105,i/sleeveSteps));
    positions.setXYZ(i*2,p.x-side.x,p.y-side.y,p.z-side.z);
    positions.setXYZ(i*2+1,p.x+side.x,p.y+side.y,p.z+side.z);
  }
  positions.needsUpdate=true;
  sleeve.geometry.computeVertexNormals();
}

function animatePaperArm(arm, { shoulder, contact, pole, camera, restElbow, reach }) {
  arm.hand.position.copy(contact);
  arm.hand.quaternion.copy(camera.quaternion);

  const axis=contact.clone().sub(shoulder);
  const distance=axis.length();
  axis.normalize();
  const bend=pole.clone().addScaledVector(axis,-pole.dot(axis)).normalize();
  const spread=Math.sqrt(Math.max(.012,.445**2-(distance/2)**2));
  const reachingElbow=shoulder.clone().lerp(contact,.49).addScaledVector(bend,spread*.66);
  const elbow=restElbow.clone().lerp(reachingElbow,reach);
  // Meet the round cutout on the side facing the sleeve.
  const view=forward.clone().applyQuaternion(camera.quaternion);
  const toElbow=elbow.clone().sub(contact);
  toElbow.addScaledVector(view,-toElbow.dot(view)).normalize();
  const wrist=contact.clone().addScaledVector(toElbow,.057);
  poseSleeve(arm.sleeve,shoulder,elbow,wrist,view,camera,reach);
}

export function createPaperArms(parent, look, scale) {
  const layer = new THREE.Group();
  // The approved shoulder, elbow and cuff positions were laid out on a 1.35-scale card.
  layer.scale.setScalar(scale / 1.35);
  parent.add(layer);
  const arms = { left:createPaperArm(layer,look), right:createPaperArm(layer,look) };
  const view = { quaternion:new THREE.Quaternion() };
  const cardRotation = new THREE.Quaternion();
  const inverse = new THREE.Quaternion();
  const pole = new THREE.Vector3(0,-1,.12);

  return function poseArms(camera, cardHeading, turnY, sideOffset, contacts) {
    layer.getWorldQuaternion(inverse).invert();
    camera.getWorldQuaternion(view.quaternion).premultiply(inverse);
    // At a pose swap, put the sleeves on the same narrow edge as the body card.
    const cardFace = Math.cos(turnY) ** 2;
    const edge = 1-cardFace;
    cardRotation.setFromAxisAngle(up,cardHeading);
    view.quaternion.slerp(cardRotation,edge);
    const anatomy = cardHeading+sideOffset*cardFace;
    const bodyPoint = ([x,y,z]) => new THREE.Vector3(x,y,z*cardFace).applyAxisAngle(up,anatomy);
    for (const side of Object.keys(arms)) {
      const resting = restPoses[side];
      const grip = contacts?.[side];
      const reach = grip?.point ? THREE.MathUtils.clamp(grip.amount ?? 1,0,1) : 0;
      const contact = bodyPoint(resting.hand);
      if (reach > 0) contact.lerp(layer.worldToLocal(grip.point.clone()),reach);
      animatePaperArm(arms[side],{
        shoulder:bodyPoint(resting.shoulder).lerp(bodyPoint(resting.reaching),reach),
        contact,pole,camera:view,restElbow:bodyPoint(resting.elbow),reach,
      });
    }
  };
}
