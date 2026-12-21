/** Loads a heightmap built by tools/build_terrain.py from public/data. */
export interface HeightmapMeta {
  cols: number; rows: number; width: number; height: number; seaLevel: number; source: string;
  /** Real metres per world metre, for maps drawn at a reduced scale. */
  mapScale?: number;
}

export async function loadHeightmap(id: string): Promise<{ meta: HeightmapMeta; elevation: Float32Array }> {
  const base = `${import.meta.env?.BASE_URL ?? '/'}data/${id}`;
  const [metaRes, binRes] = await Promise.all([fetch(`${base}.json`), fetch(`${base}.bin`)]);
  if (!metaRes.ok || !binRes.ok) throw new Error(`Could not load terrain "${id}"`);
  const meta = (await metaRes.json()) as HeightmapMeta;
  const raw = new Int16Array(await binRes.arrayBuffer());
  const elevation = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) elevation[i] = raw[i] / 10;
  return { meta, elevation };
}
