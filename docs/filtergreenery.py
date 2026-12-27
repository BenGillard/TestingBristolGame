import json
from pathlib import Path

BOUNDARY_PATH = Path("assets/bs_outer_boundary.geojson")
GREENERY_PATH = Path("assets/bs_libraries.geojson")


def extract_rings(geom):
    if not geom:
        return []
    gtype = geom.get("type")
    if gtype == "Polygon":
        return [geom["coordinates"][0]]
    if gtype == "MultiPolygon":
        return [poly[0] for poly in geom["coordinates"]]
    if gtype == "GeometryCollection":
        rings = []
        for g in geom.get("geometries", []):
            rings.extend(extract_rings(g))
        return rings
    if gtype == "Feature":
        return extract_rings(geom.get("geometry"))
    if gtype == "FeatureCollection":
        rings = []
        for f in geom.get("features", []):
            rings.extend(extract_rings(f))
        return rings
    return []


def is_point_inside(lng, lat, rings):
    for ring in rings:
        inside = False
        j = len(ring) - 1
        for i in range(len(ring)):
            xi, yi = ring[i][0], ring[i][1]
            xj, yj = ring[j][0], ring[j][1]
            intersect = ((yi > lat) != (yj > lat)) and (
                lng < (xj - xi) * (lat - yi) / (yj - yi) + xi
            )
            if intersect:
                inside = not inside
            j = i
        if inside:
            return True
    return False


def get_all_coords(coords):
    if not isinstance(coords, list) or not coords:
        return []
    if isinstance(coords[0], (int, float)) and isinstance(coords[1], (int, float)):
        return [coords]
    result = []
    for child in coords:
        result.extend(get_all_coords(child))
    return result


def is_feature_inside(feature, rings):
    geom = feature.get("geometry")
    if not geom:
        return False
    coords = get_all_coords(geom.get("coordinates", []))
    if not coords:
        return False
    return all(is_point_inside(c[0], c[1], rings) for c in coords)


def main():
    boundary_data = json.loads(BOUNDARY_PATH.read_text(encoding="utf-8"))
    greenery_data = json.loads(GREENERY_PATH.read_text(encoding="utf-8"))

    rings = extract_rings(boundary_data)
    features = greenery_data.get("features", [])
    before_count = len(features)

    greenery_data["features"] = [f for f in features if is_feature_inside(f, rings)]
    after_count = len(greenery_data["features"])

    GREENERY_PATH.write_text(
        json.dumps(greenery_data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Filtered {GREENERY_PATH}: kept {after_count} of {before_count} items (removed {before_count - after_count}).")


if __name__ == "__main__":
    main()
