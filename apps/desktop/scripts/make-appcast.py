#!/usr/bin/env python3
"""生成 Sparkle appcast（ADR-0028）。

用法：
  make-appcast.py --version 0.3.2 --build 2 --url https://…/Pally-0.3.2.zip \
      --signature <base64> --length 123456 --out build/appcast.xml
"""

import argparse
import datetime
import xml.etree.ElementTree as ET


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--version", required=True)
    p.add_argument("--build", required=True)
    p.add_argument("--url", required=True)
    p.add_argument("--signature", required=True)
    p.add_argument("--length", required=True, type=int)
    p.add_argument("--min-os", default="14.0")
    p.add_argument("--out", required=True)
    a = p.parse_args()

    rss = ET.Element("rss", {"version": "2.0", "xmlns:sparkle": "http://sparkle-project.org"})
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = "Pally"
    ET.SubElement(channel, "link").text = a.url
    ET.SubElement(channel, "description").text = "Pally 桌面更新"

    item = ET.SubElement(channel, "item")
    ET.SubElement(item, "title").text = f"Pally {a.version}"
    ET.SubElement(item, "pubDate").text = datetime.datetime.now(datetime.timezone.utc).strftime(
        "%a, %d %b %Y %H:%M:%S +0000"
    )
    ET.SubElement(item, "sparkle:version").text = a.build
    ET.SubElement(item, "sparkle:shortVersionString").text = a.version
    ET.SubElement(item, "sparkle:minimumSystemVersion").text = a.min_os
    ET.SubElement(
        item,
        "enclosure",
        {
            "url": a.url,
            "length": str(a.length),
            "type": "application/octet-stream",
            "sparkle:edSignature": a.signature,
        },
    )

    tree = ET.ElementTree(rss)
    ET.indent(tree, space="  ")
    tree.write(a.out, encoding="utf-8", xml_declaration=True)


if __name__ == "__main__":
    main()
