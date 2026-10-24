#!/usr/bin/env python3
"""把 HeroUI v3 的主题变量表求值成 nsh.json 的 `theme.cssVars`。

为什么需要这一步：
  HeroUI 的组件 CSS 全部读 CSS 自定义属性（`--accent`、`--surface`…），
  而这些变量又用 `oklch()` 和 `color-mix(in oklab, …)` 现算。NSH 没有 CSS
  变量与 color-mix，但每个 theme token 都要一个**具体值**，所以在这里把
  它们离线求值成 hex / rgba，写进 nsh.json。

用法：
  # 1) 取上游变量表（packages/styles/themes/default/variables.css，v3 分支）
  curl -fsSL https://raw.githubusercontent.com/heroui-inc/heroui/v3/packages/styles/themes/default/variables.css -o /tmp/hvariables.css
  # 2) 生成
  python3 scripts/derive-theme.py /tmp/hvariables.css > /tmp/theme.json
  # 3) 把 light/dark 两个对象塞进 nsh.json 的 theme.cssVars

上游改色后重跑本脚本即可；求值顺序（var 引用、color-mix、oklch→sRGB）
都是 CSS Color 4 / 5 的定义，与浏览器结果一致到 1 个色阶。
"""

import json
import math
import re
import sys

# ── oklch ↔ sRGB ──────────────────────────────────────────────────────────────


def oklch_to_linear(rgb_lightness, chroma, hue_deg):
    h = math.radians(hue_deg)
    a, b = chroma * math.cos(h), chroma * math.sin(h)
    l_ = rgb_lightness + 0.3963377774 * a + 0.2158037573 * b
    m_ = rgb_lightness - 0.1055613458 * a - 0.0638541728 * b
    s_ = rgb_lightness - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    return (
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    )


def linear_to_oklab(r, g, b):
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l_, m_, s_ = l ** (1 / 3), m ** (1 / 3), s ** (1 / 3)
    return (
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    )


def oklab_to_linear(L, a, b):
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    return (
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    )


def encode(x):
    x = max(0.0, min(1.0, x))
    return 12.92 * x if x <= 0.0031308 else 1.055 * (x ** (1 / 2.4)) - 0.055


def decode(x):
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


# ── 颜色解析 ─────────────────────────────────────────────────────────────────


def parse_color(text):
    """返回 ((r, g, b), alpha)，都是 0..1；解析不了给 None。"""
    t = text.strip()
    if t == "transparent":
        return ((0.0, 0.0, 0.0), 0.0)
    m = re.match(r"oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*(?:/\s*([\d.]+%?))?\)$", t)
    if m:
        L = float(m.group(1))
        L = L / 100 if m.group(2) else L
        rgb = oklch_to_linear(L, float(m.group(3)), float(m.group(4)))
        a = 1.0
        if m.group(5):
            v = m.group(5)
            a = float(v[:-1]) / 100 if v.endswith("%") else float(v)
        return (rgb, a)
    m = re.match(r"rgba?\(([^)]+)\)$", t)
    if m:
        p = [x.strip() for x in m.group(1).split(",")]
        rgb = tuple(float(x) / 255 for x in p[:3])
        a = float(p[3]) if len(p) > 3 else 1.0
        return (rgb, a)
    if t.startswith("#"):
        h = t[1:]
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        rgb = tuple(int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))
        a = int(h[6:8], 16) / 255 if len(h) >= 8 else 1.0
        return (rgb, a)
    return None


def to_css(value):
    (r, g, b), a = value
    R, G, B = (round(encode(x) * 255) for x in (r, g, b))
    if a >= 0.999:
        return "#%02x%02x%02x" % (R, G, B)
    return "rgba(%d,%d,%d,%s)" % (R, G, B, round(a, 3))


# ── 变量求值（var / color-mix） ───────────────────────────────────────────────


class Resolver:
    def __init__(self, raw):
        self.raw = raw
        self.cache = {}

    def value(self, name):
        if name in self.cache:
            return self.cache[name]
        if name not in self.raw:
            return None
        self.cache[name] = None  # 防循环引用
        got = self.resolve(self.raw[name], 0)
        self.cache[name] = got
        return got

    def resolve(self, text, depth=0):
        t = text.strip()
        if depth > 16:
            return None
        m = re.match(r"var\((--[\w-]+)(?:,\s*(.+))?\)$", t, re.S)
        if m:
            got = self.value(m.group(1)[2:])
            if got is not None:
                return got
            return self.resolve(m.group(2), depth + 1) if m.group(2) else None
        m = re.match(r"color-mix\(in\s+(oklab|oklch|srgb)\s*,\s*(.+)\)$", t, re.S)
        if m:
            return self.mix(m.group(1), m.group(2), depth)
        return parse_color(t)

    def mix(self, space, body, depth):
        parts, depth_inner, buf = [], 0, ""
        for ch in body:
            if ch == "(":
                depth_inner += 1
            elif ch == ")":
                depth_inner -= 1
            if ch == "," and depth_inner == 0:
                parts.append(buf)
                buf = ""
            else:
                buf += ch
        parts.append(buf)
        (s1, p1), (s2, p2) = self.pct(parts[0]), self.pct(parts[1])
        c1, c2 = self.resolve(s1, depth + 1), self.resolve(s2, depth + 1)
        if c1 is None or c2 is None:
            return None
        if p1 is None and p2 is None:
            p1, p2 = 50.0, 50.0
        elif p1 is None:
            p1 = 100.0 - p2
        elif p2 is None:
            p2 = 100.0 - p1
        p1, p2 = p1 / 100, p2 / 100
        # CSS Color 5：先按 alpha 预乘，再插值，透明度也一起插。
        a1, a2 = c1[1], c2[1]
        total = a1 * p1 + a2 * p2
        if total <= 0:
            return ((0.0, 0.0, 0.0), 0.0)
        w1, w2 = (a1 * p1) / total, (a2 * p2) / total
        if space.startswith("oklab"):
            l1, A1, B1 = linear_to_oklab(*c1[0])
            l2, A2, B2 = linear_to_oklab(*c2[0])
            rgb = oklab_to_linear(l1 * w1 + l2 * w2, A1 * w1 + A2 * w2, B1 * w1 + B2 * w2)
        else:
            rgb = tuple(x * w1 + y * w2 for x, y in zip(c1[0], c2[0]))
        return (rgb, total)

    @staticmethod
    def pct(text):
        s = text.strip()
        m = re.match(r"(.+?)\s+([\d.]+)%$", s, re.S)
        return (m.group(1).strip(), float(m.group(2))) if m else (s, None)


# ── 变量表切分 ───────────────────────────────────────────────────────────────

def block_after(source, marker):
    i = source.index(marker)
    j = source.index("{", i)
    depth, k = 0, j
    while k < len(source):
        if source[k] == "{":
            depth += 1
        elif source[k] == "}":
            depth -= 1
            if depth == 0:
                break
        k += 1
    return source[j + 1 : k]


def declarations(body):
    return {
        m.group(1)[2:]: m.group(2).strip()
        for m in re.finditer(r"(--[\w-]+)\s*:\s*([^;]+);", body)
    }


# shared/theme.css 里 --color-* 的名单 = 可用的 token 名
TOKENS = """accent accent-foreground accent-hover accent-soft accent-soft-foreground accent-soft-hover
backdrop background background-inverse background-secondary background-tertiary
border border-secondary border-tertiary danger danger-foreground danger-hover danger-soft
danger-soft-foreground danger-soft-hover default default-foreground default-hover default-soft
default-soft-foreground default-soft-hover field field-border field-border-focus field-border-hover
field-focus field-foreground field-hover field-placeholder focus foreground link muted
overlay overlay-foreground segment segment-foreground separator separator-secondary separator-tertiary
success success-foreground success-hover success-soft success-soft-foreground success-soft-hover
surface surface-foreground surface-hover surface-secondary surface-secondary-foreground
surface-tertiary surface-tertiary-foreground warning warning-foreground warning-hover
warning-soft warning-soft-foreground warning-soft-hover""".split()

# HeroUI 里几个带默认值的 var()（`var(--x, fallback)`）在变量表里没有直接声明，
# 这里按上游的 fallback 规则补上。
EXTRA = {
    "field": "var(--field-background)",
    "field-hover": "color-mix(in oklab, var(--field-background) 90%, var(--field-foreground) 2%)",
    "field-border-hover": "color-mix(in oklab, var(--border) 88%, var(--field-foreground) 10%)",
    "field-border-focus": "color-mix(in oklab, var(--border) 74%, var(--field-foreground) 22%)",
}


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "/tmp/hvariables.css"
    source = open(path, encoding="utf-8").read()
    source = re.sub(r"/\*.*?\*/", "", source, flags=re.S)

    common = declarations(block_after(source, ":root,\n  :host"))
    light = declarations(block_after(source, ":root,\n  .light,"))
    dark = declarations(block_after(source, ".dark,\n  [data-theme=\"dark\"],"))

    def table(scope):
        raw = {**common, **scope, **EXTRA}
        resolver = Resolver(raw)
        out = {}
        for name in TOKENS:
            got = resolver.value(name)
            if got is not None:
                out[name] = to_css(got)
        out["radius"] = "0.5rem"
        out["radius-field"] = "0.75rem"
        return out

    print(json.dumps({"light": table(light), "dark": table(dark)}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
