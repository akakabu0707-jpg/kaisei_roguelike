"""Hand-authored low-resolution sprites and battlefield for Ashen Vow.

All shapes are drawn on the native pixel grid. The browser scales them with
nearest-neighbor sampling. No high-resolution raster is reduced to make these.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import random

ROOT = Path(__file__).resolve().parents[1]
INK = '#11151d'
IRON = '#344149'
MID = '#586b73'
LIGHT = '#9baaa9'
SALT = '#d0c4aa'
RUST = '#8b6250'
SEA = '#54818b'
DEEP = '#25353e'
BONE = '#b4bdaf'


def poly(d, pts, color, border=INK):
    d.polygon(pts, fill=color)
    if border:
        d.line(pts + [pts[0]], fill=border, width=1)


def limb(d, pts, color=MID, width=6):
    d.line(pts, fill=INK, width=width + 2, joint='curve')
    d.line(pts, fill=color, width=width, joint='curve')
    for x, y in pts[1:-1]:
        d.point((x-1, y-1), fill=LIGHT)


def armor(d, x, y, enemy=False, lean=0):
    base = DEEP if enemy else IRON
    middle = SEA if enemy else MID
    highlight = BONE if enemy else LIGHT
    poly(d, [(x-9,y),(x+8,y),(x+11,y+11),(x+5,y+19),(x-6,y+19),(x-11,y+11)], base)
    poly(d, [(x-7,y+2),(x+6,y+2),(x+5,y+12),(x,y+15),(x-6,y+11)], middle, None)
    d.line([(x-6,y+3),(x+4,y+2)], fill=highlight, width=1)
    d.line([(x-4,y+8),(x+2,y+10)],fill=highlight,width=1)
    d.point((x-6,y+16),fill=SALT)
    d.line([(x,y+4),(x,y+13)], fill=IRON if enemy else DEEP, width=2)
    d.rectangle((x-8,y+17,x+8,y+21), fill=INK)
    d.line([(x-6,y+18),(x+5,y+18)], fill=RUST, width=2)
    for rx in (x-5,x+5):d.point((rx,y+19),fill=SALT)
    poly(d, [(x-8,y-2),(x-13,y+1),(x-14,y+6),(x-8,y+7),(x-5,y+1)], middle)
    poly(d, [(x+8,y-2),(x+13,y+1),(x+14,y+6),(x+8,y+7),(x+5,y+1)], middle)
    # Helmet and the small, dark face slit remain consistent across poses.
    poly(d, [(x-6,y-15),(x+3,y-17),(x+7,y-12),(x+7,y-3),(x+3,y),(x-6,y-3),(x-8,y-10)], base)
    d.line([(x-5,y-13),(x+2,y-15),(x+5,y-12)], fill=highlight, width=1)
    d.rectangle((x-5,y-8,x+5,y-6), fill=INK)
    d.point((x+4,y-7), fill=SEA if enemy else SALT)
    if enemy:
        d.point((x-8,y+8), fill=SALT)
        d.point((x+8,y+11), fill=SALT)
        d.line([(x-6,y+14),(x-4,y+17)],fill=BONE)
    else:
        d.point((x-7,y+10), fill=SALT)
        d.point((x+5,y+15), fill=RUST)


def sword(d, grip, tip, enemy=False, thick=4):
    gx,gy=grip;tx,ty=tip
    blade = BONE if enemy else LIGHT
    dx,dy=tx-gx,ty-gy
    length=max(1,(dx*dx+dy*dy)**.5)
    px,py=-dy/length*thick/2,dx/length*thick/2
    start=(gx+dx*.27,gy+dy*.27)
    poly(d, [(int(start[0]+px),int(start[1]+py)),(int(tx-dx*.09+px),int(ty-dy*.09+py)),(tx,ty),(int(tx-dx*.09-px),int(ty-dy*.09-py)),(int(start[0]-px),int(start[1]-py))], IRON if enemy else MID)
    d.line([start,(tx-dx*.1,ty-dy*.1)],fill=blade,width=1)
    limb(d, [(gx-5,gy-3),(gx+dx*.24,gy+dy*.24)], RUST if enemy else IRON, 2)
    d.line([(gx-3,gy-6),(gx+4,gy+4)],fill=SALT,width=2)


def hero(pose):
    im=Image.new('RGBA',(64,64));d=ImageDraw.Draw(im)
    if pose=='dead':
        poly(d,[(7,47),(15,42),(44,46),(49,52),(31,57),(10,55)],IRON)
        poly(d,[(40,43),(48,42),(53,48),(51,54),(43,54)],MID)
        d.line([(44,47),(51,47)],fill=INK,width=2)
        limb(d,[(18,49),(12,56)],MID,6)
        limb(d,[(30,49),(25,57)],MID,6)
        sword(d,(37,52),(62,58),thick=3)
        return im
    if pose=='hit':
        x,y=22,25
        limb(d,[(x-5,y+17),(16,48),(12,57)],MID,7)
        limb(d,[(x+5,y+17),(32,47),(36,57)],MID,7)
        armor(d,x,y)
        # Head and chest visibly lean back while both hands hold the weapon.
        poly(d,[(10,12),(17,8),(22,10),(25,17),(20,23),(13,19)],IRON)
        d.line([(13,15),(21,17)],fill=INK,width=2)
        limb(d,[(12,28),(23,34),(31,38)],MID,5)
        limb(d,[(32,29),(34,34),(35,39)],MID,5)
        d.rectangle((28,36,37,40),fill=IRON)
        sword(d,(35,39),(54,59),thick=4)
    elif pose=='attack':
        x,y=29,24
        limb(d,[(x-6,y+17),(14,48),(10,57)],MID,7)
        limb(d,[(x+5,y+17),(41,48),(45,57)],MID,7)
        armor(d,x,y)
        limb(d,[(x-10,y+3),(28,30),(36,31)],MID,5)
        limb(d,[(x+10,y+3),(38,28),(40,30)],MID,5)
        d.rectangle((34,28,41,32),fill=IRON)
        sword(d,(39,30),(63,27),thick=5)
        d.line([(23,22),(19,24)],fill=SALT)
    else:
        x,y=27,25
        limb(d,[(x-6,y+17),(17,48),(13,58)],MID,7)
        limb(d,[(x+5,y+17),(36,48),(41,58)],MID,7)
        armor(d,x,y)
        limb(d,[(x-10,y+3),(27,31),(34,35)],MID,5)
        limb(d,[(x+10,y+3),(37,31),(38,36)],MID,5)
        d.rectangle((31,33,40,37),fill=IRON)
        sword(d,(37,35),(60,52),thick=5)
    for px,py in [(11,58),(35,58)]:d.line([(px,py),(px+9,py)],fill=INK,width=2)
    for xx,yy in [(17,46),(35,45)]:
        d.line([(xx-3,yy),(xx+3,yy)],fill=LIGHT,width=1)
        d.point((xx,yy+7),fill=RUST)
    return im


def enemy(pose):
    im=Image.new('RGBA',(72,68));d=ImageDraw.Draw(im)
    x,y=(37,25) if pose!='hit' else (44,26)
    if pose=='hit':
        limb(d,[(x-6,y+17),(27,53),(22,63)],SEA,8)
        limb(d,[(x+6,y+17),(57,52),(63,63)],SEA,8)
        armor(d,x,y,True)
        poly(d,[(40,5),(48,3),(56,9),(54,19),(48,20),(41,16)],DEEP)
        d.line([(41,13),(52,15)],fill=INK,width=3)
        limb(d,[(x-11,y+4),(32,34),(27,38)],SEA,6)
        limb(d,[(x+11,y+4),(44,36),(34,39)],SEA,6)
        d.rectangle((26,37,35,41),fill=IRON)
        sword(d,(31,39),(5,63),True,6)
    elif pose=='attack':
        x,y=31,24
        limb(d,[(x-7,y+19),(17,51),(10,63)],SEA,8)
        limb(d,[(x+7,y+19),(52,52),(60,63)],SEA,8)
        armor(d,x,y,True)
        limb(d,[(x-12,y+5),(26,32),(18,32)],SEA,6)
        limb(d,[(x+12,y+5),(33,29),(21,31)],SEA,6)
        d.rectangle((15,29,25,34),fill=IRON)
        sword(d,(19,31),(1,26),True,7)
    else:
        limb(d,[(x-8,y+19),(24,52),(17,63)],SEA,8)
        limb(d,[(x+8,y+19),(49,51),(56,63)],SEA,8)
        armor(d,x,y,True)
        limb(d,[(x-11,y+4),(31,35),(25,38)],SEA,6)
        limb(d,[(x+11,y+4),(40,34),(28,40)],SEA,6)
        d.rectangle((22,36,32,42),fill=IRON)
        sword(d,(27,39),(3,59),True,6)
    for px in (13,54):d.line([(px,63),(px+8,63)],fill=INK,width=2)
    for xx,yy in [(24,52),(51,50)]:
        d.line([(xx-3,yy),(xx+3,yy)],fill=BONE,width=1)
        d.point((xx,yy+6),fill=SALT)
    return im


def battlefield():
    random.seed(7)
    im=Image.new('RGB',(192,160), '#172933');d=ImageDraw.Draw(im)
    # The sea is seen from beneath, held above the dry kingdom.
    for y in range(0,61,8):
        c=['#122d39','#193b47','#21515a','#2b6168','#2c5b60','#24494f','#1b393f','#1a3039'][y//8]
        d.rectangle((0,y,191,y+7),fill=c)
    for i in range(28):
        y=random.randrange(4,52);x=random.randrange(0,190);w=random.randrange(6,27)
        d.line([(x,y),(min(191,x+w),y)],fill='#457983' if i%3 else '#779696',width=1)
    # The seal line carries foam and a dark fissure.
    d.line([(0,52),(22,54),(41,51),(67,53),(88,50),(111,54),(135,51),(165,52),(191,49)],fill='#c0bda3',width=2)
    d.line([(0,56),(25,58),(47,55),(72,57),(95,55),(128,58),(158,56),(191,54)],fill='#0d1a24',width=3)
    for i in range(12):
        x=random.randrange(5,187);y=random.randrange(61,95)
        d.line([(x,y),(x+1,y+4)],fill='#879b91',width=1)
        d.point((x+2,y+7),fill='#5e6f6e')
    # Distant royal city, erected on the exposed seabed.
    d.polygon([(0,104),(19,95),(40,101),(57,85),(75,95),(94,80),(113,87),(135,77),(157,93),(177,83),(191,91),(191,123),(0,123)],fill='#28363b')
    for x,h,w in [(13,25,9),(37,36,12),(64,46,14),(91,59,15),(124,43,13),(157,34,10)]:
        d.rectangle((x,116-h,x+w,116),fill='#30383a',outline=INK)
        d.rectangle((x+2,113-h,x+w-2,116-h),fill='#49504a')
        if h>40:d.polygon([(x+4,116-h),(x+w//2,108-h),(x+w-4,116-h)],fill='#343b39')
        for yy in range(116-h+7,113,10):d.point((x+w//2,yy),fill='#8d866d')
    d.rectangle((0,113,191,120),fill='#4b5148')
    d.line([(0,113),(191,113)],fill='#737968',width=1)
    # Exposed seabed, salt veins and shell-like deposits.
    d.rectangle((0,121,191,159),fill='#665c4c')
    for y in [124,133,143,155]:d.line([(0,y),(191,y)],fill='#343c3b',width=2)
    for x,y in [(18,125),(49,126),(76,125),(109,126),(141,125),(175,126),(34,135),(68,135),(119,135),(157,135),(14,145),(58,146),(94,145),(139,145),(180,145)]:
        d.line([(x,y),(x+3,y+5)],fill='#373c3b',width=1)
    for i in range(80):
        x=random.randrange(192);y=random.randrange(121,160)
        d.point((x,y),fill='#817562' if i%3 else '#a19476')
    for x,y in [(6,116),(31,118),(173,118),(188,116)]:
        d.polygon([(x-2,y+5),(x,y),(x+1,y+5),(x+4,y+7),(x-4,y+7)],fill='#bec1a2')
    # Tiny shapes falling from the sea above, kept ambiguous at this distance.
    for x,y in [(34,71),(146,64),(177,83)]:
        d.rectangle((x,y,x+1,y+2),fill='#a3b0a2')
        d.line([(x,y+3),(x-1,y+5)],fill='#8a9b93')
        d.line([(x+1,y+3),(x+2,y+5)],fill='#8a9b93')
    return im



def card_icon(kind):
    im=Image.new('RGB',(48,36),'#192b34');d=ImageDraw.Draw(im)
    d.rectangle((1,1,46,34),outline='#657577')
    for x,y in [(5,5),(39,7),(11,28),(42,29)]:d.point((x,y),fill='#3f6b72')
    if kind in ('sword','heavy','rush'):
        if kind=='heavy':
            d.line([(9,27),(34,7)],fill=INK,width=6);d.line([(11,25),(35,7)],fill=LIGHT,width=3)
            d.rectangle((7,23,15,27),fill=RUST)
        elif kind=='rush':
            for i in range(3):d.line([(3,10+i*6),(20,10+i*6)],fill=SEA,width=1)
            d.line([(14,27),(38,9)],fill=LIGHT,width=4)
        else:
            d.line([(9,27),(38,7)],fill=INK,width=7);d.line([(11,25),(36,8)],fill=LIGHT,width=3)
            d.line([(9,21),(17,29)],fill=SALT,width=2)
    elif kind=='guard':
        poly(d,[(24,4),(36,11),(33,25),(24,32),(15,25),(12,11)],IRON)
        poly(d,[(24,7),(32,13),(30,24),(24,28),(18,24),(16,13)],MID,None)
        d.line([(24,8),(24,28)],fill=SALT,width=2)
    elif kind=='hood':
        d.ellipse((11,6,37,32),outline=LIGHT,width=2)
        d.arc((17,11,31,26),25,155,fill=SEA,width=3)
        d.point((24,18),fill=SALT)
    elif kind=='cloth':
        for x,y,r in [(13,24,3),(25,17,5),(35,9,2)]:
            d.ellipse((x-r,y-r,x+r,y+r),outline=LIGHT,width=1)
        d.line([(3,29),(15,26),(28,29),(45,25)],fill=SEA,width=2)
    elif kind=='ash':
        d.polygon([(24,4),(30,17),(27,29),(19,31),(18,20)],fill=RUST)
        d.polygon([(24,9),(26,19),(23,27),(20,27),(21,19)],fill=SALT)
        for x,y in [(10,12),(36,14),(39,26)]:d.point((x,y),fill=RUST)
    return im

if __name__ == '__main__':
    for pose in ('idle','attack','hit','dead'):
        hero(pose).save(ROOT/f'hero_{pose}.png',optimize=True)
    for pose in ('idle','attack','hit'):
        enemy(pose).save(ROOT/f'enemy_{pose}.png',optimize=True)
    battlefield().save(ROOT/'battlefield.png',optimize=True)
    for kind in ('sword','heavy','rush','guard','hood','cloth','ash'):
        card_icon(kind).save(ROOT/f'{kind}.png',optimize=True)
