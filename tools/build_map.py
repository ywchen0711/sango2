# python tools/build_map.py <dem dir> <Ninja Adventure pack dir>
# Builds the world map art from open data and CC0 art:
#   img/worldmap.png  500x400 pixel map: real elevation (AWS Terrain Tiles / Terrarium, open data), rivers and lakes
#                     from Natural Earth (public domain), mountains and trees from the Ninja Adventure pack (CC0, pixel-boy).
#                     Sea pixels have alpha 254 so the game can tell land from sea.
#   img/mapicons.png  city / capital / pass icons cut from the same pack.
# The map uses the game's own projection: x = (lon - 97) * 17, y = (43 - lat) * 16.5 (half of world.js's 1000x800).
import sys, math, json, re, random
random.seed(3)
from PIL import Image, ImageDraw
DEM, NA = sys.argv[1], sys.argv[2]
W, H = 500, 400
lon_of = lambda x: 97 + (x + 0.5) / 17
lat_of = lambda y: 43 - (y + 0.5) / 16.5
X = lambda lon: (lon - 97) * 17
Y = lambda lat: (43 - lat) * 16.5

# ---- elevation from the zoom-5 Terrarium tiles x 24..27, y 11..14 ----
tiles = {}
for tx in range(24, 28):
    for ty in range(11, 15):
        tiles[(tx, ty)] = Image.open('%s/t_6_%d_%d.png' % (DEM, tx, ty)).convert('RGB').load()
def elev(lon, lat):
    n = 32
    fx = (lon + 180) / 360 * n
    lr = math.radians(lat)
    fy = (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n
    tx, ty = int(fx), int(fy)
    px = tiles.get((tx, ty))
    if px is None: return -100
    r, g, b = px[min(255, int((fx - tx) * 256)), min(255, int((fy - ty) * 256))]
    return r * 256 + g + b / 256 - 32768
E = [[0.0] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        # average a few samples: the map is coarser than the data
        s = 0
        for dx, dy in ((-0.25, -0.25), (0.25, -0.25), (-0.25, 0.25), (0.25, 0.25)):
            s += elev(lon_of(x + dx), lat_of(y + dy))
        E[y][x] = s / 4

# ---- lakes and rivers (Natural Earth) ----
def feats(path):
    return json.load(open(path, encoding='utf-8'))['features']
def inbox(coords):
    return any(95 < c[0] < 128 and 17 < c[1] < 45 for c in coords)
water = Image.new('L', (W, H), 0); wd = ImageDraw.Draw(water)
for f in feats(DEM + '/lakes.json'):
    g = f['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for p in polys:
        ring = p[0]
        if inbox(ring): wd.polygon([(X(a), Y(b)) for a, b in ring], fill=255)
riv = Image.new('L', (W, H), 0); rd = ImageDraw.Draw(riv)
for f in feats(DEM + '/rivers.json'):
    pr = f['properties']; g = f['geometry']
    if not g: continue
    lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    rank = pr.get('scalerank', 9); name = (pr.get('name') or '') + (pr.get('name_en') or '')
    if rank > 6: continue
    big = any(k in name for k in ('Yangtze', 'Chang', 'Huang', 'Yellow'))
    for ln in lines:
        if inbox(ln): rd.line([(X(a), Y(b)) for a, b in ln], fill=255, width=2 if big else 1)
WA, RV = water.load(), riv.load()

# ---- colours: the Ninja Adventure world-map palette ----
SEA, SHALLOW, DEEP, FOAM = (100, 176, 208), (136, 204, 222), (80, 148, 190), (196, 232, 240)
CLIFF, CLIFF2 = (206, 124, 70), (150, 84, 52)
RIVER = (104, 180, 214)
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
def sstep(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a))); return t * t * (3 - 2 * t)
def land_colour(e, lon, lat, x, y):
    th = (BAYER[y % 4][x % 4] + 0.5) / 16
    if e > 4600: return (238, 238, 246)
    if e > 3400: return (170, 150, 128)
    if e > 2200: return (178, 136, 98)
    # dryness: the loess and steppe of the north west fade in smoothly (dithered, like pixel art)
    dry = sstep(34.5, 39.5, lat) * (0.35 + 0.65 * sstep(116, 104, lon)) + sstep(39.5, 42, lat) * 0.5
    if e > 600 and dry > th: return (226, 200, 138) if e > 1000 and dry > 0.7 else (214, 186, 120)
    south = sstep(32, 29, lat)
    if e > 1200: return (150, 160, 84)
    if e > 300: return (96, 156, 70) if south > th else (122, 176, 74)
    return (150, 200, 84) if dry * 0.7 < th else (196, 196, 112)
img = Image.new('RGBA', (W, H)); P = img.load()
sea = [[E[y][x] <= 0 or WA[x, y] > 127 for x in range(W)] for y in range(H)]
for y in range(H):
    for x in range(W):
        lon, lat = lon_of(x), lat_of(y)
        if sea[y][x]:
            lake = WA[x, y] > 127 and E[y][x] > 0
            near = any(0 <= x + dx < W and 0 <= y + dy < H and not sea[y + dy][x + dx] for dx in (-2, -1, 0, 1, 2) for dy in (-2, -1, 0, 1, 2))
            c = SHALLOW if near else (DEEP if E[y][x] < -1500 else SEA)
            if lake: c = SEA
            if not near and random.random() < 0.006: c = FOAM      # little wave marks
            P[x, y] = c + (254,)
            continue
        e = E[y][x]
        c = land_colour(e, lon, lat, x, y)
        # hill shading from the slope, lit from the upper left, in three steps
        ex = E[y][min(W - 1, x + 1)] - E[y][max(0, x - 1)]
        ey = E[min(H - 1, y + 1)][x] - E[max(0, y - 1)][x]
        sh = -(ex + ey) / 900.0
        k = 1.1 if sh > 0.35 else 0.86 if sh < -0.35 else 1.0
        c = tuple(max(0, min(255, int(v * k))) for v in c)
        if RV[x, y] > 127: c = RIVER
        P[x, y] = c + (255,)
# cliffs on the south side of the coast, as on the pack's islands
for y in range(H - 1, 0, -1):
    for x in range(W):
        if sea[y][x] and not sea[y - 1][x] and WA[x, y] <= 127:
            P[x, y - 1] = CLIFF + (255,)
            if y - 2 >= 0 and not sea[y - 2][x]: pass
            P[x, y] = CLIFF2 + (254,)

# ---- decorations from the CC0 tileset: mountains on high ground, trees in the green south ----
TS = Image.open(NA + '/Backgrounds/Tilesets/TilesetWorldMap.png').convert('RGBA')
cut = lambda c, r, w=1, h=1: TS.crop((c * 16, r * 16, (c + w) * 16, (r + h) * 16))
M_BROWN = [cut(14, 10), cut(15, 10)]
M_SNOW = [cut(14, 13), cut(15, 13)]
M_GREEN = [cut(25, 3), cut(26, 3), cut(25, 5), cut(26, 5), cut(25, 6)]
T_ROUND, T_PINE, T_PALM, T_CLUSTER = cut(20, 11), cut(23, 10), cut(22, 10), cut(21, 11)
src = open(sys.argv[3] if len(sys.argv) > 3 else 'js/world.js', encoding='utf-8').read()
nodes = [(X(float(a)), Y(float(b))) for a, b in re.findall(r"\['\w+', '[^']+', ([\d.]+), ([\d.]+),", src)]
random.seed(7)
placed = []
def free(x, y, r):
    if any((x - a) ** 2 + (y - b) ** 2 < 22 ** 2 for a, b in nodes): return False
    return all((x - a) ** 2 + (y - b) ** 2 >= r * r for a, b in placed)
cands = []
for y in range(8, H - 4, 3):
    for x in range(6, W - 10, 3):
        if sea[y][x]: continue
        e = E[y][x]; lat = lat_of(y)
        if e > 4400 and random.random() < 0.35: cands.append((random.random() * 0.5, x, y, random.choice(M_SNOW)))
        elif e > 2300 and random.random() < 0.45: cands.append((random.random() * 0.6 + 0.2, x, y, random.choice(M_BROWN)))
        elif e > 900 and abs(E[y][min(W - 1, x + 3)] - E[y][max(0, x - 3)]) + abs(E[min(H - 1, y + 3)][x] - E[max(0, y - 3)][x]) > 900:
            cands.append((random.random() * 0.6 + 0.3, x, y, random.choice(M_GREEN)))
        elif lat < 31.5 and 150 < e < 1400 and random.random() < 0.10:
            cands.append((random.random() + 0.6, x, y, T_PALM if lat < 23.5 else random.choice([T_ROUND, T_CLUSTER, T_ROUND])))
        elif lat > 40 and e < 1500 and random.random() < 0.05:
            cands.append((random.random() + 0.8, x, y, T_PINE))
cands.sort()
deco = []
for pri, x, y, sp in cands:
    r = 17 if sp in M_SNOW + M_BROWN else 12
    if free(x, y, r) and len(placed) < 430:
        placed.append((x, y)); deco.append((y, x, sp))
for y, x, sp in sorted(deco, key=lambda d: d[0]):   # back to front
    tmp = Image.new('RGBA', (W, H)); tmp.alpha_composite(sp, (int(x - 8), int(y - 13)))
    img = Image.alpha_composite(img, tmp) if False else img
    img.alpha_composite(sp, (int(x - 8), int(y - 13)))
# keep the sea flag in the alpha channel (decorations never cover the sea much, but make sure)
PP = img.load()
for y in range(H):
    for x in range(W):
        r, g, b, a = PP[x, y]
        PP[x, y] = (r, g, b, 254 if sea[y][x] else 255)
img.save('img/worldmap.png')

# ---- icons: village, town, castle, capital, pass ----
ic = Image.new('RGBA', (16 * 7, 32))
ic.alpha_composite(cut(19, 6), (0, 16))            # 0 village: red-roof house
ic.alpha_composite(cut(22, 4, 1, 2), (16, 0))      # 1 town: sand castle
ic.alpha_composite(cut(19, 7, 2, 1), (32, 16))     # 2 capital: red palace (32 wide)
ic.alpha_composite(cut(19, 5), (32, 0))            #   and its roof
ic.alpha_composite(cut(24, 4, 1, 2), (64, 0))      # 3 pass: grey fortress
ic.alpha_composite(cut(20, 8, 1, 2), (80, 0))      # 4 camp: tents
ic.alpha_composite(cut(23, 3, 1, 1), (96, 16))     # 5 tower
ic.save('img/mapicons.png')
print('decorations', len(deco))
