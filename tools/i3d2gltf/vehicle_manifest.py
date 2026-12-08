"""
vehicle_manifest.py — turn an FS25 vehicle description into a game vehicle pack.

A "vehicle pack" is a single JSON file (public/vehicles/<id>.json). The game
resolves a pack at start-up and drives physics, wheels and equipment from it,
so adding a truck never requires touching the game logic.

This module is the bridge between the Farming Simulator data model and the
game data model:

  FS25 vehicle XML            ->  manifest
  -------------------------      ---------------------
  <size width/length/height>    physics.halfExtents
  <component mass=...>          physics.mass
  <component centerOfMass=...>  physics.comOffset
  <specs><power>                fs25.powerHp
  <specs><maxSpeed>             physics.maxSpeedKmh
  <storeData><price>            fs25.price
  wheels/wheels_*.xml <physics>  wheels[].radius / wheels[].width
"""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

# ── game-side defaults ────────────────────────────────────────────────────
# Every value can be overridden per pack; these are the values that suit a
# German HLF 20 class appliance and are a sane baseline for anything else.
DEFAULT_EQUIPMENT = {
    "tankCapacity": 2000,      # L
    "monitorFlow": 1200,       # L/min, roof monitor
    "hoseFlow": 300,           # L/min, hand line
    "idleFlow": 220,           # L/min, pump running without a jet
    "monitorPressure": 8.5,    # bar
    "hosePressure": 4.5,       # bar
    "idlePressure": 3.2,       # bar
    "refillRate": 900,         # L/s from a hydrant
}

DEFAULT_PHYSICS = {
    "steerMax": 0.62,          # rad at standstill
    "drag": 3.0,
}

DEFAULT_SPAWN = {"position": [-36, 0.8, 70], "heading": -1.5707963267948966}


def _text(el):
    return el.text.strip() if el is not None and el.text else None


def _int(el):
    v = _text(el)
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def parse_vehicle_xml(path: Path) -> dict:
    """Read the numbers we need out of an FS25 <vehicle> XML."""
    root = ET.parse(path).getroot()
    out = {
        "name": None, "brand": None, "price": None, "powerHp": None,
        "maxSpeedKmh": None, "size": None, "mass": None, "comOffset": None,
        "fillLitresPerSecond": None, "wheelConfigs": [],
    }
    store = root.find("storeData")
    if store is not None:
        out["name"] = _text(store.find("name"))
        out["brand"] = _text(store.find("brand"))
        out["price"] = _int(store.find("price"))
        specs = store.find("specs")
        if specs is not None:
            out["powerHp"] = _int(specs.find("power"))
            out["maxSpeedKmh"] = _int(specs.find("maxSpeed"))

    base = root.find("base")
    if base is not None:
        size = base.find("size")
        if size is not None:
            out["size"] = {
                "width": _f(size.get("width")),
                "length": _f(size.get("length")),
                "height": _f(size.get("height")),
            }
        comp = base.find("components/component")
        if comp is not None:
            out["mass"] = _f(comp.get("mass"))
            com = comp.get("centerOfMass")
            if com:
                vals = [float(v) for v in com.split()]
                if len(vals) == 3:
                    # GIANTS frame: +X left, +Z nose. The game uses +X right and
                    # the nose at -Z, so both horizontal axes flip.
                    out["comOffset"] = [-vals[0], vals[1], -vals[2]]

    fill = root.find(".//fillTriggerVehicle")
    if fill is not None:
        out["fillLitresPerSecond"] = _f(fill.get("litersPerSecond"))

    # wheel layout: <wheel configId=...> plus <additionalWheel configId=...>
    for w in base.findall("wheels/wheel") if base is not None else []:
        cfg = w.get("configId") or ""
        entry = {
            "configId": cfg,
            "isLeft": w.get("isLeft"),
            "drive": w.get("rotSpeed") != "0",
            "additional": [],
        }
        for aw in w.findall("additionalWheel"):
            entry["additional"].append({
                "configId": aw.get("configId") or "",
                "isLeft": aw.get("isLeft"),
                "offset": _f(aw.get("offset")),
            })
        out["wheelConfigs"].append(entry)
    return out


def parse_wheel_config(path: Path) -> dict:
    """Read <physics radius= width= ...> out of a FS25 wheel configuration."""
    out = {"radius": None, "width": None}
    root = ET.parse(path).getroot()
    phys = root.find(".//physics")
    if phys is not None:
        out["radius"] = _f(phys.get("radius"))
        out["width"] = _f(phys.get("width"))
    return out


def build_manifest(vehicle_id: str, vxml: dict, wheels_xml: dict, meta: dict,
                   model_url: str, model_meta: str, name_zh: str = "",
                   description: str = "", source: str = "",
                   mod_name: str = "", version: str = "1.0.0.0") -> dict:
    """Assemble the vehicle pack manifest.

    vxml      – parse_vehicle_xml() result
    wheels_xml– parse_wheel_config() result
    meta      – the .meta.json produced by the GLB converter
    """
    size = vxml.get("size") or {}
    width = size.get("width") or 2.6
    length = size.get("length") or 8.0
    height = size.get("height") or 3.3
    mass = vxml.get("mass") or 12800

    wheels = []
    for w in meta.get("wheels", []):
        entry = {
            "id": w["id"],
            "node": w["node"],
            "position": w["position"],
            "radius": w.get("radius") or wheels_xml.get("radius") or 0.456,
            "width": w.get("width") or wheels_xml.get("width") or 0.305,
            "steer": w.get("steer", True),
            "drive": w.get("drive", True),
            "stiffness": 235000 if w.get("steer", True) else 205000,
        }
        if w.get("rim"):
            entry["rim"] = w["rim"]
        if w.get("dualOffsets"):
            entry["dualOffsets"] = w["dualOffsets"]
        if w.get("pivot"):
            entry["pivot"] = w["pivot"]
        wheels.append(entry)

    equipment = dict(DEFAULT_EQUIPMENT)
    fs25 = {
        "modName": mod_name or ("FS25_" + vehicle_id),
        "version": version,
        "vehicleName": vxml.get("name") or vehicle_id,
        "category": "MOD",
        "size": {"width": width, "length": length, "height": height},
        "mass": mass,
        "powerHp": vxml.get("powerHp"),
        "maxSpeedKmh": vxml.get("maxSpeedKmh"),
        "tankLitres": equipment["tankCapacity"],
        "price": vxml.get("price"),
        "frame": {
            "up": "Y",
            "forward": "+Z",
            "left": "+X",
            "note": "GIANTS 原生坐标系；游戏内转换为 three.js（车头 -Z，+X 向右）",
        },
        "wheels": [],
        "beacons": [b["node"] for b in meta.get("beacons", [])],
        "blitzers": [b["node"] for b in meta.get("blitzers", [])],
    }
    if vxml.get("fillLitresPerSecond"):
        fs25["fillLitresPerSecond"] = vxml["fillLitresPerSecond"]
    for w in meta.get("wheels", []):
        fs25["wheels"].append({
            "id": w["id"],
            "knuckle": w.get("knuckle") or w["node"].replace("_rot", ""),
            "pivot": w["node"],
            "rim": w.get("rim"),
            "position": w["position"],
            "radius": w.get("radius"),
            "width": w.get("width"),
            "steer": w.get("steer", True),
            "drive": w.get("drive", True),
        })

    manifest = {
        "id": vehicle_id,
        "name": vxml.get("name") or vehicle_id,
        "nameZh": name_zh or (vxml.get("name") or vehicle_id),
        "description": description or (
            f"{vxml.get('brand') or ''} {vxml.get('name') or vehicle_id} · "
            f"{vxml.get('powerHp') or '?'} hp / {(mass / 1000):.1f} t"),
        "source": source,
        "model": {"url": model_url, "meta": model_meta},
        "physics": {
            "mass": mass,
            "halfExtents": [round(width / 2, 3), round(height / 2, 3), round(length / 2, 3)],
            "boxCenterY": round(height / 2, 3),
            "comOffset": vxml.get("comOffset") or [0, 0.7, -0.3],
            "steerMax": DEFAULT_PHYSICS["steerMax"],
            "drag": DEFAULT_PHYSICS["drag"],
            "maxSpeedKmh": vxml.get("maxSpeedKmh") or 110,
        },
        "wheels": wheels,
        "equipment": equipment,
        "spawn": dict(DEFAULT_SPAWN),
        "fs25": fs25,
    }
    return manifest


def write_manifest(path: Path, manifest: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def register_vehicle(index_path: Path, entry: dict, make_default: bool = False) -> dict:
    """Add a pack to public/vehicles/index.json (idempotent)."""
    index = {"default": None, "vehicles": []}
    if index_path.exists():
        try:
            index = json.loads(index_path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            pass
    index.setdefault("vehicles", [])
    vehicles = [v for v in index["vehicles"] if v.get("id") != entry["id"]]
    vehicles.append(entry)
    vehicles.sort(key=lambda v: v.get("id", ""))
    index["vehicles"] = vehicles
    if make_default or not index.get("default"):
        index["default"] = entry["id"]
    index_path.parent.mkdir(parents=True, exist_ok=True)
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return index
