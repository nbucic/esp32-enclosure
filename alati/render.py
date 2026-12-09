import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'izlaz'); os.makedirs(OUT, exist_ok=True)
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geomtest as T
import manifold3d as m3
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

P, lays = T.build()
COL = {"Dno": "#5DCAA5", "Poklopac": "#F0997B", "Probni_zid": "#5DCAA5", "Probni_vrh": "#F0997B"}

def mesh(m):
    mm = m.to_mesh()
    return np.array(mm.vert_properties)[:, :3], np.array(mm.tri_verts)

def draw(ax, m, color, alpha=1.0, offset=(0, 0, 0)):
    v, f = mesh(m)
    v = v + np.array(offset)
    tris = v[f]
    n = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    n = n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)
    light = np.array([0.4, -0.5, 0.8]); light /= np.linalg.norm(light)
    sh = 0.45 + 0.55 * np.clip(n @ light, 0, 1)
    base = np.array(matplotlib.colors.to_rgb(color))
    cols = np.clip(base[None, :] * sh[:, None], 0, 1)
    pc = Poly3DCollection(tris, facecolors=np.c_[cols, np.full(len(cols), alpha)], edgecolors="none")
    ax.add_collection3d(pc)
    return v

def setup(ax, pts, elev, azim):
    pts = np.vstack(pts)
    mn, mx = pts.min(0), pts.max(0)
    c = (mn + mx) / 2; r = (mx - mn).max() / 2
    ax.set_xlim(c[0] - r, c[0] + r); ax.set_ylim(c[1] - r, c[1] + r); ax.set_zlim(c[2] - r, c[2] + r)
    ax.set_box_aspect((1, 1, 1)); ax.view_init(elev, azim); ax.axis("off")

def bodies(comp):
    return {b.name: b for c, b in T.ALL if c == comp}

def refs(label):
    return [b for c, b in T.ALL if c.startswith("Referenca " + label)]

# 1) Rastavljeni prikaz obje kutije
fig = plt.figure(figsize=(14, 7))
for i, (prof, g) in enumerate(lays):
    ax = fig.add_subplot(1, 2, i + 1, projection="3d")
    bs = bodies(prof["name"])
    pts = [draw(ax, bs["Dno"].m, COL["Dno"])]
    for r in refs(prof["label"]):
        pts.append(draw(ax, r.m, "#555555", 1.0))
    pts.append(draw(ax, bs["Poklopac"].m, COL["Poklopac"], offset=(0, 0, 18)))
    setup(ax, pts, 28, -60)
    ax.set_title("%s  %.1f x %.1f x %.1f mm" % (prof["name"], g.L, g.W, g.H))
plt.tight_layout(); plt.savefig(os.path.join(OUT, "r_exploded.png"), dpi=110); plt.close()

# 2) Poklopac odozgo
fig = plt.figure(figsize=(14, 6))
for i, (prof, g) in enumerate(lays):
    ax = fig.add_subplot(1, 2, i + 1, projection="3d")
    bs = bodies(prof["name"])
    pts = [draw(ax, bs["Poklopac"].m, COL["Poklopac"])]
    setup(ax, pts, 89, -90); ax.set_title(prof["name"] + " poklopac odozgo")
plt.tight_layout(); plt.savefig(os.path.join(OUT, "r_top.png"), dpi=110); plt.close()

# 3) Presjeci (2D) kroz latch i kroz USB
def section(m, plane_axis, pos):
    # rez: zadrzi tanku plocu oko pos i projiciraj presjek
    if plane_axis == "x":
        m2 = m.transform([[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, -pos]])  # (y,z,x-pos)
    else:
        m2 = m.transform([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, pos]])  # (x,z,-(y-pos))
    cs = m2.slice(0.0)
    return cs.to_polygons()

def plot_sec(ax, polys, color):
    for p in polys:
        p = np.array(p)
        if len(p) < 3: continue
        ax.fill(p[:, 0], p[:, 1], color=color, alpha=0.85, lw=0.3, ec="k")

fig, axs = plt.subplots(2, 2, figsize=(14, 9))
prof, g = lays[0]
bs = bodies(prof["name"])
x = g.latch_xs[0]
for nm in ("Dno", "Poklopac"):
    plot_sec(axs[0, 0], section(bs[nm].m, "x", x), COL[nm])
for r in refs(prof["label"]):
    plot_sec(axs[0, 0], section(r.m, "x", x), "#777777")
axs[0, 0].set_aspect("equal"); axs[0, 0].set_title("C6 presjek kroz latch (x=%.1f)" % x)
# zoom latch
for nm in ("Dno", "Poklopac"):
    plot_sec(axs[0, 1], section(bs[nm].m, "x", x), COL[nm])
axs[0, 1].set_xlim(-1, 7); axs[0, 1].set_ylim(5, 19); axs[0, 1].set_aspect("equal"); axs[0, 1].set_title("povecano: strelica u prozorcicu")
yc = g.by(prof and T.K.PROFILES[0]["params"] and dict((n, v) for n, v, u, c in T.K.PROFILES[0]["params"])["usb1_y"])
for nm in ("Dno", "Poklopac"):
    plot_sec(axs[1, 0], section(bs[nm].m, "y", yc), COL[nm])
for r in refs(prof["label"]):
    plot_sec(axs[1, 0], section(r.m, "y", yc), "#777777")
axs[1, 0].set_aspect("equal"); axs[1, 0].set_title("C6 uzduzni presjek kroz USB 1 (y=%.1f)" % yc)
# gumb presjek
btn = g.buttons()[0]; btn = (0, 0, btn["cy"])
for nm in ("Dno", "Poklopac"):
    plot_sec(axs[1, 1], section(bs[nm].m, "y", btn[2]), COL[nm])
for r in refs(prof["label"]):
    plot_sec(axs[1, 1], section(r.m, "y", btn[2]), "#777777")
axs[1, 1].set_xlim(0, 30); axs[1, 1].set_ylim(8, 20); axs[1, 1].set_aspect("equal"); axs[1, 1].set_title("C6 presjek kroz gumb BOOT")
plt.tight_layout(); plt.savefig(os.path.join(OUT, "r_sections.png"), dpi=110); plt.close()

# 4) Probni komad
fig = plt.figure(figsize=(10, 6))
ax = fig.add_subplot(1, 1, 1, projection="3d")
bs = bodies("Probni latch")
pts = [draw(ax, bs["Probni_zid"].m, COL["Probni_zid"]), draw(ax, bs["Probni_vrh"].m, COL["Probni_vrh"], offset=(0, 0, 8))]
setup(ax, pts, 20, -70); ax.set_title("Probni latch (rastavljeno)")
plt.tight_layout(); plt.savefig(os.path.join(OUT, "r_coupon.png"), dpi=110); plt.close()
print("ok")
