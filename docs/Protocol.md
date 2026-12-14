# Protocol reference

Everything MicroMod relies on about the 8BitDo Micro, verified on real controllers. Sections 1–4 cover 8BitDo's own Bluetooth configuration protocol, section 5 the USB bootloader, sections 6–7 the official firmware's internals and sections 8–9 what MicroMod adds.

## Contents

1. [BLE discovery and GATT profile](#1-ble-discovery--gatt-profile)
2. [Packet framing](#2-packet-framing)
3. [Commands](#3-commands)
4. [Configuration struct](#4-configuration-struct-record_micro-180-bytes--0xb4)
5. [USB bootloader](#5-usb-bootloader-protocol-vid-0x2dc8--pid-0x3208)
6. [Memory map](#6-yichip-yc3121-l-memory-map--radio-architecture-v105)
7. [Stock Bluetooth HID bug](#7-stock-firmware-bluetooth-hid-bug-fixed-in-micromod)
8. [MicroMod additions to `record_micro`](#8-micromod-additions-to-record_micro)
9. [Bluetooth mouse, Live VIA and macros](#9-bluetooth-mouse-live-via-and-macros)

---

This document describes the reverse-engineered Bluetooth Low Energy (BLE) GATT protocol used to configure Keyboard Mode (**K-Mode**) on the **8BitDo Micro** (`VID 0x2DC8`, `PID 0x9021`, Yichip `YC3121-L` SoC), verified against live hardware running firmware `v1.04`.

> **Note:** Although the 8BitDo Micro exposes vendor-defined USB HID collections (`UsagePage 0xFF00`, Report IDs `0x10` and `0x11`) when connected via USB-C in K-Mode, the firmware only serves the configuration protocol over **BLE GATT**.

---

## 1. BLE Discovery & GATT Profile

Put the mode switch on **K**, ensure the controller is **not** actively connected over Classic Bluetooth to another host, and power it on (or hold Pair/Select for 3 seconds).

* **Advertised Local Name:** `80EL`
* **Bluetooth MAC OUI Prefix:** `E4:17:D8`
* **Configuration Service UUID:** `0000ff10-0000-1000-8000-00805f9b34fb` (`0xFF10`)
* **Read/Write/Notify Characteristic UUID:** `0000ff13-0000-1000-8000-00805f9b34fb` (`0xFF13`)
  * Properties: `WRITE | NOTIFY` (both host requests and device notifications use the **same** characteristic `0xFF13`).
* **Effective ATT MTU:** `63` bytes (`0x3F`), giving a maximum payload of `63 - 18 = 45` bytes per chunk.

---

## 2. Packet Framing

### Outbound (Host → Micro, Write With Response to `0xFF13`)

Every outbound packet starts with a 1-byte prefix (`0x04`), followed by a 16-byte little-endian header and an optional payload (`0..45` bytes):

| Byte Offset | Size | Type | Field | Description |
|---|---|---|---|---|
| `0` | 1 | `u8` | `prefix` | Always `0x04` |
| `1..2` | 2 | `u16 LE` | `cmd` | Command opcode |
| `3..4` | 2 | `u16 LE` | `subcmd` | Subcommand (`0x0000`, or `0x005B` for Save) |
| `5..6` | 2 | `u16 LE` | `chunk_len` | Number of payload bytes requested (Read) or sent (Write) |
| `7..8` | 2 | `u16 LE` | `crc16` | `CRC-16/MODBUS` of `payload` (for Write packets; `0x0000` when payload is empty) |
| `9..12` | 4 | `u32 LE` | `total_len` | Total transfer length (`180` / `0xB4` for config, `4` for version, `0` for save) |
| `13..16` | 4 | `u32 LE` | `offset` | Byte offset within transfer (or `0x01017040` for Read Version) |
| `17..` | `0..45` | `u8[]` | `payload` | Data bytes (only present on Write) |

### Inbound (Micro → Host, Notification on `0xFF13`)

Notifications do **not** include the 1-byte `0x04` prefix. They begin directly with a 16-byte little-endian header followed by payload:

| Byte Offset | Size | Type | Field | Description |
|---|---|---|---|---|
| `0..1` | 2 | `u16 LE` | `pkt_type` | `0x0004` |
| `2..3` | 2 | `u16 LE` | `cmd` | Echoed command opcode |
| `4..5` | 2 | `u16 LE` | `chunk_len` | Payload length in bytes |
| `6..7` | 2 | `u16 LE` | `crc16` | `CRC-16/MODBUS` of `payload` |
| `8..11` | 4 | `u32 LE` | `total_len` | Total transfer length |
| `12..15` | 4 | `u32 LE` | `offset` | Byte offset of this chunk |
| `16..` | `0..45` | `u8[]` | `payload` | Response payload |

### CRC-16/MODBUS

Standard **CRC-16/MODBUS**: polynomial `0xA001` (reflected), initial value `0xFFFF`, no final XOR.

Verified test vectors captured from live 8BitDo Micro (`v1.04`):
* `crc16([0x68, 0x00, 0x00, 0x00])` = `0x441C`
* `crc16([0x00; 45])` = `0xCF30`
* `crc16([0x00; 4])` = `0x2400`
* `crc16([0x00; 1])` = `0x40BF`

---

## 3. Commands

| Operation | `cmd` | `subcmd` | `chunk_len` | `total_len` | `offset` | Payload |
|---|---|---|---|---|---|---|
| **Read Firmware Version** | `0x000B` | `0x0000` | `4` | `4` | `0x01017040` | *(empty)* → returns `u32 LE` (e.g. `104` = `v1.04`) |
| **Read Custom Config** | `0x0002` | `0x0000` | `min(45, 180-off)` | `180` (`0xB4`) | `0, 45, 90, 135` | *(empty)* → returns 4 chunks of 45 bytes |
| **Write Custom Config** | `0x0001` | `0x0000` | `min(45, 180-off)` | `180` (`0xB4`) | `0, 45, 90, 135` | 45 bytes per chunk (with `crc16` in header) |
| **Save Config to Flash** | `0x0006` | `0x005B` | `0` | `0` | `0` | *(empty)* — commits written config to non-volatile flash |

---

## 4. Configuration Struct (`record_micro`, 180 bytes / `0xB4`)

| Offset | Size | Type | Field | Description |
|---|---|---|---|---|
| `0x00..0x02` | 3 | `u8[3]` | `reserved` | `0x00` |
| `0x03` | 1 | `u8` | `disable_sleep` | `0x00` = Auto-sleep enabled, `0x01` = Disable sleep |
| `0x04..0x07` | 4 | `u32 LE` | `flag` | `0x20200911` (`11 09 20 20`) to enable custom mapping; `0x00000000` for factory default |
| `0x08..0x0B` | 4 | `u32 LE` | `map_flag` | Mirrors `flag` (`0x20200911`) |
| `0x0C..0x5B` | 80 | `u8[20][4]` | `key_slots` | 20 button slots × 4 simultaneous USB HID Usage Page `0x07` keycodes (zero-padded) |
| `0x5C..0xB3` | 88 | `u8[88]` | `reserved` | `0x00` |

### Button Slot Table (`offset = 0x0C + slot * 4`)

Each slot holds up to **4 simultaneous USB HID Usage Page `0x07` scancodes** (e.g. `[0xE0, 0xE1, 0x1D, 0x00]` = `Ctrl + Shift + Z`). Unused slots are padded with `0x00`.

| Slot | Byte Offset | Physical Button | Factory Default (K-Mode) |
|---|---|---|---|
| `0` | `0x0C..0x0F` | **A** | `G` (`0x0A`) |
| `1` | `0x10..0x13` | **B** | `J` (`0x0D`) |
| `2` | `0x14..0x17` | **X** | `H` (`0x0B`) |
| `3` | `0x18..0x1B` | **Y** | `I` (`0x0C`) |
| `4` | `0x1C..0x1F` | **L** | `K` (`0x0E`) |
| `5` | `0x20..0x23` | **R** | `M` (`0x10`) |
| `6` | `0x24..0x27` | **L2** | `L` (`0x0F`) |
| `7` | `0x28..0x2B` | **R2** | `R` (`0x15`) |
| `8` | `0x2C..0x2F` | *(unused / L3)* | `0x00` |
| `9` | `0x30..0x33` | *(unused / R3)* | `0x00` |
| `10` | `0x34..0x37` | **Minus (`-`)** | `N` (`0x11`) |
| `11` | `0x38..0x3B` | **Plus (`+`)** | `O` (`0x12`) |
| `12` | `0x3C..0x3F` | **Star (`★` / Share)** | `0x00` (unmapped) |
| `13` | `0x40..0x43` | **Heart (`♥` / Logo)** | `S` (`0x16`) *(short press; long press powers on/off)* |
| `14` | `0x44..0x47` | **D-Pad Up** | `C` (`0x06`) |
| `15` | `0x48..0x4B` | **D-Pad Down** | `D` (`0x07`) |
| `16` | `0x4C..0x4F` | **D-Pad Left** | `E` (`0x08`) |
| `17` | `0x50..0x53` | **D-Pad Right** | `F` (`0x09`) |
| `18` | `0x54..0x57` | *(unused / P1)* | `0x00` |
| `19` | `0x58..0x5B` | *(unused / P2)* | `0x00` |

### Keycodes

Standard **USB HID Usage Tables — Keyboard/Keypad Page (`0x07`)**:
* `A..Z`: `0x04..0x1D`
* `1..9, 0`: `0x1E..0x27`
* `Enter`: `0x28`, `Esc`: `0x29`, `Backspace`: `0x2A`, `Tab`: `0x2B`, `Space`: `0x2C`
* `,` (Comma): `0x36`, `.` (Period): `0x37`, `/` : `0x38`, `[` : `0x2F`, `]` : `0x30`, `-` : `0x2D`, `=` : `0x2E`
* `F1..F12`: `0x3A..0x45`, `F13..F24`: `0x68..0x73`
* `Home`: `0x4A`, `PageUp`: `0x4B`, `Delete`: `0x4C`, `End`: `0x4D`, `PageDown`: `0x4E`
* `Right`: `0x4F`, `Left`: `0x50`, `Down`: `0x51`, `Up`: `0x52`
* Modifiers: `LCtrl` (`0xE0`), `LShift` (`0xE1`), `LAlt/Opt` (`0xE2`), `LWin/Cmd` (`0xE3`), `RCtrl` (`0xE4`), `RShift` (`0xE5`), `RAlt/Opt` (`0xE6`), `RWin/Cmd` (`0xE7`)


---

## 5. USB Bootloader Protocol (`VID 0x2DC8 / PID 0x3208`)

The 8BitDo Micro enters its native USB HID bootloader without opening the case:

1. Power off the Micro (hold `♥` for 8 seconds until LED turns off).
2. Hold **`L + R`** (`L1 + R1`).
3. Plug in USB-C. The LED blinks **green** and the device enumerates as `VID 0x2DC8`, `PID 0x3208` (`UsagePage 0x008C`, unnumbered 64-byte Output/Input HID reports).

### Packet Framing (64 bytes, unnumbered HID report)

Outbound packets start with `0x05` followed by a 16-byte little-endian header (`<HHHHII`) and up to 47 bytes of payload (firmware writes use 32-byte chunks):

| Byte | Type | Field | Description |
|---|---|---|---|
| `0` | `u8` | `prefix` | Always `0x05` |
| `1..2` | `u16 LE` | `cmd` | Command opcode |
| `3..4` | `u16 LE` | `subcmd` | Subcommand (`0x0000`, or `0x005B` for Read Flash) |
| `5..6` | `u16 LE` | `chunk_len` | Payload length in bytes (`0` or `32` or `4`) |
| `7..8` | `u16 LE` | `crc16` | `CRC-16/MODBUS` of payload (or `0xFFFF` for Erase/Identify/Reset) |
| `9..12` | `u32 LE` | `total_len` | Total transfer length |
| `13..16` | `u32 LE` | `offset` | Target Flash address (e.g. `0x01018000`) |
| `17..` | `u8[]` | `payload` | Encrypted firmware chunk (decrypted on-the-fly by the bootloader) |

### Bootloader Commands & Safe Commit Sequence

| Step | `cmd` | `subcmd` | `crc16` | `total_len` | `offset` | Notes |
|---|---|---|---|---|---|---|
| 1. **Identify** | `0x0008` | `0x0000` | `0xFFFF` | `0` | `0` | Returns `0x9020` (8BitDo Micro PID safety check) |
| 2. **Erase App** | `0x0004` | `0x0000` | `0xFFFF` | `payload_len` | `0x01018000` | Erases app region only; bootloader (`< 0x01017000`) is read/write protected |
| 3. **Write App** | `0x0003` | `0x0000` | `CRC-16` | `payload_len` | `0x01018000 + pos` | 32-byte chunks of Yichip-encrypted `.dat` payload |
| 4. **Verify Readback** | `0x0005` | `0x005B` | `0x0000` | `32` | `0x01018000 + off` | Returns **plaintext** flash bytes for byte-for-byte verification |
| 5. **Erase Version** | `0x0004` | `0x0000` | `0xFFFF` | `0x20` | `0x01017040` | **Required** before writing version metadata (otherwise `CMD_WRITE_VER` is ignored) |
| 6. **Write Version** | `0x0002` | `0x0000` | `CRC-16` | `4` | `0x01017040` | Payload = `u32 LE` version (e.g. `105` = `v1.05`) |
| 7. **Reset to App** | `0x0007` | `0x0000` | `0xFFFF` | `0` | `0` | Immediately reboots out of bootloader into the new firmware |

---

## 6. Yichip `YC3121-L` Memory Map & Radio Architecture (`v1.05`)

The 8BitDo Micro is powered by a **Yichip `YC3121-L`** ARM Cortex-M0 (`thumbv6m-none-eabi`) dual-mode Bluetooth 5.0 SoC (512 KB XIP Flash, 64 KB SRAM). The Bluetooth 5.0 BR/EDR + BLE baseband runs on a dedicated radio core controlled via IPC (`BTstack` / `0x010260F4` for BT HID sends).

### Flash Map (`0x01000000 .. 0x0107FFFF`)

| Range | Size | Purpose |
|---|---|---|
| `0x01000000 .. 0x01016FFF` | 92 KB | Bootloader + Bluetooth radio ROM/patch (protected, never erased) |
| `0x01017000 .. 0x01017FFF` | 4 KB | Firmware metadata (`0x01017000` = `ENCRYPTAPPID`, `0x01017040` = version `u32`) |
| `0x01018000 .. 0x0102AFFF` | 76 KB | Stock `v1.05` application firmware (`77,824` bytes) |
| `0x0102B000 .. 0x01073FFF` | **292 KB** | **Unused Flash** — hosts MicroMod (`firmware/`, linked at `0x0102B000`) |
| `0x01074000 .. 0x0107FFFF` | 48 KB | Persistent storage (`0x01077000` = `record_micro`, `0x0107D000+` = BT pairings) |

### Key Stock `v1.05` Addresses (Hardware-Verified)

| Address | Symbol / Purpose |
|---|---|
| `0x000201F4` | `button_table`: 16 × 12-byte runtime hardware button descriptors (`mask: u32`, `slot: u8`, `keys: [u8; 4]`) |
| `0x0002033E` | `send_countdown: u16` — BT main-loop report repeat counter (set to `3` on button change; `MicroMod` keeps it `>= 2` only while QMK timers/pulses are active) |
| `0x0002206C` | `record_micro`: 180-byte active K-Mode config in SRAM |
| `0x00023800 .. 0x00023FFF` | Untouched SRAM used by MicroMod's state (`SP = 0x0002FF00`) |
| `0x0101E89C` | Stock K-Mode HID report builder (hooked at BT caller `0x0101F9F6` and USB caller `0x0101FB9C`) |
| `0x01023C94` | `LED_Set(mask: u32, val: u32)` (hooked at `0x01023C96` for Stealth LED) |
| `0x010248F4` | `get_millis() -> u32` (`ticks @ 0x00020640 * tick_period @ 0x000205A1`) |
| `0x010295F3` | 16-byte factory default K-Mode scancode table |

---

## 7. Stock Firmware Bluetooth HID Bug (Fixed in MicroMod)

In stock `v1.05`, 8BitDo's Bluetooth Consumer Control (`0x0101E9FC`) and System Control (`0x0101EB78`) builders contain a copy-paste bug from the Keyboard report builder: they insert Report ID `0x01` right after `0xA1`, emitting `[0xA1, 0x01, 0x03, lo, hi, 0, 0]` instead of `[0xA1, 0x03, lo, hi]` as declared in the Bluetooth HID descriptor at `0x0102A258`. As a result, **media keys and system sleep work over USB-C in stock firmware but are silently dropped over Bluetooth**. MicroMod replaces the K-Mode report builder cleanly and emits spec-compliant `[0xA1, 0x03, lo, hi]` and `[0xA1, 0x04, sys]` reports over Bluetooth.

---

## 8. MicroMod additions to `record_micro`

MicroMod reuses the untouched reserved bytes of `record_micro` so it stays 100% compatible with the standard BLE `0xFF10/0xFF13` protocol:

* **`0x58` (`stealth_led`):** `1` turns off the front LED completely (also toggleable live via **`★ + -`** hold for 400 ms).
* **`0x5C..0x63` (`layer1_flag`):** `0x20200911` (repeated twice) enables **Layer 1**.
* **`0x64..0xB3` (`layer1_slots`):** 20 × 4-byte Layer 1 key slots (all-zero slots fall through transparently to Layer 0).
* **QMK-Lite Keycodes:** `0xF0` = `MO(1)`, `0xF1` = `TG(1)`, `0xF2` = `LT(1, tap_key, tap_mod)`, `0xF3` = `TapDance(tap1, tap2, hold)`.
* **Expanded Consumer Control & App Launchers:** `0xE9` Vol+, `0xEA` Vol-, `0xCE` Mute, `0xC2` Play/Pause, `0xB5` Next, `0xB6` Prev, `0xB7` Stop, `0xB8` Bright+, `0xB9` Bright-, `0xBA` Search, `0xBB` Back, `0xBC` Forward, `0xBD` Calculator (`0x0192`), `0xBE` File Explorer (`0x0194`), `0xBF` Browser (`0x0223`), `0xC0` Media Player (`0x0183`), `0xD4` AC Home (`0x0223`), `0xB1` Mail (`0x018A`), `0xB3` System Sleep.

The complete list, including mouse keys, macros and layer actions, is in [Keycodes](Keycodes.md).

---

## 9. Bluetooth mouse, Live VIA and macros

### Relocated K-Mode SDP Record (`0x0102A13F` → `0x0102DC00`, 604 bytes)
* `0x010205F8` (pointer) and `0x01020448` (`movs r1, #0x97; lsls r1, r1, #2` = `604` bytes) redirect `BT_SetSDP_SERVICE` to our extended SDP record containing:
  * **Report ID `0x02` (69 bytes):** 5-button HID Mouse + relative `X`, `Y`, `Wheel`, and `AC Pan` (`[0xA1, 0x02, btns, dx, dy, wheel, pan]`, 7 bytes).
  * **Report ID `0x05` (27 bytes):** QMK VIA Raw HID (`UsagePage 0xFF60`, `Usage 0x61`, 32-byte Input + 32-byte Output).
* `0x0101FA2A` is patched from `movs r2, #0xa` to `mov r2, r4` so `BT_SendHid` transmits exact report lengths (`10` Kbd, `7` Mouse, `4` Consumer, `3` System).

### Wireless Live VIA Hook (`0x0101EFAA`)
* Stock `0x0101EFAA` checked `cmp mode, #1` before dispatching BT HID Output reports, discarding all incoming BT HID Output packets in K-Mode (`mode == 2`).
* Hooking `0x0101EFAA` (`bl 0x0102B008`) intercepts both `DATA_OUT` (`0xA2`, macOS/Linux) and `SET_REPORT` (`0x52`, Windows) for Report ID `0x05`, updates `record_micro` (`0x0002206C`) and `MACROS` live in SRAM, persists to flash, and replies via `BT_SendHidInterruptData` (`0x010260F4`) from a static SRAM TX buffer (`VIA_TX_BUF`).

| Opcode | Name | Request Payload (32 B, Report ID `0x05`) | Response Payload (32 B, Report ID `0x05`) |
|---|---|---|---|
| `0x01` | `INFO` | `[0x01]` | `[0x01, 'M', 'M', major, minor, disable_sleep, stealth_led, 8]` |
| `0x02` | `READ` | `[0x02, offset, len]` (`len <= 24`) | `[0x02, offset, actual, 0, data...]` |
| `0x03` | `WRITE` | `[0x03, offset, len, 0, data...]` | `[0x03, offset, actual, 0]` (live in RAM `< 1 ms`) |
| `0x04` | `COMMIT` | `[0x04]` | `[0x04, 1]` (persists `record_micro` to flash `0x01077000` via `0x01020988`) |
| `0x05` | `SET_BTN` | `[0x05, layer(0\|1), slot(0..19), 0, k0, k1, k2, k3]` | `[0x05, layer, slot, 1]` (live single-button update) |
| `0x06` | `MACRO_READ` | `[0x06, id(0..7), offset, len]` (`len <= 24`) | `[0x06, id, offset, actual, data...]` |
| `0x07` | `MACRO_WRITE` | `[0x07, id(0..7), offset, len, data...]` | `[0x07, id, offset, actual]` (live in RAM) |
| `0x08` | `MACRO_COMMIT` | `[0x08]` | `[0x08, 1]` (erases & writes flash sector `0x01076000` via `0x0101B9D4` / `0x0101BA54`) |

### Talking to Live VIA from a host

* Open the controller while it is paired over Bluetooth in K-Mode, for example with WebHID: `navigator.hid.requestDevice({ filters: [{ usagePage: 0xFF60, usage: 0x61 }] })`.
* Send 32-byte output reports with Report ID `0x05`. Replies arrive as 32-byte input reports with the same ID.
* Send one command at a time and wait for its reply. The configurator gives up after 1.5 s and retries once; every command is idempotent.
* `record_micro` (180 bytes) is read and written in 24-byte chunks at offsets `0, 24, … 168`, the last one 12 bytes long, and `COMMIT` stores it. Each macro (128 bytes) also goes in 24-byte chunks, the last one 8 bytes long, and `MACRO_COMMIT` stores all eight.

### Scripted Flash Macros (`M0..M7`, keycodes `0xC4..0xCB`)
* Stored in unused 4 KB flash sector `0x01076000` (`MacroStore`: `u32` magic `0x4D414331` `"MAC1"` + `8 × 128` byte slots). Loaded on boot via stock `FLASH_READ` (`0x01026284`).
* Bytecode opcodes per 128-byte slot:
  * `0x00` — `END`: stops macro execution.
  * `0x01, len, ascii...` — `TEXT`: types ASCII bytes (US ANSI mapping via `ascii_to_hid`).
  * `0x02, ms_lo, ms_hi` — `DELAY`: waits `u16 LE` milliseconds (`0..65535 ms`).
  * `0x03, mod_mask, hid_key` — `TAP`: presses and releases a key/chord (`mod_mask` = standard USB HID modifier bitmask `bit0=LCtrl..bit7=RGui`, `hid_key` = USB HID Usage Page `0x07` scancode, or `0x00` for modifier-only tap like `Win`).
