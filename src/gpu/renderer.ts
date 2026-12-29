import { buildAtlas, CELL_M, flagKey, type Atlas } from './atlas';
import { spriteWGSL, terrainWGSL } from './shaders';
import { MAX_PUFFS, PK, PUFF_LIFE, State } from '../sim/world';
import { MAX_SWIMMERS, SHIP_FIELDS, SWIM_FIELDS } from '../sim/naval';
import type { WorldView as World } from '../sim/view';
import { gasDensity } from '../sim/gas';
import { MAX_PROVINCES, NEAR, type Provinces } from '../map/provinces';

const FLOATS_PER_INST = 12;
/** Gas billows across and along the cloud. */
const GAS_COLS = 7, GAS_ROWS = 40;
/** Length in metres of one tile of barbed wire. */
const WIRE_PIECE = 4;
/** Wave crests drawn while a swell runs, and the spacing of their grid in metres. */
const CRESTS = 400, CREST_GAP = 90;
/** Length in metres of one tile of wall or sandbags, and how thick each kind is drawn. */
const WORK_TILE = 4;
const WORK_THICK = { wall: 3.6, palisade: 2.4, gate: 3, rubble: 5, bridge: 7, sandbags: 2.4 };

export interface Camera { x: number; y: number; zoom: number }

export class Renderer {
  private device!: GPUDevice;
  private ctx!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private uniform!: GPUBuffer;
  private terrainPipe!: GPURenderPipeline;
  private spritePipe!: GPURenderPipeline;
  private terrainBind!: GPUBindGroup;
  private spriteBind!: GPUBindGroup;
  private iceTex!: GPUTexture;
  private heightTex!: GPUTexture;
  private atlasKey = '';
  private instBuf!: GPUBuffer;
  private instCap = 0;
  private inst = new Float32Array(0);
  private atlas!: Atlas;
  private atlasColor!: GPUTexture;
  private atlasMask!: GPUTexture;
  private sampler!: GPUSampler;
  private world!: World;
  private relief = { contourStep: 10, rampScale: 1, base: 0 };
  showContours = true;
  showProvinces = true;
  /** Province under the mouse (brightened), or -1. */
  hoverProvince = -1;
  private coverTex!: GPUTexture;
  private provBuf!: GPUBuffer;
  private nearTex!: GPUTexture;
  /** The map as last drawn, and what it was drawn from: while the camera rests it is copied instead of drawn again. */
  private ground: GPUTexture | null = null;
  private groundKey = '';
  private provinces: Provinces | null = null;
  /** The graphics driver gave up. `again` starts it up once more with the same battle. */
  onLost: ((message: string, again: () => Promise<void>) => void) | null = null;
  /** Test hook: draw into a private texture instead of the canvas (headless runs). */
  private offscreen: GPUTexture | null = null;
  private readonly useOffscreen = import.meta.env.DEV && new URLSearchParams(location.search).has('offscreen');

  constructor(private canvas: HTMLCanvasElement) {}

  async init() {
    if (!navigator.gpu) throw new Error('This simulator needs WebGPU, which this browser does not have. On Android use a recent Chrome (version 121 or later, Android 12+); on a computer use Chrome or Edge. iPhones and older browsers are not supported yet.');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('WebGPU is present but this device\'s graphics driver is not supported. Try an up-to-date Chrome on a newer device.');
    this.device = await adapter.requestDevice();
    this.device.addEventListener('uncapturederror', (e) => console.error('WebGPU error:', (e as GPUUncapturedErrorEvent).error.message));
    const device = this.device;
    void device.lost.then((info) => {
      console.error('WebGPU device lost:', info.message);
      if (device !== this.device) return;
      this.onLost?.(info.message, async () => {
        this.atlasKey = this.groundKey = '';
        this.instCap = 0;
        this.ground = this.offscreen = null;
        await this.init();
        await this.load(this.world, this.provinces);
      });
    });
    this.format = navigator.gpu.getPreferredCanvasFormat();
    if (this.useOffscreen) this.format = 'rgba8unorm';
    else this.ctx = this.canvas.getContext('webgpu')!;
    if (!this.useOffscreen) this.ctx.configure({
      device: this.device, format: this.format, alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    });
    this.uniform = this.device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.nearTex = this.device.createTexture({ size: [NEAR, NEAR * 2], format: 'rgba8uint', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.provBuf = this.device.createBuffer({ size: (4 + MAX_PROVINCES * 4) * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = this.device.createSampler({
      magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4,
    });
    this.terrainPipe = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: this.device.createShaderModule({ code: terrainWGSL }), entryPoint: 'vs' },
      fragment: { module: this.device.createShaderModule({ code: terrainWGSL }), entryPoint: 'fs', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });
  }

  /** Upload everything that depends on the scenario. */
  async load(world: World, provinces: Provinces | null = null) {
    const d = this.device;
    this.world = world;
    this.provinces = provinces;
    this.groundKey = '';
    const t = world.terrain.def;

    this.heightTex?.destroy();
    this.iceTex?.destroy();
    this.heightTex = d.createTexture({ size: [t.cols, t.rows], format: 'r32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.coverTex?.destroy();
    this.coverTex = d.createTexture({ size: [t.cols, t.rows], format: 'r8uint', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.updateGround();
    this.updateHeights();
    const tr = world.terrain;
    this.iceTex = d.createTexture({ size: [tr.iceCols, tr.iceRows], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    tr.iceDirty = true;
    const pd = provinces?.gpuData ?? new Float32Array(4 + MAX_PROVINCES * 4);
    d.queue.writeBuffer(this.provBuf, 0, pd as Float32Array<ArrayBuffer>);
    if (provinces) d.queue.writeTexture({ texture: this.nearTex }, provinces.near as Uint8Array<ArrayBuffer>, { bytesPerRow: NEAR * 4 }, [NEAR, NEAR * 2]);
    this.terrainBind = d.createBindGroup({
      layout: this.terrainPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: this.heightTex.createView() },
        { binding: 2, resource: this.iceTex.createView() },
        { binding: 3, resource: { buffer: this.provBuf } },
        { binding: 4, resource: this.nearTex.createView() },
        { binding: 5, resource: this.coverTex.createView() },
      ],
    });

    // The atlas only depends on the unit types and flags, so redrawing an edited battle keeps it.
    const atlasKey = world.typeList.length + world.factions.map(flagKey).join();
    if (atlasKey === this.atlasKey) return;
    this.atlas = await buildAtlas(world.typeList, world.factions);
    this.atlasColor?.destroy();
    this.atlasMask?.destroy();
    this.atlasColor = this.uploadMipmapped(this.atlas.color);
    this.atlasMask = this.uploadMipmapped(this.atlas.mask);
    const code = spriteWGSL.replace('ATLAS_COLS', this.atlas.cols.toFixed(1)).replace('ATLAS_ROWS', this.atlas.rows.toFixed(1));
    const mod = d.createShaderModule({ code });
    const attrs: GPUVertexAttribute[] = [
      { shaderLocation: 0, offset: 0, format: 'float32x2' },
      { shaderLocation: 1, offset: 8, format: 'float32x2' },
      { shaderLocation: 2, offset: 16, format: 'float32' },
      { shaderLocation: 3, offset: 20, format: 'float32' },
      { shaderLocation: 4, offset: 24, format: 'float32x3' },
      { shaderLocation: 5, offset: 36, format: 'float32' },
      { shaderLocation: 6, offset: 40, format: 'float32' },
      { shaderLocation: 7, offset: 44, format: 'float32' },
    ];
    this.spritePipe = d.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vs', buffers: [{ arrayStride: FLOATS_PER_INST * 4, stepMode: 'instance', attributes: attrs }] },
      fragment: {
        module: mod, entryPoint: 'fs',
        targets: [{
          format: this.format,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });
    this.spriteBind = d.createBindGroup({
      layout: this.spritePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: this.atlasColor.createView() },
        { binding: 2, resource: this.atlasMask.createView() },
        { binding: 3, resource: this.sampler },
      ],
    });
    this.atlasKey = atlasKey;
  }

  /** How the map turns heights into colours. */
  get tint() { return { base: this.relief.base, scale: this.relief.rampScale }; }

  /** Re-upload what covers the ground (the battle creator paints it in place). */
  updateGround() {
    const t = this.world.terrain.def;
    this.groundKey = '';
    if (t.ground) this.device.queue.writeTexture({ texture: this.coverTex }, t.ground as Uint8Array<ArrayBuffer>, { bytesPerRow: t.cols }, [t.cols, t.rows]);
  }

  /** Re-upload the heightmap (the battle creator changes it in place). */
  updateHeights() {
    this.groundKey = '';
    const t = this.world.terrain.def;
    this.device.queue.writeTexture({ texture: this.heightTex }, t.elevation as Float32Array<ArrayBuffer>, { bytesPerRow: t.cols * 4 }, [t.cols, t.rows]);
    let minH = Infinity, maxH = -Infinity;
    for (let i = 0; i < t.elevation.length; i++) { const h = t.elevation[i]; if (h < minH) minH = h; if (h > maxH) maxH = h; }
    const relief = maxH - Math.max(minH, t.seaLevel);
    // Flat maps get stretched colours so small rises still read as height. Inland maps are coloured from their lowest ground
    // up: counted from the sea, all of Jerusalem would be one shade of brown.
    this.relief = {
      base: minH > t.seaLevel ? minH - t.seaLevel : 0,
      contourStep: relief > 800 ? 50 : relief > 300 ? 20 : relief > 80 ? 10 : relief > 25 ? 2 : 1,
      rampScale: Math.min(30, Math.max(1, 350 / Math.max(relief, 1))),
    };
  }

  /** Uploads a canvas with a hand-built mip chain (canvas downscaling). */
  private uploadMipmapped(src: HTMLCanvasElement): GPUTexture {
    const levels = Math.floor(Math.log2(Math.min(src.width, src.height))) - 2;
    const tex = this.device.createTexture({
      size: [src.width, src.height], format: 'rgba8unorm', mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    let cur: HTMLCanvasElement = src;
    for (let l = 0; l < levels; l++) {
      if (l > 0) {
        const nx = document.createElement('canvas');
        nx.width = Math.max(1, cur.width >> 1); nx.height = Math.max(1, cur.height >> 1);
        const g = nx.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.drawImage(cur, 0, 0, nx.width, nx.height);
        cur = nx;
      }
      this.device.queue.copyExternalImageToTexture(
        { source: cur }, { texture: tex, mipLevel: l, premultipliedAlpha: true }, [cur.width, cur.height]);
    }
    return tex;
  }

  private ensureInst(count: number) {
    if (count <= this.instCap) return;
    this.instCap = Math.ceil(count * 1.5);
    this.instBuf?.destroy();
    this.instBuf = this.device.createBuffer({ size: this.instCap * FLOATS_PER_INST * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.inst = new Float32Array(this.instCap * FLOATS_PER_INST);
  }

  private hexRGB(hex: string): [number, number, number] {
    const v = parseInt(hex.replace('#', ''), 16);
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  }

  render(cam: Camera, time: number) {
    const w = this.world, d = this.device;
    const tr = w.terrain, t = tr.def;
    const cw = this.canvas.width, ch = this.canvas.height;

    if (tr.iceDirty) {
      const rowBytes = Math.ceil(tr.iceCols / 256) * 256;
      const padded = new Uint8Array(rowBytes * tr.iceRows);
      for (let r = 0; r < tr.iceRows; r++) for (let c = 0; c < tr.iceCols; c++) padded[r * rowBytes + c] = tr.ice[r * tr.iceCols + c] * 255;
      d.queue.writeTexture({ texture: this.iceTex }, padded, { bytesPerRow: rowBytes }, [tr.iceCols, tr.iceRows]);
      tr.iceDirty = false;
      this.groundKey = '';
    }

    const { contourStep, rampScale } = this.relief;
    d.queue.writeBuffer(this.uniform, 0, new Float32Array([
      cam.x, cam.y, cw, ch, t.width, t.height, t.cols, t.rows,
      cam.zoom, time, t.seaLevel, contourStep, this.showContours ? 1 : 0, t.frozen ? 1 : 0, tr.iceCols, tr.iceRows,
      rampScale, this.showProvinces ? 1 : 0, this.hoverProvince, 1 / (t.mapScale ?? 1),
      this.relief.base, t.maxSlope ?? 0.6, t.ground ? 1 : 0, 0,
    ]));

    // Build instances: fallen first, then walls, living units, projectiles, flags.
    const walls = t.walls ?? [];
    const trenches = t.trenches ?? [];
    const sandbags = t.sandbags ?? [];
    const tiles = (x1: number, y1: number, x2: number, y2: number) => Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / WORK_TILE));
    const workTiles = w.terrain.works.pieces.reduce((n, p) => n + tiles(p.x1, p.y1, p.x2, p.y2) + 1, 0)
      + sandbags.reduce((n, [x1, y1, x2, y2]) => n + tiles(x1, y1, x2, y2), 0);
    const total = workTiles + (t.buildings?.length ?? 0) + w.n * 4 + walls.length + trenches.length + (t.wire ?? []).reduce((n, [x1, y1, x2, y2]) => n + Math.ceil(Math.hypot(x2 - x1, y2 - y1) / WIRE_PIECE), 0) + (w.scenario.gas ? GAS_COLS * GAS_ROWS : 0) + w.pCount * 2 + MAX_PUFFS + w.regiments.length + 8
      + (w.scenario.naval ? CRESTS + MAX_SWIMMERS : 0) + (w.ship.length > 1 ? w.n * 3 : 0);
    // Maps drawn at a reduced scale can draw the soldiers bigger so they stay visible.
    const S = CELL_M * (w.scenario.spriteScale ?? 1);
    const wide = (i: number) => (w.typeList[w.type[i]].art ?? CELL_M) / CELL_M;
    this.ensureInst(total);
    const a = this.inst;
    let k = 0;
    const push = (x: number, y: number, sx: number, sy: number, ang: number, cell: number, rgb: [number, number, number], mode: number, flash: number, alpha: number) => {
      const o = k * FLOATS_PER_INST;
      a[o] = x; a[o + 1] = y; a[o + 2] = sx; a[o + 3] = sy; a[o + 4] = ang; a[o + 5] = cell;
      a[o + 6] = rgb[0]; a[o + 7] = rgb[1]; a[o + 8] = rgb[2]; a[o + 9] = mode; a[o + 10] = flash; a[o + 11] = alpha;
      k++;
    };
    const tints = w.factions.map((f) => this.hexRGB(f.color));
    const cellOf = w.typeList.map((ut) => this.atlas.unitCell.get(ut.id)!);
    // Cull to the view (with margin).
    const hw = cw / 2 / cam.zoom + 10, hh = ch / 2 / cam.zoom + 10;
    const vis = (x: number, y: number) => Math.abs(x - cam.x) < hw && Math.abs(y - cam.y) < hh;

    const turretOf = w.typeList.map((ut) => this.atlas.turretCell.get(ut.id));
    this.ships(cam, time, push, vis, cellOf, tints);
    for (let i = 0; i < w.n; i++) {
      if (w.state[i] !== State.Dead || !vis(w.x[i], w.y[i]) || w.typeList[w.type[i]].ship) continue;
      push(w.x[i], w.y[i], S * wide(i), S * wide(i), w.facing[i], cellOf[w.type[i]], tints[w.faction[i]], 1, 0, 0.7);
      const tc = turretOf[w.type[i]];
      if (tc !== undefined) push(w.x[i], w.y[i], S, S, w.turret[i], tc, tints[w.faction[i]], 1, 0, 0.9);
    }
    for (const [x1, y1, x2, y2] of trenches) {
      push((x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1) + 1, 2.4, Math.atan2(y2 - y1, x2 - x1), this.atlas.trenchCell, [1, 1, 1], 4, 0, 1);
    }
    for (const [x1, y1, x2, y2] of t.wire ?? []) {
      // Tiled, so the posts and barbs keep their shape on long stretches.
      const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / WIRE_PIECE), len = Math.hypot(x2 - x1, y2 - y1) / n;
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        push(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, len, 3.5, Math.atan2(y2 - y1, x2 - x1), this.atlas.wireCell, [1, 1, 1], 4, 0, 1);
      }
    }
    for (const b of t.buildings ?? []) {
      if (!vis(b.x, b.y)) continue;
      const kinds = this.atlas.buildingCells[b.kind];
      push(b.x, b.y, b.w, b.h, b.rot ?? 0, kinds, [1, 1, 1], 4, 0, 1);
    }
    for (const wl of walls) {
      const [x1, y1, x2, y2] = wl;
      push((x1 + x2) / 2, (y1 + y2) / 2, Math.hypot(x2 - x1, y2 - y1), 1.6, Math.atan2(y2 - y1, x2 - x1), this.atlas.wallCell, [1, 1, 1], 4, 0, 1);
    }
    // Sandbags and fortifications, tiled along their lines.
    const dpr = this.canvas.width / (this.canvas.clientWidth || this.canvas.width);
    const run = (x1: number, y1: number, x2: number, y2: number, kind: keyof typeof WORK_THICK) => {
      const n = tiles(x1, y1, x2, y2), len = Math.hypot(x2 - x1, y2 - y1) / n, ang = Math.atan2(y2 - y1, x2 - x1);
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n, x = x1 + (x2 - x1) * f, y = y1 + (y2 - y1) * f;
        if (vis(x, y)) push(x, y, len * 1.04, Math.max(WORK_THICK[kind], (kind === 'sandbags' ? 3 : 5) * dpr / cam.zoom), ang, this.atlas.workCells[kind], [1, 1, 1], 4, 0, 1);
      }
    };
    for (const [x1, y1, x2, y2] of sandbags) run(x1, y1, x2, y2, 'sandbags');
    w.terrain.works.pieces.forEach((p, i) => {
      const state = w.terrain.works.state[i];
      run(p.x1, p.y1, p.x2, p.y2, state === 1 ? 'rubble' : p.kind);
      const x = (p.x1 + p.x2) / 2, y = (p.y1 + p.y2) / 2;
      if (state === 2) push(x, y, 5, WORK_THICK.bridge, Math.atan2(p.y2 - p.y1, p.x2 - p.x1), this.atlas.workCells.bridge, [1, 1, 1], 4, 0, 1);
    });
    for (let i = 0; i < w.n; i++) {
      const st = w.state[i];
      if ((st !== State.Active && st !== State.Routing && st !== State.Surrendered) || !vis(w.x[i], w.y[i]) || w.typeList[w.type[i]].flies || w.typeList[w.type[i]].ship) continue;
      const alpha = st === State.Surrendered ? 0.6 : 1;
      push(w.x[i], w.y[i], S * wide(i), S * wide(i), w.facing[i], cellOf[w.type[i]], tints[w.faction[i]], 0, w.hitFlash[i], alpha);
      const tc = turretOf[w.type[i]];
      if (tc === undefined) continue;
      push(w.x[i], w.y[i], S, S, w.turret[i], tc, tints[w.faction[i]], 0, w.hitFlash[i], alpha);
      if (w.muzzle[i] > 0) {
        // The flash sits at the muzzle; never smaller than a few pixels.
        const reach = S * 0.48, fs = Math.max(S * 0.5, 12 / cam.zoom) * (1.4 - w.muzzle[i] * 0.4);
        push(w.x[i] + Math.cos(w.turret[i]) * reach, w.y[i] + Math.sin(w.turret[i]) * reach, fs, fs, w.turret[i], this.atlas.muzzleCell, [1, 1, 1], 2, 0, w.muzzle[i]);
      }
    }
    for (let p = 0; p < w.pCount; p++) {
      const f = w.pt[p] / w.pdur[p];
      const x = w.px0[p] + (w.px1[p] - w.px0[p]) * f, y = w.py0[p] + (w.py1[p] - w.py0[p]) * f;
      if (!vis(x, y)) continue;
      const len = Math.hypot(w.px1[p] - w.px0[p], w.py1[p] - w.py0[p]);
      const ang = Math.atan2(w.py1[p] - w.py0[p], w.px1[p] - w.px0[p]);
      const kind = w.pkind[p];
      if (kind === PK.Gun) {
        // Cannon tracers from a strafing run: long streaks, readable from far out.
        const ls = Math.max(5, 14 / cam.zoom);
        push(x, y, ls, ls, ang, this.atlas.tracerCell, [1, 1, 1], 2, 0, 1);
        continue;
      }
      if (kind === PK.TankShell) {
        // Flat and fast: a finned dart trailing its tracer.
        const ls = Math.max(CELL_M * 0.6, 16 / cam.zoom);
        push(x, y, ls, ls, ang, this.atlas.tankShellCell, [1, 1, 1], 2, 0, 1);
        continue;
      }
      if (kind === PK.Bullet) {
        // Bullets fly flat and fast: a short bright streak, stretched so it reads when zoomed out.
        const ls = Math.max(S * 0.4, 6 / cam.zoom);
        push(x, y, ls, ls * 0.5, ang, this.atlas.bulletCell, [1, 1, 1], 2, 0, 0.9);
        continue;
      }
      if (kind === PK.Boulder) {
        // A thrown stone hangs high over its shadow.
        const h = 4 * f * (1 - f) * Math.min(60, len * 0.3);
        const ss = Math.max(CELL_M * 1.6, 14 / cam.zoom);
        push(x, y, ss, ss, f * 9, this.atlas.stoneCell, [0, 0, 0], 1, 0, 0.25);
        push(x, y - h * 0.5, ss * (1 + h * 0.012), ss * (1 + h * 0.012), f * 9, this.atlas.stoneCell, [1, 1, 1], 2, 0, 1);
        continue;
      }
      if (kind === PK.Bolt) {
        const ls = Math.max(CELL_M * 1.3, 16 / cam.zoom);
        push(x, y, ls, ls, ang, this.atlas.javelinCell, [1, 1, 1], 2, 0, 1);
        continue;
      }
      if (kind === PK.Shell || kind === PK.Bomb || kind === PK.Rocket) {
        const c = kind === PK.Bomb ? this.atlas.bombCell : kind === PK.Rocket ? this.atlas.rocketCell : this.atlas.shellCell;
        const arcS = 4 * f * (1 - f) * Math.min(120, len * 0.12);
        const ss = Math.max(CELL_M * 0.5, 9 / cam.zoom) * (1 + arcS * 0.01);
        push(x + arcS * 0.3, y + arcS * 0.3, ss, ss, ang, c, [0, 0, 0], 1, 0, 0.25);
        push(x, y, ss, ss, ang, c, [1, 1, 1], 2, 0, 1);
        continue;
      }
      const arc = 4 * f * (1 - f) * Math.min(25, len * 0.25);
      const cell = kind === 2 ? this.atlas.javelinCell : kind === 3 ? this.atlas.stoneCell : this.atlas.arrowCell;
      // An arrow is about as long as a man is wide with his arms; never smaller than a few pixels.
      const s = Math.max(CELL_M * (kind === 1 ? 0.6 : 0.75), 5 / cam.zoom) * (1 + arc * 0.02);
      // Shadow on the ground, then the missile lifted toward the viewer.
      push(x + arc * 0.3, y + arc * 0.3, s, s, ang, cell, [0, 0, 0], 1, 0, 0.25);
      push(x, y, s, s, ang, cell, [1, 1, 1], 2, 0, 1);
    }
    // Aircraft above everything on the ground, each with its shadow.
    const banking = new Set<number>();
    for (const r of w.regiments) if (r.type.jet && r.charging) for (const u of r.units) banking.add(u);
    for (let i = 0; i < w.n; i++) {
      if (w.state[i] !== State.Active || !w.typeList[w.type[i]].flies || !vis(w.x[i], w.y[i])) continue;
      push(w.x[i] + S * 0.4, w.y[i] + S * 0.4, S, S, w.facing[i], cellOf[w.type[i]], [0, 0, 0], 1, 0, 0.25);
      push(w.x[i], w.y[i], S * 1.3, S * (banking.has(i) ? 0.8 : 1.3), w.facing[i], cellOf[w.type[i]], tints[w.faction[i]], 0, w.hitFlash[i], 1);
    }
    // Gun smoke: puffs swell, drift downwind and fade.
    for (let q = 0; q < MAX_PUFFS; q++) {
      const age = w.puffAge[q];
      if (age < 0) continue;
      const px = w.puffX[q] + age * 1.2, py = w.puffY[q] - age * 0.4;
      if (!vis(px, py)) continue;
      const life = age / PUFF_LIFE;
      if (w.puffSize[q] < 0) {
        // Air strike: a burst of flame that turns to a cloud of dust. Never smaller than a few pixels.
        const fs = Math.max(-w.puffSize[q] * 2, -w.puffSize[q] * 4 / cam.zoom) * (1 + life);
        push(px, py, fs, fs, q * 1.7, age < 0.7 ? this.atlas.blastCell : this.atlas.smokeCell, [1, 1, 1], 2, 0, age < 0.7 ? 1 : 0.8 * (1 - life));
        continue;
      }
      const sz = w.puffSize[q] * 2 * (1 + life * 1.6) * (w.scenario.spriteScale ?? 1);
      push(px, py, sz, sz, q * 1.7, this.atlas.smokeCell, [1, 1, 1], 2, 0, 0.7 * (1 - life) * Math.min(1, age * 8));
    }
    // Poison gas: billows laid over the cloud's current footprint, churning as they drift.
    const gas = w.scenario.gas;
    if (gas && w.time >= gas.at) {
      const lx = gas.x2 - gas.x1, ly = gas.y2 - gas.y1, speed = Math.hypot(gas.wx, gas.wy) || 1;
      const front = speed * (w.time - gas.at), sz = Math.max(Math.hypot(lx, ly) / GAS_ROWS, gas.depth / GAS_COLS) * 2.4;
      for (let row = 0; row < GAS_ROWS; row++) for (let col = 0; col < GAS_COLS; col++) {
        const n = row * GAS_COLS + col, along = (row + 0.5 + 0.35 * Math.sin(n * 7.3)) / GAS_ROWS;
        const down = front - ((col + 0.5 + 0.35 * Math.sin(n * 3.1)) / GAS_COLS) * gas.depth;
        const x = gas.x1 + lx * along + (gas.wx / speed) * down, y = gas.y1 + ly * along + (gas.wy / speed) * down;
        const d = gasDensity(gas, x, y, w.time);
        if (d && vis(x, y)) push(x, y, sz, sz, n + w.time * 0.15 * (n % 2 ? 1 : -1), this.atlas.gasCell, [1, 1, 1], 2, 0, 0.6 * d);
      }
    }
    // Each regiment's banner is carried just behind its rear rank. It is drawn about 26 px (CSS) tall when zoomed out and
    // about 3.5 m tall when zoomed in. Where banners of one faction would overlap, one stands for them all.
    const flagM = Math.max(3.5, (26 * this.canvas.width / (this.canvas.clientWidth || this.canvas.width)) / cam.zoom);
    const flags: { f: number; x: number; y: number }[] = [];
    for (const r of w.regiments) {
      if (r.alive === 0 || r.routed || r.surrendered || !r.arrived) continue;
      const f = w.factions[r.faction];
      const cell = this.atlas.flagCell.get(flagKey(f))!;
      const depth = (Math.ceil(r.alive / Math.max(1, r.def.width)) * r.spacing) / 2 + 1.5;
      const bx = r.cx - Math.cos(r.facing) * depth, by = r.cy - Math.sin(r.facing) * depth;
      if (flags.some((o) => o.f === r.faction && Math.abs(o.x - bx) < flagM && Math.abs(o.y - by) < flagM)) continue;
      flags.push({ f: r.faction, x: bx, y: by });
      push(bx + flagM * 0.42, by - flagM * 0.48, flagM, flagM, 0, cell, [1, 1, 1], 3, 0, 1);
    }

    d.queue.writeBuffer(this.instBuf, 0, a.buffer, 0, k * FLOATS_PER_INST * 4);
    const enc = d.createCommandEncoder();
    if (!this.ground || this.ground.width !== cw || this.ground.height !== ch) {
      this.ground?.destroy();
      this.ground = d.createTexture({ size: [cw, ch], format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      this.groundKey = '';
    }
    const key = [cam.x, cam.y, cam.zoom, this.showContours, this.showProvinces, this.hoverProvince].join();
    if (key !== this.groundKey) {
      this.groundKey = key;
      const g = enc.beginRenderPass({ colorAttachments: [{ view: this.ground.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      g.setPipeline(this.terrainPipe);
      g.setBindGroup(0, this.terrainBind);
      g.draw(3);
      g.end();
    }
    const target = this.target();
    enc.copyTextureToTexture({ texture: this.ground }, { texture: target }, [cw, ch]);
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(this.spritePipe);
    pass.setBindGroup(0, this.spriteBind);
    pass.setVertexBuffer(0, this.instBuf);
    if (k) pass.draw(6, k);
    pass.end();
    d.queue.submit([enc.finish()]);
  }

  /** The sea: wave crests in a swell, wrecks, hulls with their oars and wakes, and the men in the water. */
  private ships(cam: Camera, time: number,
    push: (x: number, y: number, sx: number, sy: number, ang: number, cell: number, rgb: [number, number, number], mode: number, flash: number, alpha: number) => void,
    vis: (x: number, y: number) => boolean, cellOf: number[], tints: [number, number, number][]) {
    const w = this.world, sea = w.scenario.naval;
    const white: [number, number, number] = [1, 1, 1];
    const swell = sea?.swell;
    if (swell && w.time >= swell.at && w.time < swell.at + swell.for) {
      // Crests rolling with the wind over the water in view.
      const fade = Math.min(1, (w.time - swell.at) / 10, (swell.at + swell.for - w.time) / 10);
      const speed = Math.hypot(swell.wx, swell.wy) || 1, ang = Math.atan2(swell.wy, swell.wx) + Math.PI / 2;
      const gap = Math.max(CREST_GAP, 45 / cam.zoom);
      const x0 = Math.floor((cam.x - this.canvas.width / 2 / cam.zoom) / gap), y0 = Math.floor((cam.y - this.canvas.height / 2 / cam.zoom) / gap);
      const nx = Math.ceil(this.canvas.width / cam.zoom / gap) + 2, ny = Math.ceil(this.canvas.height / cam.zoom / gap) + 2;
      let drawn = 0;
      for (let j = 0; j < ny && drawn < CRESTS; j++) for (let i = 0; i < nx && drawn < CRESTS; i++) {
        const gx = x0 + i, gy = y0 + j, h = Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
        const phase = (time * 0.35 + h) % 1;
        const x = (gx + h) * gap + (swell.wx / speed) * phase * 40, y = (gy + (h * 7) % 1) * gap + (swell.wy / speed) * phase * 40;
        if (!w.terrain.isWater(x, y) || !w.terrain.isWater(x + 30, y) || !w.terrain.isWater(x - 30, y)) continue;
        push(x, y, gap * 0.45, gap * 0.45, ang, this.atlas.swellCell, white, 2, 0, 0.55 * fade * Math.sin(phase * Math.PI));
        drawn++;
      }
    }
    if (w.ship.length <= 1) return;
    // Wrecks first, so that ships under way pass over them.
    for (const wrecks of [true, false]) for (let i = 0; i < w.n; i++) {
      const st = w.state[i];
      if (wrecks !== (st === State.Drowned)) continue;
      const def = w.typeList[w.type[i]].ship;
      if (!def || st === State.Fled || st === State.Waiting || st === State.Dead || !vis(w.x[i], w.y[i])) continue;
      const x = w.x[i], y = w.y[i], a = w.facing[i];
      // Never smaller than a few pixels, so the fleets read from far out.
      const size = Math.max(def.art, 15 / cam.zoom);
      const o = i * SHIP_FIELDS, oars = w.ship[o];
      if (st === State.Drowned) {
        // Holed, she founders until only her timbers are awash.
        const t = Math.min(1, w.ship[o + 1] / 8);
        push(x, y, size, size, a, this.atlas.oarCells[2], white, 2, 0, 0.9 - 0.4 * t);
        push(x, y, size * (1 - 0.06 * t), size * (1 - 0.06 * t), a + t * 0.2 * (i % 2 ? 1 : -1), cellOf[w.type[i]], tints[w.faction[i]], 1, 0, 1 - 0.6 * t);
        continue;
      }
      const speed = Math.hypot(w.vx[i], w.vy[i]);
      if (speed > 1.2 && st !== State.Surrendered) push(x, y, size, size, a, this.atlas.wakeCell, white, 2, 0, Math.min(0.85, (speed - 1) / 3.5));
      if (st === State.Surrendered) {
        // A prize: oars gone still, hull and banner in the captor's colour.
        const by = w.ship[o + 2] - 1;
        push(x, y, size, size, a, cellOf[w.type[i]], tints[by >= 0 ? by : w.faction[i]], 5, w.hitFlash[i], 0.72);
        continue;
      }
      if (oars < 0.6) push(x, y, size, size, a, this.atlas.oarCells[2], white, 2, 0, 1);
      else {
        const stroke = speed > 0.3 && Math.floor(time * (1 + speed * 0.3) + i * 0.13) % 2 ? 1 : 0;
        push(x, y, size, size, a, this.atlas.oarCells[stroke], white, 2, 0, 1);
      }
      push(x, y, size, size, a, cellOf[w.type[i]], tints[w.faction[i]], 5, w.hitFlash[i], 1);
    }
    const sw = w.swim;
    for (let k = 0; k < sw.length / SWIM_FIELDS; k++) {
      const o = k * SWIM_FIELDS;
      if (sw[o + 2] < 0 || !vis(sw[o], sw[o + 1])) continue;
      const bob = 1 + 0.15 * Math.sin(time * 6 + k);
      const size = Math.max(6, 5 / cam.zoom) * bob;
      // The last seconds of a man who can't swim: he goes under.
      push(sw[o], sw[o + 1], size, size, k * 2.4, this.atlas.swimmerCell, white, 2, 0, Math.min(1, (sw[o + 4] - sw[o + 2]) / 4));
    }
  }

  private target(): GPUTexture {
    if (!this.useOffscreen) return this.ctx.getCurrentTexture();
    const w = this.canvas.width, h = this.canvas.height;
    if (!this.offscreen || this.offscreen.width !== w || this.offscreen.height !== h) {
      this.offscreen?.destroy();
      this.offscreen = this.device.createTexture({
        size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      });
    }
    return this.offscreen;
  }

  /** Reads back the frame just rendered (used by automated screenshot tests). */
  async capture(): Promise<{ width: number; height: number; bgra: boolean; data: Uint8Array }> {
    const tex = this.target();
    const width = tex.width, height = tex.height;
    const bpr = Math.ceil((width * 4) / 256) * 256;
    const buf = this.device.createBuffer({ size: bpr * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [width, height]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) data.set(src.subarray(y * bpr, y * bpr + width * 4), y * width * 4);
    buf.unmap(); buf.destroy();
    return { width, height, bgra: this.format === 'bgra8unorm', data };
  }
}
