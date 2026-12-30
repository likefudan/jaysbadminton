"""Packs the Bay Area's larger roads, water and parks from OpenStreetMap into src/web/public/map/bay-area.json,
which src/worker/venueMap.ts draws the venues' maps from. Run by hand when the roads have changed enough:

    pip install shapely
    python3 scripts/bay-map.py <folder>

<folder> holds Overpass answers (`out geom`, any file names ending in .json) that together cover BOX, for
way[highway~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link)$"], way[natural=coastline],
wr[natural=water], way[waterway~"^(river|canal)$"], wr[leisure~"^(park|golf_course|nature_reserve)$"] and
node[place~"^(city|town)$"]. Ask for it in pieces of about 0.3 degrees: the public servers refuse more.

The result is a database made from OpenStreetMap's, so it is under the ODbL too, and says so.
"""

import glob
import json
import math
import re
import sys

from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, polygonize, unary_union
from shapely.strtree import STRtree
from shapely.validation import make_valid

S, W, N, E = BOX = (36.95, -122.65, 38.15, -121.53)
CELL = 0.1
# Whole steps of this many degrees, about 5 m; a pixel of the picture is 37 m.
STEP = 5e-5
ROADS = {
    "motorway": "m",
    "trunk": "m",
    "primary": "p",
    "secondary": "p",
    "tertiary": "t",
    "motorway_link": "l",
    "trunk_link": "l",
}

# Work in a plane where a unit is a degree of latitude either way.
K = math.cos(math.radians((S + N) / 2))
flat = lambda g: [(p["lon"] * K, p["lat"]) for p in g if p]
M = 1 / 110_574
region = box(W * K, S, E * K, N)

seen, lines, areas, coast, towns = set(), {}, {"w": [], "k": []}, [], []
for name in sorted(glob.glob(f"{sys.argv[1]}/*.json")):
    for e in json.load(open(name))["elements"]:
        if (e["type"], e["id"]) in seen:
            continue
        seen.add((e["type"], e["id"]))
        t = e.get("tags", {})
        if e["type"] == "node":
            towns.append((int(t.get("population", "0") or 0), t.get("name:en") or t["name"], e["lon"] * K, e["lat"]))
            continue
        kind = ROADS.get(t.get("highway"))
        if e["type"] == "way":
            g = flat(e["geometry"])
            if len(g) < 2:
                continue
            if t.get("natural") == "coastline":
                coast.append(LineString(g))
            elif kind:
                # "I 880", "US 101", "CA 84"; a county's G4 is not the 4 people know.
                ref = re.fullmatch(r"(?:[A-Z]{1,3}[ -])?(\d{1,4})", t.get("ref", "").split(";")[0])
                ref = ref[1] if ref and kind == "m" else ""
                lines.setdefault((kind, ref), []).append(LineString(g))
            elif "waterway" in t:
                lines.setdefault(("s", ""), []).append(LineString(g))
            elif len(g) > 3 and g[0] == g[-1]:
                areas["w" if t.get("natural") else "k"].append(make_valid(Polygon(g)))
        else:
            parts = {"outer": [], "inner": []}
            for m in e.get("members", []):
                g = flat(m.get("geometry") or [])
                if len(g) > 1:
                    parts["inner" if m.get("role") == "inner" else "outer"].append(LineString(g))
            outer, inner = (unary_union(list(polygonize(unary_union(p)))) if p else Polygon() for p in parts.values())
            areas["w" if t.get("natural") else "k"].append(make_valid(outer.difference(inner)))

# The sea and the bay: the faces that lie to the right of the coastline's direction.
# A little inside, where every piece of the shore is sure to reach.
near = region.buffer(-0.001)
shore = [c.intersection(near) for c in coast]
faces = list(polygonize(unary_union([*shore, near.boundary])))
tree, wet = STRtree(faces), set()
for c in coast:
    pts = list(c.coords)
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        d = math.hypot(bx - ax, by - ay)
        if d:
            p = Point((ax + bx) / 2 + (by - ay) / d * 1e-7, (ay + by) / 2 - (bx - ax) / d * 1e-7)
            wet.update(int(i) for i in tree.query(p) if faces[i].contains(p))
print("sea:", len(wet), "of", len(faces), "faces")
areas["w"] += [faces[i] for i in wet]


def polys(g):
    return [p for q in getattr(g, "geoms", [g]) for p in (polys(q) if hasattr(q, "geoms") else [q]) if p.geom_type == "Polygon"]


def tidy(shapes, smallest):
    """One outline for what touches, without what would be a speck."""
    g = unary_union([p for s in shapes for p in polys(s)]).buffer(12 * M).buffer(-12 * M).simplify(18 * M)
    least = smallest * M * M
    return unary_union([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > least]) for p in polys(g) if p.area > least])


def packed(coords):
    out, last = [], None
    for x, y in coords:
        q = (round((x / K - W) / STEP), round((y - S) / STEP))
        if q == last:
            continue
        out += q if last is None else (q[0] - last[0], q[1] - last[1])
        last = q
    return out


cells = {}
whole = {k: tidy(v, 60_000) for k, v in areas.items()}
whole["k"] = whole["k"].difference(whole["w"])
merged = {}
for key, v in lines.items():
    m = linemerge(unary_union(v))
    keep = [g for g in getattr(m, "geoms", [m]) if key[0] in "mp" or g.length > 150 * M]
    merged[key] = unary_union(keep).simplify(14 * M) if keep else LineString()
    m = linemerge(merged[key]) if hasattr(merged[key], "geoms") else merged[key]
    merged[key] = [g.simplify(14 * M) for g in getattr(m, "geoms", [m])]
trees = {k: STRtree(v) for k, v in merged.items()}
for r in range(round((N - S) / CELL)):
    for c in range(math.ceil((E - W) / CELL - 1e-6)):
        x, y = (W + c * CELL) * K, S + r * CELL
        square = box(x, y, x + CELL * K, y + CELL)
        cell = {}
        for (kind, ref), v in merged.items():
            for i in trees[(kind, ref)].query(square):
                g = v[int(i)].intersection(square)
                for part in getattr(g, "geoms", [g]):
                    p = packed(part.coords) if part.geom_type == "LineString" else []
                    if len(p) > 2:
                        cell.setdefault(kind, []).append([ref, p] if kind == "m" else p)
        # A little over the edge, so that no seam shows between two cells.
        for kind, g in whole.items():
            for p in polys(g.intersection(square.buffer(40 * M))):
                p = orient(p)
                for ring in (p.exterior, *p.interiors):
                    q = packed(ring.coords[:-1])
                    if len(q) > 4:
                        cell.setdefault(kind, []).append(q)
        for _, name, tx, ty in sorted(towns, reverse=True):
            if x <= tx < x + CELL * K and y <= ty < y + CELL:
                cell.setdefault("c", []).append([name, *packed([(tx, ty)])])
        cells[f"{r},{c}"] = cell
out = {
    "source": "© OpenStreetMap contributors, openstreetmap.org/copyright",
    "licence": "Open Database License 1.0, opendatacommons.org/licenses/odbl/1-0",
    "south": S, "west": W, "north": N, "east": E, "cell": CELL, "step": STEP, "cells": cells,
}
text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
open("src/web/public/map/bay-area.json", "w").write(text + "\n")
print(len(text) >> 10, "KB")
for k in "mptlswkc":
    print(k, sum(len(json.dumps(c.get(k, []), separators=(",", ":"))) for c in cells.values()) >> 10, "KB")
