#!/usr/bin/env python3
"""
8BitDo Micro Smart Home Bridge (MicroMod)

Zero external dependencies (Python 3 stdlib + Win32 RegisterHotKey on Windows).
Listens globally for MicroMod's Smart Home triggers (`Ctrl+Shift+Alt+F13..F20`
from the Smart Home preset, Tri-Layer L1+L2, or Leader sequences `Up->Up` / `Down->Down`)
and triggers Home Assistant, Shelly, or any webhook (lights, scenes, garage door).

Usage:
  1. Copy `smarthome/config.example.json` to `smarthome/config.json` and fill in your URLs/tokens.
  2. Run: `python smarthome/bridge.py`
"""

import ctypes
import json
import sys
import threading
import urllib.request
from ctypes import wintypes
from pathlib import Path

MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
MOD_NOREPEAT = 0x4000
WM_HOTKEY = 0x0312

VK_MAP = {
    "F13": 0x7C,
    "F14": 0x7D,
    "F15": 0x7E,
    "F16": 0x7F,
    "F17": 0x80,
    "F18": 0x81,
    "F19": 0x82,
    "F20": 0x83,
}


def dispatch_action(name: str, cfg: dict, ha_cfg: dict) -> None:
    kind = cfg.get("type", "webhook")
    try:
        if kind == "home_assistant":
            base = ha_cfg["url"].rstrip("/")
            token = ha_cfg["token"]
            domain, service = cfg["service"].split(".", 1)
            url = f"{base}/api/services/{domain}/{service}"
            body = json.dumps(cfg.get("data", {})).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=body,
                method="POST",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=8) as r:
                print(f"[{name}] Home Assistant {cfg['service']} -> HTTP {r.status}", flush=True)
        elif kind == "shelly":
            url = cfg["url"]
            with urllib.request.urlopen(url, timeout=8) as r:
                print(f"[{name}] Shelly GET {url} -> HTTP {r.status}", flush=True)
        elif kind == "webhook":
            method = cfg.get("method", "POST").upper()
            body = json.dumps(cfg["body"]).encode("utf-8") if "body" in cfg else None
            headers = cfg.get("headers", {})
            if body is not None and "Content-Type" not in headers:
                headers["Content-Type"] = "application/json"
            req = urllib.request.Request(cfg["url"], data=body, method=method, headers=headers)
            with urllib.request.urlopen(req, timeout=8) as r:
                print(f"[{name}] {method} {cfg['url']} -> HTTP {r.status}", flush=True)
        else:
            print(f"[{name}] Unknown action type: {kind}", flush=True)
    except Exception as exc:
        print(f"[{name}] Error: {exc}", flush=True)


def main():
    cfg_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent / "config.json"
    if not cfg_path.exists():
        example = Path(__file__).resolve().parent / "config.example.json"
        raise SystemExit(f"Config not found: {cfg_path}\nCopy {example} to {cfg_path} and edit your devices.")

    config = json.loads(cfg_path.read_text(encoding="utf-8"))
    ha_cfg = config.get("home_assistant", {})
    actions = config.get("actions", {})

    if sys.platform != "win32":
        raise SystemExit("Global hotkey listener currently supports Windows (Win32 RegisterHotKey).")

    user32 = ctypes.windll.user32
    id_to_action = {}
    mods = MOD_CONTROL | MOD_SHIFT | MOD_ALT | MOD_NOREPEAT

    for idx, (fkey, acfg) in enumerate(actions.items(), start=1):
        vk = VK_MAP.get(fkey.upper())
        if not vk:
            print(f"Skipping unsupported key: {fkey}")
            continue
        if not user32.RegisterHotKey(None, idx, mods, vk):
            print(f"Warning: could not register Ctrl+Shift+Alt+{fkey}")
            continue
        id_to_action[idx] = (fkey, acfg)
        print(f"Listening: Ctrl+Shift+Alt+{fkey:3s} -> {acfg.get('label', acfg.get('type'))}", flush=True)

    if not id_to_action:
        raise SystemExit("No hotkeys registered.")

    print("8BitDo Micro Smart Home Bridge running! Press Ctrl+C to stop.", flush=True)
    msg = wintypes.MSG()
    try:
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) != 0:
            if msg.message == WM_HOTKEY and msg.wParam in id_to_action:
                fkey, acfg = id_to_action[msg.wParam]
                label = acfg.get("label", fkey)
                threading.Thread(target=dispatch_action, args=(label, acfg, ha_cfg), daemon=True).start()
    except KeyboardInterrupt:
        pass
    finally:
        for idx in id_to_action:
            user32.UnregisterHotKey(None, idx)


if __name__ == "__main__":
    main()
