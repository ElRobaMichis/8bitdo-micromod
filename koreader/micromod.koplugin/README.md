# MicroMod Controller (`micromod.koplugin`)

A native KOReader plugin that turns the **8BitDo Micro** (with either **MicroMod** or stock firmware) into a wireless Bluetooth page turner and full e-reader remote on **jailbroken Kindles** — including older generations like Paperwhite 11th Gen (PW5) that Amazon excluded from the official Kindle Click.

## Why MicroMod + KOReader beats the official Kindle Click

| Feature | Amazon Kindle Click (\$37) | 8BitDo Micro + MicroMod + `micromod.koplugin` |
|---|---|---|
| Works on PW11 / Oasis / older jailbroken Kindles | No (2024+ only) | **Yes** |
| Works in Airplane Mode (Wi-Fi off) | Yes | **Yes** (never turns Wi-Fi on) |
| Zero glowing LED under the blanket at night | No | **Yes** (Live VIA Stealth LED toggle right in KOReader) |
| Page forward & back + 1-tap swap | Yes | **Yes** |
| Frontlight brightness **and** warmth +/- | Brightness only | **Both brightness and warmth** |
| Switch KOReader profiles & trigger any plugin | No | **Yes** (full native KOReader Dispatcher integration) |
| Anti-double-skip debounce | No | **Yes** (`Off / 100 / 150 / 250 ms`) |
| Auto-reconnect on wake + battery saver on sleep | Partial | **Yes** |
| Pocket-sized & works on PC / Mac / iPad / Kobo too | No (4.5" Kindle-only) | **Yes** |

## Installation

1. Copy the entire `micromod.koplugin` folder into `/mnt/us/koreader/plugins/` on your Kindle.
2. Restart KOReader.
3. Open **Tools → MicroMod Controller**.

## Pairing your 8BitDo Micro (first time — 1 tap, no MAC typing)

1. Set the mode switch on your 8BitDo Micro to **K**.
2. Power it on and hold the small **Pair** button for 3 seconds until the LED blinks rapidly.
3. In KOReader, open **Tools → MicroMod Controller → Bluetooth & power → Scan & pair controller...** and tap **8BitDo Micro gamepad** when it appears.
4. Press any button on the 8BitDo Micro — it connects automatically and stays paired across sleep/wake cycles.

> **How does automatic discovery work when Kindle hides HID devices?**
> Amazon's `btmanagerd` filters out Bluetooth keyboards/controllers (`CoD = Peripheral`) from standard scan callbacks and leaves `/dev/uhid` at `root:root 0660`. `micromod.koplugin` captures raw HCI Extended Inquiry Results (`0x2F`) during a 6-second scan (then deletes the temp log) and sets `chmod 666 /dev/uhid` cleanly in RAM — zero rootfs modifications.

## Default Button Layout (Factory K-Mode)

Every button can be rebound to **any KOReader action, profile, or installed plugin** via **Tools → MicroMod Controller → Button mappings → Add / learn button...**.

| Button | Default Action |
|---|---|
| **A** / **D-Pad Right** | Next page |
| **B** / **D-Pad Left** | Previous page |
| **D-Pad Up** / **Down** | Frontlight brightness + / − |
| **R** / **L** | Frontlight warmth + / − |
| **X** | Toggle Night Mode |
| **Y** | Full e-ink refresh |
| **Plus (`+`)** | Table of contents |
| **Minus (`−`)** | Toggle bookmark |

## Architecture (SOLID)

Each module has a single, isolated responsibility with zero code duplication:

- [`_meta.lua`](_meta.lua) — KOReader plugin descriptor.
- [`settings.lua`](settings.lua) — Schema defaults, persistence (`micromod.lua`), and page-direction swap.
- [`bluetooth.lua`](bluetooth.lua) — `/dev/uhid` permissions, Wi-Fi-independent Kindle Bluetooth control, `ace_bt_cli` pairing, and Linux `/dev/input/eventX` + `/dev/hidrawX` discovery.
- [`via.lua`](via.lua) — Non-blocking LuaJIT FFI client for MicroMod Live VIA (`UsagePage 0xFF60`, Report ID `0x05`) over `/dev/hidrawX` (Stealth LED & auto-sleep control).
- [`actions.lua`](actions.lua) — Thin adapter over KOReader's native `Dispatcher` (automatically exposes all built-in actions, user profiles, and installed third-party plugins).
- [`input_bridge.lua`](input_bridge.lua) — `evdev` attachment, `registerEventAdjustHook` key interception, anti-double-skip debounce, Learn-Button capture, and protection of Kindle's physical `KEY_POWER` / `BTN_TOUCH`.
- [`ui.lua`](ui.lua) — KOReader Tools menu and dialogs.
- [`main.lua`](main.lua) — `WidgetContainer` lifecycle orchestrator and dependency wiring.
