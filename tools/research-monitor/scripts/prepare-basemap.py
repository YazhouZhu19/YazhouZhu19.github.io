"""Rebuild public/atlas-map/world.json from the two Natural Earth ZIP files.

Run with Python 3.12, pyshp==2.3.1, shapely==2.1.2 (GEOS 3.13.1).
Download both ZIP files into the same directory and run
    python scripts/prepare-basemap.py <download-directory>

https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_countries.zip
https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_lakes.zip

Natural Earth 1:50m, public domain. See https://www.naturalearthdata.com/about/terms-of-use/
"""

from hashlib import sha256
import json
from pathlib import Path
import sys

import shapefile
import shapely as geo

SOURCES = {
    # Natural Earth Admin 0 – Countries 5.1.1 and Lakes + Reservoirs 5.0.0
    "country": ("ne_50m_admin_0_countries.zip", "5fed433373581fa648920435f937d95f2d3c0200e067409c6478dcdf1b853139"),
    "lake": ("ne_50m_lakes.zip", "f28d42c286d96b57a17aac2cbeb432f8c65532c20063495711fbc64e24666df3"),
}


def features(directory: Path, kind: str):
    filename, digest = SOURCES[kind]
    path = directory / filename
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Unexpected {filename} checksum. Review the source version before updating.")

    polygons = {}
    with shapefile.Reader(str(path)) as reader:
        for row in reader.iterShapeRecords():
            record = row.record
            if kind == "lake":
                name = record.name or record.name_en
                if not name or record.min_zoom > 4:
                    continue
            else:
                name = "United States" if record.ADM0_A3 == "USA" else record.NAME
            # The lake layer has repeated outlines for Lake Mead and Lake Zaysan.
            shape = geo.geometry.shape(row.shape.__geo_interface__)
            if name in polygons and not shape.equals(polygons[name]):
                raise ValueError(f"Ambiguous feature name {name}")
            polygons[name] = shape

    # Simplify each shared border just once, before snapping to a 0.001° grid.
    shapes = list(polygons.values())
    if not geo.coverage_is_valid(shapes):
        raise ValueError(f"Invalid source coverage for {kind}")
    compact = geo.set_precision(geo.coverage_simplify(shapes, 0.06), 0.001)
    if not geo.coverage_is_valid(compact) or not all(geo.is_valid(compact)) or any(geo.is_empty(compact)):
        raise ValueError(f"Invalid simplified coverage for {kind}")

    # D3's spherical projections expect clockwise outer rings for small polygons.
    for name, geometry in zip(polygons, geo.orient_polygons(compact, exterior_cw=True), strict=True):
        yield {
            "type": "Feature",
            "properties": {"kind": kind, "name": name},
            "geometry": geo.geometry.mapping(geometry),
        }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    data = [feature for kind in SOURCES for feature in features(Path(sys.argv[1]), kind)]
    world = {"type": "FeatureCollection", "features": data}
    output = Path(__file__).resolve().parents[1] / "public" / "atlas-map" / "world.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(world, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf8")
    print(f"Wrote {len(data)} features to {output}")
