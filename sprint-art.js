/* SprintArt: inline SVG generators for the sprint page; visual only (no plan text, dates or URLs). Each returns an
 SVG string (viewBox, aria-hidden, focusable=false) coloured from its arguments or currentColor; the only text is a
 caller-supplied, escaped label. Deterministic (mulberry32, seed 2027), memoised; ids get a fresh "sa{n}-" prefix
 per call. IIFE with a re-entry guard: the GitHub gate writes the decrypted page into the same window. */
(function () {
"use strict";
if (window.SprintArt) return;
const { sin,cos,min,max,PI,round,floor,hypot,sqrt,pow,exp,asin,atan2,abs,imul } = Math;

/* Palette (page tokens) */
const BAND = ["#A58BFF","#8C6BFF","#6F74FF","#3D6BFF","#3AA0FF","#1FC8D8","#9FD6FF","#C455F0","#FF7DB8","#FF9A8A","#FFC24B","#B08866"];
const PH = ["#B08866","#A58BFF","#3D6BFF","#1FC8D8","#C455F0","#FF7DB8","#D3CEFF"];
const ICE = "#9FD6FF",NOW = "#FFC24B",GATE = "#F4F0FF",WHITE = "#EDF0FB",DIM = "#2A3163",VOID = "#05060F";

/* Helpers */
const ID = "\u0001"; // id-prefix placeholder: never valid in markup,stripped from labels
const mulberry32 = a => () => { a |= 0; a = a+0x6D2B79F5 | 0; let t = imul(a ^ a >>> 15,1 | a); t = t+imul(t ^ t >>> 7,61 | t) ^ t; return ((t ^ t >>> 14) >>> 0)/4294967296; };
const fnv1a = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = imul(h,16777619); } return h >>> 0; };
const ihash = (a,b,s) => { let k = imul(a ^ s,374761393) ^ imul(b,668265263); k = imul(k ^ k >>> 13,1274126177); return (k ^ k >>> 16) >>> 0; };
const n = v => round(v*10)/10,o = v => round(v*100)/100;
// Tagged template: numbers are rounded to 2 decimals, strings pass through.
const S = (s,...v) => s.reduce((a,t,i) => a+(typeof v[i-1] == "number" ? o(v[i-1]) : v[i-1])+t);
const clamp = (v,a,b) => min(b,max(a,v));
const num = (v,d) => v == null || v === "" || !isFinite(+v) ? d : +v,nm = (v,d,a,b) => clamp(num(v,d),a,b);
const col = (c,d) => typeof c == "string" && /^(#[0-9a-f]{3,8}|currentColor|(rgb|hsl)a?\([\d\s.,%\/+-]+\)|var\(--[\w-]+\)|[a-z]{3,20})$/i.test(c.trim()) ? c.trim() : d;
const esc = s => String(s).replace(/[\u0000-\u001f\u007f]/g,"").replace(/[&<>"']/g,c => "&#"+c.charCodeAt(0)+";");
const xy = (x,y) => n(x)+" "+n(y);
const P = pts => "M"+pts.map(p => xy(p[0],p[1])).join("L");
const st = (c,w,op = 1) => S` stroke="${c}" stroke-width="${w}"`+(op < 1 ? S` stroke-opacity="${op}"` : "");
const dia = (x,y,d) => `M${xy(x,y-d)}L${xy(x+d*.72,y)}L${xy(x,y+d)}L${xy(x-d*.72,y)}Z`;
const rot = (x,y,a) => [x*cos(a)-y*sin(a),x*sin(a)+y*cos(a)];
const stop = (f,c,op) => `<stop offset="${f}" stop-color="${c}"${op ? ` stop-opacity="${op}"` : ""}/>`;
const svg = (vw,vh,body,attrs = "",pw = vw,ph = vh) => S`<svg viewBox="0 0 ${vw} ${vh}" width="${pw}" height="${ph}" aria-hidden="true" focusable="false"${attrs}>${body}</svg>`;
const BUTT = ' stroke-linecap="butt"';
const LINE = ' fill="none" stroke-linecap="round" stroke-linejoin="round"';
const GLYPH = ' fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';

let uid = 0;
const cache = new Map();
const memo = (k,make) => {
  let s = cache.get(k);
  if (s === undefined) { if (cache.size > 500) cache.clear(); cache.set(k,s = make()); }
  return s.includes(ID) ? s.split(ID).join("sa"+(++uid)+"-") : s;
};
const key = (name,a) => name+JSON.stringify(a);
const hexRGB = c => [1,3,5].map(i => parseInt(c.slice(i,i+2),16));
// Band-ramp colour at t in 0..1, blended between neighbouring tokens.
const band = t => {
  const x = clamp(t,0,1)*11,i = min(10,floor(x)),f = x-i,a = hexRGB(BAND[i]),b = hexRGB(BAND[i+1]);
  return "#"+a.map((v,k) => round(v+(b[k]-v)*f).toString(16).padStart(2,"0")).join("");
};
const gs = (x,m,s) => exp(-(x-m)*(x-m)/(2*s*s));
// Vegetation reflectance at l nm: green bump, red trough, red edge, NIR plateau, water dips.
function veg(l,nir = .46,gr = .07,wd = 1,sh = 0) {
  const L = l-sh,edge = 1/(1+exp((718-L)/13)),sw = L > 1300 ? pow(min(1,(L-1300)/1200),.8) : 0;
  const vis = max(.015,.04+gr*gs(L,550,32)-.022*gs(L,672,22));
  return vis*(1-edge)+edge*nir*(1-.05*gs(L,970,35)-.09*gs(L,1200,45))*(1-.65*sw) *
    (1-wd*(.42*gs(L,1450,65)+.62*gs(L,1940,80)+.15*gs(L,2500,150)));
}
const LAMBDA = [400,440,480,515,540,555,570,600,635,660,675,690,703,712,720,730,745,765,800,860,930,970,1030,1110,1200,1270,1340,1400,1450,1510,1580,1660,1740,1810,1880,1940,2000,2080,2180,2280,2380,2500];

/* Glyphs (24 grid, 1.5px stroke, currentColor) */
const K = y => `M12 ${y}c-1.9-.2-3.1-1.5-3.1-3.3 1.9.2 3.1 1.5 3.1 3.3zm0 0c1.9-.2 3.1-1.5 3.1-3.3-1.9.2-3.1 1.5-3.1 3.3z`;
const WAVE = y => `M3 ${y}c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0`;
const ci = (x,y,r,f) => `<circle cx="${x}" cy="${y}" r="${r}"${f ? ' fill="currentColor" stroke="none"' : ""}/>`;
const CROPS = {
  tilled: `<path d="${WAVE(7)}${WAVE(12)}${WAVE(17)}M3 21h18"/>`,
  wheat: `<path d="M12 21.5V5.5${K(8.5)}${K(12.5)}${K(16.5)}M12 5.5c-.9-.9-.9-2.3 0-3.2.9.9.9 2.3 0 3.2z"/>`,
  canola: `<path d="M12 21.5V10M12 16.5l-4-3.5M12 13.5l4-3.5"/>${ci(7.4,12.4,1.3)}${ci(16.6,9.4,1.3)}${ci(12,4.2,1.6)}${ci(9.9,6.3,1.6)}${ci(14.1,6.3,1.6)}${ci(12,8.4,1.6)}`,
  maize: `<path d="M11 22V3M11 15c-3.5-.5-5.8-2.6-7-6M11 10.5c3-.6 5.6-2.4 7-5.8M14.2 19.5c-1.7-1.3-1.7-7.2 0-8.5 1.7 1.3 1.7 7.2 0 8.5zM14.2 11c.4-1.2 1.4-1.9 2.8-2"/>`,
  paddy: `<path d="M3.5 20.5h17M6.5 23h11M12 20.5V8M12 20.5c-.5-4-2.5-7-5.5-9M12 20.5c.5-4 2.5-7 5.5-9M12 8c1.4-.6 2.7-.3 3.6.9M6.5 11.5c-1.1-.6-1.6-1.8-1.3-3M17.5 11.5c1.1-.6 1.6-1.8 1.3-3"/>`,
  alfalfa: `<path d="M12 22v-9.5M12 12.5l-3.2-1.4M12 12.5l3.2-1.4"/>${ci(12,6.6,3)}${ci(7.6,10.6,3)}${ci(16.4,10.6,3)}`,
  sorghum: `<path d="M12 22V10M12 18c-3-.3-5.5-2-6.5-4.5M12 15c3-.3 5.5-2 6.5-4.5M12 10c-2.3 0-3.4-2.2-3.4-4.2S9.9 2 12 2s3.4 1.8 3.4 3.8S14.3 10 12 10zM10.6 5h.01M13.4 5h.01M12 3.6h.01M12 6.6h.01M10.9 8h.01M13.1 8h.01"/>`
};
const ICONS = {
  today: `${ci(12,12,8)}${ci(12,12,2.5,1)}<path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>`,
  timeline: `<path d="M3 12h12M18 9l3 3-3 3-3-3z"/>${ci(6,12,2,1)}${ci(11.5,12,2)}`,
  plan: `<path d="M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11"/><rect x="3.5" y="16.5" width="3.5" height="3.5" rx=".8"/>`,
  library: `<path d="M4 4h3v16H4zM9 4h3v16H9zM14.2 5.2l2.9-.8 4 15.4-2.9.8z"/>`,
  more: ci(5,12,1.6,1)+ci(12,12,1.6,1)+ci(19,12,1.6,1),
  field: `<path d="M12 4l9 5-9 5-9-5zM7.5 6.5l9 5M16.5 6.5l-9 5M3 13l9 5 9-5M3 17l9 5 9-5"/>`,
  progress: `<path d="M3 20h18M4 16l5-5 4 3 7-7M15 7h5v5"/>`,
  calendar: `<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>`,
  lock: `<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3M12 14.5v2"/>`,
  focus: `${ci(12,13.5,7.5)}<path d="M12 13.5v-4M10 2.5h4M12 2.5V6M18.5 6.5L20 5"/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
  diamond: `<path d="M12 3l8 9-8 9-8-9z"/>`,
  book: `<path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14"/>`,
  search: `${ci(10.5,10.5,6.5)}<path d="M15.5 15.5L21 21"/>`,
  left: `<path d="M19 12H5M11 6l-6 6 6 6"/>`,
  right: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
  close: `<path d="M6 6l12 12M18 6L6 18"/>`,
  undo: `<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`,
  north: `<path d="M12 2.5l6 18-6-4-6 4z"/><path d="M12 2.5v14l-6 4z" fill="currentColor" stroke="none"/>`,
  sun: `${ci(12,12,4)}<path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>`
};
const WING = ' fill="currentColor" fill-opacity=".18"';
const SATB = {
  // Sentinel-1: bus, two solar wings, long SAR panel below.
  s1: `<rect x="9.5" y="8.5" width="5" height="6" rx="1"/><path d="M9.5 11.5h-2M14.5 11.5h2M12 14.5v2M3.5 9.5v4M5.5 9.5v4M18.5 9.5v4M20.5 9.5v4"/><rect x="1.5" y="9.5" width="6" height="4"${WING}/><rect x="16.5" y="9.5" width="6" height="4"${WING}/><rect x="4" y="16.5" width="16" height="2.5" rx=".5"${WING}/>`,
  // EnMAP: bus and a single long wing.
  enmap: `<rect x="3" y="8" width="6" height="8" rx="1"/><path d="M9 12h2M5 16v1.5h2V16M13.9 10v4M16.8 10v4M19.6 10v4"/><rect x="11" y="10" width="11.5" height="4"${WING}/>`
};
const glyph = (set,kind,name,size) => {
  size = nm(size,24,4,512); name = String(name);
  return memo(key(kind,[name,size]),() => svg(24,24,set[name] || "",GLYPH,size,size));
};
const crop = (name,{ size = 24 } = {}) => glyph(CROPS,"crop",name,size);
const icon = (name,{ size = 24 } = {}) => glyph(ICONS,"icon",name,size);
const sat = (kind = "s1",{ size = 24 } = {}) => glyph(SATB,"sat",kind === "enmap" ? "enmap" : "s1",size);

/* Mission patch */
function patch({ label = "",size = 24 } = {}) {
  size = nm(size,24,8,1024);
  const lab = esc(label == null ? "" : label).trim();
  return memo(key("patch",[lab,size]),() => {
    const u = 64/size,ri = lab ? 20.5 : 27,re = ri*.36,[sx,sy] = rot(ri*.78*cos(-.55),ri*.3*sin(-.55),-.42);
    let b = S`<defs><radialGradient id="${ID}p" cx=".4" cy=".35" r=".75">${stop(0,"#1A2046")}${stop(1,VOID)}</radialGradient>${lab ? `<path id="${ID}t" d="M7 32a25 25 0 1 1 50 0a25 25 0 1 1-50 0"/>` : ""}</defs><circle cx="32" cy="32" r="30.5" fill="url(#${ID}p)" stroke="currentColor" stroke-width="${1.25*u}"/>`;
    if (lab) b += `<text font-family="Martian Mono,ui-monospace,monospace" font-size="6.2" font-weight="500" letter-spacing=".8" fill="currentColor"><textPath href="#${ID}t" startOffset="25%" text-anchor="middle">${lab}</textPath></text>`;
    for (let i = 0; i < 12; i++) { const a = (i*30-90)*PI/180,c = cos(a),s = sin(a); b += S`<path d="M${xy(32+(ri-2)*c,32+(ri-2)*s)}L${xy(32+(ri-6)*c,32+(ri-6)*s)}" stroke="${BAND[i]}" stroke-width="${1.5*u}" stroke-linecap="round"/>`; }
    b += S`<circle cx="32" cy="32" r="${re}" fill="#14205A"/><path d="M${xy(32-re,32)}A${re} ${re} 0 0 0 32 ${32+re}" fill="none" stroke="${NOW}" stroke-width="${u}" stroke-linecap="round"/>`;
    b += S`<ellipse cx="32" cy="32" rx="${ri*.78}" ry="${ri*.3}" transform="rotate(-24 32 32)" fill="none" stroke="currentColor" stroke-opacity=".85" stroke-width="${.9*u}"/><circle cx="${32+sx}" cy="${32+sy}" r="${max(2.4,1.3*u)}" fill="${NOW}"/>`;
    return svg(64,64,b,"",size,size);
  });
}

/* Phase illustrations (clay/ice/white lines on transparent) */
// 0 · Prep, "Tilled": 14 contour furrows + a ground-station dish with a dotted uplink.
function p0(w,h,c,a,r) {
  let b = "";
  for (let k = 0; k < 14; k++) {
    const y0 = h*(.08+.84*k/13),A = h*.022,f1 = 1.5+r()*1.5,f2 = 4+r()*4,q1 = r()*6.28,q2 = r()*6.28,bow = h*.05*(r()-.4),pts = [];
    for (let j = 0; j <= 30; j++) { const u = j/30; pts.push([u*w,y0+A*sin(u*f1*PI+q1)+A*.45*sin(u*f2*PI+q2)+bow*sin(u*PI)]); }
    b += `<path d="${P(pts)}"${st(c,1.2,.3+.4*r())}/>`;
  }
  const z = min(w*.3,h*.42),x = w-z*.85,y = h-z*.7,mx = x+z*.14,fx = x-z*.195,fy = y-z*.28;
  b += S`<g${st(a,1.3)}><g transform="translate(${x} ${y}) rotate(-35)"><path d="M${-z*.5} 0Q0 ${z*.55} ${z*.5} 0Z" fill="${a}" fill-opacity=".12"/><path d="M0 ${z*.24}V${-z*.32}"/><circle cy="${-z*.34}" r="${max(1.2,z*.04)}" fill="${a}"/></g><path d="M${xy(mx,y+z*.2)}V${y+z*.55}M${xy(mx-z*.22,y+z*.55)}H${mx+z*.22}"/></g>`;
  return b+S`<path d="M${xy(fx,fy)}Q${xy(fx-z*.3,h*.08)} ${xy(w*.42,h*.06)}"${st(a,1.6,.75)} stroke-dasharray="0 ${max(3,z*.09)}"/>`;
}
// 1 · Literature, "Forty spectra": ridgeline of 40 seeded vegetation curves + a stack of three pages.
function p1(w,h,c,a,r) {
  const x0 = w*.2,x1 = w*.97,top = h*.08,bot = h*.95,amp = (bot-top)*.3,dy = (bot-top-amp)/39;
  let b = "";
  for (let k = 0; k < 40; k++) {
    const nir = .3+.28*r(),gr = .04+.05*r(),wd = .8+.35*r(),sh = (r()-.5)*16,yb = top+amp+k*dy;
    b += `<path d="${P(LAMBDA.map(l => [x0+(l-400)/2100*(x1-x0),yb-veg(l,nir,gr,wd,sh)/.6*amp]))}"${k < 20 ? st(c,.9,.95-k*.02) : st(DIM,.9)}/>`;
  }
  const pw = min(w*.09,h*.22),ph = pw*1.3,px = w*.035,py = h*.1;
  for (let i = 0; i < 3; i++) b += S`<rect x="${px+i*pw*.18}" y="${py+(2-i)*pw*.14}" width="${pw}" height="${ph}" rx="1"${st(WHITE,1,.35+i*.2)}/>`;
  return b;
}
// 2 · Data pipeline, "Co-registration": 30 m + 10 m SAR grids, speckle, ticked edges, Sentinel-1.
function p2(w,h,c,a,r) {
  const cA = max(8,min(w,h)/5.2),cB = cA/3,ts = max(.6,cA/34),sp = ["","",""];
  let g1 = "",g2 = "",fe = "",tk = "";
  for (let x = cA*.5; x < w; x += cA) g1 += `M${n(x)} 0V${n(h)}`;
  for (let y = cA*.4; y < h; y += cA) g1 += `M0 ${n(y)}H${n(w)}`;
  for (let x = -w*.2; x < w*1.2; x += cB) g2 += `M${xy(x,-h*.2)}V${n(h*1.2)}`;
  for (let y = -h*.2; y < h*1.2; y += cB) g2 += `M${xy(-w*.2,y)}H${n(w*1.2)}`;
  let b = S`<path d="${g2}"${st(a,.6,.22)} transform="translate(4 4) rotate(6 ${w/2} ${h/2})"/><path d="${g1}"${st(c,.9,.6)}/>`;
  for (let i = 0,cnt = round(w*h/420); i < cnt; i++) { const v = r() ** 3; sp[v < .3 ? 0 : v < .7 ? 1 : 2] += `M${xy(r()*w,r()*h)}h0`; }
  sp.forEach((d,k) => { if (d) b += `<path d="${d}"${st(a,[.9,1.6,2.6][k],[.35,.5,.7][k])}/>`; });
  for (let i = 0; i < 5; i++) {
    const gx = cA*.5+floor(r()*max(1,w/cA-1))*cA,gy = cA*.4+floor(r()*max(1,h/cA-1))*cA,hz = r() < .5,mx = gx+(hz ? cA/2 : 0),my = gy+(hz ? 0 : cA/2);
    fe += `M${xy(gx,gy)}L${hz ? xy(gx+cA,gy) : xy(gx,gy+cA)}`;
    tk += `M${hz ? xy(mx-2.4*ts,my-3.6*ts) : xy(mx+2.5*ts,my-.8*ts)}l${xy(1.6*ts,1.6*ts)} ${xy(3.2*ts,-3.6*ts)}`;
  }
  const z = min(w,h)*.3,sx = w-z*.72,sy = z*.62,k = z/24;
  b += `<path d="${fe}"${st(WHITE,1.7,.85)}/><path d="${tk}"${st(WHITE,1.3,.95)}/>`;
  b += `<path d="M${xy(sx-z*.15,sy+z*.35)}L${xy(sx-z*2.1,h)}M${xy(sx+z*.05,sy+z*.35)}L${xy(sx-z*.55,h)}"${st(a,1,.55)} stroke-dasharray="4 4"/>`;
  return b+S`<g transform="translate(${sx-z/2} ${sy-z/2}) scale(${k})" color="${a}" stroke="currentColor" stroke-width="${1.4/k}">${SATB.s1}</g>`;
}
// 3 · Baselines, "Band barcodes": k = 5, 10, 20, 30, 50 of 224 bands (water gaps blank) + a 5-bar chart.
function p3(w,h,c,a,r) {
  const rowH = h*.16,xs = w*.08,dx = w*.62/224,runs = [];
  const wet = i => { const l = 420+i*2030/223; return (l > 1340 && l < 1460) || (l > 1790 && l < 1960); };
  for (let i = 0,s0 = -1; i <= 224; i++) { const ok = i < 224 && !wet(i); if (ok && s0 < 0) s0 = i; if (!ok && s0 >= 0) { runs.push([s0,i]); s0 = -1; } }
  let b = "",base = "";
  [5,10,20,30,50].forEach((k,j) => {
    const yb = h*.1+rowH*(j+.85),seen = new Set();
    runs.forEach(([p,q]) => { base += `M${xy(xs+p*dx,yb)}H${n(xs+q*dx)}`; });
    b += `<path d="M${xy(w*.035,yb)}v${n(-rowH*.78*k/50)}"${st(a,2)}${BUTT}/>`;
    for (let m = 0; m < k; m++) {
      let i = floor((m+r())*224/k);
      while (wet(i)) i = (i+7) % 224;
      if (seen.has(i)) continue;
      seen.add(i);
      b += S`<path d="M${xy(xs+(i+.5)*dx,yb)}v${-rowH*.62}" stroke="${band(i/223)}" stroke-width="${max(1,dx*.9)}"${BUTT}/>`;
    }
  });
  b = `<path d="${base}"${st(DIM,1)}/>`+b;
  const bx = w*.76,bw = w*.04,by = h*.9,bh = h*.72;
  [.58,.69,.77,.81,.83].forEach((v,j) => { v += (r()-.5)*.03; b += S`<rect x="${bx+(j+.2)*bw}" y="${by-v*bh}" width="${bw*.6}" height="${v*bh}" fill="${c}" fill-opacity="${.35+.14*j}"/>`; });
  return b+`<path d="M${xy(bx,by)}H${n(w*.97)}"${st(DIM,1)}/><path d="M${xy(bx-w*.01,by-.8*bh)}H${n(w*.97)}"${st(a,1,.9)} stroke-dasharray="3 3"/>`;
}
// 4 · Your method, "Radar-conditioned gate": SAR wavefronts pass a comb of 60 band bars into a crystal diamond.
function p4(w,h,c,a) {
  const fx = w*.86,fy = h*.5,xa = w*.2,pitch = w*.54/60,crest = [],bw = max(.8,pitch*.5),ds = min(w,h)*.12;
  let arcs = "",on = "",off = "";
  for (let j = 0; j < 8; j++) {
    const R = (fx-w*.03)*(1-j/9.5),s = min(1.2,asin(min(1,h*.46/R))),cx = fx-R*cos(s),hot = j == 3 || j == 6;
    if (hot) crest.push(R);
    arcs += S`<path d="M${xy(cx,fy+R*sin(s))}A${R} ${R} 0 0 1 ${xy(cx,fy-R*sin(s))}"${st(a,hot ? 2 : 1.1,hot ? .95 : .22+j*.06)}/>`;
  }
  for (let j = 0; j < 60; j++) {
    const x = xa+(j+.5)*pitch,hb = h*.62*(.25+.75*min(1,veg(400+j/59*2100)/.48)),seg = `M${xy(x,fy-hb/2)}V${n(fy+hb/2)}`;
    if (crest.some(R => abs(fx-x-R) < pitch*3.2)) on += seg; else off += seg;
  }
  return `<path d="${off}"${st(DIM,bw)}${BUTT}/><path d="${on}"${st(c,bw)}${BUTT}/>${arcs}` +
    S`<circle cx="${fx}" cy="${fy}" r="${ds*1.7}" fill="${GATE}" fill-opacity=".07"/><path d="${dia(fx,fy,ds)}" fill="${GATE}"/>` +
    `<path d="M${xy(fx-ds*.72,fy)}H${n(fx+ds*.72)}M${xy(fx,fy-ds)}L${xy(fx-ds*.22,fy)}L${xy(fx,fy+ds)}L${xy(fx+ds*.22,fy)}Z"${st("#8C6BFF",.8,.55)}/>`;
}
// Writing-phase thumbnails: 0 spectral plot, 1 field grid, 2 bar chart, 3 table.
function fig(k,x,y,w,h,c,a,r) {
  let b = S`<rect x="${x}" y="${y}" width="${w}" height="${h}"${st(a,.8,.6)}/>`;
  if (k == 0) b += `<path d="${P(LAMBDA.map(l => [x+(l-400)/2100*w,y+h-veg(l)/.55*h*.9]))}"${st(a,1,.95)}/>`;
  else if (k == 1) for (let i = 0; i < 9; i++) b += S`<rect x="${x+(i % 3+.1)*w/3}" y="${y+(floor(i/3)+.12)*h/3}" width="${w*.27}" height="${h*.25}" fill="${c}" fill-opacity="${.2+.6*r()}"/>`;
  else if (k == 2) for (let i = 0; i < 5; i++) { const v = .3+.65*r(); b += S`<rect x="${x+w*(.1+i*.17)}" y="${y+h*(1-v*.9)}" width="${w*.11}" height="${h*v*.9}" fill="${c}" fill-opacity=".8"/>`; }
  else b += `<path d="M${xy(x,y+h*.25)}h${n(w)}M${xy(x,y+h*.5)}h${n(w)}M${xy(x,y+h*.75)}h${n(w)}M${xy(x+w*.38,y)}v${n(h)}"${st(a,.6,.6)}/>`;
  return b;
}
// 5 · Writing, "Four pages": four two-column pages, a title block, four figures, a quill nib over the corner.
function p5(w,h,c,a,r) {
  let pw = w*.86/4.24,ph = pw*1.294,b = "";
  if (ph > h*.84) { ph = h*.84; pw = ph/1.294; }
  const gap = pw*.08,ox = (w-4*pw-3*gap)/2-w*.03,oy = (h-ph)/2,m = pw*.09,lh = max(1.8,ph*.032),cw = (pw-2.7*m)/2,end = oy+ph-m;
  for (let p = 0; p < 4; p++) {
    const x = ox+p*(pw+gap);
    let y0 = oy+m,t = "";
    b += S`<rect x="${x}" y="${oy}" width="${pw}" height="${ph}" rx="1" fill="${WHITE}" fill-opacity=".03"${st(WHITE,1,.5)}/>`;
    if (!p) { b += S`<rect x="${x+m}" y="${y0}" width="${pw-2*m}" height="${lh*1.7}" fill="${c}" fill-opacity=".9"/><path d="M${xy(x+pw*.3,y0+lh*2.8)}H${n(x+pw*.7)}"${st(WHITE,lh*.4,.45)}/>`; y0 += lh*4; }
    const fc = (p+(r() < .5 ? 0 : 1)) % 2,fh = cw*.72,fy0 = y0+(end-y0-fh)*(.2+.6*r());
    for (let k = 0; k < 2; k++) for (let y = y0+lh*.5; y < end; y += lh) {
      if (k != fc || y < fy0-lh*.6 || y > fy0+fh+lh*.6) t += `M${xy(x+m+k*(cw+m*.7),y)}h${n(cw*(r() < .14 ? .3+.35*r() : .88+.12*r()))}`;
    }
    b += `<path d="${t}"${st(WHITE,max(.5,lh*.36),.32)}/>`+fig(p,x+m+fc*(cw+m*.7),fy0,cw,fh,c,a,r);
  }
  const L = min(w,h)*.4;
  return b+S`<g transform="translate(${ox+4*pw+3*gap-pw*.18} ${oy+ph*.86}) rotate(-45) scale(${L/100})"${st(WHITE,120/L,.9)}><path d="M0 0L-16 52Q-19 72-11 100H11Q19 72 16 52Z" fill="${WHITE}" fill-opacity=".06"/><path d="M0 4V46"/><circle cy="52" r="4"/></g>`;
}
// 6 · Review and submit, "Convergence": 11 tightening orbits, a gate on the 8th, a paper plane toward Harpa.
function p6(w,h,c,a,r) {
  const px = w*.3,py = h*.56,tr = -16*PI/180,qx = w*.58,qy = h*.33,hx = w*.7,hy = h*.2,hw = w*.28,hh = h*.44,sp = max(4,min(w,h)*.07);
  let b = "",gem = "";
  for (let j = 0; j < 11; j++) {
    const k = 1-j/11,rx = max(1.5,min(w*.27,h*.75)*pow(k,1.15)),ry = rx*.42,cx = px-k*w*.03,cy = py+k*h*.02;
    b += S`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(-16 ${cx} ${cy})"${st(c,1,.22+.07*j)}/>`;
    if (j == 7) { const [ex,ey] = rot(rx*cos(-.9),ry*sin(-.9),tr); gem = `<path d="${dia(cx+ex,cy+ey,max(3,min(w,h)*.045))}" fill="${GATE}" stroke="${VOID}" stroke-width="1"/>`; }
  }
  b += gem+S`<circle cx="${px}" cy="${py}" r="${max(1.5,min(w,h)*.012)}" fill="${GATE}"/>`;
  b += `<path d="M${xy(px,py)}C${xy(w*.4,h*.28)} ${xy(w*.5,h*.38)} ${xy(qx,qy)}S${xy(w*.7,h*.3)} ${xy(hx+hw*.2,hy+hh*.55)}"${st(WHITE,1,.5)} stroke-dasharray="3 4"/>`;
  b += S`<g transform="translate(${qx} ${qy}) rotate(-22) scale(${sp})"${st(WHITE,1.2/sp,.95)}><path d="M-1-.4L1 0-1 .4-.55 0Z" fill="${WHITE}" fill-opacity=".15"/><path d="M-.55 0H1"/></g>`;
  return b+harpaBody(hx,hy,hw,hh,24,r,[a,c,NOW]);
}
const PHASES = [p0,p1,p2,p3,p4,p5,p6];
function phase(i,{ w = 440,h = 260,color,accent = ICE,seed = 2027 } = {}) {
  i = clamp(round(num(i,0)),0,6); w = nm(w,440,16,4000); h = nm(h,260,12,4000);
  const c = col(color,PH[i]),a = col(accent,ICE),s = num(seed,2027);
  return memo(key("phase",[i,w,h,c,a,s]),() => svg(w,h,PHASES[i](w,h,c,a,mulberry32(s+i*101)),LINE+' overflow="hidden"'));
}

/* Spectrum: vegetation reflectance 400-2500 nm, water bands shaded as dropped */
function spectrum({ w = 600,h = 120,color = ICE } = {}) {
  w = nm(w,600,16,6000); h = nm(h,120,8,2000);
  const c = col(color,ICE);
  return memo(key("spectrum",[w,h,c]),() => {
    const X = l => 2+(l-400)/2100*(w-4),pts = [];
    for (let l = 400; l <= 2500; l += 20) pts.push([X(l),h-3-veg(l)/.52*(h-8)]);
    const line = P(pts);
    let b = S`<defs><linearGradient id="${ID}a" x1="0" y1="0" x2="0" y2="1">${stop(0,c,".28")}${stop(1,c,"0")}</linearGradient><pattern id="${ID}d" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="${c}" stroke-width="1.2" stroke-opacity=".4"/></pattern></defs><path d="${line}L${xy(X(2500),h)}L${xy(X(400),h)}Z" fill="url(#${ID}a)"/>`;
    for (const [p,q] of [[1350,1450],[1800,1950]]) { const rc = S`x="${X(p)}" y="0" width="${X(q)-X(p)}" height="${h}"`; b += `<rect ${rc} fill="${c}" fill-opacity=".06"/><rect ${rc} fill="url(#${ID}d)"/>`; }
    return svg(w,h,b+S`<path d="${line}" fill="none" stroke="${c}" stroke-width="${clamp(h/60,1,2.5)}" stroke-linejoin="round"/><path d="M0 ${h-.5}H${w}" stroke="${c}" stroke-opacity=".25" stroke-width="1"/>`);
  });
}

/* Barcode: n segments, 2px gaps, first `filled` in colour, rest #2A3163 */
function barcode(count,filled,color,{ w = 160,h = 6 } = {}) {
  const N = clamp(floor(num(count,0)),0,2000),F = clamp(floor(num(filled,0)),0,N),c = col(color,ICE);
  w = nm(w,160,4,4000); h = nm(h,6,1,400);
  return memo(key("barcode",[N,F,c,w,h]),() => {
    const gap = N > 1 ? min(2,w/N*.4) : 0,sw = N ? (w-gap*(N-1))/N : 0;
    let on = "",off = "";
    for (let i = 0; i < N; i++) { const seg = S`M${i*(sw+gap)} 0h${sw}v${h}h${-sw}Z`; if (i < F) on += seg; else off += seg; }
    return svg(w,h,(on ? `<path d="${on}" fill="${c}"/>` : "")+(off ? `<path d="${off}" fill="${DIM}"/>` : ""),' preserveAspectRatio="none"');
  });
}

/* Spectral signature (library covers): bar heights from the FNV-1a hash of id */
function signature(id,color,{ w = 96,h = 40,bars = 12 } = {}) {
  const c = col(color,ICE),sid = String(id == null ? "" : id);
  w = nm(w,96,8,2000); h = nm(h,40,6,1000); bars = clamp(round(num(bars,12)),1,200);
  return memo(key("sig",[sid,c,w,h,bars]),() => {
    const r = mulberry32(fnv1a(sid)),slot = w/bars,bw = slot*.56;
    let g = S`<path d="M0 ${h*.25}H${w}M0 ${h*.5}H${w}M0 ${h*.75}H${w}" stroke="${DIM}" stroke-width=".6" stroke-opacity=".7"/>`,b = "",v = .3+.5*r();
    for (let i = 0; i < bars; i++) {
      const x = (i+.5)*slot;
      v = clamp(v+(r()-.5)*.5,.1,1);
      g += S`<path d="M${x} 0V${h}" stroke="${band(bars > 1 ? i/(bars-1) : 0)}" stroke-width=".6" stroke-opacity=".16"/>`;
      b += S`<rect x="${x-bw/2}" y="${h-2-v*(h-4)}" width="${bw}" height="${v*(h-4)}" rx="${min(1.5,bw/3)}" fill="${c}" fill-opacity="${.5+.45*v}"/>`;
    }
    return svg(w,h,g+b);
  });
}

/* Harpa lattice */
// Silhouette (u across, v down) filled with a jittered hexagonal quasi-brick facade. Glint cells carry
// class "sa-glint" so the page can shimmer them once.
const SIL = [[0,1],[0,.58],[.18,.42],[.42,.08],[.58,0],[.74,.22],[1,.55],[1,1]];
const inPoly = (x,y,poly) => {
  let c = false;
  for (let i = 0,j = poly.length-1; i < poly.length; j = i++) {
    const [xi,yi] = poly[i],[xj,yj] = poly[j];
    if ((yi > y) != (yj > y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi) c = !c;
  }
  return c;
};
function harpaBody(bx,by,bw,bh,cells,r,glints) {
  const poly = SIL.map(([u,v]) => [bx+u*bw,by+v*bh]),d = P(poly)+"Z",sd = (r()*1e6) | 0;
  const R = sqrt(bw*bh*.72/min(cells,max(6,floor(bw*bh/40)))/2.598),sw = clamp(R/10,.4,1.1);
  const jit = (x,y) => { const k = ihash(round(x*4),round(y*4),sd); return xy(x+((k & 255)/255-.5)*R*.38,y+((k >>> 8 & 255)/255-.5)*R*.38); };
  let grid = "",lit = "";
  for (let i = 0,x = bx; x < bx+bw+R; x = bx+(++i)*R*1.5) {
    for (let y = by+(i % 2 ? R*.866 : 0); y < by+bh+R; y += R*1.732) {
      let cell = "";
      for (let k = 0; k < 6; k++) cell += (k ? "L" : "M")+jit(x+R*cos(k*PI/3),y+R*sin(k*PI/3));
      grid += cell += "Z";
      const q = r();
      if (q < .16 && inPoly(x,y,poly)) lit += S`<path d="${cell}" fill="${glints[floor(r()*glints.length)]}" fill-opacity="${q < .045 ? .55+.3*r() : .1+.22*r()}"${q < .045 ? ' class="sa-glint"' : ""}/>`;
    }
  }
  return S`<defs><linearGradient id="${ID}hg" x1="0" y1="0" x2="0" y2="1">${stop(0,"#1A2046")}${stop(1,"#0D1126")}</linearGradient><clipPath id="${ID}hc"><path d="${d}"/></clipPath></defs>` +
    S`<path d="${d}" fill="url(#${ID}hg)"/><g clip-path="url(#${ID}hc)"><path d="${grid}" fill="none" stroke="#363E74" stroke-width="${sw}"/>${lit}</g><path d="${d}" fill="none" stroke="#646D9A" stroke-width="${sw*1.3}"/>`;
}
function harpa({ w = 1200,h = 220,seed = 2027,cells = 180,glints = [ICE,"#C455F0",NOW] } = {}) {
  w = nm(w,1200,16,6000); h = nm(h,220,10,2000); cells = clamp(round(num(cells,180)),4,1200);
  const gl = (Array.isArray(glints) && glints.length ? glints : [ICE,"#C455F0",NOW]).map(g => col(g,ICE)),s = num(seed,2027);
  return memo(key("harpa",[w,h,s,cells,gl]),() => {
    const r = mulberry32(s),tiny = w < 80,base = tiny ? h : h*.84,bh = h*(tiny ? .94 : .74),bw = min(w*(tiny ? .96 : .86),bh*3.2),bx = w*(tiny ? .5 : .56)-bw/2;
    let b = "";
    if (!tiny) {
      const ridge = [];
      for (let j = 0; j <= 40; j++) { const u = j/40; ridge.push([u*w,h*(.5+.06*sin(u*7+1)+.04*sin(u*17+3)+.03*(r()-.5))]); }
      b += `<path d="${P(ridge)}L${xy(w,base)}L${xy(0,base)}Z" fill="#121733" fill-opacity=".55"${st(DIM,1)}/>`;
    }
    b += harpaBody(bx,base-bh,bw,bh,cells,r,gl);
    if (!tiny) {
      b += `<path d="M${xy(0,base)}H${n(w)}"${st(DIM,1)}/>`;
      for (let j = 0; j < 26; j++) b += `<path d="M${xy(bx+r()*bw,base+3+r()*(h-base-4))}h${n(6+r()*bw*.06)}"${st(gl[j % gl.length],1,.12+.25*r())}/>`;
    }
    return svg(w,h,b,LINE+' preserveAspectRatio="xMidYMax slice"');
  });
}

/* Poster: static orbit clock for the 3D fallback */
// colors: one hex per segment in time order (0 = prep, then sprint days); fill: done fraction per segment;
// today: segment index (negative or null hides it); gates: segment indices; layout: "wide" | "narrow".
function poster({ colors,fill,today = 0,gates = [],w,h,layout = "wide" } = {}) {
  const narrow = layout === "narrow",N = Array.isArray(colors) && colors.length ? min(colors.length,120) : 35;
  const cs = Array.from({ length: N }, (_,i) => col(Array.isArray(colors) ? colors[i] : null,DIM));
  const fs = Array.from({ length: N }, (_,i) => o(clamp(num(Array.isArray(fill) ? fill[i] : 0,0),0,1)));
  const W = nm(w,narrow ? 390 : 1440,100,8000),H = nm(h,narrow ? 844 : 900,100,8000);
  const tv = num(today,-1),td = tv < 0 ? -1 : clamp(round(tv),0,N-1);
  const gt = (Array.isArray(gates) ? gates : []).map(g => round(num(g,-1))).filter(g => g >= 0 && g < N);
  return memo(key("poster",[narrow,W,H,cs,fs,td,gt]),() => {
    const s = narrow ? W : min(H,W*.62),C = narrow ? [W*.5,H*.4] : [W*.68,H*.6];
    // Wide: ring and satellite stay inside the canvas right of the Earth.
    const rx = narrow ? W*.46 : max(40,min(s*.52,W*.32-70)),ry = narrow ? W*.43 : rx*.67,tilt = narrow ? 0 : 14,tr = tilt*PI/180;
    const ER = narrow ? W*.34 : min(s*.3,ry*.9),E = narrow ? [C[0],C[1]+rx+ER*.15] : C,sw = max(4,(narrow ? W*1.6 : s)*.009);
    const ang = i => -PI/2+2*PI*i/N;
    const pt = t => { const [x,y] = rot(rx*cos(t),ry*sin(t),tr); return [C[0]+x,C[1]+y]; };
    const out = (i,d) => { const p = pt(ang(i)),dx = p[0]-C[0],dy = p[1]-C[1],l = hypot(dx,dy) || 1; return [p,[p[0]+dx/l*d,p[1]+dy/l*d]]; };
    let b = `<defs><radialGradient id="${ID}e" cx=".38" cy=".32" r=".8">${stop(0,"#14205A")}${stop(1,"#0A0D1E")}</radialGradient><linearGradient id="${ID}r" x1="0" y1="1" x2="1" y2="0">${stop(0,NOW)}${stop(1,ICE)}</linearGradient><radialGradient id="${ID}g">${stop(0,NOW,".6")}${stop(1,NOW,"0")}</radialGradient></defs>`;
    const ec = S`cx="${E[0]}" cy="${E[1]}" r="${ER}"`,rk = [E[0]-ER*.2,E[1]-ER*.8];
    b += `<circle ${ec} fill="url(#${ID}e)"/><circle ${ec} fill="none" stroke="url(#${ID}r)" stroke-width="12" stroke-opacity=".4"/>`;
    b += S`<circle cx="${rk[0]}" cy="${rk[1]}" r="${sw*1.1}" fill="none"${st(GATE,1,.45)}/><circle cx="${rk[0]}" cy="${rk[1]}" r="${max(2,sw*.4)}" fill="${GATE}"/>`;
    b += S`<ellipse cx="${C[0]}" cy="${C[1]}" rx="${rx}" ry="${ry}" transform="rotate(${tilt} ${C[0]} ${C[1]})" fill="none"${st(DIM,1)}/>`;
    for (let i = 0; i < N; i++) b += S`<path d="M${xy(...pt(ang(i+.06)))}A${rx} ${ry} ${tilt} 0 1 ${xy(...pt(ang(i+.94)))}" fill="none"${st(cs[i],sw,.25+.65*fs[i])}/>`;
    gt.forEach(g => { const q = out(g+.5,sw*2.4)[1]; b += `<path d="${dia(q[0],q[1],sw*1.1)}" fill="${GATE}" stroke="${VOID}" stroke-width="1"/>`; });
    if (td >= 0) {
      const t = ang(td+.5),[p,q] = out(td+.5,sw*6),sz = max(18,s*.05),[tx,ty] = rot(-rx*sin(t),ry*cos(t),tr);
      b += S`<circle cx="${p[0]}" cy="${p[1]}" r="${sw*3.4}" fill="url(#${ID}g)"/><circle cx="${p[0]}" cy="${p[1]}" r="${sw*1.5}" fill="none"${st(NOW,1.5)}/><circle cx="${p[0]}" cy="${p[1]}" r="${sw*.7}" fill="${NOW}"/>`;
      b += S`<g transform="translate(${q[0]} ${q[1]}) rotate(${atan2(ty,tx)*180/PI}) scale(${sz/24}) translate(-12 -12)" color="${WHITE}" fill="none" stroke="currentColor" stroke-width="${1.4*24/sz}" stroke-linejoin="round">${SATB.s1}</g>`;
    }
    return svg(W,H,b,' preserveAspectRatio="xMidYMid slice"');
  });
}

window.SprintArt = { crop,icon,sat,patch,phase,spectrum,barcode,signature,harpa,poster };
})();
