"""The two charts of the study.

Usage: python draw.py OUT DOCS        writes DOCS/heat-deaths-map.png and DOCS/heat-deaths-days.png
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Patch, PathPatch
from matplotlib.path import Path as Line

from places import SRC, unpack
from publish import DAYS, load

INK, SOFT, RULE, BAR, BAND = "#131d30", "#52607a", "#dfe4ec", "#b93a2b", "#dbe2ec"
STEPS = ((6, "#f3b49f", "Rise under 6%"), (10, "#d9654c", "6% to 10%"), (99, "#8f2318", "10% or more"))
FLAT, NONE = "#a9c6e8", "#ffffff"
PARTS = {"Norte": "North", "Nordeste": "Northeast", "Centro-Oeste": "Central-West", "Sudeste": "Southeast", "Sul": "South"}
plt.rcParams.update({"font.family": ["Helvetica Neue", "Arial", "DejaVu Sans"], "font.size": 12, "text.color": INK, "axes.labelcolor": INK, "hatch.linewidth": 0.6})


def outline(rings):
    points, codes = [], []
    for ring in rings:
        points += [(x, y) for y, x in ring]
        codes += [Line.MOVETO] + [Line.LINETO] * (len(ring) - 2) + [Line.CLOSEPOLY]
    return Line(points, codes)


def draw_map(rows, file):
    told = json.loads((SRC / "heat-br.json").read_text())
    fig, ax = plt.subplots(figsize=(8.4, 8.6), dpi=130)
    for row, region in zip(rows, told["regions"]):
        rings = [[(y / told["grid"], x / told["grid"]) for y, x in unpack(line)] for line in region[4]]
        rings = [r for r in rings if len(r) > 2 and min(x for _, x in r) < -33.5]
        if row["verdict"] == "rise":
            look = {"facecolor": next(c for top, c, _ in STEPS if float(row["rise"]) < top)}
        elif row["verdict"] == "no clear rise":
            look = {"facecolor": FLAT}
        else:
            look = {"facecolor": NONE, "hatch": "////"}
        ax.add_patch(PathPatch(outline(rings), edgecolor="#8b97aa" if "hatch" in look else "white", linewidth=0.35, **look))
    ax.set_xlim(-74.5, -34)
    ax.set_ylim(-34.2, 5.6)
    ax.set_aspect(1.03)
    ax.axis("off")
    count = lambda test: sum(test(r) for r in rows)
    low, marks = 0, []
    for top, color, name in STEPS:
        n = count(lambda r: r["verdict"] == "rise" and low <= float(r["rise"]) < top)
        marks.append(Patch(facecolor=color, label=f"{name} ({n})"))
        low = top
    marks += [Patch(facecolor=FLAT, label=f"No clear rise ({count(lambda r: r['verdict'] == 'no clear rise')})"),
              Patch(facecolor=NONE, edgecolor="#8b97aa", hatch="////", label=f"We cannot tell ({count(lambda r: r['verdict'] == 'cannot tell')})")]
    ax.legend(handles=marks, loc="lower left", frameon=False, fontsize=12, handlelength=1.5, handleheight=1.1, labelspacing=0.5)
    fig.suptitle("Deaths on the hottest days and the day after, above the usual", x=0.04, y=0.975, ha="left", fontsize=16, fontweight="bold")
    fig.text(0.04, 0.927, "510 regions of Brazil, 2008 to 2025 without March 2020 to March 2022. Many regions show\nthe number of their intermediate region or state.", ha="left", va="top", color=SOFT, fontsize=11.5)
    fig.subplots_adjust(0.01, 0.01, 0.99, 0.89)
    fig.savefig(file)


def draw_days(found, file):
    fig, axes = plt.subplots(1, 5, figsize=(12, 4.5), dpi=130, sharey=True)
    for ax, (part, name) in zip(axes, PARTS.items()):
        line = found["since"]["part"][part]
        value, chance = line["percent"][:DAYS], line["chance"][:DAYS]
        ax.bar(range(DAYS), [2 * c for c in chance], bottom=[-c for c in chance], width=1, color=BAND)
        ax.bar(range(DAYS), value, width=0.56, color=[BAR if v > c else "#8592a8" for v, c in zip(value, chance)])
        ax.axhline(0, color=INK, linewidth=0.9)
        ax.text(0, max(value[0], chance[0]) + 0.4, f"+{value[0]:.0f}%", ha="center", fontweight="bold")
        ax.set_title(name, loc="left", fontsize=13, fontweight="bold")
        ax.set_xticks(range(DAYS), ["Hot\nday", "+1", "+2", "+3", "+4", "+5", "+6", "+7"], fontsize=10.5)
        ax.set_ylim(-5, 15)
        ax.set_yticks([0, 5, 10, 15], ["usual", "+5%", "+10%", "+15%"], color=SOFT)
        ax.tick_params(length=0)
        ax.set_axisbelow(True)
        ax.grid(axis="y", color=RULE, linewidth=0.8)
        for side in ax.spines.values():
            side.set_visible(False)
    fig.suptitle("Deaths above the usual, by days since the last hot day", x=0.04, y=0.975, ha="left", fontsize=16, fontweight="bold")
    fig.legend(handles=[Patch(color=BAND, label="What chance alone gives, 95%"), Patch(color=BAR, label="Above it"), Patch(color="#8592a8", label="Within it")],
               loc="upper left", bbox_to_anchor=(0.032, 0.92), ncols=3, frameon=False, fontsize=11.5, handlelength=1.2, columnspacing=1.6)
    fig.subplots_adjust(0.06, 0.13, 0.985, 0.77, wspace=0.12)
    fig.savefig(file)


if __name__ == "__main__":
    rows, found = load(Path(sys.argv[1]))
    draw_map(rows, Path(sys.argv[2]) / "heat-deaths-map.png")
    draw_days(found, Path(sys.argv[2]) / "heat-deaths-days.png")
