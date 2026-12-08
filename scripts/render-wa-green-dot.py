"""Render the six current DNR Green Dot sheets from their embedded map viewports."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path("out/geodeps").resolve()))
import pymupdf
from pypdf import PdfReader

SHEETS = {
    "naneum": ("Naneum / Colockum", "naneumcolockum"),
    "quilomene": ("Whiskey Dick / Quilomene", "whiskeydickquilomene"),
    "murray": ("L.T. Murray", "ltmurray"),
    "wenas": ("Wenas", "wenas"),
    "oakcreek": ("Oak Creek", "oakcreek"),
    "ahtanum": ("Ahtanum", "ahtanum"),
}
CACHE = Path("out/wa-green-dot")


def read_sheet(key, label, filename, output):
    source = CACHE / f"{key}-current.pdf"
    data = source.read_bytes()
    reader = PdfReader(source)
    page = reader.pages[0]
    views = page["/VP"]
    if len(views) != 1:
        raise ValueError(f"Expected exactly one embedded map viewport in {key}")
    view = views[0].get_object()
    reference = view["/Measure"]
    local = list(map(float, reference["/LPTS"]))
    geographic = list(map(float, reference["/GPTS"]))
    points = {tuple(local[i:i+2]): geographic[i:i+2][::-1] for i in range(0, 8, 2)}
    corners = [points[corner] for corner in [(0, 1), (1, 1), (1, 0), (0, 0)]]
    x0, bottom, x1, top = map(float, view["/BBox"])
    pdf = pymupdf.open(source)
    pdf_page = pdf[0]
    text = "'".join(pdf_page.get_text().split())
    if "May'1,'2026" not in text:
        raise ValueError(f"Unexpected map issue date in {key}")
    scale = 120 / 72
    clip = pymupdf.Rect(x0, pdf_page.rect.height - top, x1, pdf_page.rect.height - bottom)
    # Remove the page legend and retain the same pixel origin as the vector extraction.
    # Rendering the crop directly also keeps each image small enough for a mobile map.
    raster = pdf_page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=clip, alpha=False)
    raster.save(output / f"{key}.png")
    crop = [raster.x, raster.y, raster.width, raster.height]
    return {"label": label, "url": f"https://dnr.wa.gov/sites/default/files/2025-03/{filename}.pdf",
            "coordinates": corners, "crop": crop, "issued": "2026-05-01",
            "sha256": hashlib.sha256(data).hexdigest()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("public/washington-access/maps"))
    parser.add_argument("--metadata", type=Path, default=Path("data/wa-green-dot-sheets.json"))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    records = {key: read_sheet(key, *values, args.output) for key, values in SHEETS.items()}
    args.metadata.write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")
    for key, sheet in records.items():
        print(key, sheet["issued"], sheet["crop"], sheet["sha256"], flush=True)
