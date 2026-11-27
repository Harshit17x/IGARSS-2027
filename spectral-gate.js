/* Spectral Gate: the shared 3D login and aurora backdrop for the IGARSS 2027 sprint.
   Needs three.js r128 as the global THREE (falls back to a CSS-only look without it).
   Used by igarss-sprint.html (claude.ai lock + hero) and inlined into tools/gate.html at deploy.
   Everything sits inside this IIFE: the GitHub gate writes the decrypted page into the same window,
   so top-level declarations here would collide when that page loads this file again. */
(() => {
  if (window.SpectralGate) return;

  const BANDS = 12;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Band i of 12 mapped onto 400-2500 nm: visible hues, then warm earth tones for short-wave infrared.
  const bandHSL = t => {
    const wl = 400 + t * 2100;
    if (wl <= 700) return [(270 - ((wl - 400) / 300) * 270) / 360, 0.8, 0.58];
    const u = (wl - 700) / 1800;
    return [(8 + u * 32) / 360, 0.72 - u * 0.3, 0.54 - u * 0.08];
  };
  const cssBand = t => { const [h, s, l] = bandHSL(t); return `hsl(${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`; };

  /* ---------- Shaders ---------- */
  const NOISE = `
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
    vec3 spectral(float t){
      vec3 c1 = vec3(0.45, 0.27, 1.0), c2 = vec3(0.16, 0.90, 0.64), c3 = vec3(1.0, 0.32, 0.45), c4 = vec3(1.0, 0.72, 0.30);
      t = fract(t);
      if (t < 0.333) return mix(c1, c2, t / 0.333);
      if (t < 0.666) return mix(c2, c3, (t - 0.333) / 0.333);
      return mix(c3, c4, (t - 0.666) / 0.334);
    }`;
  const AURORA_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const AURORA_FS = `
    precision highp float;
    uniform float uTime, uFail, uWin, uIntensity, uLight;
    uniform vec2 uRes, uMouse;
    varying vec2 vUv;
    ${NOISE}
    void main(){
      vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float t = uTime * 0.045;
      vec2 q = vec2(fbm(p * 1.3 + t), fbm(p * 1.3 - t + 3.1));
      vec2 r = vec2(fbm(p * 1.7 + q * 1.7 + uMouse * 0.35 + t * 1.3), fbm(p * 1.7 + q * 1.5 - t));
      float f = fbm(p * 1.15 + r * 1.5);
      float band = smoothstep(0.32, 0.9, f);
      vec3 hue = spectral(f * 1.25 + uTime * 0.015 + r.x * 0.45);
      float rib = pow(1.0 - abs(sin((p.y + f * 0.9) * 3.0 + uTime * 0.12)), 14.0);
      vec3 darkBase = vec3(0.016, 0.04, 0.034);
      vec3 dark = mix(darkBase, hue, band * 0.8 * uIntensity) + spectral(p.x * 0.3 + t * 2.0) * rib * 0.16 * uIntensity;
      dark *= 1.0 - 0.55 * length(p * vec2(0.75, 1.1));
      vec3 lightBase = vec3(0.933, 0.945, 0.918);
      vec3 light = mix(lightBase, mix(hue, vec3(1.0), 0.35), band * 0.5 * uIntensity) - rib * 0.04;
      vec3 col = mix(dark, light, uLight);
      col = mix(col, vec3(0.75, 0.10, 0.08) * (0.4 + band) + darkBase, uFail * 0.55);
      col += uWin * 0.3 * spectral(f + uTime * 0.1);
      col += (hash(vUv * uRes + fract(uTime)) - 0.5) * 0.03;
      gl_FragColor = vec4(col, 1.0);
    }`;
  const SLICE_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const SLICE_FS = `
    precision highp float;
    uniform vec3 uColor; uniform float uLit, uFail, uTime, uSeed, uFlash;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 g = vUv * 6.0; vec2 id = floor(g); vec2 f = fract(g);
      float h = hash(id + uSeed);
      float ang = floor(h * 4.0) * 0.785;
      vec2 rp = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (f - 0.5);
      float rows = 0.5 + 0.5 * sin(rp.x * 42.0);
      float inner = smoothstep(0.0, 0.07, f.x) * smoothstep(0.0, 0.07, f.y) * smoothstep(0.0, 0.07, 1.0 - f.x) * smoothstep(0.0, 0.07, 1.0 - f.y);
      vec3 c = uColor * mix(0.5, 1.25, h) * (0.6 + 0.4 * rows);
      float speck = hash(floor(vUv * 140.0) + floor(uTime * 24.0));
      c = mix(c, vec3(1.0, 0.22, 0.16) * (0.3 + speck), uFail);
      float d = min(min(vUv.x, vUv.y), min(1.0 - vUv.x, 1.0 - vUv.y));
      float border = 1.0 - smoothstep(0.0, 0.012, d);
      float a = mix(0.06, 0.46, uLit) * inner + border * mix(0.3, 1.0, uLit);
      vec3 col = c * inner + uColor * border * 1.5 + uFlash * 0.6;
      gl_FragColor = vec4(col, clamp(a + uFlash * 0.3, 0.0, 1.0));
    }`;

  function auroraMesh(T, U) {
    const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: U, vertexShader: AURORA_VS, fragmentShader: AURORA_FS, depthTest: false, depthWrite: false }));
    m.frustumCulled = false;
    return m;
  }
  function auroraUniforms(T) {
    return { uTime: { value: 0 }, uRes: { value: new T.Vector2(1, 1) }, uMouse: { value: new T.Vector2() }, uFail: { value: 0 }, uWin: { value: 0 }, uIntensity: { value: 1 }, uLight: { value: 0 } };
  }

  /* ---------- 3D scene: aurora + hyperspectral cube + orbiting SAR satellite ---------- */
  function createScene(canvas) {
    const T = window.THREE;
    if (!T) return null;
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); } catch { return null; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.autoClear = false;

    const U = auroraUniforms(T);
    const bgScene = new T.Scene(), bgCam = new T.Camera();
    bgScene.add(auroraMesh(T, U));

    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(38, 1, 0.1, 100);
    cam.position.set(0, 0, 7.2);
    const rig = new T.Group(), cube = new T.Group();
    scene.add(rig); rig.add(cube);

    const SIZE = 2.1, slices = [];
    for (let i = 0; i < BANDS; i++) {
      const [h, s, l] = bandHSL(i / (BANDS - 1));
      const mat = new T.ShaderMaterial({
        uniforms: { uColor: { value: new T.Color().setHSL(h, s, l) }, uLit: { value: 0 }, uFail: U.uFail, uTime: U.uTime, uSeed: { value: i * 7.13 }, uFlash: { value: 0 } },
        vertexShader: SLICE_VS, fragmentShader: SLICE_FS, transparent: true, depthWrite: false, side: T.DoubleSide
      });
      const mesh = new T.Mesh(new T.PlaneGeometry(SIZE, SIZE), mat);
      mesh.renderOrder = i;
      cube.add(mesh);
      slices.push({ mesh, lit: 0, target: 0, flash: 0 });
    }
    const frame = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(SIZE, SIZE, 1)), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2 }));
    cube.add(frame);

    const N = 1700, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), tmp = new T.Color();
    for (let i = 0; i < N; i++) {
      const r = 3.2 + Math.random() * 7, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.7, r * Math.sin(ph) * Math.sin(th) - 2], i * 3);
      const [h, s, l] = bandHSL(Math.random());
      tmp.setHSL(h, s, l); col.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    const dustGeo = new T.BufferGeometry();
    dustGeo.setAttribute("position", new T.BufferAttribute(pos, 3));
    dustGeo.setAttribute("color", new T.BufferAttribute(col, 3));
    const dust = new T.Points(dustGeo, new T.PointsMaterial({ size: 0.035, vertexColors: true, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false }));
    scene.add(dust);

    const orbitPts = [];
    for (let k = 0; k <= 160; k++) { const a = k / 160 * Math.PI * 2; orbitPts.push(new T.Vector3(Math.cos(a) * 2.9, Math.sin(a) * 0.6, Math.sin(a) * 2.9)); }
    rig.add(new T.Line(new T.BufferGeometry().setFromPoints(orbitPts), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 })));
    const sat = new T.Mesh(new T.SphereGeometry(0.055, 16, 16), new T.MeshBasicMaterial({ color: 0xffffff }));
    rig.add(sat);
    const beamGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
    const beam = new T.Line(beamGeo, new T.LineBasicMaterial({ color: 0x7be0a5, transparent: true, opacity: 0.6 }));
    rig.add(beam);

    const st = { spacing: 0.12, spacingT: 0.12, spin: 0, spinV: 0, mx: 0, my: 0, tx: 0, ty: 0, winStart: 0, winResolve: null, raf: 0, last: performance.now(), t0: performance.now(), running: false };

    function layout() {
      const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      U.uRes.value.set(w, h);
      const wide = w > 900 && w / h > 1.1;
      rig.position.set(wide ? -0.85 : 0, wide ? 0.9 : (w < 600 ? 1.35 : 1.0), 0);
      rig.scale.setScalar(wide ? 0.8 : (w < 600 ? 0.6 : 0.74));
    }
    function step(dt, now) {
      const t = (now - st.t0) / 1000, k = n => Math.min(1, dt * n);
      U.uTime.value = t;
      st.mx += (st.tx - st.mx) * k(3); st.my += (st.ty - st.my) * k(3);
      U.uMouse.value.set(st.mx, st.my);
      st.spacing += (st.spacingT - st.spacing) * k(4);
      slices.forEach((s, i) => {
        s.lit += (s.target - s.lit) * k(10);
        s.flash = Math.max(0, s.flash - dt * 2.5);
        const u = s.mesh.material.uniforms;
        u.uLit.value = s.lit; u.uFlash.value = s.flash;
        s.mesh.position.z = (i - (BANDS - 1) / 2) * st.spacing;
        s.mesh.position.x = s.lit * 0.3;
      });
      frame.scale.z = st.spacing * (BANDS - 1) + 0.02;
      st.spinV *= Math.pow(0.35, dt); st.spin += st.spinV * dt;
      cube.rotation.x = -0.5 + st.my * 0.22;
      cube.rotation.y = 0.65 + Math.sin(t * 0.25) * 0.22 + st.mx * 0.35 + st.spin;
      U.uFail.value = Math.max(0, U.uFail.value - dt * 1.4);
      cube.position.x = U.uFail.value > 0 ? (Math.random() - 0.5) * 0.12 * U.uFail.value : 0;
      dust.rotation.y = t * 0.02; dust.rotation.x = st.my * 0.05;
      const a = t * 0.35;
      sat.position.set(Math.cos(a) * 2.9, Math.sin(a) * 0.6, Math.sin(a) * 2.9);
      beamGeo.attributes.position.setXYZ(0, sat.position.x, sat.position.y, sat.position.z);
      beamGeo.attributes.position.setXYZ(1, 0, 0, 0);
      beamGeo.attributes.position.needsUpdate = true;
      if (st.winStart) {
        const p = Math.min(1, (now - st.winStart) / 1300), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        U.uWin.value = e; cam.position.z = 7.2 - e * 3.2; dust.scale.setScalar(1 + e * 0.8);
        if (p >= 1 && st.winResolve) { const r = st.winResolve; st.winResolve = null; r(); }
      }
    }
    function draw() { renderer.clear(); renderer.render(bgScene, bgCam); renderer.render(scene, cam); }
    function loop(now) { const dt = Math.min(0.05, (now - st.last) / 1000); st.last = now; step(dt, now); draw(); st.raf = requestAnimationFrame(loop); }
    function start() { if (st.running || reduce() || document.hidden) return; st.running = true; st.last = performance.now(); st.raf = requestAnimationFrame(loop); }
    function stop() { st.running = false; cancelAnimationFrame(st.raf); }
    function still() { // reduced motion: jump to targets and draw one frame
      slices.forEach(s => { s.lit = s.target; s.flash = 0; }); st.spacing = st.spacingT; U.uFail.value = 0;
      step(0, performance.now()); draw();
    }
    const onMove = e => { const w = window.innerWidth, h = window.innerHeight; st.tx = (e.clientX / w) * 2 - 1; st.ty = -((e.clientY / h) * 2 - 1); };
    const onVis = () => document.hidden ? stop() : start();
    const ro = new ResizeObserver(() => { layout(); if (!st.running) still(); });
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    ro.observe(canvas);
    layout(); still(); start();

    return {
      setLevel(n) {
        slices.forEach((s, i) => { const on = i < n ? 1 : 0; if (on && !s.target) s.flash = 1; s.target = on; });
        if (!st.running) still();
      },
      busy(on) { st.spinV = on ? 2.5 : st.spinV; },
      fail() { U.uFail.value = 1; st.spinV = -1.5; if (!st.running) still(); },
      success() {
        slices.forEach(s => { s.target = 1; s.flash = 1; });
        st.spacingT = 0.44; st.spinV = 6;
        if (!st.running) { st.spacing = st.spacingT; still(); return Promise.resolve(); }
        return new Promise(res => { st.winStart = performance.now(); st.winResolve = res; });
      },
      destroy() {
        stop(); ro.disconnect();
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVis);
        renderer.dispose(); renderer.forceContextLoss?.();
      }
    };
  }

  /* ---------- Login UI ---------- */
  const CSS = `
  .sg { position: fixed; inset: 0; z-index: 60; overflow-y: auto; color: #eef3ef; color-scheme: dark;
    background: radial-gradient(60% 50% at 25% 35%, rgba(115,70,255,.35), transparent 70%), radial-gradient(50% 45% at 70% 70%, rgba(40,230,160,.22), transparent 70%), radial-gradient(40% 40% at 85% 20%, rgba(255,120,80,.18), transparent 70%), #050a08;
    font: 15px/1.55 "IBM Plex Sans", system-ui, -apple-system, sans-serif; transition: opacity .6s ease, filter .6s ease; }
  .sg.sg-out { opacity: 0; filter: blur(8px); pointer-events: none; }
  .sg-canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; }
  .sg-grid { position: fixed; inset: 0; pointer-events: none; background-image: linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px); background-size: 64px 64px; -webkit-mask-image: radial-gradient(ellipse at 40% 45%, #000 10%, transparent 70%); mask-image: radial-gradient(ellipse at 40% 45%, #000 10%, transparent 70%); }
  .sg-ui { position: relative; min-height: 100%; display: grid; gap: 24px 48px; grid-template-columns: minmax(0, 1fr) minmax(300px, 420px); grid-template-rows: auto 1fr auto; grid-template-areas: "top top" "hero card" "foot foot";
    padding: max(22px, env(safe-area-inset-top, 0px)) max(20px, env(safe-area-inset-right, 0px)) max(22px, env(safe-area-inset-bottom, 0px)) max(20px, env(safe-area-inset-left, 0px)); }
  .sg-top { grid-area: top; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
  .sg-brand { display: inline-flex; align-items: center; gap: 10px; font: 600 13px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; }
  .sg-brand i { width: 22px; height: 22px; border-radius: 6px; background: conic-gradient(from 200deg, #7346ff, #28e6a0, #ff5273, #ffb84d, #7346ff); box-shadow: 0 0 18px rgba(40,230,160,.45); }
  .sg-coords { font: 500 11.5px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .08em; color: rgba(238,243,239,.6); font-variant-numeric: tabular-nums; }
  .sg-hero { grid-area: hero; align-self: end; display: grid; gap: 16px; max-width: 720px; min-width: 0; }
  .sg-kicker { font: 500 12px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .14em; text-transform: uppercase; color: #7be0a5; }
  .sg-title { margin: 0; font: 800 clamp(56px, 10vw, 150px)/.86 "Bricolage Grotesque", "Avenir Next", system-ui, sans-serif; letter-spacing: -.05em; white-space: pre-line;
    background: linear-gradient(100deg, #ffffff 30%, #b9a6ff 52%, #7be0a5 68%, #ffb84d 86%); -webkit-background-clip: text; background-clip: text; color: transparent; text-wrap: balance; }
  .sg-sub { margin: 0; max-width: 46ch; color: rgba(238,243,239,.72); font-size: 16px; }
  .sg-stats { display: flex; flex-wrap: wrap; gap: 8px; }
  .sg-stats span { font: 500 12px "IBM Plex Mono", ui-monospace, monospace; padding: 6px 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.04); backdrop-filter: blur(6px); }
  .sg-card { grid-area: card; align-self: center; position: relative; display: grid; gap: 14px; padding: 28px; border-radius: 24px; min-width: 0;
    background: linear-gradient(160deg, rgba(20,32,27,.72), rgba(8,14,12,.62)); border: 1px solid rgba(255,255,255,.1); -webkit-backdrop-filter: blur(22px) saturate(150%); backdrop-filter: blur(22px) saturate(150%);
    box-shadow: 0 30px 80px -20px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.08); }
  .sg-card::before { content: ""; position: absolute; inset: -1px; border-radius: inherit; padding: 1px; pointer-events: none;
    background: conic-gradient(from var(--sg-a, 0deg), transparent 0 60%, #7346ff 70%, #28e6a0 80%, #ffb84d 90%, transparent 100%);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; animation: sg-rot 6s linear infinite; }
  @property --sg-a { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
  @keyframes sg-rot { to { --sg-a: 360deg; } }
  .sg-card h2 { margin: 0; font: 700 24px/1.15 "Bricolage Grotesque", system-ui, sans-serif; letter-spacing: -.02em; }
  .sg-card p { margin: 0; }
  .sg-csub { color: rgba(238,243,239,.66); font-size: 14px; }
  .sg-form { display: grid; gap: 12px; }
  .sg-label { font: 500 11px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .12em; text-transform: uppercase; color: rgba(238,243,239,.6); }
  .sg-input { width: 100%; box-sizing: border-box; font: 500 20px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .3em; text-align: center; padding: 14px 16px; border-radius: 14px; color: #fff;
    background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.14); transition: border-color .2s, box-shadow .2s; }
  .sg-input:focus { outline: none; border-color: #7be0a5; box-shadow: 0 0 0 4px rgba(123,224,165,.18), 0 0 30px rgba(123,224,165,.18); }
  .sg-input:disabled { opacity: .5; }
  .sg-meter { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 4px; height: 28px; }
  .sg-meter i { border-radius: 4px; background: var(--c); opacity: .13; transition: opacity .18s, transform .18s, box-shadow .18s; }
  .sg-meter i.on { opacity: 1; transform: scaleY(1.12); box-shadow: 0 0 14px var(--c); }
  .sg-meter.bad i { background: #ff5a4a; opacity: .8; box-shadow: none; }
  .sg-scale { display: flex; justify-content: space-between; margin-top: -6px; font: 400 10.5px "IBM Plex Mono", ui-monospace, monospace; color: rgba(238,243,239,.5); }
  .sg-go { position: relative; overflow: hidden; border: 0; border-radius: 14px; padding: 14px 16px; cursor: pointer; font: 600 15px "IBM Plex Sans", system-ui, sans-serif; color: #06130d; background: #eef3ef; transition: transform .15s, box-shadow .2s; }
  .sg-go::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgba(115,70,255,.35) 45%, rgba(40,230,160,.45) 55%, transparent 70%); transform: translateX(-100%); transition: transform .7s ease; }
  .sg-go:hover::after { transform: translateX(100%); }
  .sg-go:hover { box-shadow: 0 10px 30px -8px rgba(123,224,165,.6); }
  .sg-go:active { transform: scale(.985); }
  .sg-go:disabled { opacity: .6; cursor: wait; }
  .sg-go:focus-visible, .sg-cancel:focus-visible { outline: 2px solid #7be0a5; outline-offset: 3px; }
  .sg-cancel { justify-self: center; background: none; border: 0; color: rgba(238,243,239,.65); font: 500 13px "IBM Plex Mono", ui-monospace, monospace; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .sg-msg { min-height: 1.4em; font-size: 14px; color: rgba(238,243,239,.7); }
  .sg-msg.bad { color: #ff7a6b; } .sg-msg.ok { color: #7be0a5; font-weight: 600; }
  .sg-note { font: 400 11.5px/1.5 "IBM Plex Mono", ui-monospace, monospace; color: rgba(238,243,239,.5); border-top: 1px solid rgba(255,255,255,.08); padding-top: 12px; }
  .sg-foot { grid-area: foot; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; font: 500 11px "IBM Plex Mono", ui-monospace, monospace; letter-spacing: .06em; color: rgba(238,243,239,.5); }
  .sg-shake { animation: sg-shake .4s; }
  @keyframes sg-shake { 20% { transform: translateX(-9px); } 40% { transform: translateX(8px); } 60% { transform: translateX(-5px); } 80% { transform: translateX(3px); } }
  .sg [hidden] { display: none !important; }
  @media (max-width: 900px) {
    .sg-ui { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(34vh, 1fr) auto auto auto; grid-template-areas: "top" "." "card" "hero" "foot"; }
    .sg-title { font-size: clamp(48px, 15vw, 92px); }
  }
  @media (prefers-reduced-motion: reduce) { .sg-card::before, .sg-shake { animation: none; } .sg-go::after { display: none; } }
  `;
  const TEMPLATE = `
    <canvas class="sg-canvas" aria-hidden="true"></canvas>
    <div class="sg-grid" aria-hidden="true"></div>
    <div class="sg-ui">
      <header class="sg-top"><span class="sg-brand"><i aria-hidden="true"></i>IGARSS·27 / Spectral Gate</span><span class="sg-coords" data-r="clock"></span></header>
      <section class="sg-hero">
        <div class="sg-kicker" data-r="kicker"></div>
        <h1 class="sg-title" data-r="title"></h1>
        <p class="sg-sub" data-r="sub"></p>
        <div class="sg-stats" data-r="stats"></div>
      </section>
      <section class="sg-card" data-r="card">
        <h2 data-r="cardTitle"></h2>
        <p class="sg-csub" data-r="cardSub"></p>
        <form class="sg-form" data-r="form" novalidate>
          <input type="text" name="username" value="igarss-sprint" autocomplete="username" hidden>
          <label class="sg-label" data-r="label" for="sg-input"></label>
          <input class="sg-input" id="sg-input" name="password" type="password" autocomplete="current-password" data-r="input">
          <div class="sg-meter" data-r="meter" aria-hidden="true"></div>
          <div class="sg-scale" aria-hidden="true"><span>λ 400 nm</span><span>one band per character</span><span>2500 nm</span></div>
          <button class="sg-go" type="submit" data-r="button"></button>
          <button class="sg-cancel" type="button" data-r="cancel" hidden>Cancel</button>
          <p class="sg-msg" data-r="msg" role="status" aria-live="polite"></p>
        </form>
        <p class="sg-note" data-r="note"></p>
      </section>
      <footer class="sg-foot"><span>Hyperspectral cube · x, y = field · z = wavelength · satellite = SAR pass</span><span data-r="foot"></span></footer>
    </div>`;

  function injectStyle() {
    if (document.getElementById("sg-style")) return;
    const s = document.createElement("style"); s.id = "sg-style"; s.textContent = CSS; document.head.append(s);
  }
  const DEADLINE = Date.UTC(2027, 0, 12, 11, 59); // 11 Jan 2027 23:59 AoE
  const daysLeft = () => Math.max(0, Math.ceil((DEADLINE - Date.now()) / 864e5));

  function create(opts = {}) {
    injectStyle();
    const root = document.createElement("div");
    root.className = "sg"; root.innerHTML = TEMPLATE;
    (opts.mount || document.body).append(root);
    const r = name => root.querySelector(`[data-r="${name}"]`);
    const input = r("input"), meter = r("meter"), card = r("card"), msg = r("msg"), button = r("button");
    meter.replaceChildren(...Array.from({ length: BANDS }, (_, i) => { const b = document.createElement("i"); b.style.setProperty("--c", cssBand(i / (BANDS - 1))); return b; }));
    r("stats").replaceChildren(...[`T–${daysLeft()} d to deadline`, "12 bands", "λ 400–2500 nm", "Sentinel-1 · C-band"].map(t => { const s = document.createElement("span"); s.textContent = t; return s; }));
    r("foot").textContent = "Deadline 11 Jan 2027 · 23:59 AoE";
    const clock = r("clock");
    const tickClock = () => { clock.textContent = `64.15° N · 21.94° W · Reykjavík · ${new Date().toISOString().slice(11, 19)} UTC`; };
    tickClock(); const clockTimer = setInterval(tickClock, 1000);

    const scene = createScene(root.querySelector(".sg-canvas"));
    const level = () => { const n = input.value.length; [...meter.children].forEach((b, i) => b.classList.toggle("on", i < n)); meter.classList.remove("bad"); scene?.setLevel(Math.min(BANDS, n)); };
    input.addEventListener("input", level);
    r("form").addEventListener("submit", e => { e.preventDefault(); if (!button.disabled && input.value) opts.onSubmit?.(input.value); });
    let cancelFn = null;
    r("cancel").addEventListener("click", () => cancelFn?.());

    const api = {
      el: root,
      setCopy(c = {}) {
        for (const k of ["kicker", "title", "sub", "cardTitle", "cardSub", "label", "button", "note"]) if (k in c) r(k).textContent = c[k];
        if ("autocomplete" in c) input.autocomplete = c.autocomplete;
        return api;
      },
      busy(on) { button.disabled = input.disabled = !!on; scene?.busy(on); if (!on) input.focus(); return api; },
      cancel(fn) { cancelFn = fn; r("cancel").hidden = !fn; return api; },
      message(text, kind = "") { msg.textContent = text || ""; msg.className = "sg-msg" + (kind ? " " + kind : ""); return api; },
      clear() { input.value = ""; level(); return api; },
      focus() { input.focus(); return api; },
      fail(text) {
        api.message(text, "bad"); meter.classList.add("bad"); scene?.fail();
        card.classList.remove("sg-shake"); void card.offsetWidth; card.classList.add("sg-shake");
        input.disabled = false; input.select(); return api;
      },
      async success(text) {
        api.message(text, "ok"); [...meter.children].forEach(b => b.classList.add("on"));
        button.disabled = input.disabled = true; input.value = "";
        if (scene) await scene.success(); else await new Promise(res => setTimeout(res, reduce() ? 0 : 500));
      },
      async close() {
        root.classList.add("sg-out");
        await new Promise(res => setTimeout(res, reduce() ? 0 : 600));
        clearInterval(clockTimer); scene?.destroy(); root.remove();
      }
    };
    api.setCopy(opts.copy || {});
    setTimeout(() => input.focus(), 50);
    return api;
  }

  /* ---------- Aurora backdrop for page heroes ---------- */
  function aurora(canvas, { light = false, intensity = 0.95 } = {}) {
    const T = window.THREE;
    if (!T || !canvas) return null;
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false }); } catch { return null; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    const U = auroraUniforms(T), scene = new T.Scene(), cam = new T.Camera();
    U.uIntensity.value = intensity; U.uLight.value = light ? 1 : 0;
    scene.add(auroraMesh(T, U));
    const t0 = performance.now();
    let raf = 0, visible = true, mx = 0, my = 0;
    const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); U.uRes.value.set(w, h); };
    const draw = () => { U.uTime.value = (performance.now() - t0) / 1000; U.uMouse.value.x += (mx - U.uMouse.value.x) * 0.04; U.uMouse.value.y += (my - U.uMouse.value.y) * 0.04; renderer.render(scene, cam); };
    const loop = () => { draw(); raf = requestAnimationFrame(loop); };
    const run = () => { cancelAnimationFrame(raf); if (visible && !document.hidden && !reduce()) raf = requestAnimationFrame(loop); else draw(); };
    const ro = new ResizeObserver(() => { size(); draw(); });
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
    const onMove = e => { mx = (e.clientX / window.innerWidth) * 2 - 1; my = -((e.clientY / window.innerHeight) * 2 - 1); };
    ro.observe(canvas); io.observe(canvas);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("pointermove", onMove, { passive: true });
    size(); run();
    return {
      setLight(on) { U.uLight.value = on ? 1 : 0; draw(); },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", run); window.removeEventListener("pointermove", onMove); renderer.dispose(); }
    };
  }

  window.SpectralGate = { create, aurora, cssBand };
})();
