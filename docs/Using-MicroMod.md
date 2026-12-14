# Using MicroMod

## Connect

With MicroMod installed, the configurator talks to the controller through the Bluetooth connection you already use to type, so every change is instant.

1. Set the switch to **K** and pair the controller with your computer, like any Bluetooth keyboard.
2. Open the [configurator](https://elrobamichis.github.io/8bitdo-micromod/) in Chrome or Edge.
3. Press **Connect my controller** and pick it in the list. Next time, the browser remembers it.

**Still on the original firmware?** Use **Connect over Bluetooth (no macros)** on the first screen. It uses 8BitDo's own Bluetooth LE settings channel: the switch must be on **K**, the controller must not be connected to anything else, and it shows up as `80EL`. With the original firmware, buttons can only send keys and shortcuts.

**No controller?** **Try it without a controller** opens a virtual one.

## Change a button

Click a button on the drawing. The panel shows what it does now, and everything it can do:

| Tab | What's in it |
| :-- | :-- |
| Keyboard | Letters, numbers, F-keys, arrows and shortcuts. Click the box and press a shortcut to record it. |
| Media | Volume, play/pause, tracks, brightness, and app launchers such as the calculator or the browser. |
| Mouse | Pointer, clicks, scrolling and speed. |
| Macro | Your eight macros. |
| Layers | Buttons that switch layers. |
| More | Tap, double tap or hold; tap for a key and hold for Ctrl or Shift; sticky modifiers; and other tools. |

Changes reach the controller straight away. Press **Save to controller** to keep them when it turns off. Ctrl+Z undoes a change.

## Layers

| Layer | When it's on |
| :-- | :-- |
| Normal | Always, unless another layer is on. |
| Fn | While you hold a button set to *Fn*, or after ★ + +. Buttons left empty on Fn do what they do on Normal. |
| Mouse | Built in: turn it on and off with ★ + L2. |
| Smart home | Built in: while Fn and Mouse are both on. See [Smart home](Smart-home.md). |

## Macros

You have eight macros, `M0` to `M7`. Each is a list of steps: type some text, wait, or press a shortcut. Build them in **Macros**, then put one on a button from the button's **Macro** tab. They're stored on the controller and work on any computer, with nothing installed.

Text is typed as if the computer used a US keyboard layout, so with other layouts some characters, mostly symbols, come out different. Each macro holds up to 127 bytes, shown as you edit it.

## Profiles

**Profiles** has ready-made setups for apps like Anki, e-readers and drawing apps, and saves your own setup to a file or opens one. A profile replaces every button; Ctrl+Z undoes it, and remember to save.

## Built-in combos

Hold them for about half a second. They work whatever your buttons are set to, and Settings lists them too.

| Combo | What it does |
| :-- | :-- |
| ★ + L2 | Mouse mode on / off |
| ★ + + | Stay on the Fn layer (on / off) |
| ★ + R2 | Swap hands: mirror left and right |
| ★ + − | Light on / off |
| L + R + ★ | Pocket lock: ignores every press until you do it again |

## Mouse mode

| Button | Does |
| :-- | :-- |
| D-pad | Moves the pointer, faster the longer you hold |
| A or L | Left click |
| B or R | Right click |
| ★ | Middle click |
| X / Y | Scroll up / down |
| − / + | Scroll left / right |
| L2 | Slower pointer, for precision |
| R2 | Faster pointer |

The mouse works over Bluetooth.

## Leader key

Press a button set to **Leader**, then two buttons within 1.2 seconds:

| Sequence | Sends |
| :-- | :-- |
| A, A | Ctrl + Shift + T: reopen the last closed tab |
| B, B | Ctrl + Shift + Esc: Task Manager |
| X, Y | Win + Shift + S: screenshot |
| L, R | Win + L: lock the computer |
| ↑ ↑ · ↓ ↓ · ← ← · → → | [Smart-home](Smart-home.md) actions |

## Good to know

- A short press of **♥** sends its key. Holding it to turn the controller off sends nothing.
- **Shift + Backspace** sends Delete.
- **Never sleep** in Settings stops the controller turning itself off, at the cost of battery.
