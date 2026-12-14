# Contributing to MicroMod

Thanks for helping! Bug reports, testing on real hardware, documentation and code are all welcome.

## Before you start

- **Questions** go to [Discussions](https://github.com/ElRobaMichis/8bitdo-micromod/discussions), not issues.
- **Bigger changes**: open an [issue](https://github.com/ElRobaMichis/8bitdo-micromod/issues/new/choose) first, so we can agree on the approach before you write the code.
- Be kind. The project follows a [Code of Conduct](.github/CODE_OF_CONDUCT.md).

## Project layout

| Folder | Language | What it is |
| :-- | :-- | :-- |
| `firmware/` | Rust, `no_std` | The engine that runs on the controller |
| `web/` | TypeScript, React | Installer and configurator |
| `cli/` | Rust | The `micromod` command-line tool, and the engine's host tests |
| `tools/` | Python | Firmware builder, Windows flasher and release packager |
| `smarthome/` | Python | Windows smart-home bridge |
| `docs/` | Markdown | The wiki, published automatically |

The [Development](https://github.com/ElRobaMichis/8bitdo-micromod/wiki/Development) page explains how the parts fit together.

## Set up

You need [Rust](https://rustup.rs) (stable), Node.js 24 and Python 3.12. On Linux, the CLI also needs `libdbus-1-dev` and `pkg-config`.

```sh
rustup target add thumbv6m-none-eabi
cd web && npm ci
```

## Checks

Run the ones that apply to your change. CI runs all of them on every pull request.

```sh
# Rust: the CLI and the engine's tests
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
cargo test

# Firmware
cd firmware && cargo fmt --check && cargo build --release

# Python tools
python -m unittest discover -s tools -p "test_*.py" -v

# Web
cd web && npm run typecheck && npm test && npm run build
```

`python tools/micromod.py package` builds the release files locally. Once it has run, `npm test` also checks the web installer against the real firmware.

## Changes that touch the controller

Anything in `firmware/`, `tools/micromod.py` or `web/src/flasher/` must be tried on a real 8BitDo Micro before it is merged, so say in the pull request what you tested. The controller can't be bricked this way: the bootloader is never written, and the installer or `python tools/micromod.py restore` can always put the original firmware back.

Most of the installer can be tested without hardware, against the simulated bootloader in `web/src/flasher/simulator.ts`.

## Style

- Rust is formatted with `rustfmt`, and Clippy must pass.
- TypeScript uses single quotes and no semicolons. Every text in the interface is written in English and Spanish: `t('English', 'Español')`.
- Python sticks to the standard library.
- Keep the interface simple: one thing at a time, in plain words. See the [configurator guidelines](https://github.com/ElRobaMichis/8bitdo-micromod/wiki/Development#configurator-guidelines).

## Pull requests

- One change per pull request, with a clear title.
- If users will notice the change, add a line to the `Unreleased` section of [CHANGELOG.md](CHANGELOG.md).
- The wiki is generated from `docs/`, so edit documentation there.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
