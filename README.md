<div align="center">

# MicroMod

**Custom firmware for the 8BitDo Micro, installed and configured from your browser.**

[![CI](https://github.com/ElRobaMichis/8bitdo-micromod/actions/workflows/ci.yml/badge.svg)](https://github.com/ElRobaMichis/8bitdo-micromod/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/ElRobaMichis/8bitdo-micromod?include_prereleases&sort=semver&label=release)](https://github.com/ElRobaMichis/8bitdo-micromod/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[**Install**](https://elrobamichis.github.io/8bitdo-micromod/#install) · [**Configurator**](https://elrobamichis.github.io/8bitdo-micromod/) · [**Documentation**](https://github.com/ElRobaMichis/8bitdo-micromod/wiki)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/configurator-dark.png">
  <img src="docs/images/configurator-light.png" width="820" alt="The MicroMod configurator: a drawing of the 8BitDo Micro showing what each button does, with button A set to play/pause on tap, next track on double tap and mute on hold">
</picture>

</div>

<br>

MicroMod turns the 8BitDo Micro into a wireless macropad, media remote and mouse. It keeps 8BitDo's own firmware underneath, so the controller works just as before; it simply does a lot more.

## Features

- **Any button, any job.** Keys, shortcuts, media keys and app launchers, changed live over Bluetooth. No cable, no re-pairing.
- **Up to three actions per button.** Tap, double tap and hold, plus mod-tap, sticky modifiers and a Fn layer.
- **A Bluetooth mouse.** The D-pad moves the pointer with smooth acceleration, and there are scrolling and three mouse buttons.
- **Macros stored on the controller.** Type text, wait and press shortcuts, on any computer, with nothing to install.
- **Media keys over Bluetooth.** The original firmware loses volume and play/pause over Bluetooth; MicroMod fixes it.
- **Jailbroken Kindle support.** Includes a native KOReader plugin ([`micromod.koplugin`](koreader/micromod.koplugin)) with Airplane Mode Bluetooth, brightness & warmth control, profiles, any plugin action, anti-double-skip debounce, and live Stealth LED.
- **Safe to try.** The bootloader is never touched, every write is read back and checked, and the original firmware is one click away.

## Get started

You need an 8BitDo Micro, a USB-C cable and Chrome or Edge on a computer.

1. **Install.** Open the [installer](https://elrobamichis.github.io/8bitdo-micromod/#install), turn the controller off, hold **L + R** and plug it in. It takes about a minute.
2. **Pair.** Set the switch to **K** and pair the controller over Bluetooth, like a keyboard.
3. **Configure.** Open the [configurator](https://elrobamichis.github.io/8bitdo-micromod/), press **Connect my controller** and click any button to change it.

No controller at hand? Both pages have a demo.

> [!NOTE]
> This project never distributes 8BitDo's firmware. The installer reads it from your own controller and builds MicroMod on top of it, right in your browser.

## Built-in combos

Hold them for about half a second. They work whatever your buttons are set to.

| Combo | What it does |
| :-- | :-- |
| ★ + L2 | Mouse mode on / off |
| ★ + + | Stay on the Fn layer |
| ★ + R2 | Swap hands (mirror left and right) |
| ★ + − | Light on / off |
| L + R + ★ | Pocket lock: ignores every press until you do it again |

More in the [user guide](https://github.com/ElRobaMichis/8bitdo-micromod/wiki/Using-MicroMod).

## For developers

| Folder | What's inside |
| :-- | :-- |
| [`firmware`](firmware) | The engine that runs on the controller, in `no_std` Rust |
| [`web`](web) | Installer and configurator (React, TypeScript, WebHID) |
| [`cli`](cli) | `micromod`, a Bluetooth LE command-line tool with presets |
| [`tools`](tools) | Python firmware builder, Windows flasher and release packager |
| [`smarthome`](smarthome) | Windows bridge from the controller to Home Assistant, Shelly or webhooks |
| [`koreader/micromod.koplugin`](koreader/micromod.koplugin) | Native KOReader plugin for jailbroken Kindles (page turns, brightness, warmth, profiles, Live VIA) |
| [`docs`](docs) | The wiki, including the [protocol reference](docs/Protocol.md) |

```sh
cargo test                        # engine and protocol tests
cd web && npm ci && npm run dev   # installer and configurator, with hot reload
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup and checks, and the [Development](https://github.com/ElRobaMichis/8bitdo-micromod/wiki/Development) page explains how everything fits together.

## Credits

The Yichip firmware cipher is adapted from [8CryptDo](https://github.com/aeromodes/8cryptdo) by AeroModes. MicroMod is a community project, not affiliated with or endorsed by 8BitDo.

## License

[MIT](LICENSE). Third-party code is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
