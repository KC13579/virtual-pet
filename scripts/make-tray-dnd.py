"""生成免打扰状态的托盘图标：把应用图标变淡变灰，右下角加一个月亮。
用法：python3 scripts/make-tray-dnd.py（需要 Pillow，只在改图标时运行）"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance

icons = Path(__file__).resolve().parent.parent / 'src-tauri' / 'icons'
S = 256
im = Image.open(icons / '128x128@2x.png').convert('RGBA').resize((S, S))
r, g, b, a = im.split()
rgb = ImageEnhance.Color(Image.merge('RGB', (r, g, b))).enhance(0.15)
im = Image.merge('RGBA', (*rgb.split(), a.point(lambda v: int(v * .6))))
d = ImageDraw.Draw(im)
d.ellipse((116, 116, 254, 254), fill=(74, 84, 128, 255))
moon = Image.new('L', (S, S), 0)
m = ImageDraw.Draw(moon)
m.ellipse((144, 140, 230, 226), fill=255)
m.ellipse((172, 126, 248, 202), fill=0)
im.paste((255, 226, 140, 255), mask=moon)
im.resize((64, 64), Image.LANCZOS).save(icons / 'tray-dnd.png')
