"""Render with blender -b -t 6 -P art/rain.py -- 0 36 192, then node art/rain.mjs."""
from pathlib import Path

studio = Path(__file__).with_name("tornado.py").read_text()
exec(studio[:studio.index("def twister")])
sc.cycles.samples = 64
X = 0


def shower(t):
    blue = mat((.008, .135, 1), .58, .22, .14)
    cyan = mat((.002, .33, 1), .45, .13, .16)
    glint = mat((.62, .94, 1), .44)
    # Two staggered drops per column loop vertically. Each falling bead
    # has a rounded base, a narrow tail and a small reflected highlight.
    for j in range(3):
        for stagger in [0, .5]:
            phase = (t / (2 * pi) + .31 * j + .17 + stagger) % 1
            x = (j - 1) * .55
            z = .96 - 1.92 * phase
            size = min(1, (sin(pi * phase) * 2.45) ** .8)
            def drop(u, a):
                r = .186 * size * sin(pi * u ** .62) ** .74
                return (x + r * cos(a), r * sin(a), z + .809 * size * (u - .5))
            skin(drop, blue if j == 1 else cyan, n=32, k=28)
            ball(x - .083 * size, -.141 * size, z - .137 * size,
                 .042 * size, glint, 1.85, 1)


for frame in range(int(arg[0]), int(arg[1])):
    for o in list(sc.objects):
        if o.type == "MESH":
            me = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.meshes.remove(me)
    shower(2 * pi * frame / 36)
    sc.render.filepath = os.path.abspath("variants/rain%02d.png" % frame)
    bpy.ops.render.render(write_still=True)
