"""Prepare generated art for the small-screen pixel-art presentation."""
from pathlib import Path
from PIL import Image
from scipy.ndimage import label
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
SRC=Path(__file__).resolve().parent/'source'


def crop_largest(atlas, box, target_height, mirrored=False):
    image=atlas.crop(box)
    pixels=np.array(image.convert('RGBA'))
    regions,count=label(pixels[:,:,3]>=80,np.ones((3,3),dtype=bool))
    area=np.bincount(regions.ravel())
    area[0]=0
    pixels[:,:,3]=(regions==area.argmax()).astype('uint8')*255
    image=Image.fromarray(pixels,'RGBA')
    image=image.crop(image.getchannel('A').getbbox())
    if mirrored:image=image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    width=max(1,round(image.width*target_height/image.height))
    image=image.resize((width,target_height),Image.Resampling.BOX)
    alpha=image.getchannel('A').point(lambda value:255 if value>=90 else 0)
    image.putalpha(alpha)
    return image.crop(image.getchannel('A').getbbox())


hero=Image.open(SRC/'tower_climber_atlas.png')
enemy=Image.open(SRC/'tower_warden_atlas.png')
for name,box,height in [
    ('hero_idle',(0,0,627,627),80),
    ('hero_attack',(627,0,1254,627),80),
    ('hero_hit',(0,627,627,1254),80),
    ('hero_dead',(570,627,1254,1254),28),
]:
    crop_largest(hero,box,height).save(ROOT/f'{name}.png',optimize=True)
for name,box,height in [
    ('enemy_idle',(0,0,690,724),96),
    ('enemy_attack',(560,0,1490,724),96),
    ('enemy_hit',(1448,0,2172,724),96),
]:
    crop_largest(enemy,box,height,True).save(ROOT/f'{name}.png',optimize=True)
for name,source in [('tower_exterior','tower_exterior'),('battlefield','tower_hall')]:
    image=Image.open(SRC/f'{source}.png').convert('RGB')
    image=image.resize((192,256),Image.Resampling.BOX)
    image=image.quantize(colors=96,dither=Image.Dither.NONE).convert('RGB')
    image.save(ROOT/f'{name}.png',optimize=True)
