/* Spectral Gate: the shared 3D passcode screen (and a legacy nebula backdrop) for the sprint page.
   Needs three.js r128 as the global THREE (falls back to a CSS-only starfield without it).
   Used by the sprint page (lock screen) and inlined into tools/gate.html at deploy.
   Visual code only: every plan fact (names, places, dates) is passed in by the caller through copy/opts.
   Everything sits inside this IIFE: the GitHub gate writes the decrypted page into the same window,
   so top-level declarations here would collide when that page loads this file again. */
(() => {
  if (window.SpectralGate) return;

  const BANDS = 12;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The 12-band decoration ramp (page tokens --band-1..12): violet, cobalt, cyan, ice, orchid, rose, amber, clay. No green.
  const BAND_HEX = ["#A58BFF", "#8C6BFF", "#6F74FF", "#3D6BFF", "#3AA0FF", "#1FC8D8", "#9FD6FF", "#C455F0", "#FF7DB8", "#FF9A8A", "#FFC24B", "#B08866"];
  const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  // Colour at t in 0..1: band Math.round(t * 11) at the band positions, linear RGB blend between neighbours for fractional t.
  const bandRGB = t => {
    const x = Math.max(0, Math.min(1, +t || 0)) * (BANDS - 1), i = Math.min(BANDS - 2, Math.floor(x + 1e-6)), f = Math.max(0, Math.min(1, x - i));
    const a = hexRGB(BAND_HEX[i]), b = hexRGB(BAND_HEX[i + 1]);
    return a.map((v, k) => v + (b[k] - v) * f);
  };
  const rgbHSL = ([r, g, b]) => { // same result as THREE.Color.getHSL in r128, but works without THREE
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  };
  const bandHSL = t => rgbHSL(bandRGB(t));
  const cssBand = t => "#" + bandRGB(t).map(v => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
  // Seeded PRNG so the gate's sky is the same on every visit.
  const mulberry32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* ---------- Shaders ---------- */
  // Kept cheap on purpose: a full-screen fbm at retina resolution tripped the GPU watchdog and killed the context.
  const NOISE = `
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
    vec3 spectral(float t){
      vec3 c1 = vec3(0.549, 0.420, 1.0), c2 = vec3(0.122, 0.784, 0.847), c3 = vec3(1.0, 0.490, 0.722), c4 = vec3(1.0, 0.761, 0.294);
      t = fract(t);
      if (t < 0.333) return mix(c1, c2, t / 0.333);
      if (t < 0.666) return mix(c2, c3, (t - 0.333) / 0.333);
      return mix(c3, c4, (t - 0.666) / 0.334);
    }`;
  const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const AURORA_FS = `
    precision highp float;
    uniform float uTime, uFail, uWin, uIntensity, uLight;
    uniform vec2 uRes, uMouse;
    varying vec2 vUv;
    ${NOISE}
    void main(){
      vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      float t = uTime * 0.04;
      vec2 q = vec2(fbm(p * 1.3 + t), fbm(p * 1.3 - t + 3.1));
      float f = fbm(p * 1.2 + q * 1.8 + uMouse * 0.3);
      float band = smoothstep(0.32, 0.9, f);
      vec3 hue = spectral(f * 1.25 + uTime * 0.015 + q.x * 0.45);
      float rib = pow(1.0 - abs(sin((p.y + f * 0.9) * 3.0 + uTime * 0.12)), 14.0);
      vec3 darkBase = vec3(0.020, 0.024, 0.059);
      vec3 dark = mix(darkBase, hue, band * 0.8 * uIntensity) + spectral(p.x * 0.3 + t * 2.0) * rib * 0.14 * uIntensity;
      dark *= 1.0 - 0.6 * length(p * vec2(0.75, 1.1));
      vec3 lightBase = vec3(0.929, 0.941, 0.984);
      vec3 light = mix(lightBase, mix(hue, vec3(1.0), 0.35), band * 0.5 * uIntensity) - rib * 0.04;
      vec3 col = mix(dark, light, uLight);
      col = mix(col, vec3(0.75, 0.10, 0.08) * (0.4 + band) + darkBase, uFail * 0.55);
      col += uWin * 0.3 * spectral(f + uTime * 0.1);
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`;
  const BLIT_FS = `uniform sampler2D tMap; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tMap, vUv); }`;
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
  const STAR_VS = `
    attribute vec3 aColor; attribute float aSize; attribute float aSeed;
    uniform float uTime, uPixel, uWin, uFail;
    varying vec3 vColor; varying float vTw;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      vTw = 0.6 + 0.4 * sin(uTime * (1.0 + aSeed * 2.5) + aSeed * 60.0);
      gl_PointSize = min(18.0, aSize * uPixel * (1.0 + uWin * 1.6) * (11.0 / max(0.5, -mv.z)));
      vColor = mix(aColor, vec3(1.0, 0.25, 0.18), uFail * 0.7);
    }`;
  const STAR_FS = `
    varying vec3 vColor; varying float vTw;
    void main(){
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d); a *= a;
      gl_FragColor = vec4(vColor * vTw * 1.9, a);
    }`;

  function quad(T, material) { const m = new T.Mesh(new T.PlaneGeometry(2, 2), material); m.frustumCulled = false; return m; }
  function auroraUniforms(T) {
    return { uTime: { value: 0 }, uRes: { value: new T.Vector2(1, 1) }, uMouse: { value: new T.Vector2() }, uFail: { value: 0 }, uWin: { value: 0 }, uIntensity: { value: 1 }, uLight: { value: 0 } };
  }
  function auroraMaterial(T, U) { return new T.ShaderMaterial({ uniforms: U, vertexShader: QUAD_VS, fragmentShader: AURORA_FS, depthTest: false, depthWrite: false }); }
  function glowTexture(T, stops) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }
  // A spiral galaxy seen nearly edge-on: warm core, violet arms, ~12% of stars tinted with the band colours.
  function makeGalaxy(T, U, count, pixel) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count);
    const inside = new T.Color("#ffe1b3"), outside = new T.Color("#6f63ff"), c = new T.Color(), tint = new T.Color();
    const R = 7.4, ARMS = 4, SPIN = 1.05, RND = 0.42, POW = 2.4, rnd = mulberry32(2027);
    const off = r => Math.pow(rnd(), POW) * (rnd() < 0.5 ? 1 : -1) * RND * (r * 0.55 + 0.45);
    for (let i = 0; i < count; i++) {
      const r = Math.pow(rnd(), 1.35) * R, arm = (i % ARMS) / ARMS * Math.PI * 2, s = r * SPIN;
      pos[i * 3] = Math.cos(arm + s) * r + off(r);
      pos[i * 3 + 1] = off(r) * 0.32;
      pos[i * 3 + 2] = Math.sin(arm + s) * r + off(r);
      c.copy(inside).lerp(outside, Math.min(1, (r / R) * 1.15));
      if (rnd() < 0.12) { const [h, sat, l] = bandHSL(rnd()); tint.setHSL(h, sat, l); c.lerp(tint, 0.65); }
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = rnd() < 0.025 ? 2.6 + rnd() * 2.2 : 0.55 + rnd() * 1.15;
      seed[i] = rnd();
    }
    return starPoints(T, U, pos, col, size, seed, pixel);
  }
  function makeStarfield(T, U, count, pixel) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count), c = new T.Color(), rnd = mulberry32(2028);
    for (let i = 0; i < count; i++) {
      const r = 26 + rnd() * 30, th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th) - 10], i * 3);
      c.setHSL(0.55 + rnd() * 0.2, 0.4, 0.75 + rnd() * 0.25);
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = 2 + rnd() * 5; seed[i] = rnd();
    }
    return starPoints(T, U, pos, col, size, seed, pixel);
  }
  function starPoints(T, U, pos, col, size, seed, pixel) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new T.BufferAttribute(col, 3));
    g.setAttribute("aSize", new T.BufferAttribute(size, 1));
    g.setAttribute("aSeed", new T.BufferAttribute(seed, 1));
    const m = new T.ShaderMaterial({ uniforms: { uTime: U.uTime, uWin: U.uWin, uFail: U.uFail, uPixel: pixel }, vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    const p = new T.Points(g, m); p.frustumCulled = false;
    return p;
  }

  /* ---------- 3D scene: nebula + Milky Way + hyperspectral cube + orbiting SAR satellite ---------- */
  function createScene(canvas, onLost) {
    const T = window.THREE;
    if (!T) return null;
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "default" }); } catch { return null; }
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5), rtScale = 0.5;
    renderer.setPixelRatio(dpr);
    renderer.autoClear = false;
    renderer.setClearColor(0x05060F, 1); // gate base (--void); never white

    const U = auroraUniforms(T);
    U.uIntensity.value = 0.6;
    const pixel = { value: dpr };
    const quadCam = new T.Camera();
    const nebula = new T.Scene(); nebula.add(quad(T, auroraMaterial(T, U)));
    const rt = new T.WebGLRenderTarget(2, 2, { depthBuffer: false, stencilBuffer: false });
    const blit = new T.Scene(); blit.add(quad(T, new T.ShaderMaterial({ uniforms: { tMap: { value: rt.texture } }, vertexShader: QUAD_VS, fragmentShader: BLIT_FS, depthTest: false, depthWrite: false })));

    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(38, 1, 0.1, 200);
    cam.position.set(0, 0, 7.2);

    const small = window.innerWidth < 700;
    const sky = makeStarfield(T, U, small ? 900 : 2200, pixel); sky.renderOrder = -3; scene.add(sky);
    const galaxyTilt = new T.Group(), galaxySpin = new T.Group();
    galaxyTilt.add(galaxySpin); scene.add(galaxyTilt);
    galaxyTilt.rotation.set(1.2, 0, -0.42);
    const galaxy = makeGalaxy(T, U, small ? 16000 : 42000, pixel); galaxy.renderOrder = -2; galaxySpin.add(galaxy);
    const haze = new T.Mesh(new T.PlaneGeometry(17, 17), new T.MeshBasicMaterial({ map: glowTexture(T, [[0, "rgba(255,220,180,.8)"], [0.15, "rgba(210,170,255,.42)"], [0.42, "rgba(110,95,230,.16)"], [0.75, "rgba(60,60,170,.05)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
    haze.rotation.x = -Math.PI / 2; haze.renderOrder = -2; galaxySpin.add(haze);
    const core = new T.Sprite(new T.SpriteMaterial({ map: glowTexture(T, [[0, "rgba(255,240,215,.95)"], [0.25, "rgba(255,190,120,.35)"], [1, "rgba(0,0,0,0)"]]), transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    core.scale.set(3.4, 3.4, 1); core.renderOrder = -1; galaxyTilt.add(core);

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
    const frame = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(SIZE, SIZE, 1)), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 }));
    cube.add(frame);
    const orbitPts = [];
    for (let k = 0; k <= 160; k++) { const a = k / 160 * Math.PI * 2; orbitPts.push(new T.Vector3(Math.cos(a) * 2.9, Math.sin(a) * 0.6, Math.sin(a) * 2.9)); }
    rig.add(new T.Line(new T.BufferGeometry().setFromPoints(orbitPts), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14 })));
    const sat = new T.Mesh(new T.SphereGeometry(0.055, 16, 16), new T.MeshBasicMaterial({ color: 0xffffff }));
    rig.add(sat);
    const beamGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
    rig.add(new T.Line(beamGeo, new T.LineBasicMaterial({ color: 0x9FD6FF, transparent: true, opacity: 0.6 })));

    const st = { spacing: 0.12, spacingT: 0.12, spin: 0, spinV: 0, gSpinV: 0, mx: 0, my: 0, tx: 0, ty: 0, winStart: 0, winResolve: null,
      raf: 0, last: performance.now(), t0: performance.now(), running: false, lost: false, frames: 0, slowT: 0, degraded: false };

    function layout() {
      const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      rt.setSize(Math.max(2, Math.round(w * rtScale)), Math.max(2, Math.round(h * rtScale)));
      cam.aspect = w / h; cam.updateProjectionMatrix();
      U.uRes.value.set(w, h);
      const wide = w > 900 && w / h > 1.1;
      rig.position.set(wide ? -0.85 : 0, wide ? 0.9 : (w < 600 ? 1.35 : 1.0), 0);
      rig.scale.setScalar(wide ? 0.8 : (w < 600 ? 0.6 : 0.74));
      galaxyTilt.position.copy(rig.position);
      galaxyTilt.scale.setScalar(wide ? 1 : 0.8);
    }
    function degrade() { // slow GPU: fewer pixels and half the stars
      st.degraded = true; dpr = 1; rtScale = 0.35; pixel.value = 1;
      renderer.setPixelRatio(1);
      galaxy.geometry.setDrawRange(0, Math.floor(galaxy.geometry.attributes.position.count / 2));
      layout();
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
      st.gSpinV *= Math.pow(0.5, dt);
      galaxySpin.rotation.y += dt * (0.025 + st.gSpinV);
      galaxyTilt.rotation.x = 1.2 + st.my * 0.06; galaxyTilt.rotation.z = -0.42 + st.mx * 0.05;
      sky.rotation.y = t * 0.004;
      const a = t * 0.35;
      sat.position.set(Math.cos(a) * 2.9, Math.sin(a) * 0.6, Math.sin(a) * 2.9);
      beamGeo.attributes.position.setXYZ(0, sat.position.x, sat.position.y, sat.position.z);
      beamGeo.attributes.position.setXYZ(1, 0, 0, 0);
      beamGeo.attributes.position.needsUpdate = true;
      if (st.winStart) {
        const p = Math.min(1, (now - st.winStart) / 1400), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        U.uWin.value = e; cam.position.z = 7.2 - e * 3.4; galaxyTilt.scale.setScalar((galaxyTilt.scale.x || 1) * (1 + dt * 0.6));
        if (p >= 1 && st.winResolve) { const r = st.winResolve; st.winResolve = null; r(); }
      }
    }
    function draw() {
      if (st.lost) return;
      renderer.setRenderTarget(rt); renderer.render(nebula, quadCam);
      renderer.setRenderTarget(null); renderer.clear();
      renderer.render(blit, quadCam); renderer.render(scene, cam);
    }
    function loop(now) {
      const dt = Math.min(0.05, (now - st.last) / 1000); st.last = now;
      if (!st.degraded && ++st.frames > 30) { st.slowT = st.slowT * 0.95 + (dt > 0.034 ? 1 : 0) * 0.05; if (st.slowT > 0.6) degrade(); }
      step(dt, now); draw();
      st.raf = requestAnimationFrame(loop);
    }
    function start() { if (st.running || st.lost || reduce() || document.hidden) return; st.running = true; st.last = performance.now(); st.raf = requestAnimationFrame(loop); }
    function stop() { st.running = false; cancelAnimationFrame(st.raf); }
    function still() { // reduced motion: jump to targets and draw one frame
      slices.forEach(s => { s.lit = s.target; s.flash = 0; }); st.spacing = st.spacingT; U.uFail.value = 0;
      step(0, performance.now()); draw();
    }
    const onMove = e => { const w = window.innerWidth, h = window.innerHeight; st.tx = (e.clientX / w) * 2 - 1; st.ty = -((e.clientY / h) * 2 - 1); };
    const onVis = () => document.hidden ? stop() : start();
    // If the browser drops the GPU context, never leave a white or broken canvas: hand over to the CSS starfield.
    const onLostCtx = e => { e.preventDefault(); st.lost = true; stop(); onLost?.(); };
    const ro = new ResizeObserver(() => { layout(); if (!st.running) still(); });
    canvas.addEventListener("webglcontextlost", onLostCtx);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    ro.observe(canvas);
    layout(); still(); start();

    return {
      setLevel(n) {
        slices.forEach((s, i) => { const on = i < n ? 1 : 0; if (on && !s.target) s.flash = 1; s.target = on; });
        if (!st.running) still();
      },
      busy(on) { if (on) { st.spinV = 2.5; st.gSpinV = 0.4; } },
      fail() { U.uFail.value = 1; st.spinV = -1.5; if (!st.running) still(); },
      success() {
        slices.forEach(s => { s.target = 1; s.flash = 1; });
        st.spacingT = 0.44; st.spinV = 6; st.gSpinV = 1.6;
        if (!st.running) { st.spacing = st.spacingT; still(); return Promise.resolve(); }
        return new Promise(res => { st.winStart = performance.now(); st.winResolve = res; });
      },
      destroy() {
        stop(); ro.disconnect();
        canvas.removeEventListener("webglcontextlost", onLostCtx);
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVis);
        rt.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
      }
    };
  }

  /* ---------- Login UI ---------- */
  const STARS_CSS = "radial-gradient(1px 1px at 12% 18%, #fff 50%, transparent 52%), radial-gradient(1px 1px at 68% 42%, #cfd8ff 50%, transparent 52%), radial-gradient(1.5px 1.5px at 33% 77%, #fff 50%, transparent 52%), radial-gradient(1px 1px at 88% 12%, #ffe9c9 50%, transparent 52%), radial-gradient(1px 1px at 52% 61%, #fff 50%, transparent 52%), radial-gradient(1.5px 1.5px at 7% 54%, #d9d0ff 50%, transparent 52%)";
  // Type: wide Archivo for titles, Instrument Sans for body, Martian Mono for instruments (fallbacks as on the page).
  const F_DISPLAY = `"Archivo", "Arial Narrow", system-ui, sans-serif`;
  const F_BODY = `"Instrument Sans", system-ui, -apple-system, "Segoe UI", sans-serif`;
  const F_MONO = `"Martian Mono", ui-monospace, "SF Mono", Menlo, monospace`;
  const CSS = `
  .sg { position: fixed; inset: 0; z-index: 60; overflow-y: auto; color: #EDF0FB; color-scheme: dark;
    background-color: #05060F;
    background-image: ${STARS_CSS}, linear-gradient(160deg, transparent 30%, rgba(255,194,75,.08) 45%, rgba(165,139,255,.14) 52%, transparent 68%), radial-gradient(60% 50% at 25% 35%, rgba(140,107,255,.28), transparent 70%), radial-gradient(50% 45% at 70% 70%, rgba(61,107,255,.16), transparent 70%);
    background-size: 220px 220px, 220px 220px, 220px 220px, 220px 220px, 220px 220px, 220px 220px, 100% 100%, 100% 100%, 100% 100%;
    font: 15px/1.55 ${F_BODY}; transition: opacity .6s ease, filter .6s ease; }
  .sg.sg-out { opacity: 0; filter: blur(8px); pointer-events: none; }
  .sg-canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; background: #05060F; }
  .sg-static .sg-canvas { display: none; }
  .sg-grid { position: fixed; inset: 0; pointer-events: none; background-image: linear-gradient(rgba(255,255,255,.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.04) 1px, transparent 1px); background-size: 64px 64px; -webkit-mask-image: radial-gradient(ellipse at 40% 45%, #000 10%, transparent 70%); mask-image: radial-gradient(ellipse at 40% 45%, #000 10%, transparent 70%); }
  .sg-ui { position: relative; min-height: 100%; display: grid; gap: 24px 48px; grid-template-columns: minmax(0, 1fr) minmax(300px, 420px); grid-template-rows: auto 1fr auto; grid-template-areas: "top top" "hero card" "foot foot";
    padding: max(22px, env(safe-area-inset-top, 0px)) max(20px, env(safe-area-inset-right, 0px)) max(22px, env(safe-area-inset-bottom, 0px)) max(20px, env(safe-area-inset-left, 0px)); }
  .sg-top { grid-area: top; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
  .sg-brand { display: inline-flex; align-items: center; gap: 10px; font: 600 13px ${F_MONO}; letter-spacing: .08em; text-transform: uppercase; text-shadow: 0 1px 12px rgba(0,0,0,.6); }
  .sg-brand i { width: 22px; height: 22px; border-radius: 6px; background: conic-gradient(from 200deg, #8C6BFF, #3D6BFF, #1FC8D8, #C455F0, #FF7DB8, #FFC24B, #8C6BFF); box-shadow: 0 0 18px rgba(140,107,255,.45); }
  .sg-coords { font: 500 11.5px ${F_MONO}; letter-spacing: .08em; color: rgba(237,240,251,.66); font-variant-numeric: tabular-nums; text-shadow: 0 1px 10px rgba(0,0,0,.7); }
  .sg-hero { grid-area: hero; align-self: end; position: relative; display: grid; gap: 16px; max-width: 720px; min-width: 0; }
  .sg-hero::before { content: ""; position: absolute; z-index: -1; inset: -12% -20% -12% -12%; background: radial-gradient(ellipse at 30% 60%, rgba(5,6,15,.62), transparent 68%); pointer-events: none; }
  .sg-kicker { font: 500 12px ${F_MONO}; letter-spacing: .14em; text-transform: uppercase; color: #9FD6FF; }
  .sg-title { margin: 0; font: 800 clamp(56px, 10vw, 150px)/.86 ${F_DISPLAY}; font-stretch: 112%; letter-spacing: -.05em; white-space: pre-line;
    background: linear-gradient(100deg, #FFFFFF 30%, #D3CEFF 50%, #9FD6FF 66%, #FFC24B 88%); -webkit-background-clip: text; background-clip: text; color: transparent; text-wrap: balance; }
  .sg-sub { margin: 0; max-width: 46ch; color: rgba(237,240,251,.78); font-size: 16px; text-shadow: 0 1px 14px rgba(0,0,0,.7); }
  .sg-stats { display: flex; flex-wrap: wrap; gap: 8px; }
  .sg-stats:empty { display: none; }
  .sg-stats span { font: 500 12px ${F_MONO}; padding: 6px 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14); background: rgba(5,6,15,.45); backdrop-filter: blur(6px); }
  .sg-card { grid-area: card; align-self: center; position: relative; display: grid; gap: 14px; padding: 28px; border-radius: 24px; min-width: 0;
    background: linear-gradient(160deg, rgba(18,23,51,.74), rgba(8,10,24,.66)); border: 1px solid rgba(255,255,255,.1); -webkit-backdrop-filter: blur(22px) saturate(150%); backdrop-filter: blur(22px) saturate(150%);
    box-shadow: 0 30px 80px -20px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.08); }
  .sg-card::before { content: ""; position: absolute; inset: -1px; border-radius: inherit; padding: 1px; pointer-events: none;
    background: conic-gradient(from var(--sg-a, 0deg), transparent 0 60%, #8C6BFF 70%, #1FC8D8 80%, #FFC24B 90%, transparent 100%);
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; animation: sg-rot 6s linear infinite; }
  @property --sg-a { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
  @keyframes sg-rot { to { --sg-a: 360deg; } }
  .sg-card h2 { margin: 0; font: 760 24px/1.15 ${F_DISPLAY}; font-stretch: 112%; letter-spacing: -.015em; }
  .sg-card p { margin: 0; }
  .sg-csub { color: rgba(237,240,251,.68); font-size: 14px; }
  .sg-form { display: grid; gap: 12px; }
  .sg-label { font: 500 11px ${F_MONO}; letter-spacing: .12em; text-transform: uppercase; color: rgba(237,240,251,.62); }
  .sg-input { width: 100%; box-sizing: border-box; font: 500 20px ${F_MONO}; letter-spacing: .3em; text-align: center; padding: 14px 16px; border-radius: 14px; color: #fff;
    background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.16); transition: border-color .2s, box-shadow .2s; }
  .sg-input:focus { outline: none; border-color: #9FD6FF; box-shadow: 0 0 0 4px rgba(159,214,255,.18), 0 0 30px rgba(159,214,255,.18); }
  .sg-input:disabled { opacity: .5; }
  .sg-meter { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 4px; height: 28px; }
  .sg-meter i { border-radius: 4px; background: var(--c); opacity: .14; transition: opacity .18s, transform .18s, box-shadow .18s; }
  .sg-meter i.on { opacity: 1; transform: scaleY(1.12); box-shadow: 0 0 14px var(--c); }
  .sg-meter.bad i { background: #FF4F4F; opacity: .8; box-shadow: none; }
  .sg-scale { display: flex; justify-content: space-between; margin-top: -6px; font: 400 10.5px ${F_MONO}; color: rgba(237,240,251,.52); }
  .sg-go { position: relative; overflow: hidden; border: 0; border-radius: 14px; padding: 14px 16px; cursor: pointer; font: 600 15px ${F_BODY}; color: #05060F; background: #EDF0FB; transition: transform .15s, box-shadow .2s; }
  .sg-go::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgba(140,107,255,.35) 45%, rgba(31,200,216,.40) 55%, transparent 70%); transform: translateX(-100%); transition: transform .7s ease; }
  .sg-go:hover::after { transform: translateX(100%); }
  .sg-go:hover { box-shadow: 0 10px 30px -8px rgba(159,214,255,.55); }
  .sg-go:active { transform: scale(.985); }
  .sg-go:disabled { opacity: .6; cursor: wait; }
  .sg-go:focus-visible, .sg-cancel:focus-visible { outline: 2px solid #9FD6FF; outline-offset: 3px; }
  .sg-cancel { justify-self: center; background: none; border: 0; color: rgba(237,240,251,.68); font: 500 13px ${F_MONO}; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .sg-msg { min-height: 1.4em; font-size: 14px; color: rgba(237,240,251,.72); }
  .sg-msg.bad { color: #FF7A7A; } .sg-msg.ok { color: #9FD6FF; font-weight: 600; }
  .sg-note { font: 400 11.5px/1.5 ${F_MONO}; color: rgba(237,240,251,.52); border-top: 1px solid rgba(255,255,255,.08); padding-top: 12px; }
  .sg-foot { grid-area: foot; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; font: 500 11px ${F_MONO}; letter-spacing: .06em; color: rgba(237,240,251,.55); text-shadow: 0 1px 10px rgba(0,0,0,.7); }
  /* Martian Mono is wide: instrument labels run at 87.5% width, as on the page (after the font shorthands, which reset it). */
  .sg-brand, .sg-coords, .sg-kicker, .sg-stats span, .sg-label, .sg-input, .sg-scale, .sg-cancel, .sg-note, .sg-foot { font-stretch: 87.5%; }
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
      <header class="sg-top"><span class="sg-brand"><i aria-hidden="true"></i><span data-r="brand"></span></span><span class="sg-coords" data-r="clock"></span></header>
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
      <footer class="sg-foot"><span>Hyperspectral cube at the galactic core · x, y = field · z = wavelength · satellite = SAR pass</span><span data-r="foot"></span></footer>
    </div>`;

  function injectStyle() {
    if (document.getElementById("sg-style")) return;
    const s = document.createElement("style"); s.id = "sg-style"; s.textContent = CSS; document.head.append(s);
  }
  // Instrument chips only; plan facts (deadline, place, brand, footer line) come from the caller.
  const INSTRUMENT_STATS = ["12 bands", "λ 400–2500 nm", "Sentinel-1 · C-band"];

  // opts: { mount?, onSubmit?, deadline?: epoch ms (adds a "T–N d to deadline" chip, floor days),
  //         copy?: { kicker, title, sub, cardTitle, cardSub, label, button, note, autocomplete,
  //                  brand, place (prefix of the UTC clock), foot, stats: string[] (replaces the default chips) } }
  function create(opts = {}) {
    injectStyle();
    const root = document.createElement("div");
    root.className = "sg"; root.innerHTML = TEMPLATE;
    (opts.mount || document.body).append(root);
    const r = name => root.querySelector(`[data-r="${name}"]`);
    const input = r("input"), meter = r("meter"), card = r("card"), msg = r("msg"), button = r("button");
    meter.replaceChildren(...Array.from({ length: BANDS }, (_, i) => { const b = document.createElement("i"); b.style.setProperty("--c", cssBand(i / (BANDS - 1))); return b; }));
    const setStats = list => r("stats").replaceChildren(...list.filter(t => t != null && t !== "").map(t => { const s = document.createElement("span"); s.textContent = String(t); return s; }));
    const deadline = Number(opts.deadline);
    setStats([...(Number.isFinite(deadline) ? [`T–${Math.max(0, Math.floor((deadline - Date.now()) / 864e5))} d to deadline`] : []), ...INSTRUMENT_STATS]);
    r("brand").textContent = "Spectral Gate";
    const clock = r("clock");
    let place = "";
    const tickClock = () => { clock.textContent = `${place ? place + " · " : ""}${new Date().toISOString().slice(11, 19)} UTC`; };
    tickClock(); const clockTimer = setInterval(tickClock, 1000);

    let scene = null;
    try { scene = createScene(root.querySelector(".sg-canvas"), () => root.classList.add("sg-static")); } catch { scene = null; }
    if (!scene) root.classList.add("sg-static");
    const level = () => { const n = input.value.length; [...meter.children].forEach((b, i) => b.classList.toggle("on", i < n)); meter.classList.remove("bad"); scene?.setLevel(Math.min(BANDS, n)); };
    input.addEventListener("input", level);
    r("form").addEventListener("submit", e => { e.preventDefault(); if (!button.disabled && input.value) opts.onSubmit?.(input.value); });
    let cancelFn = null;
    r("cancel").addEventListener("click", () => cancelFn?.());

    const api = {
      el: root,
      setCopy(c = {}) {
        for (const k of ["kicker", "title", "sub", "cardTitle", "cardSub", "label", "button", "note", "brand", "foot"]) if (k in c) r(k).textContent = c[k] ?? "";
        if ("autocomplete" in c) input.autocomplete = c.autocomplete;
        if ("place" in c) { place = c.place ? String(c.place) : ""; tickClock(); }
        if (Array.isArray(c.stats)) setStats(c.stats);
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
        if (scene && !root.classList.contains("sg-static")) await scene.success(); else await new Promise(res => setTimeout(res, reduce() ? 0 : 500));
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

  /* ---------- Aurora backdrop for page heroes (legacy: kept for compatibility, the sprint page no longer calls it) ---------- */
  // Rendered at half resolution and scaled up by CSS: a soft nebula needs no retina pixels, and this keeps the GPU cool.
  function aurora(canvas, { light = false, intensity = 0.95 } = {}) {
    const T = window.THREE;
    if (!T || !canvas) return null;
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "default" }); } catch { canvas.hidden = true; return null; }
    renderer.setPixelRatio(0.5);
    renderer.setClearColor(0x0A0D1E, 1); // page base (--bg); never white
    const U = auroraUniforms(T), scene = new T.Scene(), cam = new T.Camera();
    U.uIntensity.value = intensity; U.uLight.value = light ? 1 : 0;
    scene.add(quad(T, auroraMaterial(T, U)));
    const t0 = performance.now();
    let raf = 0, visible = true, lost = false, mx = 0, my = 0;
    const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); U.uRes.value.set(w, h); };
    const draw = () => { if (lost) return; U.uTime.value = (performance.now() - t0) / 1000; U.uMouse.value.x += (mx - U.uMouse.value.x) * 0.04; U.uMouse.value.y += (my - U.uMouse.value.y) * 0.04; renderer.render(scene, cam); };
    const loop = () => { draw(); raf = requestAnimationFrame(loop); };
    const run = () => { cancelAnimationFrame(raf); if (lost) return; if (visible && !document.hidden && !reduce()) raf = requestAnimationFrame(loop); else draw(); };
    const ro = new ResizeObserver(() => { size(); draw(); });
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
    const onMove = e => { mx = (e.clientX / window.innerWidth) * 2 - 1; my = -((e.clientY / window.innerHeight) * 2 - 1); };
    const onLostCtx = e => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); canvas.hidden = true; };
    canvas.addEventListener("webglcontextlost", onLostCtx);
    ro.observe(canvas); io.observe(canvas);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("pointermove", onMove, { passive: true });
    size(); run();
    return {
      setLight(on) { U.uLight.value = on ? 1 : 0; draw(); },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); canvas.removeEventListener("webglcontextlost", onLostCtx); document.removeEventListener("visibilitychange", run); window.removeEventListener("pointermove", onMove); renderer.dispose(); }
    };
  }

  window.SpectralGate = { create, aurora, cssBand };
})();
