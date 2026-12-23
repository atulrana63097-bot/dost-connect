from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

res = Path("android/app/src/main/res")
sizes = {"mdpi":48, "hdpi":72, "xhdpi":96, "xxhdpi":144, "xxxhdpi":192}
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def make_icon(size, foreground=False):
    scale = 4
    s = size * scale
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0) if foreground else (10, 8, 20, 255))
    d = ImageDraw.Draw(im)
    if not foreground:
        # Deep black-purple background with a luminous purple ring.
        for r in range(s//2, 0, -1):
            t = r / (s/2)
            d.ellipse((s/2-r, s/2-r, s/2+r, s/2+r),
                      fill=(int(16+10*(1-t)), int(8+2*(1-t)), int(35+35*(1-t)), 255))
        d.ellipse((s*.09,s*.09,s*.91,s*.91), outline=(153,76,255,255), width=max(2,s//28))
    # A clean W monogram, legible at launcher size.
    font = ImageFont.truetype(font_path, int(s*.56))
    box = d.textbbox((0,0), "W", font=font, stroke_width=0)
    x=(s-(box[2]-box[0]))/2-box[0]
    y=(s-(box[3]-box[1]))/2-box[1]-s*.035
    d.text((x,y), "W", font=font, fill=(226,204,255,255),
           stroke_width=max(1,s//100), stroke_fill=(133,54,245,255))
    return im.resize((size,size), Image.Resampling.LANCZOS)

for density, size in sizes.items():
    folder = res / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    make_icon(size).save(folder / "ic_launcher.png")
    make_icon(size).save(folder / "ic_launcher_round.png")
    make_icon(size, foreground=True).save(folder / "ic_launcher_foreground.png")

# Android 8+ adaptive icon resource.
v26 = res / "mipmap-anydpi-v26"
v26.mkdir(parents=True, exist_ok=True)
(v26 / "ic_launcher.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\\n'
    '    <background android:drawable="@color/ic_launcher_background"/>\\n'
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\\n'
    '</adaptive-icon>\\n'
)
(v26 / "ic_launcher_round.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\\n'
    '    <background android:drawable="@color/ic_launcher_background"/>\\n'
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\\n'
    '</adaptive-icon>\\n'
)
values = res / "values"
values.mkdir(parents=True, exist_ok=True)
(values / "ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\\n'
    '<resources><color name="ic_launcher_background">#100820</color></resources>\\n'
)
print("WORLD CONNECT launcher icons generated.")
