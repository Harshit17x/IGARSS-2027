/* Sprint3D: the Polar Night Overpass world (three.js r128, global THREE). Visual only: callers pass numbers/colours.
	 mount(canvas, { reducedMotion }) -> api | null (null, touching nothing, without THREE/canvas/WebGL; destroys the live one)
	 api.setScroll(p)  0..1 journey (0 hero, .22 Today, .45 timeline, .68 pin end, .74 field, 1 end)
	 api.setProgress({ done, total, dayIndex, phaseColors })  dayIndex -1 before day 1, else 0..33; phaseColors: N hex,
		 0 = prep, 1.. = days; today's segment = dayIndex < 0 ? 0 : min(N-1, dayIndex+1)
	 api.setPointer(x, y)  -1..1, y up        api.destroy()  dispose everything + forceContextLoss
	 DOM: canvas.parentElement gets "gl-ready" after the first finished frame, "webgl-lost" on context loss. A killed
	 canvas cannot be reused, so re-mounting on one swaps in a clean clone (same id, classes, attributes). */
(function () {
	"use strict";
	if (window.Sprint3D) return;

	var live = null;
	const killed = typeof WeakSet === "function" ? new WeakSet() : null;
	const TAU = Math.PI * 2, HP = Math.PI / 2, R = 13, PITCH = 4, BG = 0x0A0D1E;
	const BAND = ["#A58BFF", "#8C6BFF", "#6F74FF", "#3D6BFF", "#3AA0FF", "#1FC8D8", "#9FD6FF", "#C455F0", "#FF7DB8", "#FF9A8A", "#FFC24B", "#B08866"];
	const STILLS = [0, .22, .55, .86];
	const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
	const lerp = (a, b, t) => a + (b - a) * t;
	const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
	const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
	const mulberry32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
	const rgb = h => {
		h = String(h || "").trim().replace("#", "");
		if (h.length === 3) h = h.replace(/./g, "$&$&");
		if (!/^[0-9a-f]{6}$/i.test(h)) h = "2A3163";
		const n = parseInt(h, 16);
		return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
	};
	const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
	const css = (c, a = 1) => "rgba(" + c.map(v => Math.round(clamp(v, 0, 1) * 255)).join(",") + "," + a + ")";
	// 3D value noise on the unit sphere: no seam or pole pinch in the equirect bake.
	const hash3 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
	const vnoise = (x, y, z) => {
		const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
		let u = x - X, v = y - Y, w = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
		const l = (a, b, t) => a + (b - a) * t;
		return l(l(l(hash3(X, Y, Z), hash3(X + 1, Y, Z), u), l(hash3(X, Y + 1, Z), hash3(X + 1, Y + 1, Z), u), v),
			l(l(hash3(X, Y, Z + 1), hash3(X + 1, Y, Z + 1), u), l(hash3(X, Y + 1, Z + 1), hash3(X + 1, Y + 1, Z + 1), u), v), w);
	};
	const fbm = (x, y, z) => { let s = 0, a = .5; for (let i = 0; i < 4; i++) { s += a * vnoise(x, y, z); x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; z = z * 2.03 + 3.1; a *= .5; } return s / .9375; };
	// lat/lon -> sphere-local direction, matching SphereGeometry UVs
	const geo = (lat, lon, out) => { const p = (lon + 180) / 360 * TAU, la = lat * Math.PI / 180; return out.set(-Math.cos(p) * Math.cos(la), Math.sin(la), Math.sin(p) * Math.cos(la)); };
	const ric = cb => window.requestIdleCallback ? requestIdleCallback(cb, { timeout: 120 }) : setTimeout(cb, 16);
	const cic = id => window.cancelIdleCallback ? cancelIdleCallback(id) : clearTimeout(id);

	/* Shaders: token colours pass straight through (linear output) */
	const AMBER = "vec3(1.0,.761,.294)";
	const FOG = `uniform float uFogD; uniform vec3 uBg;
		vec3 fogMix(vec3 c, float d){ return mix(c, uBg, 1.0 - exp(-uFogD * uFogD * d * d)); }`;
	const LIT_VS = `varying vec3 vN, vW; varying vec2 vUv;
		void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
	const EARTH_FS = `uniform sampler2D tMap; uniform vec3 uSun; uniform float uDim, uSimple; varying vec3 vN, vW; varying vec2 vUv;
		void main(){
			vec4 t = texture2D(tMap, vUv); vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
			float ndl = dot(n, uSun), fr = 1.0 - abs(dot(n, v));
			vec3 c = t.rgb * (.42 + 1.1 * max(ndl, .0));
			c += ${AMBER} * t.a * smoothstep(.08, -.3, ndl) * 1.5;
			float rim = (uSimple > .5 ? fr * fr * fr * fr : pow(fr, 6.0)) * max(.0, ndl + .2);
			c += mix(vec3(1.0, .604, .541), ${AMBER}, clamp(ndl * 1.5 + .3, .0, 1.0)) * rim * 2.4;
			if (uSimple < .5) c += vec3(1.0, .6, .55) * exp(-ndl * ndl * 180.0) * .1 * (.4 + fr);
			gl_FragColor = vec4(c * uDim, 1.0);
		}`;
	const ATMO_FS = `uniform vec3 uSun; uniform float uDim; varying vec3 vN, vW; varying vec2 vUv;
		void main(){
			vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float nv = abs(dot(n, v));
			float sd = smoothstep(-.5, .6, dot(n, uSun)), a = min(.55, pow(1.0 - nv, 3.0) * smoothstep(.0, .3, nv) * 1.45 * (.3 + .7 * sd));
			vec3 c = mix(vec3(.549, .42, 1.0), vec3(.624, .839, 1.0), sd);
			gl_FragColor = vec4(c * uDim, a);
		}`;
	// Ribbon: position = (aT, aSide, aSeg); ring -> line morph in world space
	const RIB_VS = `attribute float aU, aState; attribute vec3 aColor;
		uniform mat4 uRingM, uLineM; uniform float uUnroll, uR, uPitch, uN, uWRing, uWLine, uLineOff;
		varying vec3 vC; varying float vS, vU, vT, vSide, vD;
		void main(){
			float a = position.x * 6.2831853, rr = uR + position.y * uWRing * .5;
			vec3 ringP = (uRingM * vec4(cos(a) * rr, .0, sin(a) * rr, 1.0)).xyz;
			vec3 lineP = (uLineM * vec4(position.y * uWLine * .5 + uLineOff, .0, -position.x * uN * uPitch, 1.0)).xyz;
			vec4 mv = viewMatrix * vec4(mix(ringP, lineP, smoothstep(.0, 1.0, uUnroll)), 1.0);
			gl_Position = projectionMatrix * mv;
			vC = aColor; vS = aState; vU = aU; vT = position.x; vSide = position.y; vD = length(mv.xyz);
		}`;
	const RIB_FS = `uniform float uTime, uDim, uMode, uFill, uPing; ${FOG}
		varying vec3 vC; varying float vS, vU, vT, vSide, vD;
		void main(){
			vec3 c; float al, edge = smoothstep(.55, 1.0, abs(vSide));
			if (uMode < .5) {
				if (vS > 1.5) { c = mix(vC, ${AMBER}, .55) * (.6 + .4 * sin(uTime * 2.6)) + ${AMBER} * edge * .8; al = 1.0; }
				else if (vS > .5) { c = vC; al = .9; }
				else { c = vC; al = mix(.16, .28, step(.5, fract(vU * 6.0 - uTime * .3))); }
			} else {
				float on = step(vT, uFill), head = 1.0 - smoothstep(.0, .012, abs(vT - uFill));
				float pulse = exp(-pow((vT - uPing * uFill) * 70.0, 2.0)) * sin(3.14159 * uPing) * on;
				c = mix(vec3(.929, .941, .984), ${AMBER}, head) + pulse; al = max(max(.85 * on, head), pulse);
			}
			float f = 1.0 - exp(-uFogD * uFogD * vD * vD);
			gl_FragColor = vec4(mix(c * uDim, uBg, f), al * (1.0 - .7 * f));
		}`;
	// Dust: position = (angle, radius, height) in the ring plane
	const STAR_VS = `attribute vec3 aCol; attribute float aSize, aSeed; uniform float uTime, uPx, uDim, uTw; varying vec3 vC;
		void main(){ vC = aCol * uDim * (1.0 - .25 * uTw + .25 * uTw * sin(uTime * (.6 + 2.4 * fract(aSeed * 7.13)) + aSeed * 40.0));
			gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uPx; }`;
	const DUST_VS = `attribute vec3 aCol; attribute float aSeed; uniform float uDT, uPx, uDim; varying vec3 vC;
		void main(){ float an = position.x + uDT * (.012 + .02 * aSeed);
			vec4 mv = modelViewMatrix * vec4(cos(an) * position.y, position.z + sin(uDT * .4 + aSeed * 30.0) * .06, sin(an) * position.y, 1.0);
			gl_Position = projectionMatrix * mv; gl_PointSize = (1.0 + 2.2 * aSeed) * uPx * 26.0 / max(1.0, -mv.z); vC = aCol * uDim * .35; }`;
	const PT_FS = `varying vec3 vC; void main(){ float a = smoothstep(.5, .1, length(gl_PointCoord - .5)); gl_FragColor = vec4(vC * a, a); }`;
	const TRAIL_VS = `attribute float aA; uniform float uDim; varying float vA; void main(){ vA = aA * uDim; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
	const TRAIL_FS = `varying float vA; void main(){ gl_FragColor = vec4(vec3(.624, .839, 1.0) * vA, vA); }`;
	const FLAT_VS = `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`;
	const TERRAIN_FS = `uniform sampler2D tMap; uniform float uDim; ${FOG} varying vec2 vUv; varying vec3 vP;
		void main(){ vec2 e = abs(vUv - .5); // edges dissolve: no visible rim
			gl_FragColor = vec4(mix(fogMix(texture2D(tMap, vUv).rgb * uDim * .8, length(vP)), uBg, smoothstep(.3, .5, max(e.x, e.y))), 1.0); }`;
	const SHAFT_FS = `uniform float uDim, uPulse; ${FOG} varying vec2 vUv; varying vec3 vP;
		void main(){ float a = .55 * (1.0 - vUv.y) * uPulse * exp(-uFogD * uFogD * dot(vP, vP)); gl_FragColor = vec4(${AMBER} * uDim * a, a); }`;
	// Crops: aI0 = (x, z, rot, scale), aI1 = (seg, rank, born, 0)
	const CROP_VS = `attribute vec4 aI0, aI1; attribute vec3 aCol; uniform float uTime, uPlanted, uWind;
		varying vec2 vUv; varying vec3 vC; varying float vD;
		void main(){
			vUv = uv; vC = aCol;
			float g = clamp((uTime - aI1.z) / .9, .0, 1.0) - 1.0; g = 1.0 + 2.45 * g * g * g + 1.45 * g * g;
			vec3 p = position; p.y *= g; float s = sin(aI0.z), c = cos(aI0.z);
			p.xz = mat2(c, -s, s, c) * p.xz; p *= aI0.w;
			p.x += sin(uTime * 1.3 + aI0.x * .4 + aI0.y * .3) * .06 * p.y * uWind;
			vec4 mv = modelViewMatrix * vec4(aI0.x + p.x, p.y, aI0.y + p.z, 1.0); vD = length(mv.xyz);
			gl_Position = aI1.y < uPlanted ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
		}`;
	const CROP_FS = `uniform sampler2D tMap; uniform float uDim; ${FOG} varying vec2 vUv; varying vec3 vC; varying float vD;
		void main(){ vec4 t = texture2D(tMap, vUv); if (t.a < .5) discard;
			gl_FragColor = vec4(fogMix(vC * (.55 + .75 * t.r) * (.7 + .8 * vUv.y) * uDim, vD), 1.0); }`;
	const VEIL_VS = `void main(){ gl_Position = vec4(position.xy, .0, 1.0); }`;
	const VEIL_FS = `uniform float uVeil; void main(){ gl_FragColor = vec4(.0392, .051, .1176, uVeil); }`;

	/* Bakes: a job step() returns true when done */
	const canvas2d = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
	const once = fn => ({ step() { fn(); return true; } });

	function bakeSky(c) {
		const g = c.getContext("2d"), r = mulberry32(2029);
		const gr = g.createLinearGradient(0, 0, 0, 256);
		gr.addColorStop(0, "#05060F"); gr.addColorStop(.5, "#0A0D1E"); gr.addColorStop(1, "#05060F");
		g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
		const V = rgb("#8C6BFF"), P = rgb("#FF7DB8"), p1 = r() * TAU, p2 = r() * TAU;
		for (let x = 0; x < 512; x += 2) { // periodic in x
			const f = x / 512 * TAU, yc = 112 + 5 * Math.sin(2 * f + p1) + 2.5 * Math.sin(5 * f + p2), h = 9 + 5 * (.5 + .5 * Math.sin(3 * f + p2));
			const k = .5 + .5 * Math.cos(f), c = mix3(V, P, 1 - k), al = lerp(.06, .1, k) * (.6 + .4 * Math.sin(4 * f + p1)), b = g.createLinearGradient(0, yc - h, 0, yc + 3);
			b.addColorStop(0, "rgba(0,0,0,0)"); b.addColorStop(.75, css(c, al.toFixed(3))); b.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = b; g.fillRect(x, yc - h, 2, h + 3);
		}
	}
	function bakeGlow(c) { const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
		gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.25, "rgba(255,255,255,.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
		g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
	function bakeTuft(c) {
		const g = c.getContext("2d"), r = mulberry32(31), gr = g.createLinearGradient(0, 128, 0, 0);
		gr.addColorStop(0, "#5a5a5a"); gr.addColorStop(1, "#ffffff"); g.fillStyle = gr;
		for (let i = 0; i < 5; i++) {
			const x0 = 14 + i * 9 + (r() - .5) * 4, lean = (r() - .5) * 34, h = 72 + r() * 52;
			g.beginPath(); g.moveTo(x0 - 6, 128); g.quadraticCurveTo(x0 + lean * .3 - 2, 128 - h * .5, x0 + lean, 128 - h);
			g.quadraticCurveTo(x0 + lean * .3 + 4, 128 - h * .5, x0 + 6, 128); g.fill();
		}
	}
	// Earth RGBA (alpha = city lights), rows from the south pole
	function earthJob(tex, W, H, v) {
		const d = tex.image.data;
		const OC0 = rgb("#0B1430"), OC1 = rgb("#14205A"), LA0 = rgb("#1D1B3A"), LA1 = rgb("#2C2850"), ICE = rgb("#DDE8FF");
		let j = 0;
		return { step() {
			for (const end = Math.min(H, j + 4); j < end; j++) {
				const lat = ((j + .5) / H - .5) * 180, alat = Math.abs(lat);
				for (let i = 0; i < W; i++) {
					const lon = (i + .5) / W * 360 - 180; geo(lat, lon, v);
					const n = fbm(v.x * 1.8 + 4.1, v.y * 1.8, v.z * 1.8 - 2.3);
					let land = sstep(.5, .53, n);
					const e = Math.pow((lat - 64.95) / 1.55, 2) + Math.pow((lon + 19) / 5.5, 2) + (n - .5) * .9;
					land = Math.max(land, sstep(1.1, .8, e));
					let c = mix3(mix3(OC0, OC1, sstep(.25, .5, n)), mix3(LA0, LA1, sstep(.53, .75, n)), land);
					const ice = clamp(sstep(68, 74, alat) * (.75 + (n - .5)), 0, 1);
					c = mix3(c, ICE, ice * .9);
					const cm = vnoise(v.x * 14, v.y * 14, v.z * 14), sp = hash3(i, j, 7);
					const city = land * (1 - ice) * Math.max(sp > .968 && cm > .52 ? .4 + .6 * hash3(i, j, 9) : 0, sstep(.66, .85, cm) * .05);
					const k = (j * W + i) * 4;
					d[k] = c[0] * 255; d[k + 1] = c[1] * 255; d[k + 2] = c[2] * 255; d[k + 3] = city * 255;
				}
			}
			if (j < H) return false;
			tex.needsUpdate = true; return true;
		} };
	}
	// 28x28 jittered parcels on soil, tinted by the nearest segment
	function terrainJob(tex, cols, n) {
		const c = tex.image, g = c.getContext("2d"), r = mulberry32(2027), G = 28, S = 1024 / G, P = [];
		for (let y = 0; y <= G; y++) for (let x = 0; x <= G; x++) {
			const edge = x === 0 || y === 0 || x === G || y === G;
			P.push([x * S + (edge ? 0 : (r() - .5) * S * .5), y * S + (edge ? 0 : (r() - .5) * S * .5)]);
		}
		const SOIL = rgb("#231C18"), zc = -n * PITCH / 2 - 5;
		let row = 0;
		return { step() {
			if (!row) { g.fillStyle = "#231C18"; g.fillRect(0, 0, 1024, 1024); }
			for (const end = Math.min(G, row + 2); row < end; row++) for (let x = 0; x < G; x++) {
				const q = [P[row * (G + 1) + x], P[row * (G + 1) + x + 1], P[(row + 1) * (G + 1) + x + 1], P[(row + 1) * (G + 1) + x]];
				const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, wx = (cx / 1024 - .5) * 160, wz = zc - 80 + cy / 1024 * 160;
				const seg = clamp(Math.floor(-wz / PITCH), 0, n - 1);
				let col = mix3(SOIL, cols[seg] || SOIL, .18 + r() * .14);
				if (Math.abs(wx) < 14) col = col.map(v => v * 1.2);
				const poly = () => { g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
				poly(); g.fillStyle = css(col); g.fill();
				g.save(); g.clip(); g.translate(cx, cy); g.rotate(r() * Math.PI);
				g.strokeStyle = "rgba(237,240,251,.08)"; g.lineWidth = 1; g.beginPath();
				for (let k = -S; k <= S; k += 3 + r() * 3) { g.moveTo(-S, k); g.lineTo(S, k); }
				g.stroke(); g.restore();
				poly(); g.strokeStyle = "#05060F"; g.lineWidth = 1.5; g.stroke();
			}
			if (row < G) return false;
			tex.needsUpdate = true; return true;
		} };
	}
	function ribbonGeo(T, n) {
		const V = n * 34, pos = new Float32Array(V * 3), au = new Float32Array(V), idx = []; let v = 0;
		for (let s = 0; s < n; s++) for (let k = 0; k < 17; k++) {
			const u = k / 16, t = (s + .06 + .88 * u) / n;
			for (let e = 0; e < 2; e++, v++) { pos[v * 3] = t; pos[v * 3 + 1] = e ? 1 : -1; pos[v * 3 + 2] = s; au[v] = u; }
			if (k) { const b = v - 4; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
		}
		const g = new T.BufferGeometry();
		g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("aU", new T.BufferAttribute(au, 1));
		g.setAttribute("aState", new T.BufferAttribute(new Float32Array(V), 1)); g.setAttribute("aColor", new T.BufferAttribute(new Float32Array(V * 3), 3));
		g.setIndex(idx); return g;
	}

	function mount(canvas, opts) {
		const T = window.THREE;
		if (!T || !T.WebGLRenderer || !canvas || typeof canvas.getContext !== "function") return null;
		if (live) live.destroy();
		if (killed && killed.has(canvas) && canvas.parentNode) { const c2 = canvas.cloneNode(false); canvas.parentNode.replaceChild(c2, canvas); canvas = c2; }
		const reduced = !!(opts && opts.reducedMotion), conn = navigator.connection;
		let phone = innerWidth < 768, level = (phone || (conn && conn.saveData)) ? 1 : 0;
		const px = () => level >= 1 ? 1 : Math.min(window.devicePixelRatio || 1, phone ? 1.25 : 1.5);
		let renderer;
		try {
			renderer = new T.WebGLRenderer({ canvas, antialias: px() < 1.5, alpha: false, depth: true, stencil: false, powerPreference: "default", failIfMajorPerformanceCaveat: true, preserveDrawingBuffer: false });
			if (renderer.getContext().isContextLost()) throw 0;
		} catch (e) { if (renderer) renderer.dispose(); return null; }
		renderer.setClearColor(BG, 1); renderer.setPixelRatio(px());
		const host = canvas.parentElement, now = () => performance.now(), t0 = now();
		const scene = new T.Scene(), camera = new T.PerspectiveCamera(34, 1, .1, 800), texs = [], basics = [];
		const V = (x, y, z) => new T.Vector3(x, y, z), A = V(), B = V(), C = V(), M4 = new T.Matrix4();
		const U = { uTime: { value: 0 }, uDim: { value: 1 }, uUnroll: { value: 0 }, uRingM: { value: new T.Matrix4() }, uLineM: { value: new T.Matrix4() },
			uN: { value: 35 }, uPitch: { value: PITCH }, uFogD: { value: 0 }, uBg: { value: new T.Color(BG) }, uPx: { value: renderer.getPixelRatio() },
			uSun: { value: V(.35, .5, -1).normalize() }, uSimple: { value: 0 } };
		const shader = (vs, fs, own, extra) => new T.ShaderMaterial(Object.assign({ uniforms: Object.assign({}, U, own || {}), vertexShader: vs, fragmentShader: fs }, extra || {}));
		const ADD = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
		const basic = (hex, o, line) => { const m = new (line ? T.LineBasicMaterial : T.MeshBasicMaterial)(Object.assign({ color: hex }, o || {})); basics.push([m, new T.Color(hex)]); return m; };
		const attr = (g, name, arr, n, inst) => { g.setAttribute(name, new (inst ? T.InstancedBufferAttribute : T.BufferAttribute)(arr, n)); return g; };
		// Tilts are PI - the spec rx: same look, but the near half is the top (never behind the Earth)
		const RX0 = Math.PI - 1.05, RX1 = Math.PI - 1.45, RXP = HP + .25;
		const rnd = mulberry32(2027), ICE = 0x9FD6FF, AMB = 0xFFC24B, GATE = 0xF4F0FF;

		const skyTex = new T.CanvasTexture(canvas2d(512, 256)), glowTex = new T.CanvasTexture(canvas2d(64, 64));
		const EW = phone ? 512 : 1024, EH = EW / 2, earthTex = new T.DataTexture(new Uint8Array(EW * EH * 4), EW, EH, T.RGBAFormat);
		earthTex.magFilter = T.LinearFilter; earthTex.minFilter = T.LinearMipmapLinearFilter; earthTex.generateMipmaps = true; earthTex.wrapS = T.RepeatWrapping;
		texs.push(skyTex, glowTex, earthTex);

		const sky = new T.Mesh(new T.SphereGeometry(300, 32, 16), basic(0xffffff, { map: skyTex, side: T.BackSide, depthWrite: false, depthTest: false }));
		sky.renderOrder = -10; scene.add(sky);
		const NS = phone ? 900 : 2400, sp = new Float32Array(NS * 3), sc = new Float32Array(NS * 3), ss = new Float32Array(NS), sd = new Float32Array(NS);
		const W0 = rgb("#EDF0FB"), W1 = rgb("#CFE4FF"), LIL = rgb("#D3CEFF");
		for (let i = 0; i < NS; i++) {
			const r = 120 + rnd() * 140, u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u), q = rnd();
			sp.set([s * Math.cos(th) * r, u * r, s * Math.sin(th) * r], i * 3);
			const c = q < .8 ? mix3(W0, W1, rnd()) : q < .92 ? LIL : rgb(BAND[Math.floor(rnd() * 12)]), b = .45 + .55 * rnd();
			sc.set([c[0] * b, c[1] * b, c[2] * b], i * 3); ss[i] = .6 + 1.6 * rnd() * rnd(); sd[i] = rnd();
		}
		const starGeo = attr(attr(attr(attr(new T.BufferGeometry(), "position", sp, 3), "aCol", sc, 3), "aSize", ss, 1), "aSeed", sd, 1);
		const stars = new T.Points(starGeo, shader(STAR_VS, PT_FS, { uTw: { value: reduced ? 0 : 1 } }, ADD));
		stars.renderOrder = -9; stars.frustumCulled = false; scene.add(stars);

		/* ORBIT: rig (ring frame, ZXY: t = 0 at 12 o'clock) > earthFrame > Earth, atmosphere, beacon */
		const orbit = new T.Group(), rig = new T.Group(), earthFrame = new T.Group();
		rig.rotation.order = "ZXY"; scene.add(orbit); orbit.add(rig); rig.add(earthFrame);
		const earth = new T.Mesh(new T.SphereGeometry(10, phone ? 48 : 96, phone ? 32 : 64), shader(LIT_VS, EARTH_FS, { tMap: { value: earthTex } }));
		const atmo = new T.Mesh(new T.SphereGeometry(10.45, phone ? 32 : 64, phone ? 24 : 48), shader(LIT_VS, ATMO_FS, null, Object.assign({ side: T.BackSide }, ADD)));
		atmo.renderOrder = 1; earthFrame.add(earth, atmo);
		// Reykjavik under ring t = 1 (rig +x), north up; the globe spins about that axis
		const L1 = V(1, 0, 0), q0 = new T.Quaternion(), qs = new T.Quaternion();
		{
			rig.rotation.set(RX0, HP, -.35);
			const up = V(0, 1, 0).applyQuaternion(rig.quaternion.clone().conjugate());
			const g = geo(64.15, -21.94, V()), a3 = V().crossVectors(g, V(0, 1, 0)).normalize(), a2 = V().crossVectors(a3, g);
			const b3 = V().crossVectors(L1, up).normalize(), b2 = V().crossVectors(b3, L1);
			q0.setFromRotationMatrix(new T.Matrix4().makeBasis(L1, b2, b3).multiply(new T.Matrix4().makeBasis(g, a2, a3).transpose()));
		}
		const beacon = new T.Mesh(new T.RingGeometry(.18, .24, 32).rotateY(HP), basic(GATE, { transparent: true, depthWrite: false, side: T.DoubleSide }));
		beacon.position.set(10.06, 0, 0); beacon.renderOrder = 5;
		const bLine = new T.Line(new T.BufferGeometry().setFromPoints([V(10, 0, 0), V(11.5, 0, 0)]), basic(GATE, { transparent: true, opacity: .7 }, true));
		earthFrame.add(beacon, bLine);

		let N = 35, segRGB = [];
		for (let i = 0; i < N; i++) segRGB.push(rgb("#2A3163"));
		const FILL = { value: 0 }, PING = { value: 0 };
		const ribMat = (mode, r, wr, wl, off) => shader(RIB_VS, RIB_FS, { uMode: { value: mode }, uR: { value: r }, uWRing: { value: wr }, uWLine: { value: wl }, uLineOff: { value: off }, uFill: FILL, uPing: PING },
			{ transparent: true, depthWrite: false, side: T.DoubleSide });
		const ring = new T.Mesh(ribbonGeo(T, N), ribMat(0, R, .42, 1.1, 0)), fillR = new T.Mesh(ribbonGeo(T, N), ribMat(1, R - .55, .07, .14, -.85));
		[ring, fillR].forEach((m, i) => { m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 2 + i; scene.add(m); });
		const lineOrbit = new T.Matrix4().makeTranslation(.8, 9.9, 4).multiply(new T.Matrix4().makeRotationX(.05)).multiply(new T.Matrix4().makeScale(.5, .5, .5));
		const lineGround = new T.Matrix4().makeTranslation(0, .08, 0);
		U.uLineM.value.copy(lineOrbit);

		const ND = phone ? 500 : 1600, dp = new Float32Array(ND * 3), dSeed = new Float32Array(ND), DT = { value: 0 };
		for (let i = 0; i < ND; i++) { dp[i * 3] = rnd() * TAU; dp[i * 3 + 1] = R + (rnd() + rnd() - 1) * 1.2; dp[i * 3 + 2] = (rnd() + rnd() - 1) * .5; dSeed[i] = rnd(); }
		const dustGeo = attr(attr(attr(new T.BufferGeometry(), "position", dp, 3), "aSeed", dSeed, 1), "aCol", new Float32Array(ND * 3), 3);
		const dust = new T.Points(dustGeo, shader(DUST_VS, PT_FS, { uDT: DT }, ADD));
		dust.frustumCulled = false; dust.renderOrder = 4; rig.add(dust);

		/* Sentinel-1: x out (antenna -x), y normal, z along track */
		const sat = new T.Group();
		const wingG = new T.PlaneGeometry(.5, 3.2).rotateY(HP).rotateZ(.5);
		const swath = new T.Mesh(new T.ConeGeometry(1.6, 6, 24, 1, true).translate(0, -3, 0).rotateZ(-HP + .52), basic(ICE, Object.assign({ opacity: .1, side: T.DoubleSide }, ADD)));
		swath.renderOrder = 6;
		sat.add(new T.Mesh(new T.BoxGeometry(.36, .36, .6), basic(0xC9D6F0)),
			new T.Mesh(new T.PlaneGeometry(2.6, .24).rotateY(HP).translate(-.24, 0, 0), basic(ICE, { side: T.DoubleSide })),
			new T.Mesh(wingG, basic(0x1A2046, { side: T.DoubleSide })), new T.LineSegments(new T.EdgesGeometry(wingG), basic(ICE, null, true)), swath);
		const TN = 96, trailA = new Float32Array(TN);
		for (let i = 0; i < TN; i++) trailA[i] = 1 - i / (TN - 1);
		const trailGeo = attr(attr(new T.BufferGeometry(), "position", new Float32Array(TN * 3), 3), "aA", trailA, 1);
		const trail = new T.Line(trailGeo, shader(TRAIL_VS, TRAIL_FS, null, ADD));
		trail.frustumCulled = false; trail.renderOrder = 4; rig.add(trail);
		const glowMat = new T.SpriteMaterial({ map: glowTex, color: AMB, blending: T.AdditiveBlending, depthWrite: false, transparent: true });
		basics.push([glowMat, new T.Color(AMB)]);
		const glow = new T.Sprite(glowMat);
		glow.renderOrder = 7; scene.add(glow);
		const VEIL = { value: 0 }, veil = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { uVeil: VEIL }, vertexShader: VEIL_VS, fragmentShader: VEIL_FS, transparent: true, depthTest: false, depthWrite: false }));
		veil.frustumCulled = false; veil.renderOrder = 99; veil.visible = false; scene.add(veil);

		/* State + idle bake queue (<= 40 ms slices, after fonts.ready) */
		let W = 0, H = 0, tablet = false, dead = false, lost = false, losses = 0, ready = false, coreReady = false, groundReady = false;
		let pT = 0, pS = 0, bucket = -1, spin = 0, yaw = 0, groundMode = false, holdT = 0, phoneD = 90, dI = 36, curDim = -1;
		let done = 0, fill = 0, prevDone = null, todaySeg = 0, pingT = -9, growT = -9, colKey = "";
		let raf = 0, tmo = 0, lastNow = 0, lastDraw = 0, waitIns = 0, lastActive = 0, lastInput = 0, lastVis = 0, satRefresh = 0;
		let ema = 16.7, overT = 0, warmT = 0, dirty = true, offscreen = false, cssHidden = false;
		const ptT = { x: 0, y: 0 }, ptS = { x: 0, y: 0 }, K = [0, 0, 0, 0, 0].map(() => V());
		const tSec = () => reduced ? .6 : (now() - t0) / 1000;
		const jobs = []; let idle = 0, fontsOk = false;
		const pump = () => { if (!idle && !dead && fontsOk && jobs.length) idle = ric(slice); };
		function slice(dl) {
			idle = 0; if (dead) return;
			const s = now(), b = Math.min(40, Math.max(8, dl && dl.timeRemaining ? dl.timeRemaining() : 12));
			while (jobs.length && now() - s < b) if (jobs[0].step()) { const j = jobs.shift(); if (j.done) j.done(); }
			pump();
		}
		const queue = (job, fin) => { job.done = fin; jobs.push(job); pump(); return job; };
		const drain = job => { const i = jobs.indexOf(job); if (i < 0) return; jobs.splice(i, 1); while (!job.step()); if (job.done) job.done(); };
		const fontsGo = () => { fontsOk = true; pump(); };
		Promise.race([(document.fonts && document.fonts.ready) || Promise.resolve(), new Promise(r => setTimeout(r, 1500))]).then(fontsGo, fontsGo);
		let coreLeft = 3;
		const coreDone = () => { if (--coreLeft === 0) { coreReady = true; kick(); } };
		queue(once(() => bakeSky(skyTex.image)), () => { skyTex.needsUpdate = true; coreDone(); });
		queue(once(() => bakeGlow(glowTex.image)), () => { glowTex.needsUpdate = true; coreDone(); });
		queue(earthJob(earthTex, EW, EH, V()), coreDone);

		/* GROUND: lazy (p > .3), never on phone */
		let ground = null, terrainTex = null, tuftTex = null, crops = null, cropData = null, shaft = null, decal = null, tJob = null, uJob = null, groundLeft = 0;
		const PULSE = { value: 1 }, PLANT = { value: 0 };
		const groundDone = () => { if (--groundLeft <= 0) { groundLeft = 0; groundReady = true; kick(); } };
		function rebakeTerrain() {
			if (!ground) return;
			const i = jobs.indexOf(tJob); if (i >= 0) { jobs.splice(i, 1); groundLeft--; }
			groundLeft++; tJob = queue(terrainJob(terrainTex, segRGB, N), groundDone);
		}
		function ensureGround() {
			if (ground || phone || dead) return;
			ground = new T.Group(); ground.visible = false; scene.add(ground);
			terrainTex = new T.CanvasTexture(canvas2d(1024, 1024)); tuftTex = new T.CanvasTexture(canvas2d(64, 128)); texs.push(terrainTex, tuftTex);
			tuftTex.generateMipmaps = false; tuftTex.minFilter = T.LinearFilter; // no mips: alpha test
			terrainTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
			const terr = new T.Mesh(new T.PlaneGeometry(160, 160).rotateX(-HP), shader(FLAT_VS, TERRAIN_FS, { tMap: { value: terrainTex } }));
			terr.position.z = -N * PITCH / 2 - 5; terr.renderOrder = -5;
			// rank = segment-major + jitter; even ranks first so half a count spans the track
			const n = 2400, r = mulberry32(77), g = new T.InstancedBufferGeometry();
			const i0 = new Float32Array(n * 4), i1 = new Float32Array(n * 4), ranks = new Float32Array(n), at = new Int32Array(n);
			for (let k = 0; k < n; k++) {
				const seg = Math.floor(k * N / n), ix = k & 1 ? (n >> 1) + (k >> 1) : k >> 1;
				i0.set([(r() < .5 ? -1 : 1) * (1.2 + r() * 12.8), -(seg + r()) * PITCH, r() * TAU, .9 + r() * .8], ix * 4);
				ranks[k] = Math.min(.9999, (k + r() * .9) / n); i1.set([seg, ranks[k], -100, 0], ix * 4); at[k] = ix;
			}
			g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
			g.setAttribute("position", new T.Float32BufferAttribute([-.25, 0, 0, .25, 0, 0, .25, .9, .45, -.25, .9, .45, 0, 0, -.25, 0, 0, .25, -.45, .9, .25, -.45, .9, -.25], 3));
			g.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
			attr(attr(attr(g, "aI0", i0, 4, 1), "aI1", i1, 4, 1), "aCol", new Float32Array(n * 3), 3, 1);
			g.instanceCount = level >= 1 ? n >> 1 : n;
			crops = new T.Mesh(g, shader(CROP_VS, CROP_FS, { tMap: { value: tuftTex }, uPlanted: PLANT, uWind: { value: reduced ? 0 : 1 } }));
			crops.frustumCulled = false; cropData = { n, ranks, at, i1 };
			shaft = new T.Mesh(new T.CylinderGeometry(.2, .5, 14, 16, 1, true), shader(FLAT_VS, SHAFT_FS, { uPulse: PULSE }, Object.assign({ side: T.DoubleSide }, ADD)));
			decal = new T.Mesh(new T.RingGeometry(1, 1.25, 48).rotateX(-HP), basic(AMB, Object.assign({ opacity: .8, side: T.DoubleSide }, ADD)));
			shaft.renderOrder = decal.renderOrder = 6;
			ground.add(terr, crops, shaft, decal);
			groundLeft++; uJob = queue(once(() => bakeTuft(tuftTex.image)), () => { tuftTex.needsUpdate = true; groundDone(); });
			rebakeTerrain(); writeStates(); placeToday(); setDim(curDim, true);
		}
		function dropGround() {
			if (!ground) return;
			[tJob, uJob].forEach(j => { const i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1); });
			if (sat.parent === ground) rig.add(sat);
			ground.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
			[terrainTex, tuftTex].forEach(t => { t.dispose(); texs.splice(texs.indexOf(t), 1); });
			scene.remove(ground); ground = crops = cropData = shaft = decal = null;
			groundReady = false; groundLeft = 0; groundMode = false; orbit.visible = true; U.uLineM.value.copy(lineOrbit); U.uFogD.value = 0;
		}

		function writeStates() {
			[ring, fillR].forEach(m => {
				const a = m.geometry.attributes, st = a.aState.array, co = a.aColor.array;
				for (let s = 0, v = 0; s < N; s++) {
					const c = segRGB[s], z = s < todaySeg ? 1 : s === todaySeg ? 2 : 0;
					for (let k = 0; k < 34; k++, v++) { st[v] = z; co.set(c, v * 3); }
				}
				a.aState.needsUpdate = a.aColor.needsUpdate = true;
			});
			const dc = dustGeo.attributes.aCol;
			for (let i = 0; i < ND; i++) dc.array.set(segRGB[Math.floor(dp[i * 3] / TAU * N) % N], i * 3);
			dc.needsUpdate = true;
			if (crops) {
				const ca = crops.geometry.attributes.aCol, i1 = cropData.i1;
				for (let x = 0; x < cropData.n; x++) {
					const c = segRGB[i1[x * 4]] || segRGB[0], gy = (c[0] + c[1] + c[2]) / 3;
					ca.array.set([gy + (c[0] - gy) * .7, gy + (c[1] - gy) * .7, gy + (c[2] - gy) * .7], x * 3);
				}
				ca.needsUpdate = true;
			}
		}
		function born(a, b, t) {
			if (!cropData) return;
			for (let k = 0; k < cropData.n; k++) if (cropData.ranks[k] >= a && cropData.ranks[k] < b) cropData.i1[cropData.at[k] * 4 + 2] = t;
			crops.geometry.attributes.aI1.needsUpdate = true;
		}
		const dayFrac = () => { const d = new Date(); return (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
		function placeSat() {
			const ts = (todaySeg + .3 + .4 * dayFrac()) / N;
			if (groundMode && ground) {
				ground.add(sat); sat.position.set(0, 12, -(todaySeg + .5) * PITCH); sat.scale.setScalar(.7); swath.material.opacity = .05;
				M4.makeBasis(A.set(0, 1, 0), B.set(1, 0, 0), C.set(0, 0, -1));
			} else {
				rig.add(sat); const a = ts * TAU, c = Math.cos(a), s = Math.sin(a), tp = trailGeo.attributes.position;
				sat.position.set(c * R, .35, s * R); sat.scale.setScalar(1.2); swath.material.opacity = .1;
				M4.makeBasis(A.set(c, 0, s), B.set(0, 1, 0), C.set(-s, 0, c));
				for (let i = 0; i < TN; i++) { const b = (ts - i * .0009) * TAU; tp.setXYZ(i, Math.cos(b) * R, .35, Math.sin(b) * R); }
				tp.needsUpdate = true;
			}
			sat.quaternion.setFromRotationMatrix(M4);
		}
		function placeToday() { const zc = -(todaySeg + .5) * PITCH; if (shaft) { shaft.position.set(0, 7, zc); decal.position.set(0, .1, zc); } placeSat(); }
		function setDim(d, force) {
			if (!force && Math.abs(d - curDim) < .002) return;
			curDim = d; U.uDim.value = d; basics.forEach(e => e[0].color.copy(e[1]).multiplyScalar(d));
		}
		function setMode(g) {
			if (g === groundMode) return;
			groundMode = g; orbit.visible = !g; if (ground) ground.visible = g;
			U.uLineM.value.copy(g ? lineGround : lineOrbit); U.uFogD.value = g ? .022 : 0;
			placeSat(); warmT = now();
		}
		// world point of ring t under the current morph
		function trackPoint(t, out) {
			const a = t * TAU; A.set(Math.cos(a) * R, 0, Math.sin(a) * R).applyMatrix4(U.uRingM.value);
			B.set(0, 0, -t * N * PITCH).applyMatrix4(U.uLineM.value);
			return out.lerpVectors(A, B, sstep(0, 1, U.uUnroll.value));
		}

		/* Keyframes (7.5): p is damped once; all else derives from it */
		const KP = { pos: V(), look: V(), fov: 34, ox: .5, oy: .5, rx: 1.05, rz: -.35, dim: 1, un: 0, veil: 0, ground: false, par: 0 };
		const trackP = (u, out) => out.set(0, .08, -u * N * PITCH);
		const trackPose = (u, pos, look) => { trackP(u, pos).add(K[4].set(-3, 7, 9)); trackP(u + .05, look); };
		function key(p) {
			const o = KP; o.un = o.veil = o.par = 0; o.ground = false; o.fov = 34; o.rz = -.35;
			if (phone) { o.pos.set(0, 0, phoneD); o.look.set(0, 0, 0); o.ox = .5; o.oy = .4; o.rx = RXP; o.rz = 0; o.dim = 1; return o; }
			if (p < .42) {
				o.rx = RX1; o.dim = .6; o.ox = .5; o.oy = .6;
				if (p < .22) {
					const s = ease(p / .22);
					o.pos.set(0, lerp(3 * dI / 36, 12.2, s), lerp(dI, 17, s)); o.look.set(0, 10.2 * s, 0);
					o.rx = lerp(RX0, RX1, s); o.dim = lerp(1, .6, s); o.ox = lerp(tablet ? .62 : .68, .5, s);
				} else if (p < .36) {
					const s = ease((p - .22) / .14); o.pos.set(0, lerp(12.2, 11.8, s), lerp(17, 15.6, s)); o.look.set(0, 10.2, -s);
				} else {
					const s = (p - .36) / .06, e = ease(s);
					o.pos.set(0, lerp(11.8, 10.6, e), lerp(15.6, 12.5, e)); o.look.set(0, lerp(10.2, 10.9, e), lerp(-1, -7, e));
					o.fov = lerp(34, 40, e); o.oy = lerp(.6, .5, e); o.un = s; o.veil = clamp((p - .39) / .03, 0, 1);
				}
			} else {
				o.ground = true; o.fov = 40; o.ox = o.oy = .5; o.dim = .8; o.un = 1; o.rx = RX1;
				const tu = (todaySeg + .5) / N;
				if (p < .68) { if (p < .45) o.veil = 1 - (p - .42) / .03; trackPose(p < .45 ? 0 : (p - .45) / .23, o.pos, o.look); }
				else if (p < .74) {
					const s = ease((p - .68) / .06); trackPose(1, K[0], K[1]); trackP(tu, K[2]);
					o.pos.lerpVectors(K[0], K[3].copy(K[2]).add(K[4].set(0, 26, 10)), s); o.look.lerpVectors(K[1], K[2], s);
				} else {
					const s = (p - .74) / .26, h = lerp(26, 18, s), dz = lerp(10, 4, s); trackP(tu, o.look);
					o.pos.set(o.look.x + Math.sin(yaw) * dz, o.look.y + h, o.look.z + Math.cos(yaw) * dz); o.dim = lerp(.8, .9, s);
				}
			}
			o.par = p < .3 ? 1 - sstep(.15, .3, p) : sstep(.7, .76, p);
			return o;
		}

		// update() returns true while in motion (keeps RUN)
		function update(dt, snap) {
			const t = tSec(), tn = now();
			pS = snap ? pT : pS + (pT - pS) * (1 - Math.exp(-6 * dt)); if (Math.abs(pT - pS) < 1e-4) pS = pT;
			const kp = snap ? 1 : 1 - Math.exp(-4 * dt); ptS.x += (ptT.x - ptS.x) * kp; ptS.y += (ptT.y - ptS.y) * kp;
			if (!reduced) { spin += .01 * dt; if (pS >= .74) yaw += .02 * dt; if (level < 2) DT.value += dt; }
			const o = key(pS);
			let g = o.ground;
			if (g && !groundReady) { // cut: hold veil <= 400 ms, then finish the bake
				ensureGround(); if (!holdT) holdT = tn;
				if (snap || tn - holdT > 400) { drain(tJob); drain(uJob); }
				if (!groundReady) { g = false; o.veil = 1; o.un = 1; }
			} else holdT = 0;
			setMode(g);
			rig.rotation.set(o.rx, HP, o.rz); rig.updateMatrixWorld(true); U.uRingM.value.copy(rig.matrixWorld);
			earth.quaternion.copy(qs.setFromAxisAngle(L1, spin).multiply(q0));
			U.uUnroll.value = o.un; VEIL.value = o.veil; veil.visible = o.veil > .002; U.uTime.value = t; setDim(o.dim);
			PING.value = reduced ? 0 : clamp((t - pingT) / .6, 0, 1) % 1; FILL.value = PLANT.value = fill;
			const bp = reduced ? .4 : (t % 2.4) / 2.4; beacon.scale.setScalar(1 + 1.2 * bp); beacon.material.opacity = .9 * (1 - bp);
			PULSE.value = reduced ? 1 : .7 + .3 * Math.sin(TAU * t / 2.4);
			if (tn - satRefresh > 20000) { satRefresh = tn; placeSat(); }
			sat.visible = groundMode || o.un < .15; trail.visible = !groundMode && level < 1 && o.un < .02; swath.visible = level < 2;
			trackPoint((todaySeg + .5) / N, glow.position);
			glow.scale.setScalar((groundMode ? 3.4 : 2.6) * (reduced ? 1 : 1 + .12 * Math.sin(t * 2.6)));
			camera.position.copy(o.pos); camera.lookAt(o.look);
			const w = reduced ? 0 : o.par;
			if (w > 0 && (ptS.x || ptS.y)) {
				camera.updateMatrix();
				camera.position.add(A.setFromMatrixColumn(camera.matrix, 0).multiplyScalar(ptS.x * .6 * w)).add(B.setFromMatrixColumn(camera.matrix, 1).multiplyScalar(ptS.y * .35 * w));
				camera.lookAt(o.look);
			}
			camera.fov = o.fov; camera.aspect = W / H; camera.setViewOffset(W, H, (.5 - o.ox) * W, (.5 - o.oy) * H, W, H);
			sky.position.copy(camera.position); stars.position.copy(camera.position);
			return pS !== pT || Math.abs(ptT.x - ptS.x) + Math.abs(ptT.y - ptS.y) > 2e-3 || t - pingT < .7 || t - growT < 1 || holdT > 0;
		}
		function draw() {
			if (lost || dead || !coreReady || !W) return;
			renderer.render(scene, camera);
			if (!ready && !renderer.getContext().isContextLost()) { ready = true; warmT = now(); if (host) { host.classList.remove("webgl-lost"); host.classList.add("gl-ready"); } }
		}

		/* Loop: RUN 60fps (+3 s), AMBIENT 30, IDLE 10 (20 s), PARKED on demand, PAUSED */
		const parked = () => reduced || level >= 3 || (phone ? pT > .25 : pT >= .999);
		const paused = () => document.hidden || offscreen || cssHidden;
		function frame() {
			raf = 0; if (dead || lost || !coreReady) return;
			const tn = now(), gap = lastNow ? tn - lastNow : 16.7, still = parked();
			lastNow = tn;
			if (update(Math.min(.05, gap / 1000), still || !ready)) lastActive = tn;
			draw(); lastDraw = tn; dirty = false;
			if (!still && gap < 250 && tn - lastActive < 3000 && tn - warmT > 1000) { // degrade: frame-time EMA in RUN
				ema += (gap - waitIns - ema) * .1;
				if (ema > 34) { if (!overT) overT = tn; else if (tn - overT > 2000) { overT = 0; ema = 16.7; setLevel(level + 1); } } else overT = 0;
			}
			waitIns = 0;
			if (host && tn - lastVis > 1000) { lastVis = tn; cssHidden = hiddenCSS(); }
			schedule();
		}
		function schedule() {
			if (dead || lost || raf || paused()) return;
			if (tmo) { clearTimeout(tmo); tmo = 0; }
			if (parked()) { if (dirty) raf = requestAnimationFrame(frame); return; }
			const tn = now(), iv = tn - lastActive < 3000 ? (level >= 2 ? 33 : 0) : tn - lastInput > 20000 ? 100 : 33, wait = iv - (tn - lastDraw);
			if (wait > 6) tmo = setTimeout(() => { tmo = 0; waitIns = now() - tn; raf = requestAnimationFrame(frame); }, wait - 4);
			else raf = requestAnimationFrame(frame);
		}
		function sizeR() { renderer.setPixelRatio(px()); if (W) renderer.setSize(W, H, false); U.uPx.value = renderer.getPixelRatio(); }
		const hiddenCSS = () => getComputedStyle(host).visibility === "hidden";
		function stop() { if (raf) cancelAnimationFrame(raf); if (tmo) clearTimeout(tmo); raf = tmo = 0; }
		function kick(input) {
			if (input) { lastInput = lastActive = now(); if (cssHidden && host) cssHidden = hiddenCSS(); }
			dirty = true; schedule();
		}
		function setLevel(l) {
			level = Math.min(3, l);
			sizeR();
			starGeo.setDrawRange(0, NS >> 1); dustGeo.setDrawRange(0, ND >> 1); if (crops) crops.geometry.instanceCount = 1200;
			if (level >= 2) U.uSimple.value = 1;
			if (level >= 3) { const p = pT; bucket = -1; pT = -1; setScroll(p); }
		}
		function resize(force) {
			const w = Math.max(1, Math.round(canvas.clientWidth || innerWidth)), h = Math.max(1, Math.round(canvas.clientHeight || innerHeight));
			if (!force && w === W && Math.abs(h - H) <= 120) return;
			W = w; H = h; phone = innerWidth < 768; const a = w / h;
			tablet = !phone && a > .8 && a < 1.3;
			const tn = Math.tan(17 * Math.PI / 180);
			phoneD = (R + .21) / (.92 * tn * Math.min(a, 1));
			dI = (R + .21) / (tn * Math.min(.46 * a, .82)); // Act I fits cols 8-12
			sizeR();
			if (phone) { rig.rotation.set(RXP, HP, 0); rig.updateMatrixWorld(true); earthFrame.scale.setScalar(.6); earthFrame.position.copy(rig.worldToLocal(A.set(0, -R * 1.45, -14))); }
			else { earthFrame.scale.setScalar(1); earthFrame.position.set(0, 0, 0); }
			kick();
		}

		function setScroll(p) {
			if (dead) return; p = clamp(+p || 0, 0, 1);
			if (reduced || level >= 3) { // stills
				let b = 0; if (!phone) STILLS.forEach(s => { if (Math.abs(s - p) < Math.abs(b - p)) b = s; });
				if (b === bucket) return;
				bucket = pT = b; if (b > .3) ensureGround(); kick(); return;
			}
			if (p === pT && parked()) return;
			pT = p; if (p > .3) ensureGround(); kick(true);
		}
		function setProgress(o) {
			if (dead) return; o = o || {};
			const cols = Array.isArray(o.phaseColors) && o.phaseColors.length ? o.phaseColors.slice(0, 400) : null;
			if (cols && cols.length !== N) { N = U.uN.value = cols.length; [ring, fillR].forEach(m => { m.geometry.dispose(); m.geometry = ribbonGeo(T, N); }); dropGround(); colKey = ""; }
			const ck = cols ? cols.join("|") : colKey;
			if (ck !== colKey) { colKey = ck; segRGB = cols.map(rgb); rebakeTerrain(); }
			const tot = Math.max(0, +o.total || 0), di = Math.floor(+o.dayIndex);
			done = Math.max(0, Math.floor(+o.done || 0)); if (tot) done = Math.min(done, tot);
			const nf = tot ? done / tot : 0;
			todaySeg = isFinite(di) && di >= 0 ? Math.min(N - 1, di + 1) : 0;
			const anim = !reduced && !parked();
			if (prevDone !== null && done > prevDone && anim) { pingT = growT = tSec(); born(fill, nf, pingT); }
			fill = nf; prevDone = done;
			writeStates(); placeToday();
			if (anim) kick(true); else kick();
		}
		function setPointer(x, y) {
			if (dead || reduced) return;
			ptT.x = clamp(+x || 0, -1, 1); ptT.y = clamp(+y || 0, -1, 1);
			if (!parked() && KP.par > 0) kick(true);
		}
		function onLost(e) {
			e.preventDefault(); lost = true; losses++; ready = false; stop();
			if (host) { host.classList.remove("gl-ready"); host.classList.add("webgl-lost"); }
		}
		function onRestored() { // one rebuild attempt
			if (dead || losses > 1) return;
			lost = false; texs.forEach(t => { t.needsUpdate = true; });
			scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
			U.uPx.value = renderer.getPixelRatio(); lastNow = 0; kick();
		}
		const onVis = () => { if (document.hidden) stop(); else { lastNow = 0; kick(); } };
		const onWin = () => resize(false);
		const ro = typeof ResizeObserver === "function" ? new ResizeObserver(onWin) : null;
		const io = typeof IntersectionObserver === "function" ? new IntersectionObserver(es => { offscreen = !es[es.length - 1].isIntersecting; if (offscreen) stop(); else { lastNow = 0; kick(); } }) : null;
		function destroy() {
			if (dead) return;
			dead = true; stop(); if (idle) cic(idle); idle = 0; jobs.length = 0;
			document.removeEventListener("visibilitychange", onVis);
			canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
			if (ro) ro.disconnect(); else removeEventListener("resize", onWin);
			if (io) io.disconnect();
			scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
			texs.forEach(t => t.dispose());
			try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) { /* gone */ }
			if (killed) killed.add(canvas);
			if (host) host.classList.remove("gl-ready");
			if (live === api) live = null;
		}
		const api = { setScroll, setProgress, setPointer, destroy };
		canvas.addEventListener("webglcontextlost", onLost, false);
		canvas.addEventListener("webglcontextrestored", onRestored, false);
		document.addEventListener("visibilitychange", onVis);
		if (ro) ro.observe(canvas); else addEventListener("resize", onWin);
		if (io) io.observe(canvas);
		resize(true); if (level) setLevel(level);
		writeStates(); placeToday();
		live = api;
		return api;
	}

	window.Sprint3D = { mount };
})();
