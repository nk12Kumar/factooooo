"""Generate the Factooooo application icon (build/icon.ico + PNG preview).
Pure stdlib: shapes are rasterised with signed-distance functions and 4x supersampling,
then encoded as PNG and wrapped in an ICO container (PNG-in-ICO, Vista+ compatible).
"""
import math
import struct
import zlib
from pathlib import Path

S = 2048  # supersampled canvas
OUT_ICO = 256  # Windows icon: a single 256 px image in an ICO, the size Explorer actually asks for
OUT_PNG = 1024  # macOS needs at least 512, and a .icns is generated from this
SS = S // OUT_ICO

BG_TOP = (18, 25, 30)
BG_BOT = (8, 11, 13)
TEAL = (45, 212, 191)
TEAL_DEEP = (13, 148, 136)
TEAL_SOFT = (153, 246, 228)


def sd_round_rect(x, y, cx, cy, hw, hh, r):
    dx = abs(x - cx) - (hw - r)
    dy = abs(y - cy) - (hh - r)
    ax, ay = max(dx, 0.0), max(dy, 0.0)
    return math.hypot(ax, ay) + min(max(dx, dy), 0.0) - r


def sd_segment(x, y, ax, ay, bx, by):
    """Distance from point to segment ab."""
    vx, vy = bx - ax, by - ay
    wx, wy = x - ax, y - ay
    L2 = vx * vx + vy * vy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / L2))
    return math.hypot(wx - t * vx, wy - t * vy)


def hex_points(cx, cy, r):
    return [(cx + r * math.cos(math.radians(60 * i - 30)),
             cy + r * math.sin(math.radians(60 * i - 30))) for i in range(6)]


def sd_polyline(x, y, pts):
    """Distance to the outline of a closed polyline."""
    d = min(sd_segment(x, y, pts[i][0], pts[i][1], pts[(i + 1) % len(pts)][0], pts[(i + 1) % len(pts)][1])
            for i in range(len(pts)))
    return d


def sd_box(x, y, cx, cy, hw, hh):
    dx, dy = abs(x - cx) - hw, abs(y - cy) - hh
    return math.hypot(max(dx, 0.0), max(dy, 0.0)) + min(max(dx, dy), 0.0)


def coverage(d):
    """1 inside, 0 outside, smooth 1px band."""
    if d < -1.0:
        return 1.0
    if d > 1.0:
        return 0.0
    return (1.0 - d) * 0.5


def mix(c1, c2, t):
    return tuple(c1[i] + (c2[i] - c1[i]) * t for i in range(3))


def render(size=S):
    buf = bytearray(size * size * 4)
    cx = cy = size / 2.0
    plate = size * 0.5 - size * 0.02
    hexr = size * 0.295
    stroke = size * 0.024
    hexpts = hex_points(cx, cy, hexr)

    for y in range(size):
        t_bg = y / size
        base = mix(BG_TOP, BG_BOT, t_bg ** 0.85)
        for x in range(size):
            col = (10, 13, 15)
            a = 0.0
            # plate
            d = sd_round_rect(x, y, cx, cy, plate, plate, size * 0.115)
            c = coverage(d)
            if c > 0:
                col = base
                a = c
            # hexagon outline
            dh = sd_polyline(x, y, hexpts) - stroke / 2
            ch = coverage(dh)
            if ch > 0:
                shade = mix(TEAL_DEEP, TEAL, 0.55 + 0.45 * (1 - y / size))
                col = mix(col, shade, ch)
                a = max(a, ch)
            # letter F
            fw = size * 0.030
            x0 = cx - size * 0.105
            top = cy - size * 0.135
            bot = cy + size * 0.135
            mid = cy + size * 0.004
            right = cx + size * 0.105
            bars = [
                sd_box(x, y, x0 + fw / 2, (top + bot) / 2, fw / 2, (bot - top) / 2),      # stem
                sd_box(x, y, (x0 + right) / 2, top + fw / 2, (right - x0) / 2, fw / 2),   # top
                sd_box(x, y, (x0 + right - size * 0.035) / 2, mid, (right - size * 0.035 - x0) / 2, fw / 2),
            ]
            df = min(bars)
            cf = coverage(df)
            if cf > 0:
                col = mix(col, TEAL_SOFT, cf)
                a = max(a, cf)

            i = (y * size + x) * 4
            buf[i] = int(col[0])
            buf[i + 1] = int(col[1])
            buf[i + 2] = int(col[2])
            buf[i + 3] = int(a * 255)
    return buf


def downsample(buf, src, dst):
    step = src // dst  # box filter: average each step x step block
    out = bytearray(dst * dst * 4)
    for y in range(dst):
        for x in range(dst):
            r = g = b = a = 0
            for sy in range(step):
                for sx in range(step):
                    i = ((y * step + sy) * src + (x * step + sx)) * 4
                    r += buf[i]
                    g += buf[i + 1]
                    b += buf[i + 2]
                    a += buf[i + 3]
            n = step * step
            j = (y * dst + x) * 4
            out[j] = r // n
            out[j + 1] = g // n
            out[j + 2] = b // n
            out[j + 3] = a // n
    return out


def png_bytes(rgba, size):
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        raw += rgba[y * size * 4 : (y + 1) * size * 4]

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return (
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', ihdr)
        + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
        + chunk(b'IEND', b'')
    )


def main():
    root = Path(__file__).resolve().parent.parent
    build = root / 'build'
    build.mkdir(exist_ok=True)

    big = render(S)

    # Windows: one 256 px image inside the ICO.
    ico_png = png_bytes(downsample(big, S, OUT_ICO), OUT_ICO)
    header = struct.pack('<HHH', 0, 1, 1)
    entry = struct.pack('<BBBBHHII', 0, 0, 0, 0, 1, 32, len(ico_png), 22)
    (build / 'icon.ico').write_bytes(header + entry + ico_png)

    # macOS: a 1024 px PNG. electron-builder refuses anything smaller than 512, and turns this into
    # the .icns the app bundle needs.
    mac_png = png_bytes(downsample(big, S, OUT_PNG), OUT_PNG)
    (build / 'icon.png').write_bytes(mac_png)

    print(f'icon.ico {len(ico_png) + 22} bytes, icon.png {len(mac_png)} bytes ({OUT_PNG}px)')


if __name__ == '__main__':
    main()
