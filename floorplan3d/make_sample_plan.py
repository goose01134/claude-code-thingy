#!/usr/bin/env python3
"""Write a small test floor plan in the style LibreCAD drawings usually use:
double-line walls trimmed at openings, door swings drawn as arcs, and windows
drawn as glazing lines across the gap. Everything is on layer 0 on purpose, so
the converter has to work out walls, doors and windows from the geometry alone.

Units: inches. Cabin is 24 ft x 16 ft with one interior wall.
"""
import sys
import ezdxf
from shapely.geometry import box
from shapely.geometry.polygon import orient

out = sys.argv[1] if len(sys.argv) > 1 else "sample_plan.dxf"

outer = box(0, 0, 288, 192)
rooms = [box(6, 6, 162, 186), box(166.5, 6, 282, 186)]  # 6" outside walls, 4.5" inside wall
walls = outer
for r in rooms:
    walls = walls.difference(r)

openings = {
    "front_door": box(60, 0, 96, 6),          # 36" in the bottom wall
    "inner_door": box(162, 100, 166.5, 130),  # 30" in the interior wall
    "win_bottom": box(200, 0, 248, 6),
    "win_top_a": box(40, 186, 88, 192),
    "win_top_b": box(200, 186, 236, 192),
    "win_left": box(0, 70, 6, 118),
}
for o in openings.values():
    walls = walls.difference(o)

doc = ezdxf.new("R2000")
doc.header["$INSUNITS"] = 1
msp = doc.modelspace()


def ring_to_lines(ring):
    pts = list(ring.coords)
    for a, b in zip(pts, pts[1:]):
        msp.add_line(a, b)


for poly in getattr(walls, "geoms", [walls]):
    poly = orient(poly)
    ring_to_lines(poly.exterior)
    for hole in poly.interiors:
        ring_to_lines(hole)

# Door swings: leaf drawn open at 90 degrees plus the swing arc.
msp.add_line((60, 6), (60, 42))
msp.add_arc((60, 6), 36, 0, 90)
msp.add_line((166.5, 100), (196.5, 100))
msp.add_arc((166.5, 100), 30, 0, 90)

# Windows: two glazing lines across each opening.
for x0, x1, y in [(200, 248, 0), (40, 88, 186), (200, 236, 186)]:
    msp.add_line((x0, y + 2), (x1, y + 2))
    msp.add_line((x0, y + 4), (x1, y + 4))
msp.add_line((2, 70), (2, 118))
msp.add_line((4, 70), (4, 118))

# Annotation that must be ignored.
doc.layers.add("DIMENSIONS")
msp.add_line((0, -24), (288, -24), dxfattribs={"layer": "DIMENSIONS"})
msp.add_text("24'-0\"", dxfattribs={"layer": "DIMENSIONS", "height": 6}).set_placement((130, -20))

doc.saveas(out)
print("wrote", out)
