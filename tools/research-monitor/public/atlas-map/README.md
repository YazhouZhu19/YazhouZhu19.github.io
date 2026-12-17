# Research Atlas basemap

Made with [Natural Earth](https://www.naturalearthdata.com/). The source vectors are [public domain](https://www.naturalearthdata.com/about/terms-of-use/).

`world.json` contains WGS84 longitude/latitude coordinates in a GeoJSON FeatureCollection. Render countries first, then paint lakes with the water color. Outer rings wind clockwise for D3 spherical projections. Boundaries follow the source dataset's cartographic conventions. The map is for regional orientation, and is too generalized for campus-level navigation.

| Feature | Source | Selection |
| --- | --- | --- |
| `country` | [Admin 0 – Countries, 1:50m, v5.1.1](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/) | All 242 countries and territories at this scale |
| `lake` | [Lakes + Reservoirs, 1:50m, v5.0.0](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-lakes-reservoirs/) | 142 named features with minimum zoom up to four, excluding duplicate outlines |

## Rebuilding

Run these commands from `tools/research-monitor` with Python 3.12. The site ships the finished file. Normal builds and browsers do not need Python or a map service.

```sh
work=$(mktemp -d)
python3.12 -m venv "$work/env"
"$work/env/bin/python" -m pip install pyshp==2.3.1 shapely==2.1.2
curl -fLsS https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_countries.zip -o "$work/ne_50m_admin_0_countries.zip"
curl -fLsS https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_lakes.zip -o "$work/ne_50m_lakes.zip"
"$work/env/bin/python" scripts/prepare-basemap.py "$work"
```

The script verifies the source hashes, simplifies shared boundaries together and snaps coordinates to a 0.001° grid. For new releases, check the source versions, hashes and feature counts before updating the script.
