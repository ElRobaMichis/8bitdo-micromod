# Command-line tool

`micromod` sets up the controller over Bluetooth LE, the same way 8BitDo's own app does. It works with the original firmware and with MicroMod, on Windows, macOS and Linux. It doesn't edit macros; use the [configurator](Using-MicroMod.md) for those.

## Install

You need [Rust](https://rustup.rs). On Linux, also the BlueZ development files (`libdbus-1-dev` and `pkg-config` on Debian and Ubuntu).

```sh
cargo install --git https://github.com/ElRobaMichis/8bitdo-micromod micromod-cli
```

From a clone, `cargo install --path cli` does the same, and `cargo run -- <command>` runs it without installing.

## Connect

Set the switch to **K**, make sure the controller isn't connected to another device, and turn it on; it shows up as `80EL`. `micromod` looks for it for 8 seconds. Change that with `--scan-secs`.

## Commands

| Command | What it does |
| :-- | :-- |
| `micromod info` | Shows the firmware version, the Bluetooth address and every button |
| `micromod presets` | Lists the built-in presets |
| `micromod write --preset NAME` | Writes a preset |
| `micromod write --input FILE` | Writes a profile from a JSON file |
| `micromod read --output FILE` | Saves the current setup as a JSON profile |
| `micromod reset` | Goes back to 8BitDo's factory mapping |
| `micromod kobo-nm [--mac ADDRESS]` | Prints a NickelMenu snippet for Kobo e-readers |

`write` also accepts `--disable-sleep true|false` and `--stealth-led true|false`, and reads the setup back afterwards to check it.

## Presets

| Name | For |
| :-- | :-- |
| `anki`, `anki-mac` | Anki flashcards (Windows and Linux; macOS and iPad) |
| `kobo`, `boox`, `supernote` | Turning pages on e-readers |
| `procreate`, `clipstudio` | Drawing apps |
| `lightroom` | Culling photos in Lightroom |
| `zwift` | Zwift indoor cycling |
| `obs` | Switching scenes in OBS (needs MicroMod) |
| `media` | Media and brightness remote (needs MicroMod over Bluetooth) |
| `qmk-demo` | Tap dance, layers and app launchers (needs MicroMod) |
| `mouse` | Bluetooth mouse remote (needs MicroMod) |
| `smarthome` | [Smart-home](Smart-home.md) remote (needs MicroMod) |
| `default` | 8BitDo's factory mapping |

## Profiles

A profile is a JSON file with up to four names per button, taken from [Keycodes](Keycodes.md). `layer1` is the Fn layer and needs MicroMod. Buttons you leave out do nothing.

```json
{
  "name": "Video calls",
  "disable_sleep": false,
  "stealth_led": false,
  "custom_enabled": true,
  "buttons": {
    "A": ["Ctrl", "Shift", "M"],
    "B": ["TapDance", "PlayPause", "Next", "Mute"],
    "L2": ["MO(1)"]
  },
  "layer1": {
    "A": ["Vol+"]
  }
}
```

Buttons are `A`, `B`, `X`, `Y`, `L`, `R`, `L2`, `R2`, `Minus`, `Plus`, `Star`, `Heart`, `Up`, `Down`, `Left` and `Right`. With `custom_enabled` set to `false`, the controller ignores the mapping and uses 8BitDo's factory one.
