# FAQ

## Can it break my controller?

It's very unlikely. The installer never writes the bootloader, the part of the chip that provides update mode, so you can always put the controller back in update mode (turn it off, hold **L + R**, plug it in) and install again. It also refuses anything that isn't an 8BitDo Micro, checks every file against published hashes, and reads everything back after writing.

As with any custom firmware, you use it at your own risk; see the [license](https://github.com/ElRobaMichis/8bitdo-micromod/blob/main/LICENSE).

## Do I lose my setup when I update?

No. Your buttons and macros live in a part of the chip the installer doesn't touch.

## Which browsers work?

Chrome, Edge, Opera and other Chromium-based browsers on a computer. Firefox and Safari don't support the WebHID standard that the installer and the configurator need, and phones and tablets aren't supported.

## The browser doesn't list my controller

- **In the installer**, the controller has to be in update mode: turn it off, hold **L + R** and plug it in, and the light blinks green. Try another cable, as some only charge, or another USB port.
- **In the configurator**, pair the controller with this computer over Bluetooth first, with the switch on **K**, and check that it's connected.
- **On Linux**, the browser needs permission to open the device. Create `/etc/udev/rules.d/70-8bitdo-micro.rules` containing

  ```text
  KERNEL=="hidraw*", KERNELS=="*:2DC8:*", MODE="0660", TAG+="uaccess"
  ```

  then run `sudo udevadm control --reload-rules && sudo udevadm trigger` and reconnect the controller.

## The installer says my controller needs firmware 1.05

MicroMod is built on 8BitDo's firmware 1.05. Install 1.05 with 8BitDo's official updater, then run the installer again.

You can also see this after an interrupted install, if you retry from a different browser or computer: the copy of the original firmware the installer keeps is in the first one.

## Macros type the wrong characters

Macros type as if the computer used a US keyboard layout. With other layouts, some characters come out different, mostly symbols. Use shortcuts for those, or switch the computer to the US layout.

## Volume and media keys don't work over Bluetooth

That's a bug in 8BitDo's firmware 1.05, which sends them over Bluetooth in a format computers ignore. MicroMod fixes it.

## Nothing happens when I press the buttons

Pocket lock is probably on. Hold **L + R + ★** for about half a second.

## The light is always off

Hold **★ + −**, or turn off **Light off** in Settings.

## The D-pad moves the mouse

Mouse mode is on. Hold **★ + L2** to go back to keys.

## Why doesn't the installer download a complete firmware?

MicroMod builds on 8BitDo's firmware, which this project can't redistribute. The installer reads it from your own controller instead, and adds MicroMod in your browser.

## Is MicroMod made by 8BitDo?

No. It's a community project, not affiliated with or endorsed by 8BitDo.
