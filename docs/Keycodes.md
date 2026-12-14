# Keycodes

Every button keeps four bytes per layer. They hold either up to four keys pressed together, or one action followed by its settings:

| Bytes | Meaning |
| :-- | :-- |
| `E0 E1 1D 00` | Ctrl + Shift + Z |
| `C2 00 00 00` | Play / pause |
| `F3 C2 B5 CE` | Tap: play/pause · double tap: next track · hold: mute |
| `00 00 00 00` | Nothing (on the Fn layer: whatever the button does on Normal) |

The configurator writes these for you. This page is for writing profiles by hand for the [command-line tool](Command-line-tool.md), and for building your own tools. In profiles, keys are written by name; names are not case-sensitive, and many have aliases (`Esc` or `Escape`).

## Keyboard

Standard USB keyboard codes (HID usage page 7).

| Code | Keys | Names |
| :-- | :-- | :-- |
| `04`–`1D` | Letters | `A` … `Z` |
| `1E`–`27` | Digits | `1` … `9`, `0` |
| `28`–`2C` | Enter, Esc, Backspace, Tab, Space | `Enter`, `Esc`, `Backspace`, `Tab`, `Space` |
| `2D`–`38` | Symbols | `-` `=` `[` `]` `\` `;` `'` `` ` `` `,` `.` `/` |
| `39` | Caps Lock | `CapsLock` |
| `3A`–`45` | F1–F12 | `F1` … `F12` |
| `68`–`73` | F13–F24 | `F13` … `F24` |
| `46`–`48` | Print Screen, Scroll Lock, Pause | `PrintScreen`, `ScrollLock`, `Pause` |
| `49`–`4E` | Insert, Home, Page Up, Delete, End, Page Down | `Insert`, `Home`, `PageUp`, `Delete`, `End`, `PageDown` |
| `4F`–`52` | Arrows: right, left, down, up | `Right`, `Left`, `Down`, `Up` |
| `53`–`63` | Num Lock and the keypad | `NumLock`, `Num/`, `Num*`, `Num-`, `Num+`, `NumEnter`, `Num1` … `Num0`, `Num.` |
| `E0`–`E3` | Left Ctrl, Shift, Alt (Option), Win (Cmd) | `Ctrl`, `Shift`, `Alt`, `Win` or `Cmd` |
| `E4`–`E7` | Right Ctrl, Shift, Alt, Win | `RCtrl`, `RShift`, `RAlt`, `RWin` |

## Media and apps

With the original firmware these only work over USB; MicroMod makes them work over Bluetooth too.

| Code | Action | Name |
| :-- | :-- | :-- |
| `E9` / `EA` | Volume up / down | `Vol+` / `Vol-` |
| `CE` | Mute | `Mute` |
| `C2` | Play / pause | `PlayPause` |
| `B5` / `B6` | Next / previous track | `Next` / `Prev` |
| `B7` | Stop | `Stop` |
| `B8` / `B9` | Brightness up / down | `Bright+` / `Bright-` |
| `BA` | Search | `Search` |
| `BB` / `BC` | Back / forward | `Back` / `Forward` |
| `BD` | Calculator | `Calculator` |
| `BE` | File explorer | `Files` |
| `BF` | Web browser | `Browser` |
| `C0` | Media player | `MediaPlayer` |
| `B1` | Mail | `Mail` |
| `B3` | Sleep | `Sleep` |

## Mouse

Needs MicroMod.

| Code | Action | Name |
| :-- | :-- | :-- |
| `D0`–`D3` | Move up, down, left, right | `MouseUp`, `MouseDown`, `MouseLeft`, `MouseRight` |
| `D5` / `D6` / `D7` | Left / right / middle click | `ClickL` / `ClickR` / `ClickM` |
| `D8` / `D9` | Scroll up / down | `ScrollUp` / `ScrollDown` |
| `DA` / `DB` | Scroll left / right | `PanL` / `PanR` |
| `DC` / `DD` | Slower (×0.35) / faster (×2) while held | `MsSlow` / `MsFast` |

## Macros

Needs MicroMod. `C4`–`CB` run macros `M0`–`M7` (names `M0` … `M7`).

## Layers and special actions

Need MicroMod.

| Bytes | Action | Name |
| :-- | :-- | :-- |
| `F0` | Fn layer while held | `MO(1)` |
| `F1` | Fn layer on / off | `TG(1)` |
| `F9` | Fn layer for the next key only | `OSL(1)` |
| `F4` | Mouse layer while held | `MO(2)` |
| `F5` | Mouse layer on / off | `TG(2)` |
| `F6` | Keep the current layer on | `LayerLock` |
| `F2 key 00 00` | Tap: `key`. Hold: Fn layer | `LT(1)` |
| `F3 tap double hold` | One key for each: tap, double tap and hold | `TapDance` |
| `F7 mod key 00` | Tap: `key`. Hold: the modifier `mod` (`E0`–`E7`) | `ModTap` |
| `F8 mod 00 00` | Sticky modifier: applies to the next key | `OSM` |
| `FA` | Repeat the last key or shortcut | `Repeat` |
| `FB` | Keep the next key held down until it's pressed again | `KeyLock` |
| `FC` / `FD` | Record / play a dynamic macro of up to 24 steps, lost on power-off | `DMRec` / `DMPly` |
| `FE` | Leader key: the next two presses pick an action | `Leader` |
| `FF` | Swap hands on / off | `SwapHands` |
| `C3` | Esc, or `` ` `` when Shift or Win is held | `GraveEsc` |

In a profile, an action's settings follow its name: `["TapDance", "PlayPause", "Next", "Mute"]`, `["ModTap", "Ctrl", "Esc"]` or `["LT(1)", "Space"]`.

## Macro format

A macro is up to 127 bytes of steps, followed by `00`.

| Step | Bytes | Meaning |
| :-- | :-- | :-- |
| Type text | `01 length text…` | Types `length` ASCII characters as a US keyboard would. Keep each step to 60 characters or fewer. |
| Wait | `02 low high` | Waits `low + 256 × high` milliseconds, up to 65 535 |
| Press | `03 mods key` | Presses and releases `key` with the modifiers in `mods` |
| End | `00` | Stops |

`mods` bits: `01` Ctrl, `02` Shift, `04` Alt and `08` Win/Cmd on the left; `10`, `20`, `40` and `80` the same on the right. Key `00` presses the modifiers alone: `03 08 00` taps Win.

For example, open Notepad on Windows:

```text
03 08 00                     press Win
02 C2 01                     wait 450 ms
01 07 6E 6F 74 65 70 61 64   type "notepad"
03 00 28                     press Enter
00                           end
```
