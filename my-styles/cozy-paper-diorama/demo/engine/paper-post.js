// Cozy Painted Diorama post-processing chain v2:
// scene -> (MSAA + depth) -> cutout-safe GTAO -> HD-2D tilt-shift + physical DoF -> HDR knee -> bloom
// -> dreamy warm halation + Ghibli split-toning (cool lavender shadows / warm cream highlights) + paper tooth -> ACES tone mapping
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const cocShader = {
  uniforms: {
    tColor: { value: null }, tDepth: { value: null }, tAO: { value: null },
    aoAmt: { value: 0 }, aoDebug: { value: 0 },
    focus: { value: 7.0 }, aper: { value: 4.5 }, maxCoc: { value: 14 },
    near: { value: 0.2 }, far: { value: 80 },
    tiltAmt: { value: 7.5 }, tiltC: { value: 0.48 }, tiltW: { value: 0.14 }, tiltF: { value: 0.32 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: `
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D tColor, tDepth, tAO;
    uniform float aoAmt, focus, aper, maxCoc, near, far, aoDebug, tiltAmt, tiltC, tiltW, tiltF;
    void main(){
      float d = texture2D(tDepth, vUv).x;
      float z = -perspectiveDepthToViewZ(d, near, far);
      float c = clamp(aper * (1.0/focus - 1.0/z), -maxCoc, maxCoc);
      // HD-2D style signed tilt-shift band: above sharp band = far (+), below = near (-)
      float dy = vUv.y - tiltC;
      float tc = min(maxCoc, tiltAmt * smoothstep(tiltW, tiltW + tiltF, abs(dy)));
      if (tc > abs(c)) c = dy > 0. ? tc : -tc;

      vec3 col = texture2D(tColor, vUv).rgb;
      if (any(isnan(col)) || any(isinf(col))) col = vec3(0.);
      col = max(col, vec3(0.));
      // Soft filmic HDR knee above 3.5 to preserve cozy faces & prevent nuclear bloom whiteout
      float mx = max(col.r, max(col.g, col.b));
      if (mx > 3.5) col *= (3.5 + log(1.0 + (mx - 3.5))) / mx;
      col = min(col, vec3(12.));
      if (isnan(c) || isinf(c)) c = 0.;

      if (aoAmt > 0.) {
        float aoVal = pow(max(texture2D(tAO, vUv).r, 1e-4), 1.45);
        // Tint AO shadow slightly cool lavender-slate instead of dirty grey
        vec3 aoTint = mix(vec3(0.84, 0.85, 0.96), vec3(1.0), aoVal);
        col *= mix(vec3(1.0), aoVal * aoTint, aoAmt);
      }
      if (aoDebug > .5) col = vec3(pow(max(texture2D(tAO, vUv).r, 1e-4), 1.45));
      gl_FragColor = vec4(col, c);
    }`
};

const gatherShader = {
  uniforms: { tIn: { value: null }, res: { value: new THREE.Vector2(1920, 1080) }, maxCoc: { value: 14 } },
  vertexShader: cocShader.vertexShader,
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tIn; uniform vec2 res; uniform float maxCoc;
    void main(){
      vec4 c0 = texture2D(tIn, vUv); float a0 = abs(c0.a);
      if (maxCoc < .5) { gl_FragColor = vec4(c0.rgb, 1.); return; }
      vec3 acc = c0.rgb / (a0*a0 + 1.); float wsum = 1. / (a0*a0 + 1.);
      const int N = 96;
      for (int i = 0; i < N; i++) {
        float r = maxCoc * sqrt((float(i) + .5) / float(N));
        float th = float(i) * 2.39996;
        vec2 off = vec2(cos(th), sin(th)) * r / res;
        vec4 s = texture2D(tIn, vUv + off);
        float sa = abs(s.a);
        if (s.a > c0.a) sa = min(sa, max(a0, 0.));
        float w = smoothstep(r - 1.5, r + .5, sa) / (sa*sa + 1.);
        acc += s.rgb * w; wsum += w;
      }
      gl_FragColor = vec4(acc / wsum, 1.);
    }`
};

class CozyDofPass extends Pass {
  constructor(scene, camera, w, h, o = {}) {
    super();
    this.scene = scene; this.camera = camera; this.needsSwap = true; this.s = o.ssaa || 1;
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      samples: 4,
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType)
    });
    this.rtC = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.coc = new FullScreenQuad(new THREE.ShaderMaterial(cocShader));
    this.gat = new FullScreenQuad(new THREE.ShaderMaterial(gatherShader));
    this.gat.material.uniforms.res.value.set(w, h);
    this.focus = o.focus ?? 7.0;
    this.aper = o.aper ?? 4.5;
    this.maxCoc = o.maxCoc ?? 14;
    this.tiltAmt = o.tiltAmt ?? 7.5;
    this.tiltC = o.tiltC ?? 0.48;
    this.tiltW = o.tiltW ?? 0.14;
    this.tiltF = o.tiltF ?? 0.32;
    this.aoAmt = 0;
    if (o.ao) {
      this.ao = new GTAOPass(scene, camera, w, h);
      this.ao.output = GTAOPass.OUTPUT.Off;
      this.ao.updateGtaoMaterial({
        radius: o.aoRadius ?? 0.55,
        distanceExponent: 1.25,
        thickness: o.aoThickness ?? 1.0,
        scale: o.aoScale ?? 1.55,
        distanceFallOff: 0.65,
        samples: 16
      });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6 * this.s, rings: 2, samples: 16 });
      this.aoAmt = o.aoAmt ?? 0.52;
    }
  }

  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    // Cutout-safe GTAO: hide 2D alpha-tested standees during GTAO pass so no faint quad border appears!
    if (this.ao && this.aoAmt > 0) {
      const hidden = [];
      this.scene.traverse(obj => {
        if (obj.visible && obj.userData && obj.userData.isCutout) {
          obj.visible = false;
          hidden.push(obj);
        }
      });
      this.ao.render(renderer, null, null);
      for (const obj of hidden) obj.visible = true;
    }

    const u = this.coc.material.uniforms;
    u.tColor.value = this.rt.texture;
    u.tDepth.value = this.rt.depthTexture;
    u.focus.value = this.focus;
    u.aper.value = this.aper * this.s;
    u.maxCoc.value = this.maxCoc * this.s;
    u.near.value = this.camera.near;
    u.far.value = this.camera.far;
    u.tiltAmt.value = (this.tiltAmt || 0) * this.s;
    u.tiltC.value = this.tiltC ?? 0.48;
    u.tiltW.value = this.tiltW ?? 0.14;
    u.tiltF.value = this.tiltF ?? 0.32;
    u.tAO.value = this.ao ? this.ao.gtaoMap : null;
    u.aoDebug.value = this.aoDebug ? 1 : 0;
    u.aoAmt.value = this.ao ? this.aoAmt : 0;

    renderer.setRenderTarget(this.rtC);
    this.coc.render(renderer);

    const g = this.gat.material.uniforms;
    g.tIn.value = this.rtC.texture;
    g.maxCoc.value = this.maxCoc * this.s;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.gat.render(renderer);
  }
}

const cozyGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    amt: { value: 0.28 },
    fade: { value: 1.0 },
    warm: { value: 0.18 },
    contrast: { value: 0.10 },
    sat: { value: 1.06 },
    grainAmt: { value: 0.018 },
    halation: { value: 0.16 },
    shadowTint: { value: new THREE.Color('#7f7aa8') },
    highlightTint: { value: new THREE.Color('#fff3dc') },
    splitAmt: { value: 0.18 },
    transAmt: { value: 0.0 },
    transColor: { value: new THREE.Color('#1a1624') },
    res: { value: new THREE.Vector2(1920, 1080) }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float amt, fade, warm, contrast, sat, grainAmt, halation, splitAmt, transAmt;
    uniform vec3 shadowTint, highlightTint, transColor;
    uniform vec2 res;
    float hash21(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);

      // Dreamy filmic warm halation around bright lanterns/windows (zero extra pass!)
      if (halation > 0.001) {
        vec2 px = 3.2 / max(res, vec2(1.0));
        vec3 hSum = vec3(0.0);
        hSum += max(texture2D(tDiffuse, vUv + vec2( px.x,  px.y)).rgb - 0.85, 0.0);
        hSum += max(texture2D(tDiffuse, vUv + vec2(-px.x,  px.y)).rgb - 0.85, 0.0);
        hSum += max(texture2D(tDiffuse, vUv + vec2( px.x, -px.y)).rgb - 0.85, 0.0);
        hSum += max(texture2D(tDiffuse, vUv + vec2(-px.x, -px.y)).rgb - 0.85, 0.0);
        hSum += max(texture2D(tDiffuse, vUv + vec2( 2.2*px.x, 0.0)).rgb - 0.90, 0.0);
        hSum += max(texture2D(tDiffuse, vUv + vec2(-2.2*px.x, 0.0)).rgb - 0.90, 0.0);
        hSum *= 0.1667;
        c.rgb += hSum * vec3(1.12, 0.72, 0.42) * halation;
      }

      vec2 d = vUv - .5; d.x *= 1.18;
      float v = 1. - amt * smoothstep(.28, .88, length(d));
      c.rgb *= v * fade;
      c.rgb *= mix(vec3(1.), vec3(1.06, 1.00, .91), warm);

      // Ghibli/Pixar split-toning: cool lavender shadows + warm golden-cream highlights
      float luma = dot(c.rgb, vec3(.2126, .7152, .0722));
      if (splitAmt > 0.001) {
        float shMask = (1.0 - smoothstep(0.04, 0.42, luma)) * splitAmt;
        float hiMask = smoothstep(0.48, 1.15, luma) * (splitAmt * 0.75);
        c.rgb = mix(c.rgb, c.rgb * mix(vec3(1.0), shadowTint * 1.18, 0.65), shMask);
        c.rgb = mix(c.rgb, c.rgb * highlightTint, hiMask);
      }

      float l = dot(c.rgb, vec3(.2126, .7152, .0722));
      c.rgb = mix(vec3(l), c.rgb, sat);
      c.rgb = c.rgb * (1. + contrast) / (1. + contrast * c.rgb / (c.rgb + .65));

      // Delicate static paper tooth (never flickers!)
      if (grainAmt > 0.) {
        float g1 = hash21(floor(vUv * res * 0.5)) - 0.5;
        float g2 = hash21(floor(vUv * res * 0.25) + 17.3) - 0.5;
        c.rgb += (g1 * 0.65 + g2 * 0.35) * grainAmt;
      }

      // Smooth warm/twilight transition curtain between shots
      if (transAmt > 0.001) {
        c.rgb = mix(c.rgb, transColor, clamp(transAmt, 0.0, 1.0));
      }

      gl_FragColor = vec4(max(c.rgb, vec3(0.)), c.a);
    }`
};

export function makeCozyPost(renderer, scene, camera, w, h, o = {}) {
  const s = o.ssaa || 2;
  const W = Math.round(w * s);
  const H = Math.round(h * s);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }));
  const dof = new CozyDofPass(scene, camera, W, H, o);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(W, H),
    o.bloomStrength ?? 0.28,
    o.bloomRadius ?? 0.58,
    o.bloomThreshold ?? 1.12
  );
  const vig = new ShaderPass(cozyGradeShader);
  vig.uniforms.res.value.set(w, h);
  if (o.vignette != null) vig.uniforms.amt.value = o.vignette;
  if (o.warm != null) vig.uniforms.warm.value = o.warm;
  if (o.sat != null) vig.uniforms.sat.value = o.sat;
  if (o.contrast != null) vig.uniforms.contrast.value = o.contrast;
  if (o.grainAmt != null) vig.uniforms.grainAmt.value = o.grainAmt;
  if (o.halation != null) vig.uniforms.halation.value = o.halation;
  if (o.splitAmt != null) vig.uniforms.splitAmt.value = o.splitAmt;
  if (o.shadowTint) vig.uniforms.shadowTint.value.set(o.shadowTint);
  if (o.highlightTint) vig.uniforms.highlightTint.value.set(o.highlightTint);
  const out = new OutputPass();
  composer.addPass(dof);
  composer.addPass(bloom);
  composer.addPass(vig);
  composer.addPass(out);

  // Helper: smoothly lock tilt-shift sharp band onto a 3D world point (e.g. hero chest)
  function focusOn(worldPos, aperOverride = null) {
    const dist = camera.position.distanceTo(worldPos);
    dof.focus = Math.max(0.5, dist);
    if (aperOverride != null) dof.aper = aperOverride;
    const ndc = worldPos.clone().project(camera);
    const sy = Math.max(0.22, Math.min(0.78, ndc.y * 0.5 + 0.5));
    dof.tiltC = sy;
  }

  // Helper: smooth shot-to-shot warm/twilight transition fade (0 = clear, 1 = full curtain)
  function setTransition(amount = 0, hexColor = null) {
    vig.uniforms.transAmt.value = Math.max(0, Math.min(1, amount));
    if (hexColor) vig.uniforms.transColor.value.set(hexColor);
  }

  return { composer, dof, bloom, vig, focusOn, setTransition };
}
