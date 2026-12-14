/* Linker script for the MicroMod engine on 8BitDo Micro (Yichip YC3121-L)
 * - Stock v1.05 app occupies Flash 0x01018000 .. 0x0102AFFF (76 KB)
 * - The MicroMod engine lives cleanly in free Flash at 0x0102B000 .. 0x0102DFFF (12 KB)
 * - Stock .data/.bss ends at 0x00022BE0, SP starts at 0x0002FF00
 * - MicroMod state lives safely in untouched SRAM at 0x00023800 .. 0x00023FFF (2 KB)
 */
MEMORY
{
  FLASH (rx)  : ORIGIN = 0x0102B000, LENGTH = 24K
  RAM   (rwx) : ORIGIN = 0x00023800, LENGTH = 8K
}

SECTIONS
{
  /* Fixed jump table at 0x0102B000 so stock firmware hooks have constant, rock-solid addresses! */
  .entry 0x0102B000 : {
    KEEP(*(.entry))
  } > FLASH

  .text : {
    *(.text .text.*)
    *(.rodata .rodata.*)
    . = ALIGN(4);
  } > FLASH

  .bss (NOLOAD) : {
    *(.bss .bss.*)
    *(COMMON)
    . = ALIGN(4);
  } > RAM

  /DISCARD/ : {
    *(.ARM.exidx*)
    *(.ARM.attributes*)
    *(.comment*)
  }
}
