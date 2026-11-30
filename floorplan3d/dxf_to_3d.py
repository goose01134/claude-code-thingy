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
               "center", "axis", "note", "label", "defpoints", "fixture", "leader"),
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
            c = e.ocs().to_wcs(e.dxf.center)  # mirrored blocks put arcs in a flipped OCS
            it["arc"] = (c.x, c.y, e.dxf.radius)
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


def extend_dangles(noded, reach):
    """Close small gaps: push each loose line end forward until it meets another
    line, if that happens within `reach`. Mends T-junctions where an inside wall
    that isn't drawn left a break in the face of the wall it would have met."""
    segs = list(getattr(noded, "geoms", [noded]))
    ends = {}
    for s in segs:
        for pt in (s.coords[0], s.coords[-1]):
            key = (round(pt[0], 1), round(pt[1], 1))
            ends[key] = ends.get(key, 0) + 1
    tree = shapely.STRtree(segs)
    added = []
    for s in segs:
        c = list(s.coords)
        for tip, prev in ((c[-1], c[-2]), (c[0], c[1])):
            if ends[(round(tip[0], 1), round(tip[1], 1))] != 1:
                continue
            d = np.subtract(tip, prev)
            d /= np.hypot(*d) or 1
            ray = LineString([tip, tuple(np.add(tip, d * reach))])
            best = None
            for j in tree.query(ray):
                if segs[j] is s:
                    continue
                hit = ray.intersection(segs[j])
                if hit.is_empty:
                    continue
                dist = shapely.Point(tip).distance(hit)
                if 0.05 < dist and (best is None or dist < best[0]):
                    best = (dist, shapely.ops.nearest_points(shapely.Point(tip), hit)[1])
            if best:
                added.append(LineString([tip, best[1].coords[0]]))
    return added


def find_walls(lines, log, T=None):
    """Polygonize the linework and keep the faces that are wall-thin. Without T,
    the wall thickness is estimated from the shapes themselves."""
    noded = unary_union(shapely.set_precision(shapely.MultiLineString(lines), 0.5))
    bridges = extend_dangles(noded, reach=130)  # about 5 inches
    if bridges:
        noded = unary_union([noded, *bridges])
        log(f"closed {len(bridges)} small gaps in the linework")
    faces = [f for f in polygonize(noded) if f.area > 1]
    widths = np.array([face_width(f) for f in faces])
    areas = np.array([f.area for f in faces])
    cand = (widths >= 40) & (widths <= 500)
    if not cand.any():
        sys.exit("No wall-like shapes found. Are the walls drawn as two parallel lines?")
    if T is None:
        order = np.argsort(widths[cand])
        w, a = widths[cand][order], areas[cand][order]
        T = float(w[np.searchsorted(np.cumsum(a), a.sum() / 2)])  # area-weighted median width
    keep = (widths >= max(40, 0.55 * T)) & (widths <= min(650, 1.8 * T))
    walls = unary_union([f for f, k in zip(faces, keep) if k])
    log(f"{keep.sum()} of {len(faces)} closed shapes read as wall (thickness {T / 25.4:.1f} in)")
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


def classify(openings, items, k, T):
    others = [it for it in items if layer_kind(it["layer"]) != "ignore"]
    for op in openings:
        gap, w, axis = op["poly"], op["width"], op["axis"]
        near = gap.buffer(2 * T)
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


def variant_data(mesh, walls, openings, floor_lines, centre, name, notes):
    """Everything the viewer needs for one layout: Y up, centred, millimetres."""
    cx, cy = centre
    v = mesh.vertices
    yup = np.column_stack([v[:, 0] - cx, v[:, 2], -(v[:, 1] - cy)]).astype(np.float32)
    flip = lambda c: [[round(x - cx, 1), round(-(y - cy), 1)] for x, y in c]
    plan = [flip(np.asarray(r.coords)) for p in polys(walls) for r in (p.exterior, *p.interiors)]
    floor = [flip(np.asarray(ls.coords)) for ls in floor_lines]
    minx, miny, maxx, maxy = walls.bounds
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    return {"name": name, "positions": b64(yup), "indices": b64(mesh.faces.astype(np.uint32)),
            "plan": plan, "floor": floor, "size": [maxx - minx, maxy - miny],
            "triangles": int(len(mesh.faces)), "notes": notes, "detection": f"detection-{slug(name)}.png",
            "openings": [{"type": o["type"], "width": round(o["width"], 1), "reason": o["reason"]} for o in openings]}


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "model"


def write_preview(path, walls, openings, floor_lines, title):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    colours = {"door": "#c8371e", "window": "#1f6fd1", "opening": "#e8a317"}
    minx, miny, maxx, maxy = walls.bounds
    fig, ax = plt.subplots(figsize=(8, 8 * (maxy - miny) / (maxx - minx)), dpi=110)
    for ls in floor_lines:
        ax.plot(*ls.xy, color="#aaa", lw=0.4)
    for p in polys(walls):
        ax.fill(*p.exterior.xy, color="#222")
        for h in p.interiors:
            ax.fill(*h.xy, color="white")
    for i, o in enumerate(openings):
        ax.fill(*o["poly"].exterior.xy, color=colours[o["type"]])
        c = o["poly"].centroid
        ax.annotate(f"{i + 1}", (c.x, c.y), fontsize=8, color=colours[o["type"]], fontweight="bold",
                    xytext=(5, 5), textcoords="offset points")
    ax.set_aspect("equal")
    ax.set_title(f"{title}\nblack = wall   red = door   blue = window   amber = gap read as doorway", fontsize=9)
    ax.axis("off")
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)


def build_variant(name, items, k, wall_layers, extra_lines, args):
    notes = []

    def log(msg):
        print(msg)
        notes.append(msg)

    print(f"--- {name}")
    wall_items = [it for it in items if it["type"] != "CIRCLE"
                  and (it["layer"] in wall_layers if wall_layers else
                       layer_kind(it["layer"], it["blocks"]) not in ("ignore", "door", "window"))]
    lines = [to_mm(ls, k) for it in wall_items for ls in it["lines"]] + [to_mm(l, k) for l in extra_lines]
    walls, T = find_walls(lines, log)
    openings = pair_openings(walls, cap_edges(walls, T), T)
    if openings:  # wall ends at openings give the true thickness; filter again with it
        Tc = float(np.median([o["depth"] for o in openings]))
        if abs(Tc - T) > 0.1 * Tc:
            walls, T = find_walls(lines, log, T=Tc)
            openings = pair_openings(walls, cap_edges(walls, T), T)
    classify(openings, items, k, T)
    depths = sorted({round(o["depth"] / 25.4 * 8) / 8 for o in openings})
    if depths:
        log("wall thickness at openings: " + ", ".join(f"{d:g} in" for d in depths))
    for i, o in enumerate(openings, 1):
        log(f"  opening {i}: {o['type']:8s} {o['width'] / 25.4:5.1f} in wide - {o['reason']}")
    mesh = build_mesh(walls, openings, args.wall_height, args.door_height,
                      args.window_sill, args.window_head, args.floor)
    floor_lines = [to_mm(ls, k) for it in items if layer_kind(it["layer"]) != "ignore" for ls in it["lines"]]
    log(f"mesh: {len(mesh.faces)} triangles, watertight={mesh.is_watertight}")
    return walls, openings, mesh, floor_lines, notes


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dxf")
    ap.add_argument("--out", default="build")
    ap.add_argument("--config", help="JSON settings for this drawing (wall layers, layouts, extra walls)")
    ap.add_argument("--units", choices=sorted(UNIT_NAMES), help="override the drawing units")
    ap.add_argument("--wall-height", type=length_mm, default=length_mm("7ft"))
    ap.add_argument("--door-height", type=length_mm, default=length_mm("6'6\""))
    ap.add_argument("--window-sill", type=length_mm, default=length_mm("5ft"))
    ap.add_argument("--window-head", type=length_mm, default=length_mm("7ft"))
    ap.add_argument("--floor", type=length_mm, default=0.0, help="add a floor slab this thick (0 = none)")
    args = ap.parse_args()
    out = Path(args.out)
    cfg = json.loads(Path(args.config).read_text()) if args.config else {}

    doc, items, code = read_dxf(args.dxf, args.units or cfg.get("units"))
    flatten(items, tol=0.05)
    if code not in MM_PER_UNIT:
        code = guess_units(items)
        print(f"drawing units not set; guessed {[n for n, c in UNIT_NAMES.items() if c == code][0]}")
    k = MM_PER_UNIT[code]
    print(f"units: {[n for n, c in UNIT_NAMES.items() if c == code][-1]}; "
          f"layers: {', '.join(sorted({it['layer'] for it in items}))}")

    base_walls = set(cfg.get("wall_layers", []))
    floor_only = set(cfg.get("floor_only_layers", []))
    variants = cfg.get("variants") or [{"name": Path(args.dxf).stem, "layers": []}]
    variant_layers = {l for v in variants for l in v["layers"]}
    extra = [LineString([e["from"], e["to"]]) for e in cfg.get("extra_wall_lines", [])]
    if not base_walls:
        auto = sorted({it["layer"] for it in items if layer_kind(it["layer"]) == "wall"})
        base_walls = set(auto)

    out.mkdir(parents=True, exist_ok=True)
    built, centre = [], None
    for v in variants:
        mine = set(v["layers"])
        active = [it for it in items if it["layer"] not in variant_layers or it["layer"] in mine]
        if cfg:
            active = [it for it in active if it["layer"] in base_walls | floor_only | mine]
        walls, openings, mesh, floor_lines, notes = build_variant(
            v["name"], active, k, (base_walls | mine) if base_walls else set(), extra, args)
        if centre is None:
            minx, miny, maxx, maxy = walls.bounds
            centre = ((minx + maxx) / 2, (miny + maxy) / 2)
        d = out / slug(v["name"])
        d.mkdir(exist_ok=True)
        mesh.export(d / "model.stl")
        mesh.export(d / "model.glb")
        write_preview(out / f"detection-{slug(v['name'])}.png", walls, openings, floor_lines, v["name"])
        built.append(variant_data(mesh, walls, openings, floor_lines, centre, v["name"], notes))

    data = {"source": Path(args.dxf).name, "wallHeight": args.wall_height, "doorHeight": args.door_height,
            "windowSill": args.window_sill, "windowHead": args.window_head, "floor": args.floor,
            "variantLabel": cfg.get("variant_label", "Layout"), "variants": built}
    (out / "model.json").write_text(json.dumps(data))
    print(f"wrote {len(built)} layout(s) to {out}/")


if __name__ == "__main__":
    main()
