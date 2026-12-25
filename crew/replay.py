#!/usr/bin/env python3
"""Makes a short sped-up video of a tester's session, with their notes as captions and a mark where they press.

Usage: python3 crew/replay.py <run folder>/<tester>/<session> <out.mp4> [seconds=75]
Needs Pillow and ffmpeg. Works from the frames play.mjs saved, so it costs no model usage.
"""
import json, re, shutil, subprocess, sys, tempfile, textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

src, out = Path(sys.argv[1]), sys.argv[2]
LENGTH = float(sys.argv[3]) if len(sys.argv) > 3 else 75
FPS, W, H, BAR = 12, 1280, 720, 116
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'
big, small = ImageFont.truetype(FONT % '', 25), ImageFont.truetype(FONT % '-Bold', 19)

notes = []
if (src / 'notes.md').exists():
    for line in (src / 'notes.md').read_text().splitlines():
        m = re.match(r'- \[(\d+):(\d+), (?:([\d.]+) s, )?picture (\d*)[^\]]*\] (.*)', line)
        if m:
            notes.append({'t': float(m[3]) if m[3] else int(m[1]) * 60 + int(m[2]), 'pic': int(m[4] or 0), 'text': m[5]})

frames = []
if (src / 'film.jsonl').exists():
    for line in (src / 'film.jsonl').read_text().splitlines():
        d = json.loads(line)
        frames.append({'file': src / 'film' / d['f'], 't': d['t'], 'at': (d['x'], d['y']), 'down': d['down'], 'note': None})
    for n in notes:
        near = [f for f in frames if f['t'] <= n['t'] + 0.05] or frames[:1]
        near[-1]['note'] = n['text']
else:  # an older session: only the pictures the tester looked at
    stamps = [(0, 0)] + [(n['pic'], n['t']) for n in notes if n['pic']]
    for f in sorted((src / 'pictures').glob('[0-9][0-9][0-9][0-9].jpg')):
        k = int(f.stem)
        a = max((s for s in stamps if s[0] <= k), key=lambda s: s[0])
        b = min((s for s in stamps if s[0] > k), key=lambda s: s[0], default=None)
        t = a[1] + (b[1] - a[1]) * (k - a[0]) / (b[0] - a[0]) if b else a[1]
        frames.append({'file': f, 't': t, 'at': None, 'down': False, 'note': next((n['text'] for n in notes if n['pic'] == k), None)})
if not frames:
    sys.exit('nothing was recorded here')

# Captions need reading time; everything else shares what is left of the clip.
held = [f for f in frames if f['note']]
hold = min(2.6, LENGTH * 0.62 / max(1, len(held)))
plain = max(1, len(frames) - len(held))
each = min(0.4, max(0.0, LENGTH - hold * len(held)) / plain)

who = src.parent.name.replace('-', ' ')
work = Path(tempfile.mkdtemp())
items = []
clock, shown, caption = 0.0, 0, ''
for f in frames:
    if f['note']:
        caption = f['note']
    clock += hold if f['note'] else each
    due = round(clock * FPS) - shown
    if due <= 0:
        continue
    shown += due
    pic = Image.open(f['file']).convert('RGB')
    k = min(W / pic.width, H / pic.height)
    pic = pic.resize((round(pic.width * k), round(pic.height * k)), Image.BILINEAR)
    page = Image.new('RGB', (W, H + BAR), (18, 18, 22))
    left, top = (W - pic.width) // 2, (H - pic.height) // 2
    page.paste(pic, (left, top))
    d = ImageDraw.Draw(page)
    if f['at']:
        x, y, r = left + f['at'][0] * pic.width, top + f['at'][1] * pic.height, 22 if f['down'] else 11
        d.ellipse((x - r, y - r, x + r, y + r), outline=(255, 60, 90), width=5 if f['down'] else 3)
    lines = textwrap.wrap(caption, 88)
    if len(lines) > 2:
        lines = [lines[0], lines[1][:84] + ' ...']
    d.text((20, H + 10), f"{who}   {int(f['t'] // 60)}:{int(f['t'] % 60):02d} of game time", font=small, fill=(255, 200, 80))
    for i, line in enumerate(lines):
        d.text((20, H + 40 + i * 33), line, font=big, fill=(245, 245, 245))
    card = work / f'{len(items):05d}.jpg'
    page.save(card, quality=88)
    items.append(f"file '{card}'\nduration {due / FPS:.4f}\n")
(work / 'list.txt').write_text(''.join(items) + items[-1].split('\n')[0] + '\n')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(work / 'list.txt'), '-r', str(FPS), '-c:v', 'libx264', '-preset', 'veryfast',
                '-tune', 'stillimage', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], check=True)
shutil.rmtree(work)
print(f'{out}: {shown / FPS:.0f} s, {Path(out).stat().st_size // 1024} KB')
