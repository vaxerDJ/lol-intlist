#!/usr/bin/env python3
"""
Generuje minimalistyczne ikony aplikacji (Sleek Matte Black + ostry biały geometryczny sygnet
dwóch przesuniętych rombów/ostrzy w stylu Linear / Raycast / Vercel).
"""

import math
import struct
import zlib
from pathlib import Path


def sd_polygon(px: float, py: float, verts: list[tuple[float, float]]) -> float:
    d = math.inf
    s = 1.0
    n = len(verts)
    for i in range(n):
        x1, y1 = verts[i]
        x2, y2 = verts[(i + 1) % n]
        ex, ey = x2 - x1, y2 - y1
        wx, wy = px - x1, py - y1
        proj = max(0.0, min(1.0, (wx * ex + wy * ey) / (ex * ex + ey * ey)))
        dx = wx - ex * proj
        dy = wy - ey * proj
        d = min(d, dx * dx + dy * dy)

        c1 = py >= y1
        c2 = py < y2
        c3 = ex * wy > ey * wx
        if (c1 and c2 and c3) or (not c1 and not c2 and not c3):
            s = -s
    return s * math.sqrt(d)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def render_icon_rgba(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    cx = (size - 1) / 2.0
    cy = (size - 1) / 2.0
    aa = 2.2 / size

    # Minimalistyczny geometryczny sygnet "S" z dwóch ostrych równoległoboków (jak w topowych apkach pro)
    top_blade = [
        (-0.14, -0.44),
        (0.42, -0.44),
        (0.18, -0.05),
        (-0.38, -0.05),
    ]
    bot_blade = [
        (-0.18, 0.05),
        (0.38, 0.05),
        (0.14, 0.44),
        (-0.42, 0.44),
    ]

    for y in range(size):
        ny = (y - cy) / (size * 0.5)
        for x in range(size):
            nx = (x - cx) / (size * 0.5)
            idx = (y * size + x) * 4

            ax, ay = abs(nx), abs(ny)
            corner_r = 0.23
            qx = max(ax - (0.92 - corner_r), 0.0)
            qy = max(ay - (0.92 - corner_r), 0.0)
            dist_bg = math.hypot(qx, qy) - corner_r

            if dist_bg > aa:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue

            alpha = 1.0 - smoothstep(-aa, aa, dist_bg)

            # Matowa głęboka czerń z subtelnym górnym światłem (#16161A -> #09090B)
            top_light = max(0.0, 0.65 - (ny + 0.85) * 0.45)
            base_v = 10.0 + top_light * 14.0
            r = base_v
            g = base_v
            b = base_v + 2.0

            # Cieniutki, dyskretny szary obrys squircle (#27272A)
            border_bg = 1.0 - smoothstep(0.0, 0.03, abs(dist_bg + 0.016))
            b_mix = border_bg * 0.42
            r = r * (1.0 - b_mix) + 68.0 * b_mix
            g = g * (1.0 - b_mix) + 68.0 * b_mix
            b = b * (1.0 - b_mix) + 74.0 * b_mix

            # Górne ostrze: czysta biel (#FAFAFA)
            sd_top = sd_polygon(nx, ny, top_blade)
            in_top = 1.0 - smoothstep(-aa, aa, sd_top)
            if in_top > 0.0:
                r = r * (1.0 - in_top) + 250.0 * in_top
                g = g * (1.0 - in_top) + 250.0 * in_top
                b = b * (1.0 - in_top) + 252.0 * in_top

            # Dolne ostrze: lekko przygaszone srebro (#A1A1AA) dla głębi
            sd_bot = sd_polygon(nx, ny, bot_blade)
            in_bot = 1.0 - smoothstep(-aa, aa, sd_bot)
            if in_bot > 0.0:
                r = r * (1.0 - in_bot) + 185.0 * in_bot
                g = g * (1.0 - in_bot) + 185.0 * in_bot
                b = b * (1.0 - in_bot) + 195.0 * in_bot

            buf[idx] = int(max(0, min(255, round(r))))
            buf[idx + 1] = int(max(0, min(255, round(g))))
            buf[idx + 2] = int(max(0, min(255, round(b))))
            buf[idx + 3] = int(max(0, min(255, round(alpha * 255))))

    return bytes(buf)


def encode_png(width: int, height: int, rgba: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)
        raw_rows.extend(rgba[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def build_ico(png_entries: list[tuple[int, bytes]]) -> bytes:
    count = len(png_entries)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + count * 16
    directory = bytearray()
    payload = bytearray()

    for size, png_data in png_entries:
        dim_byte = 0 if size >= 256 else size
        directory.extend(
            struct.pack("<BBBBHHII", dim_byte, dim_byte, 0, 0, 1, 32, len(png_data), offset)
        )
        payload.extend(png_data)
        offset += len(png_data)

    return header + bytes(directory) + bytes(payload)


def build_icns(png_256: bytes) -> bytes:
    entry_len = 8 + len(png_256)
    total_len = 8 + entry_len
    return b"icns" + struct.pack(">I", total_len) + b"ic08" + struct.pack(">I", entry_len) + png_256


def main() -> None:
    out_dir = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"
    out_dir.mkdir(parents=True, exist_ok=True)

    png_cache: dict[int, bytes] = {}
    for sz in (16, 32, 48, 64, 128, 256):
        png_cache[sz] = encode_png(sz, sz, render_icon_rgba(sz))

    (out_dir / "32x32.png").write_bytes(png_cache[32])
    (out_dir / "128x128.png").write_bytes(png_cache[128])
    (out_dir / "128x128@2x.png").write_bytes(png_cache[256])
    (out_dir / "icon.png").write_bytes(png_cache[256])
    (out_dir / "icon.ico").write_bytes(build_ico([(sz, png_cache[sz]) for sz in (16, 32, 48, 64, 256)]))
    (out_dir / "icon.icns").write_bytes(build_icns(png_cache[256]))
    print("Wygenerowano minimalistyczne ikony Sleek Black.")


if __name__ == "__main__":
    main()
