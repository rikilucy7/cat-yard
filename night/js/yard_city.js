// Панельки: фасады шейдером (сотни окон), балконы, лоджии, кондиционеры, козырьки подъездов, дальний город, ТЭЦ.
import * as THREE from 'three';
import { mergeGeometries } from 'three/bgu';
import { patch } from './yard_kit.js';
export const CW = 6.4, FH = 5.9, Y0 = 1; // ширина секции, высота этажа, цоколь

const FACADE = {
  pars: 'varying vec4 vF; vec3 gEm; float gGl; float fh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float fbx(vec2 f,vec2 a,vec2 b,vec2 w){ vec2 s=smoothstep(a-w,a+w,f)*(1.-smoothstep(b-w,b+w,f)); return s.x*s.y; }',
  color: `gEm=vec3(0.); gGl=0.; float roof=vF.w; if(roof<.5){
    vec2 c=vec2(vF.x/${CW},(vF.y-${Y0}.)/${FH}), id=floor(c), f=fract(c), fw=max(fwidth(c)*.75,vec2(.002)); float sd=vF.z; vec2 k=id+sd*17.3; float h1=fh(k),h2=fh(k+3.7),h3=fh(k+9.1),h4=fh(k+15.3); float far=smoothstep(.02,.12,fw.x);
    float ground=step(c.y,0.); vec2 e=min(f,1.-f); float seam=(1.-smoothstep(.006,.012+fw.x,e.x))+(1.-smoothstep(.007,.013+fw.y,e.y)); diffuseColor.rgb*=1.-.55*min(seam,1.)*(1.-far); diffuseColor.rgb*=.86+.28*fh(k+31.); 
    float col=mod(id.x+floor(sd*7.),8.); bool stair=col==5.; bool balc=mod(id.x,3.)==1.; 
    vec2 a=stair?vec2(.33,.05):(balc?vec2(.16,.06):vec2(.2,.27)), b=stair?vec2(.67,.95):(balc?vec2(.84,.84):vec2(.8,.80)); 
    float w=fbx(f,a,b,fw)*(1.-ground)*step(c.y,vF.w<.5?999.:0.); float sill=fbx(f,vec2(a.x-.03,a.y-.035),vec2(b.x+.03,a.y),fw)*(1.-ground); diffuseColor.rgb*=1.+.5*sill; float shade=fbx(f,vec2(a.x,b.y),vec2(b.x,b.y+.03),fw); diffuseColor.rgb*=1.-.5*shade;
    if(w>.001){ vec2 q=(f-a)/(b-a); vec2 qw=fw/(b-a); float mu=stair?abs(fract(q.y*5.)-.5)-.46:0.; float fr=1.-fbx(q,vec2(.035,.045),vec2(.965,.955),qw); 
      if(!stair){ float mx=h3>.5?.36:.64; fr=max(fr,fbx(q,vec2(mx-.022,0.),vec2(mx+.022,1.),qw)); if(h4>.6) fr=max(fr,fbx(q,vec2(0.,.70),vec2(mx,.735),qw)); if(balc) fr=max(fr,fbx(q,vec2(mx,0.),vec2(1.,.36),qw)); } else fr=max(fr,step(.0,mu));
      float gl=w*(1.-fr); vec3 fc=h2>.55?vec3(.55):vec3(.24,.19,.15); diffuseColor.rgb=mix(diffuseColor.rgb,fc,w*fr); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.015,.02),gl); gGl=gl;
      float lit=step(h1,uLit*(ground>.5?0.:1.)); if(stair) lit=step(h1,.86);
      vec3 wc=h2<.60?mix(vec3(1.,.50,.17),vec3(1.,.70,.36),h3):(h2<.85?vec3(1.,.80,.55):(h2<.95?vec3(.62,.80,1.):vec3(.95,.32,.85))); float br=.30+1.15*h4*h4; 
      vec2 p2=q; float cu=smoothstep(.0,.1,p2.x-.24*h3)*smoothstep(.0,.1,1.-.24*h4-p2.x); float fold=.72+.28*sin(q.x*70.+h1*40.); float room=mix(.38,1.15,smoothstep(0.,1.,q.y))+.9*exp(-14.*dot(q-vec2(.3+.4*h3,.86),q-vec2(.3+.4*h3,.86))); float furn=1.-.6*step(q.y,.18+.22*fh(vec2(floor(q.x*5.),h1*50.)));
      vec3 L=wc*br*(h3>.7?fold*.75*mix(.8,1.1,q.y):room*furn*mix(.55*fold,1.,cu)); 
      if(stair){ L=mix(vec3(.62,.85,.62),vec3(1.,.75,.4),step(.5,sd))*.40*(.6+.5*fract(q.y*1.)); }
      float tv=step(.86,h3)*step(h1,uLit*1.25)*(stair?0.:1.); float tt=floor(uTime*(5.+h2*4.)); vec3 tvc=mix(vec3(.18,.35,1.),vec3(.7,.75,1.),fh(vec2(tt,h1)))*(.12+.7*fh(vec2(tt*.37,h2)))*(.5+.7*q.y); 
      L=mix(L*lit,tvc,tv); gEm=L*gl*1.25; }
    } else diffuseColor.rgb*=.5;`,
  rough: 'roughnessFactor=mix(roughnessFactor,.07,gGl);', normal: 'if(gGl>.5) normal=normalize(vNormal+(viewMatrix*vec4((n2.rgb-.5)*.03,0.)).xyz);', emit: 'totalEmissiveRadiance+=gEm;',
};
export function createCity(G, kit) {
  const S = kit.S, rng = G.rng, P = [], N = [], C = [], F = [], I = [], col = new THREE.Color();
  const mat = patch(S, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }), 'matte', { ...FACADE, key: 'facade', bump: .3, vertPars: 'attribute vec4 aF; varying vec4 vF;', vert: 'vF=aF;' });
  function tower(x, z, w, d, floors, c, o = {}) {
    const H = Y0 + floors * FH + 1.3, sd = rng(), y0 = o.y || 0; col.set(c); const q = (p, n, W, r) => { const b = P.length / 3; for (const v of p) P.push(...v); for (let i = 0; i < 4; i++) { N.push(...n); C.push(col.r, col.g, col.b); } const u0 = -W / 2 + CW * 400.5, h = r ? 0 : H; F.push(u0, 0, sd, r, u0 + W, 0, sd, r, u0 + W, h, sd, r, u0, h, sd, r); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, T = y0 + H;
    q([[a, y0, f], [b, y0, f], [b, T, f], [a, T, f]], [0, 0, 1], w, 0); q([[b, y0, e], [a, y0, e], [a, T, e], [b, T, e]], [0, 0, -1], w, 0); q([[b, y0, f], [b, y0, e], [b, T, e], [b, T, f]], [1, 0, 0], d, 0); q([[a, y0, e], [a, y0, f], [a, T, f], [a, T, e]], [-1, 0, 0], d, 0); q([[a, T, f], [b, T, f], [b, T, e], [a, T, e]], [0, 1, 0], w, 1);
    return H;
  }
  const wall = [0x8d9299, 0x9a958c, 0x858f9b, 0xa09a92, 0x7f8890], lamps = [], entr = [];
  // балконы и пр. — инстансы
  const b = (w, h, d, x, y, z, c = 0xffffff) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const conc = 0x9a9a98; // начало координат: плита сверху y=0, стена z=0, наружу +z
  kit.defInst('balcony', mergeGeometries([b(5.4, .3, 2.6, 0, -.15, 1.3, conc), b(5.4, 1.85, .22, 0, .925, 2.35), b(.22, 1.85, 2.4, -2.59, .925, 1.2), b(.22, 1.85, 2.4, 2.59, .925, 1.2), b(5.6, .15, .62, 0, 1.925, 2.35, 0x777a7c), b(.6, .15, 2.1, -2.5, 1.925, 1.05, 0x777a7c), b(.6, .15, 2.1, 2.5, 1.925, 1.05, 0x777a7c)]), kit.mats.matte);
  const mull = [b(5.4, .3, 2.6, 0, -.15, 1.3, conc), b(5.4, 1.7, 2.5, 0, .85, 1.25), b(5.6, .35, 2.7, 0, 4.15, 1.35, 0x8a8d90)]; for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) mull.push(b(.13, 2.4, .13, x, 2.85, 2.44, 0xd8d8d4)); for (const x of [-2.63, 2.63]) mull.push(b(.13, 2.4, .13, x, 2.85, .1, 0xd8d8d4), b(.13, 2.4, .13, x, 2.85, 1.25, 0xd8d8d4)); mull.push(b(5.3, .12, .13, 0, 1.75, 2.44, 0xd8d8d4));
  kit.defInst('loggia', mergeGeometries(mull), kit.mats.matte);
  { const g = new THREE.BoxGeometry(5.24, 2.4, 2.38); g.translate(0, 2.85, 1.2); const p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = p.getY(i) > 2.8 ? 1.25 : .5; a.fill(v, i * 3, i * 3 + 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); kit.defInst('loggiaGlass', g, new THREE.MeshBasicMaterial({ vertexColors: true }), { shadow: false }); }
  { const g = [b(1.9, 1.3, 1.0, 0, -.65, .6, 0xc9ccca), b(.12, .7, 1.1, -.7, -1.35, .55, 0x44484c), b(.12, .7, 1.1, .7, -1.35, .55, 0x44484c)]; const f = new THREE.CircleGeometry(.48, 14); f.translate(-.3, -.65, 1.11); const a = new Float32Array(f.attributes.position.count * 3).fill(.06); f.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.push(f); kit.defInst('ac', mergeGeometries(g), kit.mats.matte); }
  { const g = [b(1.5, .1, .1, 0, 0, 0)]; const d = new THREE.CylinderGeometry(.8, .5, .16, 14); d.rotateX(1.35); const a = new Float32Array(d.attributes.position.count * 3).fill(.75); d.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.push(d); kit.defInst('dish', mergeGeometries(g), kit.mats.matte); }
  const tint = [0x7f97a8, 0xa8967a, 0x8aa088, 0xa7a7a3, 0x9c7f74, 0x6f8494];
  const secrets = [], perches = [];
  // фасад, обращённый во двор: локально +z наружу, x вдоль
  function facade(x, z, ry, width, floors, o = {}) {
    kit.at(x, 0, z, ry, () => {
      const n = Math.floor(width / CW / 2 - .1);
      kit.box('matte', 0, 0, .15, width, 1, .3, 0x4a4d50, { block: false });
      for (let i = -n; i <= n; i++) {
        const X = i * CW, m = ((i + 400) % 3), ci = Math.floor((i + 402) / 3), wp = kit.world(X, 0, 2), near = Math.abs(X) < (o.lim ?? 999) && Math.min(Math.abs(wp.x), Math.abs(wp.z)) < 76;
        if (m === 1) { const climb = near && ci % 2 === 0; // столбец балконов
          const gl = rng() < .5; for (let k = 1; k < floors; k++) { const y = Y0 + k * FH, open = climb && k <= 4 ? true : (rng() < .28 ? !gl : gl) === false, t = rng.pick(tint); kit.inst(open ? 'balcony' : 'loggia', X, y, 0, t);
            if (!open) { const l = rng(); kit.inst('loggiaGlass', X, y, 0, l < .26 ? new THREE.Color(1, .56, .22).multiplyScalar(.5 + rng() * .9) : l < .33 ? new THREE.Color(.5, .7, 1).multiplyScalar(.6) : new THREE.Color(.02, .026, .036)); }
            if (open && rng() < .55) for (let j = 0; j < 3; j++) if (rng() < .7) kit.plane('cloth', X - 1.6 + j * 1.5, y + 3.0, 2.75, 1.1, 1.3 + rng() * .5, rng.pick([0xd8d4cc, 0x9fb4c9, 0xb05a4c, 0xd9c48a, 0x5d6f8c]));
            if (k <= 4) { if (open) { kit.box('matte', X, y - .3, 1.3, 5.4, .3, 2.6, 0, { v: false }); kit.box('matte', X, y, 2.35, 5.4, 1.85, .22, 0, { v: false }); kit.box('matte', X, y + 1.85, 2.35, 5.6, .15, .62, 0, { v: false }); for (const s of [-1, 1]) { kit.box('matte', X + 2.59 * s, y, 1.2, .22, 1.85, 2.4, 0, { v: false }); kit.box('matte', X + 2.5 * s, y + 1.85, 1.05, .6, .15, 2.1, 0, { v: false }); }
              if (near && k < 4 && rng() < .8) { const q = rng.int(1, 3); for (let j = 0; j < q; j++) kit.prop(rng() < .75 ? 'pot' : 'bottle', X - 1.7 + j * 1.6, y + 2, 2.35); } if (near && k < 4 && rng() < .3) kit.prop('box', X + 1, y, 1.1); if (climb && k > 1 && rng() < .4) perches.push(kit.world(X, y + 2, 2.35)); }
              else { kit.box('matte', X, y - .3, 1.35, 5.6, 4.62, 2.7, 0, { v: false }); if (near && k < 3 && rng() < .5) kit.prop('pot', X + 1.5, y + 4.33, 1.9); } } }
          if (climb) { const s = rng() < .5 ? -1 : 1; for (const [yy, xx] of [[3.5, 1.2], [6.3, 4.3], [11.9, 4.0], [17.8, 4.1], [23.7, 4.0]]) ac(X + xx * s, yy); }
        } else if (rng() < .5) { const y = Y0 + rng.int(1, floors - 1) * FH + 1.35; ac(X + (rng() - .5), y); }
        if (rng() < .10) kit.inst('dish', X + 2.4, Y0 + rng.int(3, floors - 1) * FH + 3, .5, 0xb8bcc0, { ry: rng() - .5 });
        if (m === 0 && ((i + 402) % 4) === 0 && near && !(o.noDoor && o.noDoor(X))) entrance(X);
      }
    });
    function ac(X, top) { kit.inst('ac', X, top, 0, [0xffffff, 0xd9d4c4, 0xc8d0d4][rng.int(0, 2)]); if (top < 27) kit.box('metal', X, top - 1.3, .6, 1.9, 1.3, 1.0, 0, { v: false, kind: 'ac' }); }
    function entrance(X) { // подъезд с козырьком
      kit.box('matte', X, 0, .5, 4.2, 4.5, 1, 0x6d7276, {}); kit.box('metal', X, 0, 1.03, 2.0, 3.7, .12, 0x4a2f22, { c: false }); kit.box('matte', X, 0, 2.2, 4.6, .3, 2.6, 0x7b7f80, { block: false });
      kit.box('matte', X, 4.5, 1.7, 6, .35, 3.4, 0x8a8d8e, { nav: true }); for (const s of [-1, 1]) kit.cyl('metal', X + 2.7 * s, 0, 3.1, .12, .12, 4.5, 6, 0x3a4046); kit.box('glow', X, 4.36, 2.4, .7, .14, .5, new THREE.Color(1, .72, .4), { c: false, k: 3 });
      const p = kit.world(X, 4.1, 2.5); lamps.push(p); entr.push({ p: kit.world(X, 0, 5), yaw: kit.yaw }); kit.cover(X, 0, 1.7, 6, 4.5, 3.4);
      kit.box('wood', X + 4.6, .9, 2.2, 3.4, .16, .9, 0x5d6b3c, { nav: false }); for (const s of [-1, 1]) kit.box('matte', X + 4.6 + 1.3 * s, 0, 2.2, .3, .9, .8, 0x666a6c);
      kit.prop('pot', X - 2, 4.85, 2.6); kit.prop(rng.pick(['can', 'bottle', 'box']), X + 1.8, 4.85, 2.4);
    }
  }
  // кольцо двора: фасады на ±82
  const near = [[-50, 91, 104, 18, 9], [27, 92, 32, 20, 16], [76, 91, 52, 18, 9], [-62, -91, 74, 18, 9], [34, -91, 100, 18, 9], [-91, -24, 18, 104, 9], [-92, 66, 20, 50, 14], [91, -40, 18, 96, 9], [92, 56, 20, 74, 12]];
  near.forEach(([x, z, w, d, f], i) => { const H = tower(x, z, w, d, f, wall[i % 5]); G.phys.addBox({ pos: { x, y: H / 2, z }, size: { x: w, y: H, z: d }, surface: 'concrete' }); kit.cols.push({ x, z, hw: w / 2, hd: d / 2, y0: 0, y1: H, a: 0, cos: 1, sin: 0 });
    kit.box('matte', x, H, z, 5, 4, 5, 0x70757a, { c: false }); kit.box('matte', x + (w > d ? w * .3 : 0), H, z + (w > d ? 0 : d * .3), 4, 3, 4, 0x70757a, { c: false }); });
  facade(-50, 82, Math.PI, 104, 9, { noDoor: (X) => Math.abs(X) > 44 }); facade(27, 82, Math.PI, 32, 16); facade(76, 82, Math.PI, 50, 9, { lim: 0 }); facade(-62, -82, 0, 74, 9, { noDoor: (X) => X < -8 }); facade(34, -82, 0, 100, 9, { noDoor: (X) => X > -4 && X < 30 });
  facade(-82, -24, Math.PI / 2, 104, 9, { noDoor: () => true }); facade(-82, 66, Math.PI / 2, 50, 14, { noDoor: () => true }); facade(82, -40, -Math.PI / 2, 96, 9); facade(82, 56, -Math.PI / 2, 74, 12, { lim: 0 });
  // дальний город
  for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283 + rng() * .1, r = 140 + rng() * 130, f = rng.pick([9, 9, 12, 16, 16, 22]), w = 26 + rng() * 46; if (Math.abs(Math.sin(a) * r) < 118 && Math.abs(Math.cos(a) * r) < 118) continue; const s = rng() < .5; tower(Math.sin(a) * r, Math.cos(a) * r, s ? w : 18, s ? 18 : w, f, wall[i % 5]); }
  // ТЭЦ: трубы и градирня с огнями
  const red = []; for (const [x, z, h, r] of [[-170, 190, 150, 5], [-150, 205, 128, 4.5], [215, -120, 135, 5]]) { kit.cyl('matte', x, 0, z, r * .6, r, h, 14, 0x8a8a8c, { c: false }); kit.cyl('matte', x, h - 16, z, r * .66, r * .69, 7, 14, 0xa03a30, { c: false }); red.push(new THREE.Vector3(x, h + 1, z), new THREE.Vector3(x, h * .62, z - r)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 4)); g.setIndex(I);
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.name = 'yard_facades'; m.matrixAutoUpdate = false; G.scene.add(m);
  return { mesh: m, lamps, entr, red, perches, secrets };
}
