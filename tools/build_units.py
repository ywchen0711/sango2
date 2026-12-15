# python tools/build_units.py <Ninja Adventure pack dir> — builds img/units.png: battle sprites from the CC0
# "Ninja Adventure" pack (pixel-boy, https://pixel-boy.itch.io/ninja-adventure-asset-pack), with weapons, horses and team colours.
# Atlas: one row per unit type, 4 cells of 32x24 per row: [blue walk 0, blue walk 1, red walk 0, red walk 1]; feet at y 23.
import sys, colorsys
from PIL import Image
P = sys.argv[1]
A = lambda p: Image.open(P + '/' + p).convert('RGBA')
C = 24; CW = 32   # cells are 32 wide, 24 tall (riders need the room)
TYPES = [  # type, character, hue range that carries the team colour, weapon, mounted
    ('spear', 'SamuraiRed', ['grey', (330, 20)], 'Lance', False),
    ('archer', 'FighterWhite', 'grey', 'Bow', False),
    ('cavalry', 'Knight', 'grey', 'Lance', True),
    ('general', 'Samurai', (330, 20), 'Sword', True),
    ('rattan', 'Villager2', None, 'Club', False),
    ('sorcerer', 'SorcererOrange', None, 'MagicWand', False),
    ('assassin', 'NinjaGray', None, 'Sai', False),
]
TEAM = [215, 2]   # blue, red

def recolor(im, rng, hue):
    if not rng: return im
    if isinstance(rng, list):
        for r in rng: im = recolor(im, r, hue)
        return im
    im = im.copy(); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a < 128: continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255); hd = h * 360
            if rng == 'grey':   # grey or white clothes below the head take the team colour
                if y >= 8 and s < 0.3 and 0.3 < v < 0.97:
                    r2, g2, b2 = colorsys.hsv_to_rgb(hue / 360, 0.6, min(1, v * 0.95))
                    px[x, y] = (int(r2 * 255), int(g2 * 255), int(b2 * 255), a)
                continue
            inr = (hd >= rng[0] or hd <= rng[1]) if rng[0] > rng[1] else rng[0] <= hd <= rng[1]
            if inr and s > 0.45 and v > 0.25:
                r2, g2, b2 = colorsys.hsv_to_rgb(hue / 360, min(1, s * (0.95 if hue > 100 else 1)), v * (1.08 if hue > 100 else 1))
                px[x, y] = (int(min(1, r2) * 255), int(min(1, g2) * 255), int(min(1, b2) * 255), a)
    return im

def weapon(name):
    for f in ('SpriteInHand.png', 'Sprite.png'):
        try: return A('Items/WeaponCharacter/%s/%s' % (name, f))
        except FileNotFoundError: pass

def team_marker(cell, hue, x, y):  # a little pennant so every unit shows its side
    r, g, b = [int(c * 255) for c in colorsys.hsv_to_rgb(hue / 360, 0.75, 0.9)]
    d, e, f = [int(c * 255) for c in colorsys.hsv_to_rgb(hue / 360, 0.8, 0.55)]
    px = cell.load()
    for yy in range(4): px[x, y + yy] = (60, 40, 30, 255)
    for i, (xx, yy) in enumerate([(1, 0), (2, 0), (3, 0), (1, 1), (2, 1), (1, 2)]): px[x + xx, y + yy] = (r, g, b, 255) if i < 4 else (d, e, f, 255)

# a side-view horse drawn for this game in the pack's style (dark outline, two tones): 22x14, two strides
HORSE = [
 '.......................oo.o...',
 '......................ommbo...',
 '.....................ommbbboo.',
 '....................ommbbbbbbo',
 '...................ommbbebbbbo',
 '..oo..............ommbbbooooo.',
 '.ommoooooooooooooommbbbo......',
 'omm.obbbbbbbbbbbbbbbbbbo......',
 'om..obbbbbbbbbbbbbbbbbBo......',
 'o...obbbbbbbbbbbbbbbbBBo......',
 '....oBbbbbbbbbbbbbbbBBo.......',
 '....oBBBBBBBBBBBBBBBBo........']
LEGS = [[
 '.....ob.ob.........ob.ob......',
 '.....ob.ob.........ob.ob......',
 '.....hh.hh.........hh.hh......'], [
 '....ob...ob.......ob...ob.....',
 '...ob.....ob.....ob.....ob....',
 '...hh.....hh.....hh.....hh....']]
def horse_img(f, body=(138, 92, 54), shade=(94, 60, 36)):
    pal = {'o': (34, 24, 20), 'b': body, 'B': shade, 'm': (40, 28, 22), 'h': (26, 18, 14), 'e': (20, 14, 12)}
    rows = HORSE + LEGS[f]; im = Image.new('RGBA', (30, len(rows)), (0, 0, 0, 0)); px = im.load()
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch in pal: px[x, y] = pal[ch] + (255,)
    return im
hw = 30
horse_b = A('Actor/Animal/Horse/SpriteSheetBlackSide.png')
out = Image.new('RGBA', (CW * 4, C * len(TYPES)), (0, 0, 0, 0))
for row, (ty, ch, rng, wp, mounted) in enumerate(TYPES):
    walk = A('Actor/Character/%s/SeparateAnim/Walk.png' % ch)
    W = weapon(wp)
    for side in (0, 1):
        for f in (0, 1):
            cell = Image.new('RGBA', (CW, C), (0, 0, 0, 0))
            body = recolor(walk.crop((3 * 16, (f * 2) * 16, 3 * 16 + 16, (f * 2) * 16 + 16)), rng, TEAM[side])
            if mounted:
                hs = horse_img(f, *(((96, 96, 104), (64, 64, 72)) if ty == 'general' and side == 1 else ((214, 208, 196), (160, 152, 140)) if ty == 'general' else ((138, 92, 54), (94, 60, 36))))
                rider = body.crop((0, 0, 16, 11))
                cell.alpha_composite(hs, (1, 9))                # the horse first, the rider sits on its back
                w2 = W.rotate(-35, expand=True) if ty == 'cavalry' else W
                cell.alpha_composite(w2, (CW - w2.width - 2, 0) if ty == 'cavalry' else (20, 4))
                cell.alpha_composite(rider, (6, 5))
                r_, g_, b_ = [int(c * 255) for c in colorsys.hsv_to_rgb(TEAM[side] / 360, 0.75, 0.85)]
                d_, e_, f_ = [int(c * 255) for c in colorsys.hsv_to_rgb(TEAM[side] / 360, 0.8, 0.5)]
                bp = cell.load()
                for xx in range(9, 18):
                    for yy in range(16, 19): bp[xx, yy] = (r_, g_, b_, 255) if yy < 18 else (d_, e_, f_, 255)
            else:
                if ty == 'archer': w2 = W.rotate(90, expand=True); cell.alpha_composite(w2, (17, 9))
                if ty in ('rattan', 'sorcerer', 'assassin'): cell.alpha_composite(W, (20, 9 - (f % 2)))   # held low, behind: the face stays visible
                cell.alpha_composite(body, (8, 8 - (f % 2)))
                if ty == 'spear': cell.alpha_composite(W, (18, 1 - (f % 2)))
            team_marker(cell, TEAM[side], 5 if not mounted else 2, 6 if not mounted else 3)
            out.alpha_composite(cell, ((side * 2 + f) * CW, row * C))
out.save(sys.argv[2] if len(sys.argv) > 2 else 'img/units.png')
print('types', [t[0] for t in TYPES])
