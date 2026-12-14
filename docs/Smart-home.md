# Smart home

MicroMod has a built-in smart-home layer. Its eight buttons send shortcuts that no app uses, Ctrl + Shift + Alt + F13 to F20, and a small bridge on a Windows PC turns each one into a Home Assistant, Shelly or webhook call.

## The buttons

The smart-home layer is on while the Fn and mouse layers are both on: for example, turn on mouse mode with ★ + L2 and hold a button set to *Fn*. The `smarthome` [preset](Command-line-tool.md#presets) puts the same shortcuts on the normal layer, and [leader sequences](Using-MicroMod.md#leader-key) send four of them.

| Button | Leader | Sends | In the example config |
| :-- | :-- | :-- | :-- |
| A | ↑ ↑ | Ctrl + Shift + Alt + F13 | Bedroom lights |
| B | | Ctrl + Shift + Alt + F14 | Desk lamp |
| X | | Ctrl + Shift + Alt + F15 | Night scene |
| Y | ↓ ↓ | Ctrl + Shift + Alt + F16 | Garage door |
| ↑ | | Ctrl + Shift + Alt + F17 | A Shelly relay |
| ↓ | | Ctrl + Shift + Alt + F18 | A webhook |
| ← | ← ← | Ctrl + Shift + Alt + F19 | All lights off |
| → | → → | Ctrl + Shift + Alt + F20 | Movie scene |

## Set up the bridge

The bridge is one Python file with no dependencies. It needs Windows, because it listens for the shortcuts through the Windows hotkey API.

1. Copy `smarthome/config.example.json` to `smarthome/config.json`.
2. Fill in your Home Assistant address and a [long-lived access token](https://www.home-assistant.io/docs/authentication/#your-account-profile), and change the actions to suit you.
3. Run `python smarthome/bridge.py`. It lists the shortcuts it listens for; Ctrl+C stops it.

To start it with Windows, put a shortcut to `pythonw.exe "<folder>\smarthome\bridge.py"` in the Startup folder (Win + R, then `shell:startup`).

## Actions

Each entry of `actions`, from `F13` to `F20`, has a `label` and a `type`:

| Type | Fields | What it does |
| :-- | :-- | :-- |
| `home_assistant` | `service`, `data` | Calls a Home Assistant service, like `light.toggle` with `{"entity_id": "light.desk"}` |
| `shelly` | `url` | Requests the URL, like `http://192.168.1.50/relay/0?turn=toggle` |
| `webhook` | `url`, and optionally `method` (default `POST`), `body` and `headers` | Sends a request with `body` as JSON |

`config.json` contains your access token. Git ignores it; don't share it.
