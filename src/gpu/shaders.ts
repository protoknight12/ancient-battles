/** WGSL for the terrain and sprite passes. */

const common = /* wgsl */ `
struct Cam {
  center: vec2f,
  viewport: vec2f,
  mapSize: vec2f,
  hmSize: vec2f,
  zoom: f32,
  time: f32,
  seaLevel: f32,
  contourStep: f32,
  showContours: f32,
  frozen: f32,
  iceSize: vec2f,
  rampScale: f32,
  showProvinces: f32,
  hoverProvince: f32,
  /** 1 / mapScale: heights are real metres, distances on a scaled map are not. */
  slopeScale: f32,
  /** Height (above the sea) of the lowest ground on an inland map; colours start there. */
  rampBase: f32,
  /** Steeper ground than this can't be climbed: it is drawn as bare rock. */
  maxSlope: f32,
  /** 1 when the map has forests, roads, bridges or marsh. */
  covered: f32,
  spare1: f32,
};
@group(0) @binding(0) var<uniform> cam: Cam;
`;

export const terrainWGSL = common + /* wgsl */ `
@group(0) @binding(1) var heightTex: texture_2d<f32>;
@group(0) @binding(2) var iceTex: texture_2d<f32>;

// Province seeds; see src/map/provinces.ts, which mirrors this maths for hover and labels.
struct Prov { info: vec4f, seeds: array<vec4f, 64> };
@group(0) @binding(3) var<uniform> prov: Prov;
// The 4 seeds of land and of water that can matter in each cell (Provinces.near); 255 = none.
@group(0) @binding(4) var nearTex: texture_2d<u32>;
// What covers the ground (GROUND in sim/types.ts), one value per height sample.
@group(0) @binding(5) var coverTex: texture_2d<u32>;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn ih(i: vec2i, k: u32) -> f32 { return f32(pcg((u32(i.x) * 1597334677u) ^ pcg(u32(i.y) + k))) / 4294967295.0; }
fn inoise(p: vec2f, k: u32) -> f32 {
  let i = vec2i(floor(p)); let f = p - floor(p); let u = f * f * (3. - 2. * f);
  return mix(mix(ih(i, k), ih(i + vec2i(1, 0), k), u.x), mix(ih(i + vec2i(0, 1), k), ih(i + vec2i(1, 1), k), u.x), u.y);
}
fn provWarp(w: vec2f) -> vec2f {
  let p = w / prov.info.z;
  let a = inoise(p, 17u) * 0.65 + inoise(p * 2.3, 29u) * 0.35;
  let b = inoise(p, 41u) * 0.65 + inoise(p * 2.3, 53u) * 0.35;
  return w + (vec2f(a, b) - 0.5) * 2. * prov.info.y;
}

struct VOut { @builtin(position) pos: vec4f };

@vertex fn vs(@builtin(vertex_index) i: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1., -1.), vec2f(3., -1.), vec2f(-1., 3.));
  var o: VOut; o.pos = vec4f(p[i], 0., 1.); return o;
}

fn hAt(w: vec2f) -> f32 {
  let g = clamp(w / cam.mapSize, vec2f(0.), vec2f(1.)) * (cam.hmSize - 1.);
  let i = vec2i(floor(g));
  let f = fract(g);
  let mx = vec2i(cam.hmSize) - 1;
  let a = textureLoad(heightTex, min(i, mx), 0).r;
  let b = textureLoad(heightTex, min(i + vec2i(1, 0), mx), 0).r;
  let c = textureLoad(heightTex, min(i + vec2i(0, 1), mx), 0).r;
  let d = textureLoad(heightTex, min(i + vec2i(1, 1), mx), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

fn ramp(h: f32) -> vec3f {
  // Hypsometric tints, metres above sea level.
  let stops = array<vec4f, 9>(
    vec4f(0.0,    0.45, 0.62, 0.36),
    vec4f(20.0,   0.55, 0.70, 0.40),
    vec4f(80.0,   0.71, 0.78, 0.47),
    vec4f(200.0,  0.86, 0.84, 0.55),
    vec4f(400.0,  0.88, 0.75, 0.48),
    vec4f(700.0,  0.78, 0.60, 0.40),
    vec4f(1000.0, 0.62, 0.47, 0.36),
    vec4f(1500.0, 0.62, 0.58, 0.56),
    vec4f(2200.0, 0.96, 0.96, 0.97));
  var col = stops[0].yzw;
  for (var k = 1; k < 9; k++) {
    let t = clamp((h - stops[k - 1].x) / (stops[k].x - stops[k - 1].x), 0., 1.);
    col = select(col, mix(stops[k - 1].yzw, stops[k].yzw, t), h >= stops[k - 1].x);
  }
  return col;
}

fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2f(1., 0.)), u.x), mix(hash(i + vec2f(0., 1.)), hash(i + vec2f(1., 1.)), u.x), u.y);
}

@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let w = cam.center + (fp.xy - cam.viewport * 0.5) / cam.zoom;
  let h = hAt(w);
  // Derivatives must be taken before any branching.
  let v = h / cam.contourStep;
  let fw = max(fwidth(v), 1e-4);
  let outside = w.x < 0. || w.y < 0. || w.x > cam.mapSize.x || w.y > cam.mapSize.y;
  let e = max(1.0 / cam.zoom, cam.mapSize.x / cam.hmSize.x * 0.5);
  let gx = (hAt(w + vec2f(e, 0.)) - hAt(w - vec2f(e, 0.))) / (2. * e) * cam.slopeScale;
  let gy = (hAt(w + vec2f(0., e)) - hAt(w - vec2f(0., e))) / (2. * e) * cam.slopeScale;
  let n = normalize(vec3f(-gx, -gy, 1.));
  let light = normalize(vec3f(-0.6, -0.7, 0.8));
  let shade = clamp(dot(n, light), 0., 1.);
  let rel = h - cam.seaLevel;

  var col: vec3f;
  if (rel < 0.) {
    let depth = clamp(-rel / 25., 0., 1.);
    col = mix(vec3f(0.42, 0.68, 0.80), vec3f(0.10, 0.28, 0.48), depth);
    if (cam.frozen > 0.5) {
      // Bilinear ice mask with a noisy threshold, so holes have ragged edges, not squares.
      let ip = clamp(w / cam.mapSize, vec2f(0.), vec2f(0.9999)) * cam.iceSize - 0.5;
      let i0 = vec2i(floor(ip)); let fr = fract(ip);
      let imax = vec2i(cam.iceSize) - 1;
      let a00 = textureLoad(iceTex, clamp(i0, vec2i(0), imax), 0).r;
      let a10 = textureLoad(iceTex, clamp(i0 + vec2i(1, 0), vec2i(0), imax), 0).r;
      let a01 = textureLoad(iceTex, clamp(i0 + vec2i(0, 1), vec2i(0), imax), 0).r;
      let a11 = textureLoad(iceTex, clamp(i0 + vec2i(1, 1), vec2i(0), imax), 0).r;
      let mv = mix(mix(a00, a10, fr.x), mix(a01, a11, fr.x), fr.y) + (vnoise(w * 0.9) - 0.5) * 0.45;
      let intact = smoothstep(0.42, 0.5, mv);
      let rim = smoothstep(0.5, 0.56, mv) * (1. - smoothstep(0.56, 0.7, mv));
      // Soft mottling plus long wind-polished streaks.
      let grain = vnoise(w * 0.08) * 0.035 + vnoise(vec2f(w.x * 0.02, w.y * 0.25)) * 0.03;
      let ice = vec3f(0.80, 0.88, 0.94) - grain + depth * vec3f(-0.08, -0.05, 0.0);
      col = mix(mix(vec3f(0.05, 0.14, 0.24), col, 0.3), ice, intact);
      col = mix(col, vec3f(0.96, 0.98, 1.0), rim * 0.8);
    }
    // Gentle shoreline highlight.
    col = mix(vec3f(0.85, 0.92, 0.95), col, smoothstep(0., 0.8, -rel));
  } else {
    col = ramp((rel - cam.rampBase) * cam.rampScale) * (0.62 + 0.48 * shade);
    // Cliffs: grey rock with ledges, wherever nobody can climb.
    let steep = length(vec2f(gx, gy)) / cam.maxSlope;
    let rock = smoothstep(0.8, 1.1, steep);
    if (rock > 0.) {
      let ledge = vnoise(vec2f(h * 0.55, dot(w, vec2f(0.035, 0.02)))) * 0.6 + vnoise(w * 0.22) * 0.4;
      let stone = mix(vec3f(0.36, 0.33, 0.30), vec3f(0.70, 0.66, 0.59), ledge) * (0.45 + 0.75 * shade);
      col = mix(col, stone, rock * 0.92);
    }
  }

  if (cam.covered > 0.5) {
    // How much of each kind lies round this spot, with ragged edges.
    let gp = clamp(w / cam.mapSize, vec2f(0.), vec2f(1.)) * (cam.hmSize - 1.);
    let gi = vec2i(floor(gp)); let gf = fract(gp); let gm = vec2i(cam.hmSize) - 1;
    var part = vec4f(0.);
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1);
      let c = textureLoad(coverTex, min(gi + o, gm), 0).r;
      let wt = select(1. - gf.x, gf.x, o.x == 1) * select(1. - gf.y, gf.y, o.y == 1);
      if (c > 0u) { part[c - 1u] += wt; }
    }
    let rough = (vnoise(w * 0.35) - 0.5) * 0.35;
    let marsh = smoothstep(0.35, 0.6, part.w + rough);
    if (marsh > 0.) {
      let pool = smoothstep(0.52, 0.62, vnoise(w * 0.12));
      col = mix(col, mix(vec3f(0.42, 0.50, 0.28), vec3f(0.36, 0.52, 0.56), pool), marsh * 0.85);
    }
    let road = smoothstep(0.38, 0.5, part.y + part.z);
    if (road > 0.) {
      let planks = step(0.5, part.z / max(part.y + part.z, 0.01));
      let earth = vec3f(0.74, 0.63, 0.44) * (0.92 + 0.12 * vnoise(w * 0.8));
      let wood = vec3f(0.55, 0.40, 0.24) * (0.82 + 0.25 * step(0.5, fract((w.x + w.y) * 0.35)));
      col = mix(col, mix(earth, wood, planks), road);
    }
    let forest = smoothstep(0.32, 0.55, part.x + rough);
    if (forest > 0.) {
      // Round tree tops on a jittered grid of 7 m.
      var top = 0.; var lit = 0.;
      let tg = floor(w / 7.);
      for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let id = tg + vec2f(f32(i), f32(j));
        let at = (id + vec2f(0.2) + 0.6 * vec2f(hash(id), hash(id + 31.))) * 7.;
        let q = w - at; let rad = 3.4 + 1.6 * hash(id + 7.);
        let hgt = 1. - dot(q, q) / (rad * rad);
        if (hgt > top) { top = hgt; lit = 0.5 - 0.5 * dot(q, vec2f(0.6, 0.7)) / rad + 0.15 * hash(id + 3.); }
      } }
      let tree = mix(vec3f(0.13, 0.25, 0.12), vec3f(0.36, 0.52, 0.24), clamp(lit, 0., 1.)) * (0.7 + 0.3 * smoothstep(0., 0.35, top));
      col = mix(col, tree, forest * 0.93);
    }
  }
  if (cam.showContours > 0.5) {
    let line = 1. - smoothstep(0.0, 1.2, abs(fract(v - 0.5) - 0.5) / fw);
    let major = 1. - step(0.5, abs(fract((h / (cam.contourStep * 5.)) - 0.5) - 0.5) * 5.);
    let strength = select(0.18, 0.38, major > 0.5) * select(1., 0., rel < 0.); // land only
    col = mix(col, vec3f(0.22, 0.16, 0.10), line * strength);
  }
  if (outside) { return vec4f(0.07, 0.065, 0.06, 1.); }

  // Province borders: faint lines between provinces, darker ones between regions.
  let np = i32(prov.info.x);
  if (cam.showProvinces > 0.5 && np > 0) {
    let isW = select(0., 1., rel < 0.);
    let wp = provWarp(w);
    let nr = i32(textureDimensions(nearTex).x);
    let nc = clamp(vec2i(w / cam.mapSize * f32(nr)), vec2i(0), vec2i(nr - 1));
    var near = textureLoad(nearTex, vec2i(nc.x, nc.y * 2 + i32(isW)), 0);
    var bi = -1; var bd = 1e20;
    for (var k = 0; k < 4; k++) {
      let i = i32(near[k]);
      if (i > 63) { break; }
      let s = prov.seeds[i];
      let d = dot(wp - s.xy, wp - s.xy);
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi >= 0) {
      let sb = prov.seeds[bi];
      var dp = 1e20; var dr = 1e20;
      for (var k = 0; k < 4; k++) {
        let i = i32(near[k]);
        if (i > 63) { break; }
        if (i == bi) { continue; }
        let s = prov.seeds[i];
        let dir = s.xy - sb.xy; let l = length(dir);
        let dd = l * 0.5 - dot(wp - sb.xy, dir / l);
        dp = min(dp, dd);
        if (s.z != sb.z) { dr = min(dr, dd); }
      }
      if (f32(bi) == cam.hoverProvince) { col = mix(col, vec3f(1.0, 0.97, 0.88), 0.16); }
      let px = cam.zoom;
      let lp = 1. - smoothstep(0.3, 1.3, dp * px);
      let lr = 1. - smoothstep(0.9, 2.1, dr * px);
      let ink = select(vec3f(0.16, 0.10, 0.06), vec3f(0.06, 0.15, 0.28), isW > 0.5);
      col = mix(col, ink, max(lp * 0.32, lr * 0.62));
    }
  }
  return vec4f(col, 1.);
}
`;

export const spriteWGSL = common + /* wgsl */ `
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var maskTex: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

struct Inst {
  @location(0) pos: vec2f,
  @location(1) size: vec2f,
  @location(2) angle: f32,
  @location(3) cell: f32,
  @location(4) tint: vec3f,
  @location(5) mode: f32,
  @location(6) flash: f32,
  @location(7) alpha: f32,
};

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) local: vec2f,
  @location(2) tint: vec3f,
  @location(3) @interpolate(flat) mode: f32,
  @location(4) flash: f32,
  @location(5) alpha: f32,
  @location(6) @interpolate(flat) cell: f32,
};

const COLS: f32 = ATLAS_COLS;
const ROWS: f32 = ATLAS_ROWS;

@vertex fn vs(@builtin(vertex_index) vi: u32, inst: Inst) -> VOut {
  var corners = array<vec2f, 6>(vec2f(-.5, -.5), vec2f(.5, -.5), vec2f(.5, .5), vec2f(-.5, -.5), vec2f(.5, .5), vec2f(-.5, .5));
  let c = corners[vi];
  let ca = cos(inst.angle); let sa = sin(inst.angle);
  let l = c * inst.size;
  let w = inst.pos + vec2f(l.x * ca - l.y * sa, l.x * sa + l.y * ca);
  let ndc = (w - cam.center) * cam.zoom / (cam.viewport * 0.5);
  var o: VOut;
  o.pos = vec4f(ndc.x, -ndc.y, 0., 1.);
  o.local = c + 0.5;
  o.uv = o.local;
  o.tint = inst.tint; o.mode = inst.mode; o.flash = inst.flash; o.alpha = inst.alpha; o.cell = inst.cell;
  return o;
}

@fragment fn fs(v: VOut) -> @location(0) vec4f {
  var uv = v.uv;
  if (v.mode > 2.5 && v.mode < 3.5) {
    // Flags ripple; the pole (left edge) stays still.
    let k = clamp((uv.x - 0.1) / 0.8, 0., 1.);
    uv.y += sin(uv.x * 9. - cam.time * 5.) * 0.025 * k;
  }
  let cellXY = vec2f(v.cell % COLS, floor(v.cell / COLS));
  let auv = (cellXY + clamp(uv, vec2f(0.002), vec2f(0.998))) / vec2f(COLS, ROWS);
  var c = textureSample(atlas, samp, auv);
  let m = textureSample(maskTex, samp, auv).a;
  var rgb = c.rgb;
  // Faction colour on masked areas (cloth, shields). Sprites are premultiplied.
  rgb = mix(rgb, v.tint * c.a, m);
  if (v.mode > 0.5 && v.mode < 1.5) {
    // Fallen: desaturated and darker.
    let g = dot(rgb, vec3f(0.3, 0.5, 0.2));
    rgb = mix(vec3f(g), rgb * vec3f(0.85, 0.55, 0.5), 0.4) * 0.85;
  }
  if (v.mode < 0.5) {
    // Zoomed out, sprites blur together: lean toward the faction colour so sides stay readable.
    let lod = clamp((6. - cam.zoom) / 4., 0., 0.75);
    rgb = mix(rgb, v.tint * c.a, lod);
  }
  if (v.mode > 4.5) {
    // Ships are big enough to keep their drawing further out; only lean toward the side's colour from very far.
    let lod = clamp((6. - cam.zoom) / 6., 0., 0.55);
    rgb = mix(rgb, v.tint * c.a, lod);
  }
  rgb = mix(rgb, vec3f(0.9, 0.15, 0.1) * c.a, v.flash * 0.6);
  return vec4f(rgb, c.a) * v.alpha;
}
`;
