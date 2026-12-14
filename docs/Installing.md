# Installing

The installer runs in your browser and takes about a minute. It works on any 8BitDo Micro that runs 8BitDo's firmware 1.05, the latest official version, or any version of MicroMod.

![The installer](images/installer-light.png)

## What you need

- An 8BitDo Micro, and a USB-C cable that carries data, not just power.
- Chrome, Edge or another Chromium-based browser on a computer: Windows, macOS, Linux or ChromeOS. Firefox, Safari and phones can't reach USB devices from a web page.

## Install or update

1. Open the **[installer](https://elrobamichis.github.io/8bitdo-micromod/#install)**.
2. Turn the controller off: hold **♥** until the light goes out.
3. Hold **L + R** and plug the controller in. The light blinks green: it's in update mode.
4. Press **Find my controller** and pick it in the list the browser shows.
5. Choose a version and press **Install MicroMod**. Leave the cable in until the page says it's done.

The controller restarts on its own. Next, [pair it and connect](Using-MicroMod.md#connect).

Updating works the same way; the installer tells you which version you have. From the configurator, **Settings → Update MicroMod** takes you there too.

## Go back to the original firmware

Follow the same steps and choose **Original 8BitDo firmware**. The controller ends up with firmware 1.05 exactly as 8BitDo ships it, byte for byte.

## What the installer does

1. Checks that the device really is an 8BitDo Micro, then reads its firmware.
2. Recovers 8BitDo's firmware 1.05 from what it read. If it doesn't recognise the firmware, it stops here, before changing anything.
3. Downloads the MicroMod release you chose and builds the new firmware in the browser. Every piece is checked against the SHA-256 hashes published with the release.
4. Writes it, reads everything back to compare, and restarts the controller.

It never writes the bootloader, the part of the chip that provides update mode, nor the area that keeps your button setup and macros.

**If an install is interrupted** (the cable comes out, the computer goes to sleep), put the controller back in update mode and run the installer again in the same browser. It keeps a copy of the original firmware from when it first read your controller, so it can finish the job.

**Why read the controller instead of downloading a ready-made file?** MicroMod is built on top of 8BitDo's firmware, which this project can't redistribute. Your controller already has it.

## Other firmware versions

If your Micro runs a firmware other than 1.05, the installer says so and changes nothing. Install 1.05 with 8BitDo's official updater first, or with `python tools/micromod.py restore` on Windows, then come back.

## From the command line (Windows)

`tools/micromod.py` does the same job from a terminal. It downloads firmware 1.05 straight from 8BitDo's server, checks its MD5, builds MicroMod from source and flashes it. Put the controller in update mode first.

```sh
rustup target add thumbv6m-none-eabi     # once: build and flash compile the firmware
python tools/micromod.py build            # writes build/micromod-<version>.dat
python tools/micromod.py flash            # builds, then installs
python tools/micromod.py flash FILE.dat   # installs a .dat you already have
python tools/micromod.py restore          # back to the original firmware 1.05
```
