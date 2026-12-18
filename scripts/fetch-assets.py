import json
import os
import urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_ASSETS = ROOT / "public" / "assets"
STAGING_TREES = ROOT / ".staging" / "trees"

HEADERS = {"User-Agent": "MatchdayArena/1.0"}


def fetch_json(url: str):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return
    print(f"Downloading {url} -> {dest.relative_to(ROOT)}")
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp:
        dest.write_bytes(resp.read())


def download_hdris():
    files = fetch_json("https://api.polyhaven.com/files/kloofendal_48d_partly_cloudy_puresky")
    for res, out_name in [("2k", "sky_2k.hdr"), ("1k", "sky_1k.hdr")]:
        url = files["hdri"][res]["hdr"]["url"]
        download_file(url, PUBLIC_ASSETS / "sky" / out_name)


def pick_texture_map(files_dict, candidates):
    for key in candidates:
        if key in files_dict:
            return files_dict[key]
    return None


def convert_to_webp(src: Path, dest_std: Path, dest_low: Path, quality=78):
    dest_std.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as img:
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        if img.width > 1024 or img.height > 1024:
            img_std = img.resize((1024, 1024), Image.Resampling.LANCZOS)
        else:
            img_std = img
        img_std.save(dest_std, "WEBP", quality=quality, method=6)
        img_low = img_std.resize((512, 512), Image.Resampling.LANCZOS)
        img_low.save(dest_low, "WEBP", quality=72, method=6)


def download_textures():
    tex_specs = [
        ("grass", "leafy_grass"),
        ("asphalt", "asphalt_02"),
        ("paving", "concrete_pavers"),
        ("concrete", "concrete_floor_02"),
    ]
    raw_dir = ROOT / ".staging" / "textures"
    out_dir = PUBLIC_ASSETS / "textures"

    for local_name, slug in tex_specs:
        files = fetch_json(f"https://api.polyhaven.com/files/{slug}")
        diff_map = pick_texture_map(files, ["Diffuse", "diff", "col", "albedo"])
        norm_map = pick_texture_map(files, ["nor_gl", "Nor_gl", "normal_gl"])
        rough_map = pick_texture_map(files, ["Rough", "rough"])

        for map_label, map_data in [("diffuse", diff_map), ("normal", norm_map), ("roughness", rough_map)]:
            if not map_data or "1k" not in map_data:
                continue
            fmt = "jpg" if "jpg" in map_data["1k"] else "png"
            url = map_data["1k"][fmt]["url"]
            raw_path = raw_dir / f"{local_name}_{map_label}.{fmt}"
            download_file(url, raw_path)
            std_path = out_dir / f"{local_name}_{map_label}.webp"
            low_path = out_dir / f"{local_name}_{map_label}_low.webp"
            if not std_path.exists() or not low_path.exists():
                convert_to_webp(raw_path, std_path, low_path, quality=76 if map_label != "normal" else 82)
                print(f"Converted {std_path.name} ({std_path.stat().st_size // 1024} KB)")


def download_trees():
    tree_slugs = ["tree_small_02", "island_tree_01", "fir_tree_01"]
    for slug in tree_slugs:
        files = fetch_json(f"https://api.polyhaven.com/files/{slug}")
        gltf_block = files.get("gltf", {})
        res_key = "1k" if "1k" in gltf_block else ("2k" if "2k" in gltf_block else next(iter(gltf_block)))
        entry = gltf_block[res_key]["gltf"]
        tree_dir = STAGING_TREES / slug
        download_file(entry["url"], tree_dir / f"{slug}.gltf")
        for rel_path, dep in entry.get("include", {}).items():
            download_file(dep["url"], tree_dir / rel_path)


if __name__ == "__main__":
    download_hdris()
    download_textures()
    download_trees()
    print("All Poly Haven CC0 assets fetched successfully.")
