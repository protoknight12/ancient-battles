"""
Builds the battle heightmaps in public/data from Copernicus GLO-30 DEM tiles.

Usage:  python tools/build_terrain.py <folder with the .tif tiles>

Tiles (free, no account): https://copernicus-dem-30m.s3.amazonaws.com/
  Copernicus_DSM_COG_10_N38_00_E022_00_DEM.tif  (Thermopylae)
  Copernicus_DSM_COG_10_N37_00_E023_00_DEM.tif  (Salamis)
  Copernicus_DSM_COG_10_N58_00_E027_00_DEM.tif  (Lake Peipus / Lake Teploe)
  Copernicus_DSM_COG_10_N53_00_E022_00_DEM.tif  (Osowiec)
  Copernicus_DSM_COG_10_N42_00_E022_00_DEM.tif and ..._N42_00_E023_00_DEM.tif  (Slivnitsa)
  Copernicus_DSM_COG_10_N42_00_E025_00_DEM.tif  (Shipka Pass)
  Copernicus_DSM_COG_10_N31_00_E035_00_DEM.tif  (Jerusalem)
  Copernicus_DSM_COG_10_N41_00_E016_00_DEM.tif  (Cannae)
  Copernicus_DSM_COG_10_N36_00_E043_00_DEM.tif  (Gaugamela)
  Copernicus_DSM_COG_10_N49_00_W001_00_DEM.tif  (Omaha Beach)
The 1885 campaign map uses the coarser GLO-90 tiles (https://copernicus-dem-90m.s3.amazonaws.com/):
  Copernicus_DSM_COG_30_N{41,42,43}_00_E{022,023,024,025}_00_DEM.tif
Pass the names of the maps to build after the folder to build only some, e.g.
  python tools/build_terrain.py tiles slivnitsa campaign1885
Needs: numpy, scipy, tifffile, imagecodecs.

Output per battle: <id>.bin (int16, decimetres, row-major, north at row 0)
and <id>.json (size and resolution).
"""
import json, math, os, sys
import numpy as np
import tifffile
from scipy import ndimage
from scipy.interpolate import splev, splprep

CELL = 4.0  # metres per heightmap sample

def load_tile(folder, lat, lon):
    name = f"Copernicus_DSM_COG_10_N{lat:02d}_00_{'E' if lon >= 0 else 'W'}{abs(lon):03d}_00_DEM.tif"
    alt = f"N{lat:02d}_00_E{lon:03d}_00.tif"
    path = os.path.join(folder, name if os.path.exists(os.path.join(folder, name)) else alt)
    return tifffile.imread(path).astype(np.float32)

def mosaic(folder, lats, lons, res=10):
    """Stitches 1x1 degree tiles into one array. Returns (array, lat of its south edge, lon of its west edge, samples per degree).
    res=10 is GLO-30, res=30 is GLO-90."""
    rows = []
    for lat in sorted(lats, reverse=True):  # north first
        row = []
        for lon in sorted(lons):
            name = f"Copernicus_DSM_COG_{res}_N{lat:02d}_00_E{lon:03d}_00_DEM.tif"
            row.append(tifffile.imread(os.path.join(folder, name)).astype(np.float32))
        n = min(t.shape[0] for t in row)
        rows.append(np.hstack([t[:n] if t.shape[1] == row[0].shape[1] else ndimage.zoom(t[:n], (1, row[0].shape[1] / t.shape[1]), order=1) for t in row]))
    return np.vstack(rows), min(lats), min(lons)

def resample(tile, tlat, tlon, lat0, lat1, lon0, lon1, cell=None, ntiles=(1, 1)):
    """Bicubic resample of the box to CELL-metre samples. Row 0 = north edge.
    For a mosaic, ntiles = (tiles down, tiles across)."""
    cell = cell or CELL
    rows_t, cols_t = tile.shape[0] / ntiles[0], tile.shape[1] / ntiles[1]  # samples per degree
    mlat = (lat0 + lat1) / 2
    width = (lon1 - lon0) * 111320 * math.cos(math.radians(mlat))
    height = (lat1 - lat0) * 110574
    cols, rows = int(round(width / cell)) + 1, int(round(height / cell)) + 1
    lats = lat1 - (np.arange(rows) / (rows - 1)) * (lat1 - lat0)
    lons = lon0 + (np.arange(cols) / (cols - 1)) * (lon1 - lon0)
    # Pixel centres: row r covers lat (tlat+ntiles) - (r+0.5)/rows_t
    rr = ((tlat + ntiles[0]) - lats) * rows_t - 0.5
    cc = (lons - tlon) * cols_t - 0.5
    R, C = np.meshgrid(rr, cc, indexing="ij")
    out = ndimage.map_coordinates(tile, [R, C], order=3, mode="nearest")
    return out.astype(np.float32), width, height

def detail(shape, seed, amp):
    """Fine fractal noise so 30 m data does not look perfectly smooth."""
    rng = np.random.default_rng(seed)
    acc = np.zeros(shape, np.float32)
    for octave, sigma in enumerate([12, 6, 3]):
        n = ndimage.gaussian_filter(rng.standard_normal(shape).astype(np.float32), sigma)
        n /= np.abs(n).max() + 1e-6
        acc += n * amp / (2 ** octave)
    return acc

def open_water(mask, min_cells):
    """Keeps water bodies that touch the map edge or are large; drops inland pockets
    (road cuts, quarries and hollows in the modern DEM that were dry land)."""
    lab, n = ndimage.label(mask)
    if n == 0:
        return mask
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    keep = [i + 1 for i in range(n) if (i + 1) in edge or sizes[i] >= min_cells]
    return np.isin(lab, keep)

def save(out_dir, ident, h, width, height, sea_level, extra):
    q = np.clip(np.round(h * 10), -32000, 32000).astype("<i2")
    q.tofile(os.path.join(out_dir, f"{ident}.bin"))
    meta = {"cols": h.shape[1], "rows": h.shape[0], "width": round(width, 1), "height": round(height, 1),
            "seaLevel": sea_level, "source": "Copernicus GLO-30 DEM (c) DLR/Airbus, ESA", **extra}
    with open(os.path.join(out_dir, f"{ident}.json"), "w") as f:
        json.dump(meta, f, indent=1)
    print(ident, h.shape, f"{width:.0f} x {height:.0f} m", "min", h.min(), "max", h.max())

def thermopylae(folder, out_dir):
    tile = load_tile(folder, 38, 22)
    box = dict(lat0=38.789, lat1=38.804, lon0=22.520, lon1=22.560)
    h, w, ht = resample(tile, 38, 22, **box)
    # Ancient coast: the Spercheios has since buried the pass under ~20 m of silt
    # and pushed the shore kilometres north. Ground below SHORE metres in the
    # modern DEM was sea in 480 BC, deepening away from the cliffs.
    SHORE = 17.0
    sea = open_water(h < SHORE, 20000)
    h = np.maximum(h, np.where(sea, -1e9, SHORE + 0.3))  # filled hollows sit just above the shore
    dist = ndimage.distance_transform_edt(sea) * CELL
    h = h - SHORE
    h += detail(h.shape, 1, 1.2) * (~sea)
    h[~sea] = np.maximum(h[~sea], 0.2)
    h[sea] = -np.minimum(0.5 + dist[sea] * 0.06, 18.0)
    h = ndimage.gaussian_filter(h, 0.8)
    # The cliffs. Herodotus (7.176) has a steep, unclimbable mountain on one side of the road and the sea on the other.
    # At 30 m a sample the DEM smooths the foot of that mountain into a ramp, so a scarp is put back along it, and the
    # pass closes in at the Middle Gate (about 100 m between cliff and sea at x = 1400). The line is a reconstruction.
    foot = np.interp(np.arange(h.shape[1]) * w / (h.shape[1] - 1),
                     [700, 900, 1050, 1150, 1250, 1320, 1400, 1450, 1490, 1540, 1600, 1660, 1760],
                     [1330, 1185, 1120, 1075, 1040, 1014, 1005, 1010, 1040, 1035, 990, 980, 1010])
    y = (np.arange(h.shape[0]) * ht / (h.shape[0] - 1))[:, None]
    rough = detail(h.shape, 11, 9.0)
    d = y - foot[None, :] + rough
    step = np.clip(d / 26.0, 0, 1)
    step = step * step * (3 - 2 * step)
    fade = np.interp(np.arange(h.shape[1]) * w / (h.shape[1] - 1), [700, 950, 1620, 1760], [0, 1, 1, 0])[None, :]
    h += 48.0 * step * fade * np.clip(1 - (d - 120) / 500.0, 0, 1)
    save(out_dir, "thermopylae", h, w, ht, 0.0, {"box": box, "ancientShoreAt": SHORE})

def peipus(folder, out_dir):
    tile = load_tile(folder, 58, 27)
    box = dict(lat0=58.180, lat1=58.198, lon0=27.575, lon1=27.625)
    h, w, ht = resample(tile, 58, 27, **box)
    LAKE = 28.0  # the DEM flattens the lake surface to ~27 m
    lake = h < LAKE
    lake = open_water(lake, 20000)
    h = np.maximum(h, np.where(lake, -1e9, LAKE + 0.2))
    dist = ndimage.distance_transform_edt(lake) * CELL
    h += detail(h.shape, 2, 0.6) * (~lake)
    h[lake] = LAKE - 0.4 - np.minimum(dist[lake] * 0.02, 4.0)
    h = ndimage.gaussian_filter(h, 0.8)
    save(out_dir, "peipus", h, w, ht, LAKE, {"box": box})

def slivnitsa(folder, out_dir):
    """Battle of Slivnitsa, 17-19 November 1885: the Slivnitsa basin, the ridge west of
    the town where the Bulgarian trenches ran, the Dragoman road and the Visker hills.
    8 m cells (the field is about 11 x 12 km). No water: the streams are too small for the DEM."""
    tile, tlat, tlon = mosaic(folder, [42], [22, 23])
    box = dict(lat0=42.785, lat1=42.895, lon0=22.93, lon1=23.07)
    h, w, ht = resample(tile, tlat, tlon, **box, cell=8.0, ntiles=(1, 2))
    h += detail(h.shape, 3, 0.8)
    h = ndimage.gaussian_filter(h, 0.6)
    save(out_dir, "slivnitsa", h, w, ht, -100.0, {"box": box})

def campaign1885(folder, out_dir):
    """The 1885 theatre of war, from Pirot to the Ottoman border near Haskovo, on the GLO-90 DEM.
    Drawn at 1:250 (one world metre = 250 real metres) so the whole campaign fits on one map;
    the heights stay in real metres. mapScale in the json tells the game."""
    tile, tlat, tlon = mosaic(folder, [41, 42, 43], [22, 23, 24, 25], res=30)
    box = dict(lat0=41.85, lat1=43.30, lon0=22.35, lon1=25.75)
    SCALE = 250.0
    h, w, ht = resample(tile, tlat, tlon, **box, cell=500.0, ntiles=(3, 4))
    h = ndimage.gaussian_filter(h, 0.5)
    save(out_dir, "campaign1885", h, w / SCALE, ht / SCALE, -100.0, {"box": box, "mapScale": SCALE, "source": "Copernicus GLO-90 DEM (c) DLR/Airbus, ESA"})

def desertsabre(folder, out_dir):
    """Operation Desert Sabre, 24-28 February 1991: southern Iraq, Kuwait and the Saudi border, on the GLO-90 DEM
    (tiles N28-N30 x E044-E048), drawn at 1:250. The sea (0 m in the DEM, touching the map edge) is sunk below sea level."""
    tile, tlat, tlon = mosaic(folder, [28, 29, 30], [44, 45, 46, 47, 48], res=30)
    box = dict(lat0=28.35, lat1=30.999, lon0=44.6, lon1=48.75)
    SCALE = 250.0
    h, w, ht = resample(tile, tlat, tlon, **box, cell=500.0, ntiles=(3, 5))
    sea = open_water(h <= 0.3, 400)
    h = ndimage.gaussian_filter(h, 0.5)
    h = np.where(sea, -4.0, np.maximum(h, 0.5))
    save(out_dir, "desertsabre", h, w / SCALE, ht / SCALE, 0.0, {"box": box, "mapScale": SCALE, "source": "Copernicus GLO-90 DEM (c) DLR/Airbus, ESA"})

def osowiec(folder, out_dir):
    """Osowiec fortress, 6 August 1915. The DEM barely shows the Biebrza, so it is carved in along an
    approximate course, with a gap for the Rudsky bridge (scenarios/osowiec.ts uses the same coordinates)."""
    tile = load_tile(folder, 53, 22)
    box = dict(lat0=53.455, lat1=53.505, lon0=22.56, lon1=22.68)
    h, w, ht = resample(tile, 53, 22, **box, cell=8.0)
    h += detail(h.shape, 4, 0.5)
    h = ndimage.gaussian_filter(h, 0.8)
    h = np.maximum(h - np.percentile(h, 3), 0.3)  # heights above the marsh
    river = [(7950, 300), (6600, 1500), (5600, 2500), (5000, 3100), (4500, 3800), (4000, 4600), (3600, 5500)]
    bridge = (5000, 3100)
    yy, xx = np.mgrid[0:h.shape[0], 0:h.shape[1]].astype(np.float32)
    xx *= w / (h.shape[1] - 1)
    yy *= ht / (h.shape[0] - 1)
    dist = np.full(h.shape, 1e9, np.float32)
    for (x1, y1), (x2, y2) in zip(river, river[1:]):
        t = np.clip(((xx - x1) * (x2 - x1) + (yy - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2), 0, 1)
        dist = np.minimum(dist, np.hypot(xx - x1 - t * (x2 - x1), yy - y1 - t * (y2 - y1)))
    wet = (dist < 35) & (np.hypot(xx - bridge[0], yy - bridge[1]) > 90)
    h[wet] = -2.0
    save(out_dir, "osowiec", h, w, ht, 0.0, {"box": box})

def shipka(folder, out_dir):
    """Shipka Pass, Stara Planina (Balkan Mountains), August 1877: the saddle, Mount St Nicholas
    (today Stoletov Peak) and the ridges either side, the road from Gabrovo (north) to Kazanlak (south).
    8 m cells, about 9.6 x 12 km. No water: the streams are too small for the DEM."""
    tile = load_tile(folder, 42, 25)
    box = dict(lat0=42.690, lat1=42.800, lon0=25.265, lon1=25.385)
    h, w, ht = resample(tile, 42, 25, **box, cell=8.0)
    h += detail(h.shape, 4, 1.0)
    h = ndimage.gaussian_filter(h, 0.6)
    save(out_dir, "shipka", h, w, ht, -100.0, {"box": box})

def salamis(folder, out_dir):
    """The straits of Salamis, September 480 BC: Salamis island (west), Mount Aigaleos (north-east), Psyttaleia.
    8 m cells, about 8.8 x 5.5 km. The quays and breakwaters of the modern port of Piraeus (thinner than about
    70 m) are taken back out of the water, and the sea is given a shelving bed, deep enough for ships."""
    tile = load_tile(folder, 37, 23)
    box = dict(lat0=37.925, lat1=37.975, lon0=23.505, lon1=23.605)
    h, w, ht = resample(tile, 37, 23, **box, cell=8.0)
    land = h > 0.6
    # Modern piers: thin fingers of land in the north-eastern harbour.
    opened = ndimage.binary_opening(land, structure=np.ones((9, 9)))
    north = np.zeros_like(land)
    north[: int(h.shape[0] * 0.42), int(h.shape[1] * 0.5):] = True
    land = np.where(north, opened, land)
    sea = ~land
    dist = ndimage.distance_transform_edt(sea) * 8.0
    h += detail(h.shape, 5, 0.8) * land
    h = np.where(sea, -np.minimum(3.0 + dist * 0.35, 22.0), np.maximum(h, 0.6))
    h = ndimage.gaussian_filter(h, 0.6)
    save(out_dir, "salamis", h, w, ht, 0.0, {"box": box})

def jerusalem(folder, out_dir):
    """Jerusalem, 15 July 1099: the walled city, Mount Zion to the south, the Kidron valley and the Mount of Olives
    to the east. 4 m cells, about 2.8 x 2.4 km. The modern DEM is a surface model with today's buildings in it,
    so it is smoothed hard (about 10 m) to leave only the hills and valleys."""
    tile = load_tile(folder, 31, 35)
    box = dict(lat0=31.7665, lat1=31.7885, lon0=35.218, lon1=35.248)
    h, w, ht = resample(tile, 31, 35, **box)
    h = ndimage.gaussian_filter(h, 2.5)
    h += detail(h.shape, 6, 0.5)
    h = ndimage.gaussian_filter(h, 0.6)
    save(out_dir, "jerusalem", h, w, ht, -100.0, {"box": box})

def near_line(shape, w, ht, line):
    """Distance in metres from every sample to a polyline given in metres."""
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    xx *= w / (shape[1] - 1)
    yy *= ht / (shape[0] - 1)
    dist = np.full(shape, 1e9, np.float32)
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        t = np.clip(((xx - x1) * (x2 - x1) + (yy - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2), 0, 1)
        dist = np.minimum(dist, np.hypot(xx - x1 - t * (x2 - x1), yy - y1 - t * (y2 - y1)))
    return dist

def cannae(folder, out_dir):
    """Cannae, 2 August 216 BC: the plain of the Aufidus (today Ofanto) below the hill of Cannae, drawn at 1:4.
    The river has moved since. Its modern bed is smoothed away and an ancient one is carved in further from the hill,
    along old channel marks, so that the armies fit between river and hills as Polybius describes. The course is a guess."""
    SCALE = 4.0
    tile = load_tile(folder, 41, 16)
    box = dict(lat0=41.285, lat1=41.345, lon0=16.09, lon1=16.19)
    h, w, ht = resample(tile, 41, 16, **box, cell=8.0)
    # Banks, roads and trees of today: opened away on the plain, but not on the scarp and the hill.
    flat = ndimage.gaussian_filter(ndimage.median_filter(h, 25), 6)
    steep = ndimage.gaussian_filter((ndimage.gaussian_gradient_magnitude(flat, 3) > 0.5).astype(np.float32), 10)
    k = np.clip(steep * 4, 0, 1)
    h = flat * (1 - k) + ndimage.gaussian_filter(h, 1.2) * k
    h = h - np.percentile(h, 0.5) + 2.0
    h += detail(h.shape, 7, 0.4)
    river = [(-100, 6500), (500, 5900), (900, 5250), (1500, 4900), (2250, 4350), (2700, 3650), (3500, 3150), (3950, 2500), (4700, 2150), (5400, 1500), (6300, 1350), (7100, 850), (8500, 700)]
    river = list(zip(*splev(np.linspace(0, 1, 60), splprep(np.array(river, float).T, s=0)[0])))
    d = near_line(h.shape, w, ht, river)
    d += ndimage.gaussian_filter(np.random.default_rng(8).standard_normal(h.shape), 9) * 220
    h -= 1.6 * np.clip(1 - (d - 40) / 160, 0, 1)
    h = np.maximum(h, 0.4)
    h[d < 42] = -2.0
    save(out_dir, "cannae", h, w / SCALE, ht / SCALE, 0.0, {"box": box, "mapScale": SCALE})

def gaugamela(folder, out_dir):
    """Gaugamela, 1 October 331 BC: the plain by Karamlesh east of Mosul, at the foot of Jebel Maqlub, drawn at 1:5.
    The exact site is disputed. Smoothed, because the fields and villages in the surface model are modern."""
    SCALE = 5.0
    tile = load_tile(folder, 36, 43)
    box = dict(lat0=36.27, lat1=36.345, lon0=43.34, lon1=43.46)
    h, w, ht = resample(tile, 36, 43, **box, cell=12.0)
    h = ndimage.gaussian_filter(ndimage.median_filter(h, 21), 3.0)
    h += detail(h.shape, 9, 0.6)
    save(out_dir, "gaugamela", h, w / SCALE, ht / SCALE, -100.0, {"box": box, "mapScale": SCALE})

def omaha(folder, out_dir):
    """Omaha Beach, 6 June 1944: the coast between Pointe de la Percee and Colleville, drawn at 1:2.5.
    The elevation model shows high water, so the tidal flat of H-hour (low tide, about 300 m of sand) is added in front of it."""
    SCALE = 2.5
    tile = load_tile(folder, 49, -1)
    box = dict(lat0=49.348, lat1=49.393, lon0=-0.92, lon1=-0.80)
    h, w, ht = resample(tile, 49, -1, **box, cell=8.0)
    land = open_water(h > 0.6, 4000)
    out = ndimage.distance_transform_edt(~land) * 8.0  # metres seaward of the high water line
    h = ndimage.gaussian_filter(np.where(land, np.maximum(h, 3.0), 3.0), 0.9)
    h += detail(h.shape, 10, 0.5) * land
    beach = 3.0 - out / 300 * 2.6
    sea = -np.minimum(1.0 + (out - 300) * 0.012, 14.0)
    h = np.where(land, np.maximum(h, 3.0), np.where(out < 300, beach, sea))
    save(out_dir, "omaha", h, w / SCALE, ht / SCALE, 0.0, {"box": box, "mapScale": SCALE})

MAPS = {"cannae": cannae, "gaugamela": gaugamela, "omaha": omaha, "jerusalem": jerusalem, "salamis": salamis, "shipka": shipka, "osowiec": osowiec, "desertsabre": desertsabre, "thermopylae": thermopylae, "peipus": peipus, "slivnitsa": slivnitsa, "campaign1885": campaign1885}

if __name__ == "__main__":
    folder = sys.argv[1] if len(sys.argv) > 1 else "."
    out = os.path.join(os.path.dirname(__file__), "..", "public", "data")
    os.makedirs(out, exist_ok=True)
    for name in (sys.argv[2:] or list(MAPS)):
        MAPS[name](folder, out)
