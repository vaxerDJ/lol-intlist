#!/usr/bin/env python3
"""
Generuje zestaw ikon aplikacji Tauri v2 (PNG RGBA + wielorozmiarowe Windows ICO + ICNS)
w stylistyce Hextech Tactical (obsydianowe tło, heraldyczna złota tarcza SDF, czerwony wykrzyknik).
"""

import math
import struct
import zlib
from pathlib import Path


def sd_polygon(px: float, py: float, verts: list[tuple[float, float]]) -> float:
    """Signed distance function dla wielokąta (ujemna wewnątrz, dodatnia na zewnątrz)."""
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
    aa = 2.4 / size

    # Symetryczna 6-kątna tarcza Hextech z ostrym grotem na dole
    shield_verts = [
        (0.0, -0.60),
        (0.54, -0.46),
        (0.48, 0.12),
        (0.0, 0.64),
        (-0.48, 0.12),
        (-0.54, -0.46),
    ]

    for y in range(size):
        ny = (y - cy) / (size * 0.5)
        for x in range(size):
            nx = (x - cx) / (size * 0.5)
            idx = (y * size + x) * 4

            ax, ay = abs(nx), abs(ny)
            corner_r = 0.24
            qx = max(ax - (0.92 - corner_r), 0.0)
            qy = max(ay - (0.92 - corner_r), 0.0)
            dist_bg = math.hypot(qx, qy) - corner_r

            if dist_bg > aa:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue

            alpha = 1.0 - smoothstep(-aa, aa, dist_bg)

            # Tło: obsydian z turkusowo-granatowym cieniem u góry
            rad = math.hypot(nx, (ny + 0.2) * 0.9)
            r = 11 + max(0.0, 1.0 - rad) * 14
            g = 16 + max(0.0, 1.0 - rad) * 24
            b = 29 + max(0.0, 1.0 - rad) * 42

            # Złota delikatna ramka kafelka
            border_bg = 1.0 - smoothstep(0.0, 0.035, abs(dist_bg + 0.02))
            r = r * (1 - border_bg * 0.55) + 205 * (border_bg * 0.55)
            g = g * (1 - border_bg * 0.55) + 162 * (border_bg * 0.55)
            b = b * (1 - border_bg * 0.55) + 74 * (border_bg * 0.55)

            # Tarcza Hextech SDF
            sd_sh = sd_polygon(nx, ny, shield_verts)
            in_outer = 1.0 - smoothstep(-aa, aa, sd_sh)
            in_inner = 1.0 - smoothstep(-aa, aa, sd_sh + 0.095)

            if in_outer > 0.0:
                # Wnętrze tarczy
                glow = max(0.0, 1.0 - math.hypot(nx * 1.35, (ny - 0.02) * 1.25) * 1.45)
                ir = 16 + glow * 88
                ig = 18 + glow * 16
                ib = 32 + glow * 30

                # Złoty obrys Hextech (#C89B3C -> #F0E6D2)
                gold_grad = max(0.0, min(1.0, 0.55 - ny * 0.55))
                gr = 192 + 52 * gold_grad
                gg = 145 + 78 * gold_grad
                gb = 54 + 115 * gold_grad

                sr = gr * (1.0 - in_inner) + ir * in_inner
                sg = gg * (1.0 - in_inner) + ig * in_inner
                sb = gb * (1.0 - in_inner) + ib * in_inner

                r = r * (1.0 - in_outer) + sr * in_outer
                g = g * (1.0 - in_outer) + sg * in_outer
                b = b * (1.0 - in_outer) + sb * in_outer

            # Wykrzyknik alarmowy wewnątrz tarczy (SDF kapsuły zwężanej + kropka)
            t_bar = max(0.0, min(1.0, (ny + 0.30) / 0.38))
            bar_r = 0.088 - t_bar * 0.028
            cy_clamped = max(-0.30, min(0.08, ny))
            sd_bar = math.hypot(nx, ny - cy_clamped) - bar_r
            sd_dot = math.hypot(nx, ny - 0.285) - 0.078
            sd_exc = min(sd_bar, sd_dot)

            in_exc = 1.0 - smoothstep(-aa, aa, sd_exc)
            if in_exc > 0.0:
                hi = max(0.0, min(1.0, 0.5 - ny * 0.8))
                er = 244 + 11 * hi
                eg = 58 + 52 * hi
                eb = 90 + 30 * hi
                r = r * (1.0 - in_exc) + er * in_exc
                g = g * (1.0 - in_exc) + eg * in_exc
                b = b * (1.0 - in_exc) + eb * in_exc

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
    print("Ikony Hextech wygenerowane pomyślnie.")


if __name__ == "__main__":
    main()
