# -*- coding: utf-8 -*-
"""Generate high-craft Republic-era antique military/cartographic SVG atlas for WOS-ROC V1."""
import json
import math
import os
from sites_spec import SITES, RAW_ROADS, proj

W, H = 960, 980


def poly_from_lonlat(coords):
    return [proj(lon, lat) for lon, lat in coords]


def smooth_path(pts, closed=False):
    if len(pts) < 2:
        return ""
    if closed:
        # Catmull-Rom to cubic Bezier, gentle tension
        d = []
        n = len(pts)
        for i in range(n):
            p0 = pts[(i - 1) % n]
            p1 = pts[i]
            p2 = pts[(i + 1) % n]
            p3 = pts[(i + 2) % n]
            c1 = (p1[0] + (p2[0] - p0[0]) / 6.0, p1[1] + (p2[1] - p0[1]) / 6.0)
            c2 = (p2[0] - (p3[0] - p1[0]) / 6.0, p2[1] - (p3[1] - p1[1]) / 6.0)
            if i == 0:
                d.append(f"M{p1[0]:.1f} {p1[1]:.1f}")
            d.append(f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}")
        d.append("Z")
        return " ".join(d)
    d = [f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"]
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6.0, p1[1] + (p2[1] - p0[1]) / 6.0)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6.0, p2[1] - (p3[1] - p1[1]) / 6.0)
        d.append(f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}")
    return " ".join(d)


def clip_half_plane(poly, a, b, c):
    """Clip polygon to half-plane a*x + b*y + c <= 0."""
    if not poly:
        return []
    out = []
    n = len(poly)
    for i in range(n):
        p1 = poly[i]
        p2 = poly[(i + 1) % n]
        v1 = a * p1[0] + b * p1[1] + c
        v2 = a * p2[0] + b * p2[1] + c
        in1 = v1 <= 1e-9
        in2 = v2 <= 1e-9
        if in1 and in2:
            out.append(p2)
        elif in1 and not in2:
            t = v1 / (v1 - v2)
            out.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
        elif not in1 and in2:
            t = v1 / (v1 - v2)
            out.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
            out.append(p2)
    return out


def voronoi_cell(sid, all_sites, bbox=(0, 0, W, H)):
    sx, sy = all_sites[sid]["x"], all_sites[sid]["y"]
    x0, y0, x1, y1 = bbox
    poly = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    for oid, other in all_sites.items():
        if oid == sid:
            continue
        ox, oy = other["x"], other["y"]
        # (p - s)^2 <= (p - o)^2  <=>  2*(o-s)*p + (s^2 - o^2) <= 0
        a = 2.0 * (ox - sx)
        b = 2.0 * (oy - sy)
        c = (sx * sx + sy * sy) - (ox * ox + oy * oy)
        poly = clip_half_plane(poly, a, b, c)
        if not poly:
            break
    return poly


def poly_to_svg(pts):
    if len(pts) < 3:
        return ""
    return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"


def centroid(pts):
    if not pts:
        return (0, 0)
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


# Main China + Vladivostok silhouette (simplified accurate lon/lat outline)
CHINA_LONLAT = [
    # Xinjiang NW -> North Mongolia arc -> Heilongjiang
    (73.6, 39.4), (75.2, 41.0), (80.0, 42.5), (82.8, 45.2), (86.8, 48.0),
    (91.0, 47.0), (96.0, 43.2), (101.0, 42.5), (107.0, 42.2), (112.0, 44.2),
    (116.5, 45.8), (119.0, 49.5), (122.5, 51.0), (126.5, 50.6), (130.5, 48.8),
    # Far East / Vladivostok pocket
    (134.8, 47.8), (134.6, 44.5), (132.9, 42.7), (130.5, 42.3),
    # Yalu / Liaodong / Bohai Bay
    (128.0, 41.6), (124.2, 40.0), (122.2, 39.4), (121.2, 38.7),
    (122.0, 40.3), (121.0, 40.7), (119.5, 39.8), (118.0, 39.0),
    (117.7, 38.6), (118.6, 37.9),
    # Shandong Peninsula
    (120.5, 37.7), (122.5, 37.4), (122.0, 36.7), (120.4, 35.9), (119.3, 34.8),
    # Jiangsu / Yangtze / Hangzhou Bay
    (120.6, 33.4), (121.9, 31.6), (121.8, 30.8), (120.9, 30.2), (122.2, 29.8),
    (121.6, 28.4), (120.5, 27.1),
    # Fujian / Guangdong coast
    (119.6, 25.9), (118.9, 24.8), (117.8, 24.0), (116.6, 23.2),
    (114.6, 22.4), (114.1, 22.1), (113.5, 22.3), (112.1, 21.6),
    (110.2, 20.6), (109.2, 21.3), (108.0, 21.5),
    # Yunnan / Tibet / Pamir southern border
    (105.0, 22.4), (101.8, 21.6), (98.5, 24.0), (97.3, 27.5),
    (93.5, 28.1), (89.0, 27.6), (84.0, 28.6), (79.5, 31.0),
    (75.5, 34.6), (73.5, 37.2),
]

TAIWAN_LONLAT = [
    (121.5, 25.3), (121.9, 24.8), (121.5, 23.3), (120.9, 22.1),
    (120.2, 22.8), (120.3, 24.1), (120.9, 25.1),
]

HAINAN_LONLAT = [
    (110.2, 20.2), (111.0, 19.8), (110.4, 18.6), (109.3, 18.4),
    (108.7, 19.1), (109.3, 19.9),
]

# Muted surrounding landmasses for cartographic richness (Korean peninsula, Siberia edge, Indochina, Mongolia)
CONTEXT_POLYS = [
    # Siberia / Mongolia backdrop
    [(70, 52), (138, 52), (138, 46), (134.8, 47.8), (130.5, 48.8), (126.5, 50.6),
     (122.5, 51.0), (119.0, 49.5), (116.5, 45.8), (112.0, 44.2), (107.0, 42.2),
     (101.0, 42.5), (96.0, 43.2), (91.0, 47.0), (86.8, 48.0), (82.8, 45.2),
     (80.0, 42.5), (75.2, 41.0), (73.6, 39.4), (70, 40)],
    # Korea
    [(124.2, 40.0), (128.0, 41.6), (130.5, 42.3), (129.4, 39.5), (129.3, 35.4),
     (126.5, 34.7), (125.9, 36.8), (125.1, 38.6), (124.3, 39.9)],
    # Indochina & Burma
    [(108.0, 21.5), (105.0, 22.4), (101.8, 21.6), (98.5, 24.0), (97.3, 27.5),
     (93.5, 28.1), (89.0, 27.6), (84.0, 28.6), (79.5, 31.0), (75.5, 34.6),
     (73.5, 37.2), (73.6, 39.4), (70, 40), (70, 17), (109.5, 17), (109.2, 18.0),
     (107.8, 19.6), (106.5, 20.4)],
    # Kyushu / Honshu hint on far right
    [(130.3, 31.0), (131.8, 32.8), (134.8, 34.6), (136.0, 34.2), (136.0, 30.8)],
]

# Stylized mountain chevron peaks (lon, lat)
MOUNTAINS = [
    # 天山
    (83.5, 42.6), (85.2, 42.8), (87.0, 42.5), (89.5, 42.7),
    # 昆仑 / 祁连
    (82.0, 35.8), (86.0, 35.6), (91.0, 35.3), (96.0, 38.8), (99.8, 38.0),
    # 横断山
    (99.5, 30.5), (100.3, 28.4), (100.8, 26.8), (98.8, 27.6),
    # 秦岭
    (106.5, 33.6), (108.2, 33.6), (110.0, 33.5), (111.5, 33.7),
    # 太行山
    (113.5, 38.9), (113.4, 37.3), (113.0, 35.8),
    # 南岭 / 武夷山
    (111.5, 25.0), (113.5, 24.9), (115.2, 24.8), (117.6, 27.1), (117.0, 26.1), (116.5, 25.0),
    # 大兴安岭
    (120.5, 46.8), (121.6, 45.2), (119.5, 43.5),
]


def resolve_plaque_positions():
    """Place plaques using initial (dx, dy) offsets, then repel overlaps while staying near city dot."""
    boxes = {}
    for sid, st in SITES.items():
        name_len = len(st["name"])
        pw = max(34.0, name_len * 10.6 + 12.0)
        ph = 23.0 if st["is_foreign_base"] else (24.0 if st["is_hub"] else 22.0)
        cx = max(pw / 2 + 16, min(W - pw / 2 - 16, st["x"] + st["dx"]))
        cy = max(ph / 2 + 18, min(H - ph / 2 - 18, st["y"] + st["dy"]))
        boxes[sid] = [cx, cy, pw, ph]

    ids = list(SITES.keys())
    # Keep fixed legend area (left bottom corner) and title cartouche (top left) clear
    obstacles = [
        (16, 88, 250, 88),       # title cartouche
        (18, H - 144, 178, 126), # legend
        (W - 96, H - 110, 78, 86), # compass
    ]
    for _ in range(160):
        moved = False
        # Pairwise repulsion
        for i in range(len(ids)):
            a = boxes[ids[i]]
            for j in range(i + 1, len(ids)):
                b = boxes[ids[j]]
                dx = a[0] - b[0]
                dy = a[1] - b[1]
                ox = (a[2] + b[2]) / 2.0 + 3.0 - abs(dx)
                oy = (a[3] + b[3]) / 2.0 + 3.0 - abs(dy)
                if ox > 0 and oy > 0:
                    moved = True
                    if ox < oy:
                        push = ox / 2.0 + 0.4
                        sgn = 1.0 if dx >= 0 else -1.0
                        a[0] += sgn * push
                        b[0] -= sgn * push
                    else:
                        push = oy / 2.0 + 0.4
                        sgn = 1.0 if dy >= 0 else -1.0
                        a[1] += sgn * push
                        b[1] -= sgn * push
        # Keep away from city dots slightly
        for sid in ids:
            a = boxes[sid]
            sx, sy = SITES[sid]["x"], SITES[sid]["y"]
            # Gentle spring back toward preferred anchor
            tx = sx + SITES[sid]["dx"]
            ty = sy + SITES[sid]["dy"]
            a[0] += (tx - a[0]) * 0.04
            a[1] += (ty - a[1]) * 0.04
            # Push outside obstacle boxes
            for ox0, oy0, ow, oh in obstacles:
                ocx, ocy = ox0 + ow / 2, oy0 + oh / 2
                px = (a[2] + ow) / 2 + 4 - abs(a[0] - ocx)
                py = (a[3] + oh) / 2 + 4 - abs(a[1] - ocy)
                if px > 0 and py > 0:
                    moved = True
                    if px < py:
                        a[0] += (px if a[0] >= ocx else -px)
                    else:
                        a[1] += (py if a[1] >= ocy else -py)
            a[0] = max(a[2] / 2 + 16, min(W - a[2] / 2 - 16, a[0]))
            a[1] = max(a[3] / 2 + 18, min(H - a[3] / 2 - 18, a[1]))
        if not moved:
            break
    # Verify final overlaps
    overlaps = 0
    for i in range(len(ids)):
        a = boxes[ids[i]]
        for j in range(i + 1, len(ids)):
            b = boxes[ids[j]]
            if abs(a[0] - b[0]) < (a[2] + b[2]) / 2 and abs(a[1] - b[1]) < (a[3] + b[3]) / 2:
                overlaps += 1
    print(f"Plaque layout resolved: {overlaps} residual overlaps.")
    return boxes


def build_svg():
    china_pts = poly_from_lonlat(CHINA_LONLAT)
    taiwan_pts = poly_from_lonlat(TAIWAN_LONLAT)
    hainan_pts = poly_from_lonlat(HAINAN_LONLAT)
    china_d = smooth_path(china_pts, closed=True)
    taiwan_d = smooth_path(taiwan_pts, closed=True)
    hainan_d = smooth_path(hainan_pts, closed=True)

    # Context background land
    ctx_svg = []
    for p in CONTEXT_POLYS:
        pts = poly_from_lonlat(p)
        ctx_svg.append(f'<path d="{poly_to_svg(pts)}" fill="#d6cba8" fill-opacity="0.52" stroke="#8d7e5c" stroke-width="0.6" />')

    # Voronoi counties (Taiwan = F02, Hainan = C46 directly, mainland clipped to china_d)
    county_paths = []
    mainland_sites = {k: v for k, v in SITES.items() if k not in ("F02", "C46")}
    for sid in sorted(SITES.keys()):
        if sid == "F02":
            county_paths.append(f'<path data-id="{sid}" d="{taiwan_d}" fill="#dfd1b1" stroke="#6f6349" stroke-width="0.8" />')
        elif sid == "C46":
            county_paths.append(f'<path data-id="{sid}" d="{hainan_d}" fill="#dfd1b1" stroke="#6f6349" stroke-width="0.8" />')
        else:
            cell = voronoi_cell(sid, mainland_sites)
            if len(cell) >= 3:
                county_paths.append(f'<path data-id="{sid}" d="{poly_to_svg(cell)}" fill="#dfd1b1" stroke="#6f6349" stroke-width="0.7" />')

    # Mountain chevrons
    mtn_svg = []
    for lon, lat in MOUNTAINS:
        x, y = proj(lon, lat)
        mtn_svg.append(
            f'<path d="M{x-7:.1f} {y+4:.1f} L{x-1:.1f} {y-4:.1f} L{x+1:.1f} {y-2:.1f} L{x+3:.1f} {y-5:.1f} L{x+9:.1f} {y+4:.1f}" '
            f'fill="none" stroke="#7d6949" stroke-width="0.85" opacity="0.52" stroke-linecap="round" stroke-linejoin="round" />'
        )

    # Roads, Railways, Sea lanes
    sea_svg, road_svg, rail_svg = [], [], []
    for a, b, rtype in RAW_ROADS:
        pa, pb = SITES[a], SITES[b]
        if rtype == "sea":
            mx = (pa["x"] + pb["x"]) / 2.0 + 18.0
            my = (pa["y"] + pb["y"]) / 2.0 + 6.0
            sea_svg.append(
                f'<path d="M{pa["x"]:.1f} {pa["y"]:.1f} Q{mx:.1f} {my:.1f} {pb["x"]:.1f} {pb["y"]:.1f}" '
                f'fill="none" stroke="#c9e2dd" stroke-width="1.35" stroke-dasharray="3.5 4" opacity="0.78" />'
            )
        elif rtype == "road":
            road_svg.append(
                f'<line x1="{pa["x"]:.1f}" y1="{pa["y"]:.1f}" x2="{pb["x"]:.1f}" y2="{pb["y"]:.1f}" '
                f'stroke="#9f6c47" stroke-width="1.15" stroke-dasharray="3 2.5" opacity="0.7" />'
            )
        else:
            # Double-track Republic railway
            rail_svg.append(
                f'<line x1="{pa["x"]:.1f}" y1="{pa["y"]:.1f}" x2="{pb["x"]:.1f}" y2="{pb["y"]:.1f}" '
                f'stroke="#2f271f" stroke-width="2.1" opacity="0.86" />'
            )
            rail_svg.append(
                f'<line x1="{pa["x"]:.1f}" y1="{pa["y"]:.1f}" x2="{pb["x"]:.1f}" y2="{pb["y"]:.1f}" '
                f'stroke="#f6ebd2" stroke-width="1.1" stroke-dasharray="3.2 3.2" opacity="0.9" />'
            )

    # Subtle graticule lines for military map authenticity
    grat_svg = []
    for lon in (80, 90, 100, 110, 120, 130):
        x, _ = proj(lon, 30)
        grat_svg.append(f'<line x1="{x:.1f}" y1="14" x2="{x:.1f}" y2="{H-14}" stroke="#f3e7c4" stroke-width="0.4" opacity="0.16" />')
    for lat in (20, 25, 30, 35, 40, 45):
        _, y = proj(110, lat)
        grat_svg.append(f'<line x1="14" y1="{y:.1f}" x2="{W-14}" y2="{y:.1f}" stroke="#f3e7c4" stroke-width="0.4" opacity="0.16" />')

    # City markers
    marker_svg = []
    for sid, st in sorted(SITES.items()):
        x, y = st["x"], st["y"]
        sym = "#port" if st["is_foreign_base"] else ("#hub" if st["is_hub"] else "#city")
        marker_svg.append(f'<use data-id="{sid}" href="{sym}" x="{x:.1f}" y="{y:.1f}" />')

    # City plaques with subtle leader line when displaced
    boxes = resolve_plaque_positions()
    leader_svg = []
    plaque_svg = []
    for sid in sorted(SITES.keys()):
        st = SITES[sid]
        cx, cy, pw, ph = boxes[sid]
        sx, sy = st["x"], st["y"]
        dist = math.hypot(cx - sx, cy - sy)
        if dist > 18:
            leader_svg.append(
                f'<line x1="{sx:.1f}" y1="{sy:.1f}" x2="{cx:.1f}" y2="{cy:.1f}" '
                f'stroke="#4e3d28" stroke-width="0.65" opacity="0.6" />'
            )
        rx = cx - pw / 2.0
        ry = cy - ph / 2.0
        top_h = ph * 0.54
        bot_h = ph - top_h
        name_fs = 8.9 if len(st["name"]) <= 2 else (8.0 if len(st["name"]) == 3 else 7.2)
        tag_cls = "foreign" if st["is_foreign_base"] else ("hub" if st["is_hub"] else "town")
        plaque_svg.append(
            f'<g class="name {tag_cls}" data-id="{sid}">'
            f'<rect x="{rx-0.7:.1f}" y="{ry-0.7:.1f}" width="{pw+1.4:.1f}" height="{ph+1.4:.1f}" fill="none" stroke="#fff2d6" stroke-width="0.7" rx="2" opacity="0.85" />'
            f'<rect class="bg" x="{rx:.1f}" y="{ry:.1f}" width="{pw:.1f}" height="{ph:.1f}" fill="#fcf3dc" stroke="#2c443e" stroke-width="0.75" rx="1.6" />'
            f'<rect class="stripe" x="{rx+0.6:.1f}" y="{ry+top_h:.1f}" width="{pw-1.2:.1f}" height="{bot_h-0.6:.1f}" fill="#e6d6b1" rx="0.8" />'
            f'<text class="song city" x="{cx:.1f}" y="{ry+top_h-2.5:.1f}" text-anchor="middle" font-size="{name_fs:.1f}" font-weight="700" letter-spacing="0.4" fill="#17332e">{st["name"]}</text>'
            f'<text class="hei owner" x="{cx:.1f}" y="{ry+ph-2.2:.1f}" text-anchor="middle" font-size="7.4" font-weight="700" fill="#5e3b24">—</text>'
            f'</g>'
        )

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {W} {H}" id="atlas" role="img" aria-label="中华民国舆图 · 1925至1945战略沙盘">
<style>
#atlas .song{{font-family:"Songti SC","Noto Serif CJK SC","STSong","SimSun",serif}}
#atlas .hei{{font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif}}
#atlas .roman{{font-family:Georgia,"Times New Roman",serif}}
</style>
<defs>
<linearGradient id="water" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0%" stop-color="#5a8887" />
  <stop offset="52%" stop-color="#2c5c60" />
  <stop offset="100%" stop-color="#113840" />
</linearGradient>
<linearGradient id="land" x1="0" y1="0" x2="0.7" y2="1">
  <stop offset="0%" stop-color="#f9f2dd" />
  <stop offset="65%" stop-color="#e5d7b4" />
  <stop offset="100%" stop-color="#d8c8a2" />
</linearGradient>
<pattern id="wave" width="28" height="14" patternUnits="userSpaceOnUse">
  <g fill="none" stroke="#dbe7df" stroke-width="0.4" opacity="0.22">
    <path d="M0 13Q14 1 28 13 M0 9Q14 -3 28 9" />
  </g>
</pattern>
<clipPath id="mapClip"><rect width="{W}" height="{H}" /></clipPath>
<clipPath id="chinaClip">
  <path d="{china_d}" />
  <path d="{taiwan_d}" />
  <path d="{hainan_d}" />
</clipPath>
<g id="hub">
  <circle r="4.8" fill="#183834" stroke="#fff3d1" stroke-width="1.2" />
  <circle r="2.2" fill="#e9c17d" />
</g>
<g id="city">
  <circle r="3.2" fill="#233d39" stroke="#fff6de" stroke-width="1.05" />
</g>
<g id="port">
  <rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" fill="#8e2d22" stroke="#ffecc2" stroke-width="1.15" />
  <circle r="1.4" fill="#ffe6a8" />
</g>
<g id="boat">
  <path d="M-12 0 L12 0 L8 4.5 L-8 4.5 Z" fill="#635a4a" stroke="#e9dec3" stroke-width="0.6" />
  <rect x="-5" y="-5" width="7" height="5" fill="#d9cca8" stroke="#303c39" stroke-width="0.5" />
  <rect x="-2" y="-9.5" width="2.8" height="4.8" fill="#8b3426" />
  <line x1="-15" y1="6.5" x2="14" y2="6.5" stroke="#d5ebe5" stroke-width="0.6" opacity="0.7" />
</g>
</defs>
<g clip-path="url(#mapClip)">
  <rect width="{W}" height="{H}" fill="url(#water)" />
  <rect width="{W}" height="{H}" fill="url(#wave)" />
  <g id="graticule">{''.join(grat_svg)}</g>
  <g id="context">{''.join(ctx_svg)}</g>
  <!-- China base landmass shadow & fill -->
  <path d="{china_d}" fill="#0f2f32" opacity="0.28" transform="translate(3 4)" />
  <path d="{taiwan_d}" fill="#0f2f32" opacity="0.28" transform="translate(2.5 3.5)" />
  <path d="{hainan_d}" fill="#0f2f32" opacity="0.28" transform="translate(2 3)" />
  <path d="{china_d}" fill="url(#land)" />
  <path d="{taiwan_d}" fill="url(#land)" />
  <path d="{hainan_d}" fill="url(#land)" />
  <!-- Voronoi territories clipped strictly inside China + Taiwan + Hainan -->
  <g id="counties" clip-path="url(#chinaClip)">{''.join(county_paths)}</g>
  <!-- Crisp coastline outline -->
  <path d="{china_d}" fill="none" stroke="#183834" stroke-width="1.35" />
  <path d="{taiwan_d}" fill="none" stroke="#183834" stroke-width="1.2" />
  <path d="{hainan_d}" fill="none" stroke="#183834" stroke-width="1.2" />
  <!-- Subtle topography -->
  <g id="mountains">{''.join(mtn_svg)}</g>
  <!-- Sea lanes, roads, railways -->
  <g id="sealanes">{''.join(sea_svg)}</g>
  <g id="roads">{''.join(road_svg)}</g>
  <g id="railways">{''.join(rail_svg)}</g>
  <!-- Steamship accents in East China Sea & South China Sea -->
  <use href="#boat" x="780" y="618" transform="scale(0.95)" />
  <use href="#boat" x="625" y="845" transform="scale(0.85)" />
  <!-- Regional water labels -->
  <text class="song" x="692" y="458" font-size="13" fill="#dcebe4" opacity="0.46" letter-spacing="6">黄海</text>
  <text class="song" x="745" y="610" font-size="14" fill="#dcebe4" opacity="0.42" letter-spacing="6">东海</text>
  <text class="song" x="556" y="866" font-size="14" fill="#dcebe4" opacity="0.44" letter-spacing="7">南海</text>
  <text class="song" x="155" y="642" font-size="11.5" fill="#706145" opacity="0.45" letter-spacing="4">青藏高原</text>
  <text class="song" x="342" y="256" font-size="12" fill="#5e523d" opacity="0.42" letter-spacing="6">塞外大漠</text>
  <!-- City dots & leader lines -->
  <g id="leaders">{''.join(leader_svg)}</g>
  <g id="sites">{''.join(marker_svg)}</g>
  <!-- Plaques -->
  <g id="names">{''.join(plaque_svg)}</g>
  <!-- Title Cartouche -->
  <g transform="translate(20, 92)">
    <rect width="234" height="72" rx="4" fill="#133330" fill-opacity="0.93" stroke="#d5b372" stroke-width="1.4" />
    <rect x="4" y="4" width="226" height="64" rx="2" fill="none" stroke="#c89e5a" stroke-width="0.6" />
    <text class="song" x="117" y="34" text-anchor="middle" font-size="21" font-weight="700" fill="#fce9be" letter-spacing="4">民国风云舆图</text>
    <text class="roman" x="117" y="54" text-anchor="middle" font-size="9.5" fill="#dfc185" letter-spacing="1.6">WORLD OS v0.2 · 1925 – 1945</text>
  </g>
  <!-- Legend Card -->
  <g transform="translate(20, {H-138})">
    <rect width="166" height="114" rx="4" fill="#133330" fill-opacity="0.92" stroke="#d5b372" stroke-width="1.2" />
    <rect x="3.5" y="3.5" width="159" height="107" rx="2" fill="none" stroke="#b99358" stroke-width="0.55" />
    <text class="song" x="14" y="21" font-size="11.5" font-weight="700" fill="#f7e2b2" letter-spacing="2">图例</text>
    <line x1="12" y1="36" x2="48" y2="36" stroke="#2f271f" stroke-width="2.4" />
    <line x1="12" y1="36" x2="48" y2="36" stroke="#f6ebd2" stroke-width="1.1" stroke-dasharray="3.2 3.2" />
    <text class="hei" x="58" y="40" font-size="10.2" fill="#f3e6c8">铁路干线 1–3级</text>
    <line x1="12" y1="54" x2="48" y2="54" stroke="#dfaa82" stroke-width="1.4" stroke-dasharray="3 2.5" />
    <text class="hei" x="58" y="58" font-size="10.2" fill="#f3e6c8">陆路要隘</text>
    <line x1="12" y1="71" x2="48" y2="71" stroke="#b5dad4" stroke-width="1.4" stroke-dasharray="3 3.5" />
    <text class="hei" x="58" y="75" font-size="10.2" fill="#f3e6c8">海上航线</text>
    <use href="#port" x="30" y="90" />
    <text class="hei" x="58" y="94" font-size="10.2" fill="#f3e6c8">列强驻点 / 基地</text>
    <text class="song" x="14" y="106" font-size="8.6" fill="#d8b982" letter-spacing="0.8">本土五十城 · 外埠六处</text>
  </g>
  <!-- Brass Compass Rose -->
  <g transform="translate({W-58}, {H-66})">
    <circle r="29" fill="#133330" fill-opacity="0.88" stroke="#d5b372" stroke-width="1.1" />
    <circle r="24" fill="none" stroke="#c7a05d" stroke-width="0.6" stroke-dasharray="2 2" />
    <polygon points="0,-21 4,-4 0,-7 -4,-4" fill="#efd08f" />
    <polygon points="0,21 4,4 0,7 -4,4" fill="#8f7c54" />
    <polygon points="21,0 4,4 7,0 4,-4" fill="#c7a568" />
    <polygon points="-21,0 -4,4 -7,0 -4,-4" fill="#c7a568" />
    <text class="song" x="0" y="-23.5" text-anchor="middle" font-size="8.5" fill="#fce8b9">北</text>
    <circle r="2.6" fill="#a13925" stroke="#fde8b7" stroke-width="0.7" />
  </g>
  <!-- Double brass border & corner frets -->
  <rect x="4" y="4" width="{W-8}" height="{H-8}" fill="none" stroke="#103230" stroke-width="8" />
  <rect x="9" y="9" width="{W-18}" height="{H-18}" fill="none" stroke="#d9b571" stroke-width="1.4" />
  <rect x="12.5" y="12.5" width="{W-25}" height="{H-25}" fill="none" stroke="#8d6c40" stroke-width="0.7" />
  <g transform="translate(9 9) scale(1 1)"><path d="M0 24H6V16H16V6H0M24 0V6H19V19H6V0" stroke="#e4c27f" fill="none" stroke-width="1.1" /></g>
  <g transform="translate({W-9} 9) scale(-1 1)"><path d="M0 24H6V16H16V6H0M24 0V6H19V19H6V0" stroke="#e4c27f" fill="none" stroke-width="1.1" /></g>
  <g transform="translate(9 {H-9}) scale(1 -1)"><path d="M0 24H6V16H16V6H0M24 0V6H19V19H6V0" stroke="#e4c27f" fill="none" stroke-width="1.1" /></g>
  <g transform="translate({W-9} {H-9}) scale(-1 -1)"><path d="M0 24H6V16H16V6H0M24 0V6H19V19H6V0" stroke="#e4c27f" fill="none" stroke-width="1.1" /></g>
</g>
</svg>'''

    out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "atlas.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"svg": svg, "width": W, "height": H, "plaques": boxes}, f, ensure_ascii=False)
    print(f"Saved {out_path} ({len(svg)} bytes SVG)")


if __name__ == "__main__":
    build_svg()
