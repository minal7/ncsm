#!/usr/bin/env python3
"""Build the compact NCSM UK automotive make/model supplement.

Download the source CSV separately, then run:

    python3 scripts/vehicles/import-uk-vehicle-models.py \
      /tmp/df_VEH0120_UK.csv src/lib/data/uk-vehicle-models.json

Only model-family names are retained. Licensing-status rows and all numeric
counts are deliberately discarded.
"""

from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

SOURCE_URL = (
    "https://assets.publishing.service.gov.uk/media/"
    "6aad4b12086ce7c57b8186f3/df_VEH0120_UK.csv"
)
SOURCE_NAME = "UK Department for Transport / DVLA vehicle licensing statistics"
SOURCE_LICENSE = (
    "UK Open Government Licence v3.0 — "
    "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
)
AUTOMOTIVE_BODY_TYPES = {"Cars", "Light goods vehicles"}
PLACEHOLDERS = {
    "",
    "-",
    "N/A",
    "NA",
    "NONE",
    "NOT KNOWN",
    "NO MODEL",
    "MODEL MISSING",
    "MODEL UNKNOWN",
    "MAKE MISSING",
    "NON-CAR DERIVED VAN",
    "UNKNOWN",
    "UNSPECIFIED",
    "VARIOUS",
}
KNOWN_MOTORCYCLE_FAMILIES = {
    "HONDA": re.compile(
        r"^(?:ATC|C50|NC50|GL(?:\d|$)|CBR|CRF|VFR|RS\d|TLM|TRX|CR\d|FT\d|MT\d|NFR\d|XL\d|PR\d|SXS(?:\s|$)|GOLD\s+WING)",
        re.I,
    ),
    "BMW": re.compile(r"^(?:R|F)\s*\d{3,4}\s+GS(?:\b|$)", re.I),
    "SUZUKI": re.compile(r"^(?:KING\s+QUAD|GSX|GSF|SV\d|V-STROM)", re.I),
}
# These makes only contribute bikes, ATVs or similar vehicles in this file.
NON_AUTOMOTIVE_MAKES = {
    "ACCESS",
    "ADLY",
    "AEON",
    "AIE",
    "BAROSSA",
    "BASHAN",
    "BOOM",
    "BOMBARDIER",
    "CAN-AM",
    "CCM",
    "CECTEK",
    "CFMOTO",
    "CORVUS",
    "CPI",
    "DINLI",
    "ETON",
    "GAS GAS",
    "GSMOON",
    "HAMMERHEAD",
    "HSUN",
    "JIANSHE",
    "JONWAY",
    "KASEA",
    "KAWASAKI",
    "KAWASAKI-KL",
    "KUBOTA",
    "KYMCO",
    "LIN-HAI",
    "LINHAI",
    "LONCIN",
    "LVTONG",
    "MOTO ROMA",
    "MZ",
    "POLARIS",
    "QUADRO",
    "QUADZILLA",
    "REWACO",
    "SEGWAY",
    "SHINERAY",
    "SMC",
    "SPY RACING",
    "TAIWAN GOLDEN BEE",
    "TGB",
    "VALTRA",
    "YAMAHA",
    "XINLING",
}


def clean(value: str | None) -> str:
    return " ".join((value or "").strip().split())


def usable(value: str) -> bool:
    return value.upper() not in PLACEHOLDERS and not value.upper().endswith(" MODEL MISSING")


def is_known_motorcycle_family(make: str, family: str) -> bool:
    pattern = KNOWN_MOTORCYCLE_FAMILIES.get(make)
    return bool(pattern and pattern.search(family.strip()))


def model_family(row: dict[str, str]) -> str:
    make = clean(row.get("Make"))
    generic = clean(row.get("GenModel"))
    raw = clean(row.get("Model"))

    if usable(generic):
        prefix = f"{make} "
        if make and generic.upper().startswith(prefix.upper()):
            generic = generic[len(prefix) :].strip()
        return generic
    # Model is only a fallback when the source has no usable generic family.
    return raw if usable(raw) else ""


def build(input_path: Path) -> dict[str, object]:
    automotive_counts: Counter[tuple[str, str]] = Counter()
    motorcycle_counts: Counter[tuple[str, str]] = Counter()

    with input_path.open(newline="", encoding="utf-8-sig") as source:
        reader = csv.DictReader(source)
        quarters = [column for column in reader.fieldnames or [] if re.fullmatch(r"\d{4} Q[1-4]", column)]
        if not quarters:
            raise ValueError("The CSV does not contain quarterly vehicle counts")
        for row in reader:
            body_type = clean(row.get("BodyType"))
            if body_type not in AUTOMOTIVE_BODY_TYPES and body_type != "Motorcycles":
                continue
            make = clean(row.get("Make")).upper()
            family = model_family(row).upper()
            if not usable(make) or not usable(family) or make in NON_AUTOMOTIVE_MAKES:
                continue
            counts = motorcycle_counts if body_type == "Motorcycles" else automotive_counts
            counts[(make, family)] += sum(int(row[column]) for column in quarters if row[column].isdigit())

    # A few model families have conflicting body types in the DVLA records.
    # Keep the family when the quarterly totals favor cars and light goods vehicles.
    models: dict[str, set[str]] = {}
    for (make, family), total in automotive_counts.items():
        if total <= motorcycle_counts[(make, family)] or is_known_motorcycle_family(make, family):
            continue
        models.setdefault(make, set()).add(family)

    ordered = {make: sorted(values) for make, values in sorted(models.items())}
    return {
        "source": {
            "name": SOURCE_NAME,
            "url": SOURCE_URL,
            "license": SOURCE_LICENSE,
        },
        "models": ordered,
    }


def main() -> int:
    if len(sys.argv) != 3:
        print(f"usage: {sys.argv[0]} INPUT.csv OUTPUT.json", file=sys.stderr)
        return 2
    input_path, output_path = map(Path, sys.argv[1:])
    payload = build(input_path)
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    makes = payload["models"]
    print(f"wrote {len(makes)} makes and {sum(len(v) for v in makes.values())} model families")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
