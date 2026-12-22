// Земля: карта покрытия (лужи/газон/песок/плитка), мокрый асфальт, рябь, плоское отражение.
import * as THREE from 'three';
import { HALF, patch } from './yard_kit.js';
const N = 512, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// газоны [x0,z0,x1,z1], песок [x,z,r], лужи [x,z,r,сила]
const LAWN = [[-40, -36, -12, 44], [-16, 32, 38, 62], [-12, -44, 20, -10], [10, 6, 32, 30], [50, -30, 64, 36], [-80, 16, -44, 42], [-80, -80, 8, -74]];
const SAND = [[-1, 26, 6], [9.5, 24, 5], [6, 13, 5], [-7, 17, 5]];
const PUD = [[46, -45, 11, .5], [38, -50, 6, .38], [56, -42, 7, .4], [-56, 4, 6, .42], [-57, -22, 5, .32], [6, -11, 6, .42], [28, -4, 6, .4], [-24, 60, 5, .4], [-38, -56, 6, .42], [60, 36, 6, .4], [28, -22, 6, .3], [0, 70, 9, .32], [70, 0, 7, .3], [-10, -58, 6, .3], [33, 6, 4, .3]];
export function createGround(G, S) {
  const n = S.uN.value, d = new Uint8Array(N * N * 4), box = (x, z, r) => Math.min(sm(r[0] - .5, r[0] + .5, x), 1 - sm(r[2] - .5, r[2] + .5, x), sm(r[1] - .5, r[1] + .5, z), 1 - sm(r[3] - .5, r[3] + .5, z));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) / N * HALF * 2 - HALF, z = (j + .5) / N * HALF * 2 - HALF, a = n.sample(x * .012, z * .012), b = n.sample(x * .045 + .3, z * .045), wx = x + (b - .5) * 5, wz = z + (a - .5) * 5;
    let g = 0, s = 0; for (const r of LAWN) g = Math.max(g, box(wx, wz, r)); for (const q of SAND) s = Math.max(s, 1 - sm(q[2] - 1, q[2] + .6, Math.hypot(wx - q[0], wz - q[1])));
    // протоптанные тропинки
    const path = Math.min(Math.abs(wx + wz * .55 - 6), Math.abs(wx - wz * .9 + 10), Math.abs(wz + 2)); g *= sm(1.1, 2.3, path); 
    let p = (a - .5) * 1.5 + (b - .5) * .7 + .42; for (const q of PUD) { const e = Math.hypot(x - q[0], z - q[1]) / q[2]; if (e < 1.3) p += q[3] * (1 - sm(.2, 1.3, e)); } p -= g * .28 + s * .5; if (Math.abs(x - 60) < 19.4 && Math.abs(z - 59) < 17.4) p = 0;
    const k = (j * N + i) * 4; d[k] = Math.max(0, Math.min(1, p)) * 255; d[k + 1] = g * 255; d[k + 2] = s * 255; d[k + 3] = 255; }
  const map = new THREE.DataTexture(d, N, N); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const at = (x, z) => { const i = Math.floor((x + HALF) / (HALF * 2) * N), j = Math.floor((z + HALF) / (HALF * 2) * N); return i < 0 || j < 0 || i >= N || j >= N ? -1 : (j * N + i) * 4; };
  // отражение
  const Q = G.quality, on = Q >= 1, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 0 });
  const U = { uG: { value: map }, uRefl: { value: rt.texture }, uTM: { value: new THREE.Matrix4() }, uOn: { value: 0 } };
  const mat = patch(S, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 }), 'plain', { key: 'ground', bump: .5, uniforms: U, noWet: true,
    pars: `uniform sampler2D uG,uRefl; uniform mat4 uTM; uniform float uOn; float gP,gW; vec2 gR;
      float hh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      vec2 ripple(vec2 p){ vec2 s=vec2(0.); for(int k=0;k<2;k++){ vec2 q=p*(1.+float(k)*.6)+float(k)*7.3, id=floor(q), f=fract(q)-.5; float h=hh(id+float(k)*19.), t=fract(uTime*(1.1+h*.5)+h*9.); vec2 o=(vec2(hh(id+4.),hh(id+8.))-.5)*.45; vec2 e=f-o; float r=length(e), w=(r-t*.5)*26.; s+=e/max(r,.01)*sin(w)*exp(-w*w*.10)*(1.-t)*step(h,uRain*1.1); } return s; }`,
    color: `vec4 GM=texture2D(uG,clamp((vFogW.xz+${HALF}.)/${HALF * 2}.,0.,1.)); vec4 n3=texture2D(uN,vFogW.xz*.55); float edge=n1.r*.6+n3.r*.4; float gr=smoothstep(.35,.65,GM.g+(edge-.5)*.6), sa=smoothstep(.4,.6,GM.b+(edge-.5)*.3);
      vec3 asp=mix(vec3(.052,.054,.058),vec3(.088,.087,.085),n2.r)*mix(.72,1.25,n3.g); float ck=abs(texture2D(uN,vFogW.xz*.034+.11).g-.5); asp*=mix(.45,1.,smoothstep(.0,.012,ck)); asp*=mix(.8,1.,smoothstep(.35,.4,texture2D(uN,vFogW.xz*.009).g));
      vec3 grs=mix(vec3(.055,.042,.028),mix(vec3(.035,.05,.02),vec3(.085,.075,.035),n3.g),smoothstep(.35,.6,edge)); vec3 snd=vec3(.20,.155,.10)*mix(.7,1.15,n3.r);
      vec3 gc=mix(mix(asp,grs,gr),snd,sa); bool ins=inArena(vFogW); float th=mix(.80,.50,uWet); gP=ins?0.:smoothstep(th,th+.045,GM.r+(n3.r-.5)*.07+(n1.r-.5)*.05)*(1.-sa); gW=ins?.08:uWet*(1.-.75*sa)*(1.-.45*gr)*mix(.65,1.15,n1.g)+smoothstep(th-.16,th,GM.r)*.35; gW=clamp(gW,0.,1.); gc*=1.-.42*gW; gc=mix(gc,gc*.35,gP); diffuseColor.rgb=gc; float wt=gW; gR=vec2(0.);`,
    rough: 'roughnessFactor=mix(mix(.92,.40+.25*gr,gW),.045,gP);',
    normal: `{ vec2 rp=ripple(vFogW.xz*1.5)*uRain*smoothstep(45.,8.,length(vViewPosition)); vec2 wv=(texture2D(uN,vFogW.xz*.09+uTime*.012).ba-.5)*.06; vec2 fine=(n3.ba-.5)*.5*(1.-gP); gR=mix(fine*.35+(n1.ba-.5)*.25,rp*.32+wv,gP); normal=normalize((viewMatrix*vec4(mix(fine,rp*.35+wv,gP).x,1.,mix(fine,rp*.35+wv,gP).y,0.)).xyz); }`,
    out: `if(uOn>.5){ vec4 rc=uTM*vec4(vFogW,1.); vec2 ruv=rc.xy/rc.w; float cs=saturate(dot(normalize(vViewPosition),(viewMatrix*vec4(0.,1.,0.,0.)).xyz)); float fr=.03+.97*pow(1.-cs,4.); vec3 pr=textureLod(uRefl,ruv+gR*vec2(.10,.16),.6).rgb;
      outgoingLight=mix(outgoingLight,pr,gP*clamp(fr*1.1+.16,0.,.92)); vec3 wr=textureLod(uRefl,ruv+gR*vec2(.05,.10),2.5).rgb*.34; for(int i=1;i<4;i++){ float k=float(i)*(.018+.02*n3.g); wr+=(textureLod(uRefl,ruv+vec2(gR.x*.06,k),3.).rgb+textureLod(uRefl,ruv+vec2(gR.x*.06,-k),3.).rgb)*.11; } outgoingLight+=wr*(1.-gP)*gW*gW*(fr*.75+.05)*(1.-.75*gr); }` });
  const g = new THREE.PlaneGeometry(700, 700, 1, 1); g.rotateX(-Math.PI / 2); const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'yard_ground'; G.scene.add(mesh);
  G.phys.addBox({ pos: { x: 0, y: -1, z: 0 }, size: { x: 190, y: 2, z: 190 }, surface: 'asphalt', kind: 'ground' });
  // зеркальная камера (плоскость y=0)
  const vc = new THREE.PerspectiveCamera(), hidden = [], pl = new THREE.Plane(), cp = new THREE.Vector4(), q = new THREE.Vector4(), fwd = new THREE.Vector3(), pos = new THREE.Vector3(), tgt = new THREE.Vector3(), rot = new THREE.Matrix4(), size = new THREE.Vector2();
  return {
    mesh, rt, U,
    puddle: (x, z) => { const k = at(x, z); return k >= 0 && d[k] / 255 > .80 - .30 * G.wet; },
    surface: (x, z) => { const k = at(x, z); if (k < 0) return 'asphalt'; if (d[k] / 255 > .80 - .30 * G.wet && d[k + 2] < 90) return 'water'; return d[k + 2] > 128 ? 'gravel' : d[k + 1] > 128 ? 'grass' : 'asphalt'; },
    prerender(r, cam, hide, mine, skip) {
      if (!on || skip) { U.uOn.value = 0; return; }
      pos.setFromMatrixPosition(cam.matrixWorld); if (pos.y < .05) { U.uOn.value = 0; return; } U.uOn.value = 1;
      const main = G.post?.main, W = Math.max(64, (main ? main.width : 1280) >> (Q >= 2 ? 1 : 2)), H = Math.max(64, (main ? main.height : 720) >> (Q >= 2 ? 1 : 2)); if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
      rot.extractRotation(cam.matrixWorld); fwd.set(0, 0, -1).applyMatrix4(rot); vc.position.set(pos.x, -pos.y, pos.z); tgt.set(pos.x + fwd.x, -(pos.y + fwd.y), pos.z + fwd.z); vc.up.set(0, 1, 0).applyMatrix4(rot); vc.up.y *= -1; vc.lookAt(tgt); vc.near = cam.near; vc.far = cam.far; vc.updateMatrixWorld(); vc.projectionMatrix.copy(cam.projectionMatrix);
      U.uTM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
      pl.set(tgt.set(0, 1, 0), -.03).applyMatrix4(vc.matrixWorldInverse); cp.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const e = vc.projectionMatrix.elements; q.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
      hidden.length = 0; for (const o of G.scene.children) { if (!o.visible || o.isLight) continue; const h = mine.has(o) ? hide.has(o) : (o.isInstancedMesh || o.isPoints || o.isSprite || (o.position.x - pos.x) ** 2 + (o.position.z - pos.z) ** 2 > 400); if (h) { o.visible = false; hidden.push(o); } }
      const au = r.shadowMap.autoUpdate, t = r.getRenderTarget(), ac = r.autoClear; r.shadowMap.autoUpdate = false; r.autoClear = true; r.setRenderTarget(rt); r.render(G.scene, vc); r.setRenderTarget(t); r.autoClear = ac; r.shadowMap.autoUpdate = au; for (const o of hidden) o.visible = true;
    },
  };
}
