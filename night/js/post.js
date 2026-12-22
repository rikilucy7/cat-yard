// Пост-обработка: HDR-кадр → блум (dual filter) → цвет, чутьё, капли, тонмап → слой overlay поверх.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export function createPost(G) {
  const r = G.renderer, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene();
  quad.frustumCulled = false; qs.add(quad);
  const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
  const depth = new THREE.DepthTexture(4, 4);
  const main = rt(4, 4, { depthBuffer: true, samples: G.quality >= 1 ? 4 : 0, depthTexture: depth });
  const N = G.quality >= 1 ? 6 : 4, mips = Array.from({ length: N }, () => rt(4, 4));
  const down = mk(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 o){ vec3 c=max(texture2D(t,vUv+o*px).rgb,0.); if(first>.5){ float l=max(c.r,max(c.g,c.b)); c=min(c,vec3(24.)); c*=smoothstep(.75,1.7,l); c/=1.+dot(c,vec3(.05)); } return c; }
    void main(){ vec3 c=s(vec2(0.))*.25; c+=(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125; c+=(s(vec2(2.,0.))+s(vec2(-2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625; gl_FragColor=vec4(c,1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const up = mk(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
    void main(){ vec3 c=texture2D(t,vUv).rgb*.25; vec2 a=px; 
    c+=(texture2D(t,vUv+vec2(a.x,0.)).rgb+texture2D(t,vUv-vec2(a.x,0.)).rgb+texture2D(t,vUv+vec2(0.,a.y)).rgb+texture2D(t,vUv-vec2(0.,a.y)).rgb)*.125;
    c+=(texture2D(t,vUv+a).rgb+texture2D(t,vUv-a).rgb+texture2D(t,vUv+vec2(a.x,-a.y)).rgb+texture2D(t,vUv+vec2(-a.x,a.y)).rgb)*.0625; gl_FragColor=vec4(c*k,1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.85 } });
  up.blending = THREE.AdditiveBlending; up.transparent = true;
  const U = {
    t: { value: null }, bl: { value: null }, dp: { value: depth }, res: { value: new THREE.Vector2() }, time: { value: 0 }, sense: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, rain: { value: 0 }, slow: { value: 0 },
    expo: { value: 1.15 }, bloom: { value: 0.32 }, near: { value: .1 }, far: { value: 400 }, flash: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) }, fade: { value: 1 }, pulse: { value: 0 }, bars: { value: 0 }, ao: { value: null }, shf: { value: null }, aoK: { value: 0 }, shC: { value: new THREE.Color(.55, .72, 1) },
  };
  const fin = mk(`varying vec2 vUv; uniform sampler2D t,bl,dp,ao,shf; uniform vec3 shC; uniform float aoK; uniform vec2 res; uniform float time,sense,hurt,low,rain,slow,expo,bloom,near,far,flash,fade,pulse,bars; uniform vec3 tint;
    float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float lin(float d){ float z=d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    vec3 drops(vec2 uv){ vec2 g=uv*vec2(res.x/res.y,1.)*9.; g.y+=time*.12; vec2 id=floor(g), f=fract(g)-.5; float n=h(id), life=fract(n*7.+time*(.12+n*.15)); vec2 o=(vec2(h(id+3.),h(id+7.))-.5)*.6; float d=length((f-o)*vec2(1.,.8)); float m=smoothstep(.13*(1.-life*.5),.0,d)*step(.86,n)*smoothstep(1.,.6,life); return vec3((f-o)*m,m); }
    void main(){ vec2 uv=vUv, c=uv-.5; float r2=dot(c,c);
      uv-=c*r2*(.05+.16*sense+.1*slow); vec3 dr=vec3(0.); if(rain>.02){ dr=drops(uv)*rain; uv-=dr.xy*.12; }
      float ca=(.0012+.006*sense+.007*hurt+.004*slow)*(r2*3.+.15); vec3 col=vec3(texture2D(t,uv+c*ca).r,texture2D(t,uv).g,texture2D(t,uv-c*ca).b);
      float z=lin(texture2D(dp,uv).r);
      if(aoK>.0){ float o=mix(1.,texture2D(ao,uv).r,aoK*smoothstep(80.,30.,z)); float lm=dot(col,vec3(.3,.6,.1)); col*=mix(o,1.,smoothstep(.6,2.5,lm)); col+=texture2D(shf,uv).r*shC; }
      col=max(col,0.)+texture2D(bl,uv).rgb*bloom*(1.+.5*sense);
      col*=expo*tint; col+=flash*vec3(.5,.6,.85)*.35;
      if(sense>.001){ float l=dot(col,vec3(.25,.6,.15)); float e=0.; vec2 p=1.3/res; float a=lin(texture2D(dp,uv+vec2(p.x,0.)).r),b=lin(texture2D(dp,uv-vec2(p.x,0.)).r),q=lin(texture2D(dp,uv+vec2(0.,p.y)).r),w=lin(texture2D(dp,uv-vec2(0.,p.y)).r);
        e=smoothstep(.015,.09,(abs(a+b-2.*z)+abs(q+w-2.*z))/max(z,1.)); 
        vec3 s=mix(vec3(.012,.035,.07),vec3(.32,.62,.82),pow(clamp(l*1.5+.05,0.,1.),.75))*.62; s+=e*vec3(.2,.75,.95)*.5*exp(-z*.012);
        float ring=smoothstep(3.,0.,abs(z-pulse*90.))*(1.-pulse); s+=ring*vec3(.2,.8,1.)*.5; col=mix(col,s,sense*.94); }
      col=aces(col);
      float lum=dot(col,vec3(.3,.59,.11)); col=mix(col,vec3(lum)*vec3(1.06,.95,.93),low*.65);
      col=mix(col,col*col*(3.-2.*col),.18);
      float vg=smoothstep(.95,.22,sqrt(r2)*(1.+.25*sense+.2*slow)); col*=mix(.42,1.,vg);
      col+=hurt*vec3(.55,.03,.02)*smoothstep(.08,.5,r2);
      col=pow(max(col,0.),vec3(1./2.2)); col+=(h(vUv*res+fract(time)*91.)-.5)*.026; col*=fade; float by=.115*bars; if(vUv.y<by||vUv.y>1.-by) col=vec3(0.);
      gl_FragColor=vec4(col,1.); }`, U);
  const hi = G.quality >= 1, ao = rt(4, 4), ao2 = rt(4, 4), tmp = rt(4, 4), sh = rt(4, 4);
  const DP = `uniform sampler2D dp; uniform float near,far; float lin(float d){ float z=d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }`;
  const cu = { dp: { value: depth }, near: U.near, far: U.far };
  const aoM = mk(`varying vec2 vUv; ${DP} uniform mat4 ip; uniform vec2 px; uniform float ps,time;
    vec3 vp(vec2 u){ vec4 q=ip*vec4(u*2.-1.,texture2D(dp,u).r*2.-1.,1.); return q.xyz/q.w; }
    void main(){ vec3 p=vp(vUv); if(-p.z>90.){ gl_FragColor=vec4(1.); return; } vec3 l=p-vp(vUv-vec2(px.x,0.)),r=vp(vUv+vec2(px.x,0.))-p,d=p-vp(vUv-vec2(0.,px.y)),u=vp(vUv+vec2(0.,px.y))-p; vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
      float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283,o=0.; float R=clamp(ps*1.5/-p.z,.004,.12); for(int i=0;i<10;i++){ float f=(float(i)+.5)/10.; float t=a+float(i)*2.39996; vec3 s=vp(vUv+vec2(cos(t),sin(t)*px.y/px.x)*R*f)-p; float L=length(s); o+=max(0.,dot(s,n)/max(L,.001)-.12)*smoothstep(2.4,.1,L); }
      gl_FragColor=vec4(vec3(clamp(1.-o*.19,0.,1.)),1.); }`, { ...cu, ip: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, ps: { value: 1 }, time: U.time });
  const blM = mk(`varying vec2 vUv; ${DP} uniform sampler2D t; uniform vec2 px; void main(){ float z=lin(texture2D(dp,vUv).r),s=0.,w=0.; for(int x=-2;x<2;x++) for(int y=-2;y<2;y++){ vec2 u=vUv+(vec2(x,y)+.5)*px; float k=max(.001,1.-abs(lin(texture2D(dp,u).r)-z)*2./max(z*.1,.2)); s+=texture2D(t,u).r*k; w+=k; } gl_FragColor=vec4(vec3(s/w),1.); }`, { ...cu, t: { value: ao.texture }, px: { value: new THREE.Vector2() } });
  const shM = mk(`varying vec2 vUv; ${DP} uniform vec2 lp; uniform float k,asp; uniform sampler2D t; void main(){ vec2 d=(lp-vUv)/28.*min(1.,.95/max(.001,length(lp-vUv))); vec2 u=vUv+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); float s=0.,w=1.; for(int i=0;i<28;i++){ s+=step(.9999,texture2D(dp,u).r)*w*step(0.,u.x)*step(u.x,1.)*step(u.y,1.); w*=.955; u+=d; } vec2 e=(vUv-lp)*vec2(asp,1.); gl_FragColor=vec4(vec3(s/28.*k*exp(-dot(e,e)*2.2)),1.); }`, { ...cu, lp: { value: new THREE.Vector2() }, k: { value: 0 }, asp: { value: 1 }, t: { value: null } });
  const mbM = mk(`varying vec2 vUv; ${DP} uniform sampler2D t; uniform mat4 ivp,pv; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb; float d=texture2D(dp,vUv).r; vec4 w=ivp*vec4(vUv*2.-1.,d*2.-1.,1.); w/=w.w; vec4 q=pv*w; vec2 v=(vUv-(q.xy/q.w*.5+.5))*k; float l=length(v); v*=min(1.,.035/max(l,1e-5)); float near=smoothstep(2.,7.,lin(d)); v*=near; if(l*near<.0007){ gl_FragColor=vec4(c,1.); return; } float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5; for(int i=1;i<8;i++) c+=min(texture2D(t,vUv+v*((float(i)+j)/7.-.5)).rgb,vec3(30.)); gl_FragColor=vec4(c/8.,1.); }`, { ...cu, t: { value: null }, ivp: { value: new THREE.Matrix4() }, pv: { value: new THREE.Matrix4() }, k: { value: .6 } });
  const dfM = mk(`varying vec2 vUv; ${DP} uniform sampler2D t; uniform float foc,k,asp; float cc(vec2 u){ float z=lin(texture2D(dp,u).r); return clamp(abs(z-foc)/z*k,0.,1.); } void main(){ float c=cc(vUv); vec3 s=texture2D(t,vUv).rgb; float w=1.; for(int i=1;i<44;i++){ float r=sqrt(float(i)/44.); float a=float(i)*2.39996; vec2 u=vUv+vec2(cos(a)/asp,sin(a))*r*.017; float q=max(cc(u)*.85,0.); q=smoothstep(r-.12,r+.06,max(q,c*step(lin(texture2D(dp,vUv).r)-.3,lin(texture2D(dp,u).r)))); vec3 x=min(texture2D(t,u).rgb,vec3(22.)); q*=1.+dot(x,vec3(.12)); s+=x*q; w+=q; } gl_FragColor=vec4(s/w,1.); }`, { ...cu, t: { value: null }, foc: { value: 5 }, k: { value: 1 }, asp: { value: 1 } });
  const VP = new THREE.Matrix4(), pVP = new THREE.Matrix4(), LP = new THREE.Vector3(); let sun = null, first = 1;
  const pass = (m, target) => { quad.material = m; r.setRenderTarget(target); r.render(qs, cam); };
  let W = 0, H = 0;
  const post = {
    U, main, dof: 0, focus: 5, shafts: .5,
    resize(w, h) {
      W = w; H = h; main.setSize(w, h); depth.image.width = w; depth.image.height = h; depth.dispose(); main.dispose(); U.res.value.set(w, h);
      let a = w >> 1, b = h >> 1; const q = (t, d) => t.setSize(Math.max(2, w / d | 0), Math.max(2, h / d | 0)); if (hi) { q(ao, 2); q(ao2, 2); q(sh, 3); q(tmp, 1); } for (const m of mips) { m.setSize(Math.max(2, a), Math.max(2, b)); a >>= 1; b >>= 1; }
    },
    render() {
      U.near.value = G.camera.near; U.far.value = G.camera.far;
      r.autoClear = true; r.setRenderTarget(main); r.render(G.scene, G.camera);
      r.autoClear = false;
      const C = G.camera; let color = main.texture; VP.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse);
      U.aoK.value = 0; if (hi && G.quality >= 1) {
        aoM.uniforms.ip.value.copy(C.projectionMatrixInverse); aoM.uniforms.px.value.set(1 / ao.width, 1 / ao.height); aoM.uniforms.ps.value = C.projectionMatrix.elements[0] * .5; pass(aoM, ao); blM.uniforms.px.value.set(1 / ao.width, 1 / ao.height); pass(blM, ao2); U.ao.value = ao2.texture; U.aoK.value = .85;
        if (!sun) G.scene.traverse(o => { if (o.isDirectionalLight && (!sun || o.castShadow)) sun = o; });
        let k = 0; if (sun) { LP.subVectors(sun.position, sun.target.position).normalize().multiplyScalar(300).add(C.position).project(C); const e = Math.max(Math.abs(LP.x), Math.abs(LP.y)); k = LP.z < 1 ? Math.max(0, 1.5 - e) * .9 : 0; shM.uniforms.lp.value.set(LP.x * .5 + .5, LP.y * .5 + .5); shM.uniforms.asp.value = W / H; }
        shM.uniforms.k.value = Math.min(k, 1) * (post.shafts ?? .5) * (1 - G.sense); pass(shM, sh); U.shf.value = sh.texture;
        if (post.dof > .01) { dfM.uniforms.t.value = color; dfM.uniforms.foc.value = post.focus; dfM.uniforms.k.value = post.dof; dfM.uniforms.asp.value = W / H; pass(dfM, tmp); color = tmp.texture; }
        else if (G.quality === 2 && !first && !G.photo) { mbM.uniforms.t.value = color; mbM.uniforms.ivp.value.copy(VP).invert(); mbM.uniforms.pv.value.copy(pVP); mbM.uniforms.k.value = .55 * Math.min(1.5, 1 / 60 / Math.max(.004, G.time.raw || .016)); pass(mbM, tmp); color = tmp.texture; }
      }
      pVP.copy(VP); first = 0;
      let src = color, sw = W, shh = H;
      mips.forEach((m, i) => { down.uniforms.t.value = src; down.uniforms.px.value.set(1 / sw, 1 / shh); down.uniforms.first.value = i ? 0 : 1; pass(down, m); src = m.texture; sw = m.width; shh = m.height; });
      for (let i = N - 1; i > 0; i--) { up.uniforms.t.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height); pass(up, mips[i - 1]); }
      U.t.value = color; U.bl.value = mips[0].texture; pass(fin, null);
      if (G.overlay.children.length) r.render(G.overlay, G.camera);
      r.autoClear = true;
    },
  };
  return post;
}
