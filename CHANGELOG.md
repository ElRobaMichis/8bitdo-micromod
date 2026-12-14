# Changelog

All notable changes to MicroMod are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.2.0] - 2026-12-14

### Firmware

- Added **Multi-Host Bluetooth (`BT 1`–`BT 4`, Easy-Switch style)**: store up to 4 independent K-Mode Bluetooth hosts (e.g. PC, Kindle, phone, tablet) in a dedicated 4 KB flash vault with distinct per-slot Bluetooth MAC addresses, blue LED slot confirmation blinks (`1`–`4`), disconnected switching, and full silicon baseband reset (`0x010263A8`) for instant host handoff.
- Added property-based regression tests for Multi-Host MAC distinctness, randomized 4-slot vault roundtrips, disconnected layer switching, and hardware safety invariants.

### KOReader plugin (jailbroken Kindles)

- Fixed `Scan & pair controller...` UI feedback and e-ink rendering: immediately repaints `"Pairing with ..."` before blocking and forces a clean full EPD refresh on close so the Kindle Home screen never ghosts or clips.
- Automatically clears stale bonds before re-pairing to avoid `ACE_STATUS_ALREADY_BONDED` (`-1507`), and cleanly exits `ace_bt_cli` sessions (`echo exit`) to prevent EOF stdout floods.
- Fixed seamless Bluetooth reconnection (both Multi-Host `BT 1 ↔ BT 2` switching and waking from controller sleep) by closing stale entries in KOReader's `Input.opened_devices` cache and tracking Linux `sysfs_path` changes.

### Installer and configurator

- Added **Switch Bluetooth device (`BT 1`–`BT 4`)** actions in the Web Configurator and CLI (`BT1`–`BT4`).

## [1.1.0] - 2026-12-14

### Firmware

- Added `Fast Forward` (`0x00B3`) and `Rewind` (`0x00B4`) Bluetooth HID Consumer Control keys for skipping ±15s in podcasts and audiobooks on iPad, iPhone, Android, and desktop.

### KOReader plugin (jailbroken Kindles)

- Added [`micromod.koplugin`](koreader/micromod.koplugin): a native KOReader plugin turning the 8BitDo Micro into a wireless Bluetooth page turner and remote on jailbroken Kindles (including Paperwhite 11th Gen and older models excluded from the official Kindle Click).
- 1-tap automatic Bluetooth scan & pair via raw HCI Extended Inquiry Results (no MAC typing).
- Works in Airplane Mode (Wi-Fi untouched), with auto-reconnect on wake, battery saver on sleep, anti-double-skip debounce, Horizontal and Vertical one-handed grip presets, action-first remapping, brightness, warmth, font size, profiles, any installed plugin action, and live Stealth LED control over `/dev/hidrawX`.

### Installer and configurator

- Added `Fast Forward` and `Rewind` media actions plus **Podcasts & Audiobooks** and **Kindle (KOReader)** 1-click presets.

## [1.0.0] - 2026-12-13

The first public release.

### Firmware

- Remap buttons and edit macros live over the existing Bluetooth connection.
- Bluetooth mouse with smooth acceleration, vertical and horizontal scrolling and three buttons. Hold ★ + L2 to turn mouse mode on or off.
- Eight macros stored on the controller that type text, wait and press shortcuts.
- Tap, double tap and hold actions, mod-tap, layer-tap, sticky modifiers and layer, repeat key, key lock, grave escape, leader key and dynamic macros.
- A Fn layer plus built-in mouse and smart-home layers.
- Built-in combos for swap hands, pocket lock and turning the light off.
- Media and system keys work over Bluetooth, which 8BitDo's firmware 1.05 gets wrong.

### Installer and configurator

- Install, update or remove MicroMod from Chrome or Edge, with nothing to download.
- Set up every button, layer and macro from the browser, in English or Spanish, in light or dark mode.

### Tools

- `micromod`, a command-line tool that configures the controller over Bluetooth LE, with presets for Anki, e-readers, drawing apps, OBS and more.
- A Python tool to build and flash MicroMod on Windows, and a smart-home bridge for Home Assistant, Shelly and webhooks.

[Unreleased]: https://github.com/ElRobaMichis/8bitdo-micromod/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/ElRobaMichis/8bitdo-micromod/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/ElRobaMichis/8bitdo-micromod/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/ElRobaMichis/8bitdo-micromod/releases/tag/v1.0.0
