#!/usr/bin/env python3
"""Turn a 2D LibreCAD floor plan (.dxf) into a 3D wall model.

* Walls are extruded to full wall height.
* Doorways stay open up to the door height, with wall (a header) above.
* Windows keep wall below the sill and above the window head.
* No ceiling or roof is added.

Outputs (in --out): model.stl (millimetres, Z up), model.glb, model.json for the
slice viewer, and detection.png showing what was read as wall / door / window.

Example:
    python3 dxf_to_3d.py plan.dxf --out build --wall-height 7ft \
        --door-height 6'6" --window-sill 5ft --window-head 7ft
"""
import argparse
import base64
import json
import math
import re
import sys
from pathlib import Path

import ezdxf
import numpy as np
import shapely
import trimesh
from ezdxf import path as ezpath
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import polygonize, unary_union

MM_PER_UNIT = {1: 25.4, 2: 304.8, 4: 1.0, 5: 10.0, 6: 1000.0, 10: 914.4, 14: 100.0}
UNIT_NAMES = {"in": 1, "inch": 1, "inches": 1, "ft": 2, "feet": 2, "mm": 4, "cm": 5, "m": 6}
KEYWORDS = {
    "wall": ("wall", "mur", "wand"),
    "door": ("door", "porte", "tuer", "tür"),
    "window": ("window", "wind", "glaz", "fenet", "fenst"),
    "ignore": ("dim", "text", "anno", "furn", "hatch", "grid", "title", "border",
               "center", "axis", "note", "label", "defpoints", "fixture"),
}
LINEWORK = {"LINE", "LWPOLYLINE", "POLYLINE", "ARC", "CIRCLE", "ELLIPSE", "SPLINE"}


def length_mm(text):
    """Parse 7ft, 6.6ft, 6'6", 84in, 2000mm, 2.1m. A bare number means feet."""
    s = str(text).strip().lower().replace(" ", "")
    m = re.fullmatch(r"(\d+(?:\.\d+)?)'(\d+(?:\.\d+)?)(?:\"|in)?", s)
    if m:
        return float(m[1]) * 304.8 + float(m[2]) * 25.4
    m = re.fullmatch(r"(\d+(?:\.\d+)?)(ft|feet|'|in|inch|inches|\"|mm|cm|m)?", s)
    if not m:
        raise argparse.ArgumentTypeError(f"can't read length {text!r}")
    k = {"ft": 304.8, "feet": 304.8, "'": 304.8, "in": 25.4, "inch": 25.4, "inches": 25.4,
         '"': 25.4, "mm": 1.0, "cm": 10.0, "m": 1000.0, None: 304.8}[m[2]]
    return float(m[1]) * k


def layer_kind(name, blocks=()):
    for text in (name, *blocks):
        n = (text or "").lower()
        for kind in ("wall", "door", "window", "ignore"):
            if any(w in n for w in KEYWORDS[kind]):
                return kind
    return None


# ---------------------------------------------------------------- reading


def collect(entities, inherited_layer, blocks, out, depth=0):
    for e in entities:
        t = e.dxftype()
        layer = e.dxf.get("layer", "0")
        if layer == "0" and inherited_layer:
            layer = inherited_layer
        if t == "INSERT":
            if depth > 10:
                continue
            try:
                subs = list(e.virtual_entities())
            except Exception:
                continue
            collect(subs, layer, blocks + (e.dxf.name,), out, depth + 1)
        elif t in LINEWORK:
            out.append({"e": e, "type": t, "layer": layer, "blocks": blocks})


def read_dxf(path, units_override=None):
    doc = ezdxf.readfile(path)
    items = []
    collect(doc.modelspace(), None, (), items)
    code = doc.header.get("$INSUNITS", 0)
    if units_override:
        code = UNIT_NAMES[units_override]
    return doc, items, code


def flatten(items, tol):
    for it in items:
        try:
            p = ezpath.make_path(it["e"])
        except Exception:
            it["lines"] = []
            continue
        subs = list(p.sub_paths()) if p.has_sub_paths else [p]
        lines = []
        for sp in subs:
            pts = [(v.x, v.y) for v in sp.flattening(distance=tol)]
            if len(pts) >= 2:
                ls = LineString(pts)
                if ls.length > 0:
                    lines.append(ls)
        it["lines"] = lines
        e = it["e"]
        if it["type"] in ("ARC", "CIRCLE"):
            it["arc"] = (e.dxf.center.x, e.dxf.center.y, e.dxf.radius)
        elif it["type"] == "ELLIPSE":
            c, major = e.dxf.center, e.dxf.major_axis
            it["arc"] = (c.x, c.y, math.hypot(major.x, major.y))


def guess_units(items):
    xs, ys = [], []
    for it in items:
        for ls in it["lines"]:
            b = ls.bounds
            xs += [b[0], b[2]]
            ys += [b[1], b[3]]
    span = max(max(xs) - min(xs), max(ys) - min(ys))
    for code in (4, 1, 2, 6, 5):  # mm, in, ft, m, cm: first plausible building size wins
        if 2000 <= span * MM_PER_UNIT[code] <= 120000:
            return code
    return 4


# ---------------------------------------------------------------- geometry


def to_mm(geom, k):
    return shapely.transform(geom, lambda a: a * k)


def face_width(face):
    return 2 * shapely.maximum_inscribed_circle(face, 1.0).length


def find_walls(lines, log):
    """Polygonize the linework and keep the faces that are wall-thin."""
    noded = unary_union(shapely.set_precision(shapely.MultiLineString(lines), 0.5))
    faces = [f for f in polygonize(noded) if f.area > 1]
    widths = np.array([face_width(f) for f in faces])
    areas = np.array([f.area for f in faces])
    cand = (widths >= 40) & (widths <= 500)
    if not cand.any():
        sys.exit("No wall-like shapes found. Are the walls drawn as two parallel lines?")
    order = np.argsort(widths[cand])
    w, a = widths[cand][order], areas[cand][order]
    T = float(w[np.searchsorted(np.cumsum(a), a.sum() / 2)])  # area-weighted median width
    keep = (widths >= max(40, 0.4 * T)) & (widths <= min(650, 2.4 * T))
    walls = unary_union([f for f, k in zip(faces, keep) if k])
    log(f"{keep.sum()} of {len(faces)} closed shapes read as wall")
    return walls, T


def polys(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [p for p in getattr(g, "geoms", []) if isinstance(p, Polygon)]


def cap_edges(walls, T):
    """Short boundary edges about one wall-thickness long: wall ends at openings."""
    caps = []
    for poly in polys(walls.simplify(1.0)):
        poly = orient(poly)  # material on the left of every ring
        for ring in (poly.exterior, *poly.interiors):
            c = np.asarray(ring.coords)
            for p, q in zip(c[:-1], c[1:]):
                d = q - p
                L = float(np.hypot(*d))
                if 0.4 * T <= L <= 2.0 * T:
                    u = d / L
                    caps.append({"p": p, "q": q, "m": (p + q) / 2, "u": u, "n": np.array([u[1], -u[0]]), "L": L})
    return caps


def pair_openings(walls, caps, T, min_w=250, max_w=5500):
    best = {}
    for i, a in enumerate(caps):
        for j, b in enumerate(caps):
            if i == j or abs(a["u"][0] * b["u"][1] - a["u"][1] * b["u"][0]) > 0.09:
                continue
            if float(a["n"] @ b["n"]) > -0.98:
                continue
            v = b["m"] - a["m"]
            along, lateral = float(v @ a["n"]), abs(float(v @ a["u"]))
            if not (min_w <= along <= max_w) or lateral > 0.35 * a["L"]:
                continue
            if not (0.6 <= b["L"] / a["L"] <= 1.6):
                continue
            if along < best.get(i, (1e18,))[0]:
                best[i] = (along, j)
    openings, used = [], set()
    for i, (along, j) in best.items():
        if best.get(j, (None, None))[1] != i or (j, i) in used:
            continue  # keep mutual nearest pairs only
        used.add((i, j))
        a, b = caps[i], caps[j]
        gap = Polygon(shapely.convex_hull(shapely.MultiPoint([a["p"], a["q"], b["p"], b["q"]])).exterior)
        if walls.intersection(gap.buffer(-1.0)).area > 0.02 * gap.area:
            continue  # something solid in between: not an opening
        e = 0.6  # reach slightly into each wall so the solids fuse
        filler = shapely.convex_hull(shapely.MultiPoint(
            [a["p"] - a["n"] * e, a["q"] - a["n"] * e, b["p"] - b["n"] * e, b["q"] - b["n"] * e]))
        openings.append({"poly": gap, "filler": filler, "width": along, "depth": (a["L"] + b["L"]) / 2,
                         "axis": a["n"], "type": None})
    return openings


def classify(openings, items, k, wall_layers, T):
    others = [it for it in items if it["layer"] not in wall_layers and layer_kind(it["layer"]) != "ignore"]
    for op in openings:
        gap, w, axis = op["poly"], op["width"], op["axis"]
        near = gap.buffer(0.5 * w)
        hint = None
        for it in items:
            kind = layer_kind(it["layer"], it["blocks"])
            if kind in ("door", "window") and any(to_mm(ls, k).intersects(near) for ls in it["lines"]):
                if kind == "door" or hint is None:
                    hint = kind
        reason = "layer/block name" if hint else None
        if not hint:
            for it in others:
                if "arc" not in it:
                    continue
                cx, cy, r = it["arc"]
                r *= k
                single, double = 0.75 * w <= r <= 1.3 * w, 0.4 * w <= r <= 0.65 * w
                if (single or double) and shapely.Point(cx * k, cy * k).distance(gap) <= max(1.5 * T, 0.2 * w):
                    hint, reason = "door", "door swing arc"
                    break
        if not hint:
            inner = gap.buffer(-0.5)
            for it in others:
                for ls in it["lines"]:
                    seg = to_mm(ls, k).intersection(inner)
                    if seg.length < 0.6 * w:
                        continue
                    c = np.asarray(ls.coords)
                    d = c[-1] - c[0]
                    if abs(float(d @ axis)) / (np.hypot(*d) + 1e-9) > 0.95:
                        hint, reason = "window", "glazing lines"
                        break
                if hint:
                    break
        op["type"] = hint or "opening"
        op["reason"] = reason or "nothing drawn in the gap; treated as a doorway"


# ---------------------------------------------------------------- 3D


def extrude(geom, z0, z1, out):
    if z1 - z0 <= 0.01:
        return
    for p in polys(geom):
        m = trimesh.creation.extrude_polygon(p, z1 - z0)
        m.apply_translation([0, 0, z0])
        out.append(m)


def build_mesh(walls, openings, H, door_h, sill, head, floor):
    parts = []
    extrude(walls, 0, H, parts)
    for op in openings:
        f = op["filler"]
        if op["type"] in ("door", "opening"):
            extrude(f, door_h, H, parts)
        elif op["type"] == "window":
            extrude(f, 0, sill, parts)
            extrude(f, min(head, H), H, parts)  # nothing above when the window reaches the top
    if floor > 0:
        outline = unary_union([Polygon(p.exterior) for p in polys(walls)])
        extrude(outline, -floor, 0.0, parts)
    return trimesh.boolean.union(parts, engine="manifold")


def write_outputs(out, mesh, walls, openings, meta):
    out.mkdir(parents=True, exist_ok=True)
    mesh.export(out / "model.stl")
    mesh.export(out / "model.glb")

    # Viewer wants Y up, centred on the footprint, in millimetres.
    minx, miny, maxx, maxy = walls.bounds
    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    v = mesh.vertices
    yup = np.column_stack([v[:, 0] - cx, v[:, 2], -(v[:, 1] - cy)]).astype(np.float32)
    plan = []
    for p in polys(walls):
        for ring in (p.exterior, *p.interiors):
            c = np.asarray(ring.coords)
            plan.append([[round(x - cx, 1), round(-(y - cy), 1)] for x, y in c])
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    data = dict(meta, positions=b64(yup), indices=b64(mesh.faces.astype(np.uint32)), plan=plan,
                size=[maxx - minx, maxy - miny], triangles=int(len(mesh.faces)),
                openings=[{"type": o["type"], "width": round(o["width"], 1), "reason": o["reason"]} for o in openings])
    (out / "model.json").write_text(json.dumps(data))


def write_preview(path, walls, openings, items, k):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    colours = {"door": "#c8371e", "window": "#1f6fd1", "opening": "#e8a317"}
    fig, ax = plt.subplots(figsize=(10, 8), dpi=110)
    for it in items:
        for ls in it["lines"]:
            x, y = to_mm(ls, k).xy
            ax.plot(x, y, color="#999", lw=0.4)
    for p in polys(walls):
        ax.fill(*p.exterior.xy, color="#222")
        for h in p.interiors:
            ax.fill(*h.xy, color="white")
    for i, o in enumerate(openings):
        ax.fill(*o["poly"].exterior.xy, color=colours[o["type"]])
        c = o["poly"].centroid
        ax.annotate(f"{i + 1}", (c.x, c.y), fontsize=7, color=colours[o["type"]],
                    xytext=(6, 6), textcoords="offset points")
    ax.set_aspect("equal")
    ax.set_title("black = wall   red = door   blue = window   amber = unknown opening")
    ax.axis("off")
    fig.savefig(path, bbox_inches="tight")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dxf")
    ap.add_argument("--out", default="build")
    ap.add_argument("--units", choices=sorted(UNIT_NAMES), help="override the drawing units")
    ap.add_argument("--wall-height", type=length_mm, default=length_mm("7ft"))
    ap.add_argument("--door-height", type=length_mm, default=length_mm("6'6\""))
    ap.add_argument("--window-sill", type=length_mm, default=length_mm("5ft"))
    ap.add_argument("--window-head", type=length_mm, default=length_mm("7ft"))
    ap.add_argument("--floor", type=length_mm, default=0.0, help="add a floor slab this thick (0 = none)")
    args = ap.parse_args()
    out = Path(args.out)
    notes = []

    def log(msg):
        print(msg)
        notes.append(msg)

    doc, items, code = read_dxf(args.dxf, args.units)
    flatten(items, tol=0.05)
    if code not in MM_PER_UNIT:
        code = guess_units(items)
        log(f"drawing units not set; guessed {[n for n, c in UNIT_NAMES.items() if c == code][0]}")
    k = MM_PER_UNIT[code]
    layers = sorted({it["layer"] for it in items})
    log(f"units: {[n for n, c in UNIT_NAMES.items() if c == code][-1]}; layers: {', '.join(layers)}")

    wall_layers = [l for l in layers if layer_kind(l) == "wall"]
    if wall_layers:
        wall_items = [it for it in items if it["layer"] in wall_layers]
        log(f"using wall layer(s): {', '.join(wall_layers)}")
    else:
        wall_items = [it for it in items if layer_kind(it["layer"], it["blocks"]) not in ("ignore", "door", "window")]
    lines = [to_mm(ls, k) for it in wall_items for ls in it["lines"]]
    walls, T = find_walls(lines, log)

    caps = cap_edges(walls, T)
    openings = pair_openings(walls, caps, T)
    classify(openings, items, k, set(wall_layers), T)
    depths = sorted({round(o["depth"] / 25.4 * 8) / 8 for o in openings})
    if depths:
        T = float(np.median([o["depth"] for o in openings]))
        log("wall thickness at openings: " + ", ".join(f"{d:g} in" for d in depths))
    for i, o in enumerate(openings, 1):
        log(f"  opening {i}: {o['type']:8s} {o['width']:7.0f} mm wide ({o['width'] / 25.4:.1f} in) - {o['reason']}")

    mesh = build_mesh(walls, openings, args.wall_height, args.door_height,
                      args.window_sill, args.window_head, args.floor)
    meta = {"source": Path(args.dxf).name, "wallHeight": args.wall_height, "doorHeight": args.door_height,
            "windowSill": args.window_sill, "windowHead": args.window_head, "wallThickness": T,
            "floor": args.floor, "notes": notes}
    write_outputs(out, mesh, walls, openings, meta)
    write_preview(out / "detection.png", walls, openings, items, k)
    print(f"mesh: {len(mesh.faces)} triangles, watertight={mesh.is_watertight}, "
          f"size {mesh.extents.round(0).tolist()} mm -> {out}/")


if __name__ == "__main__":
    main()
