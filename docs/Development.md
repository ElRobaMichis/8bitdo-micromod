# Development

## How it fits together

```text
firmware/    no_std Rust engine, linked into free flash at 0x0102B000
cli/         the micromod CLI (Bluetooth LE), and host tests for the engine
tools/       micromod.py: builds images, flashes on Windows, packages releases
web/         React app: configurator (src/keymap, src/views) and installer (src/flasher)
smarthome/   Windows bridge for the smart-home layer
docs/        this wiki
```

MicroMod doesn't replace 8BitDo's firmware; it extends it. A MicroMod image is:

1. 8BitDo's firmware 1.05, unchanged apart from seven small patches;
2. the engine from `firmware/`, in unused flash right after it;
3. a larger Bluetooth SDP record, so the controller also announces a mouse and the Live VIA channel.

The patches send the keyboard report builders (Bluetooth and USB), the LED, incoming Bluetooth reports and the SDP record to the engine. The engine turns raw button state into keyboard, media and mouse reports, and answers Live VIA commands from the configurator. [Protocol](Protocol.md) documents every address.

Two builders produce that image byte for byte: `tools/micromod.py` and `web/src/flasher/`, which the installer uses. The tests check that they agree.

## Prerequisites

- Rust stable, plus `rustup target add thumbv6m-none-eabi` for the firmware.
- Node.js 24 for the web app.
- Python 3.12 for the tools.
- On Linux, `libdbus-1-dev` and `pkg-config` for the CLI.

## Day to day

```sh
cd web && npm ci && npm run dev    # the app, with hot reload
cargo run -- info                  # the CLI, with a real controller nearby
python tools/micromod.py build     # a complete firmware image in build/
```

**Try it without a controller** in the configurator and **Watch a demo** in the installer run against simulated controllers, so most interface work needs no hardware.

## Tests

| Command | Covers |
| :-- | :-- |
| `cargo test` | The engine (tap dance, layers, mouse, macros, Live VIA) and the Bluetooth LE protocol |
| `python -m unittest discover -s tools -p "test_*.py" -v` | Cipher, ELF checks, Thumb-2 branches and the SDP record |
| `cd web && npm test` | Keycodes, the installer against a simulated bootloader, image building and the cipher |

Once `python tools/micromod.py package` has run, `npm test` also checks that the web builder reproduces the Python image from the real firmware 1.05.

## Working on the firmware

- `engine.rs` must not touch hardware: the host tests in `cli/src/engine_tests.rs` compile it directly. Hardware glue belongs in `main.rs`.
- The engine has 24 KB of flash and 8 KB of RAM (`firmware/link.ld`); the build fails if it doesn't fit.
- Try every change on a real controller. Recovery is always possible, because the bootloader is never written.

## Configurator guidelines

The configurator is for people who have never heard of QMK.

- **One thing at a time, in plain words.** "Tap, double tap or hold", not "tap dance".
- **Replace, don't add.** Choosing a key replaces what the button did, unless the button holds a modifier or an action that takes a key (layer-tap, tap dance, mod-tap, sticky modifier).
- **Record shortcuts by pressing them.** Capture the modifiers on key down and stop on key up.
- **Live changes, explicit saving.** Edits reach the controller at once, and the header shows when something isn't saved yet.
- **Keep the combos visible.** Settings lists the built-in combos.
- **Flat and faithful.** No gradients or shadows, and draw the Micro the way it really looks.
- **Two languages.** Every text is written as `t('English', 'Español')`.

## Automation

| Workflow | Runs on | Does |
| :-- | :-- | :-- |
| `ci.yml` | Pushes and pull requests | Formatting, Clippy, tests and builds for every part |
| `release.yml` | `v*` tags | Builds and publishes a release, then updates the website ([Releasing](Releasing.md)) |
| `pages.yml` | Changes to the app on `main`, and releases | Builds the website with every release's files |
| `wiki.yml` | Changes to `docs/` on `main` | Publishes `docs/` to this wiki |
| `labels.yml` | Changes to `.github/labels.yml` | Syncs the issue labels |
| `pr-labels.yml` | Pull requests | Labels them by the folders they touch |
