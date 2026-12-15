//! 1:1 ARMv6-M (Cortex-M0) binary emulator for the real compiled MicroMod firmware ELF.
//!
//! Executes the actual ARM Thumb machine code produced by `firmware/` against a
//! virtual Yichip YC3121-L memory map (Flash 0x01018000..0x01080000, SRAM
//! 0x00020000..0x00030000 with 0xA5-poisoned NOLOAD .bss, and ROM/SDK traps).

use std::path::PathBuf;

const FLASH_BASE: u32 = 0x0101_8000;
const FLASH_SIZE: usize = 0x0006_8000; // 0x01018000..0x01080000
const SRAM_BASE: u32 = 0x0002_0000;
const SRAM_SIZE: usize = 0x0001_0000; // 0x00020000..0x00030000

const ENTRY_LED_FILTER: u32 = 0x0102_B000;
const ENTRY_QMK_REPORT: u32 = 0x0102_B004;
const ENTRY_VIA_RX_ASM: u32 = 0x0102_B008;
const ENTRY_MAC_HOOK: u32 = 0x0102_B00C;

const RECORD_MICRO_ADDR: u32 = 0x0002_206C;
const BUTTON_TABLE_ADDR: u32 = 0x0002_01F4;
const MODE_VAR_ADDR: u32 = 0x0002_01AC;
const BT_CONN_STATE_ADDR: u32 = 0x0002_0682;
const BATTERY_PERCENT_ADDR: u32 = 0x0002_0300;
const USB_CHARGING_ADDR: u32 = 0x0002_06B2;
const DEFAULT_KEYS_ADDR: u32 = 0x0102_95F3;

const GET_MILLIS_FN: u32 = 0x0102_48F4;
const LED_SET_FN: u32 = 0x0102_3C94;
const SAVE_RECORD_FN: u32 = 0x0102_0988;
const FLASH_ERASE_FN: u32 = 0x0101_B9D4;
const FLASH_WRITE_FN: u32 = 0x0101_BA54;
const FLASH_READ_FN: u32 = 0x0102_6284;
const FLASH_ERASE_SEC_FN: u32 = 0x0102_62C0;
const FLASH_WRITE_SEC_FN: u32 = 0x0102_62E8;
const BT_SET_MAC_FN: u32 = 0x0101_9FC8;
const BT_DISCONNECT_FN: u32 = 0x0101_8AC8;
const DELAY_TICKS_FN: u32 = 0x0101_B3C2;
const READ_BUTTONS_FN: u32 = 0x0102_00C4;
const HW_CHIP_RESET_FN: u32 = 0x0102_63A8;
const BT_GET_HANDLE_FN: u32 = 0x0102_5B90;
const BT_SEND_HID_FN: u32 = 0x0102_60F4;

const RET_SENTINEL: u32 = 0xFFFF_FFFE;

struct Yc3121Bus {
    flash: Vec<u8>,
    sram: Vec<u8>,
    millis: u32,
    raw_buttons: u32,
    active_mac: [u8; 6],
    led_log: Vec<(u32, u32)>,
    hid_tx_log: Vec<Vec<u8>>,
    events: Vec<&'static str>,
    hard_reset_triggered: bool,
}

impl Yc3121Bus {
    fn new(elf_bytes: &[u8]) -> Self {
        let mut bus = Self {
            flash: vec![0xFF; FLASH_SIZE],
            sram: vec![0x00; SRAM_SIZE],
            millis: 1000,
            raw_buttons: 0,
            active_mac: [0; 6],
            led_log: Vec::new(),
            hid_tx_log: Vec::new(),
            events: Vec::new(),
            hard_reset_triggered: false,
        };
        bus.load_elf(elf_bytes);
        bus.init_stock_tables();
        bus.poison_bss();
        bus
    }

    fn load_elf(&mut self, elf: &[u8]) {
        assert_eq!(&elf[0..4], b"\x7fELF", "not an ELF binary");
        let e_phoff = u32::from_le_bytes(elf[28..32].try_into().unwrap()) as usize;
        let e_phentsize = u16::from_le_bytes(elf[42..44].try_into().unwrap()) as usize;
        let e_phnum = u16::from_le_bytes(elf[44..46].try_into().unwrap()) as usize;
        for i in 0..e_phnum {
            let off = e_phoff + i * e_phentsize;
            let p_type = u32::from_le_bytes(elf[off..off + 4].try_into().unwrap());
            let p_offset = u32::from_le_bytes(elf[off + 4..off + 8].try_into().unwrap()) as usize;
            let p_paddr = u32::from_le_bytes(elf[off + 12..off + 16].try_into().unwrap());
            let p_filesz = u32::from_le_bytes(elf[off + 16..off + 20].try_into().unwrap()) as usize;
            if p_type == 1 && p_filesz > 0 && p_paddr >= FLASH_BASE {
                assert!(
                    (p_paddr - FLASH_BASE) as usize + p_filesz <= FLASH_SIZE,
                    "ELF segment at 0x{:08X} out of flash bounds",
                    p_paddr
                );
                let dst = (p_paddr - FLASH_BASE) as usize;
                self.flash[dst..dst + p_filesz]
                    .copy_from_slice(&elf[p_offset..p_offset + p_filesz]);
            }
        }
    }

    /// Populate stock 8BitDo Micro v1.05 hardware button table & default keys.
    fn init_stock_tables(&mut self) {
        let slots: [u8; 16] = [14, 15, 16, 17, 0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13];
        let defaults: [u8; 16] = [
            0x06, 0x07, 0x08, 0x09, 0x0A, 0x0D, 0x0B, 0x0C, 0x0E, 0x10, 0x0F, 0x15, 0x11, 0x12,
            0x00, 0x16,
        ];
        for i in 0..16 {
            let entry = BUTTON_TABLE_ADDR + (i as u32) * 12;
            self.write32(entry, 1u32 << i);
            self.write8(entry + 4, slots[i]);
            let foff = (DEFAULT_KEYS_ADDR - FLASH_BASE) as usize + i;
            self.flash[foff] = defaults[i];
        }
        self.write8(MODE_VAR_ADDR, 2); // K-Mode
        self.write8(BT_CONN_STATE_ADDR, 2); // Connected
    }

    /// Simulate real YC3121-L cold boot where NOLOAD .bss (0x00023800..0x00025800)
    /// contains uninitialized non-zero SRAM garbage.
    fn poison_bss(&mut self) {
        let start = (0x0002_3800 - SRAM_BASE) as usize;
        let end = (0x0002_5800 - SRAM_BASE) as usize;
        for b in &mut self.sram[start..end] {
            *b = 0xA5;
        }
    }

    fn read8(&self, addr: u32) -> u8 {
        if (SRAM_BASE..SRAM_BASE + SRAM_SIZE as u32).contains(&addr) {
            self.sram[(addr - SRAM_BASE) as usize]
        } else if (FLASH_BASE..FLASH_BASE + FLASH_SIZE as u32).contains(&addr) {
            self.flash[(addr - FLASH_BASE) as usize]
        } else {
            panic!("ARM bus read8 out of bounds: 0x{:08X}", addr);
        }
    }

    fn write8(&mut self, addr: u32, val: u8) {
        if (SRAM_BASE..SRAM_BASE + SRAM_SIZE as u32).contains(&addr) {
            self.sram[(addr - SRAM_BASE) as usize] = val;
        } else {
            panic!("ARM bus write8 to non-SRAM address: 0x{:08X}", addr);
        }
    }

    fn read16(&self, addr: u32) -> u16 {
        assert_eq!(addr & 1, 0, "unaligned read16 at 0x{:08X}", addr);
        u16::from_le_bytes([self.read8(addr), self.read8(addr + 1)])
    }

    fn write16(&mut self, addr: u32, val: u16) {
        assert_eq!(addr & 1, 0, "unaligned write16 at 0x{:08X}", addr);
        let b = val.to_le_bytes();
        self.write8(addr, b[0]);
        self.write8(addr + 1, b[1]);
    }

    fn read32(&self, addr: u32) -> u32 {
        assert_eq!(addr & 3, 0, "unaligned read32 at 0x{:08X}", addr);
        u32::from_le_bytes([
            self.read8(addr),
            self.read8(addr + 1),
            self.read8(addr + 2),
            self.read8(addr + 3),
        ])
    }

    fn write32(&mut self, addr: u32, val: u32) {
        assert_eq!(addr & 3, 0, "unaligned write32 at 0x{:08X}", addr);
        let b = val.to_le_bytes();
        for (i, &byte) in b.iter().enumerate() {
            self.write8(addr + i as u32, byte);
        }
    }
}

struct ArmV6mCpu {
    r: [u32; 16],
    n: bool,
    z: bool,
    c: bool,
    v: bool,
    bus: Yc3121Bus,
}

impl ArmV6mCpu {
    fn new(elf_bytes: &[u8]) -> Self {
        let mut cpu = Self {
            r: [0; 16],
            n: false,
            z: false,
            c: false,
            v: false,
            bus: Yc3121Bus::new(elf_bytes),
        };
        cpu.r[13] = SRAM_BASE + SRAM_SIZE as u32 - 0x100; // SP = 0x0002FF00
        cpu
    }

    fn set_nz(&mut self, val: u32) {
        self.n = (val & 0x8000_0000) != 0;
        self.z = val == 0;
    }

    fn add_with_carry(&mut self, a: u32, b: u32, carry_in: bool) -> u32 {
        let c = u64::from(carry_in);
        let unsigned = (a as u64) + (b as u64) + c;
        let signed = (a as i32 as i64) + (b as i32 as i64) + (c as i64);
        let res = unsigned as u32;
        self.set_nz(res);
        self.c = unsigned > 0xFFFF_FFFF;
        self.v = signed < i32::MIN as i64 || signed > i32::MAX as i64;
        res
    }

    fn cond_passed(&self, cond: u16) -> bool {
        match cond {
            0x0 => self.z,
            0x1 => !self.z,
            0x2 => self.c,
            0x3 => !self.c,
            0x4 => self.n,
            0x5 => !self.n,
            0x6 => self.v,
            0x7 => !self.v,
            0x8 => self.c && !self.z,
            0x9 => !self.c || self.z,
            0xA => self.n == self.v,
            0xB => self.n != self.v,
            0xC => !self.z && (self.n == self.v),
            0xD => self.z || (self.n != self.v),
            _ => true,
        }
    }

    fn handle_rom_trap(&mut self, pc: u32) -> bool {
        match pc {
            GET_MILLIS_FN => {
                self.r[0] = self.bus.millis;
            }
            LED_SET_FN => {
                self.bus.led_log.push((self.r[0], self.r[1]));
                self.bus.events.push("led_set");
            }
            SAVE_RECORD_FN => {
                let dst = (0x0107_7000 - FLASH_BASE) as usize;
                for i in 0..180 {
                    self.bus.flash[dst + i] = self.bus.read8(RECORD_MICRO_ADDR + i as u32);
                }
                self.bus.events.push("save_record");
            }
            FLASH_ERASE_FN => {
                let addr = self.r[0];
                let len = self.r[1] as usize;
                let dst = (addr - FLASH_BASE) as usize;
                for b in &mut self.bus.flash[dst..dst + len] {
                    *b = 0xFF;
                }
            }
            FLASH_WRITE_FN => {
                let dst = (self.r[0] - FLASH_BASE) as usize;
                let src = self.r[1];
                let bytes = (self.r[2] as usize) * 4;
                for i in 0..bytes {
                    self.bus.flash[dst + i] = self.bus.read8(src + i as u32);
                }
            }
            FLASH_READ_FN => {
                let src = (self.r[0] - FLASH_BASE) as usize;
                let dst = self.r[1];
                let len = self.r[2] as usize;
                for i in 0..len {
                    let b = self.bus.flash[src + i];
                    self.bus.write8(dst + i as u32, b);
                }
            }
            FLASH_ERASE_SEC_FN => {
                let dst = (self.r[0] - FLASH_BASE) as usize;
                for b in &mut self.bus.flash[dst..dst + 0x1000] {
                    *b = 0xFF;
                }
            }
            FLASH_WRITE_SEC_FN => {
                let dst = (self.r[0] - FLASH_BASE) as usize;
                let src = self.r[1];
                let len = self.r[2] as usize;
                for i in 0..len {
                    self.bus.flash[dst + i] = self.bus.read8(src + i as u32);
                }
            }
            BT_SET_MAC_FN => {
                let ptr = self.r[0];
                for i in 0..6 {
                    self.bus.active_mac[i] = self.bus.read8(ptr + i as u32);
                }
                self.r[0] = 0;
            }
            BT_DISCONNECT_FN => {
                self.bus.events.push("bt_disconnect");
                self.bus.write8(BT_CONN_STATE_ADDR, 0);
            }
            DELAY_TICKS_FN => {
                self.bus.millis = self.bus.millis.wrapping_add(self.r[0].saturating_mul(10));
            }
            READ_BUTTONS_FN => {
                self.r[0] = self.bus.raw_buttons;
            }
            HW_CHIP_RESET_FN => {
                self.bus.events.push("hw_chip_reset");
                self.bus.hard_reset_triggered = true;
                self.r[15] = RET_SENTINEL;
                return true;
            }
            BT_GET_HANDLE_FN => {
                self.r[0] = 0x42;
            }
            BT_SEND_HID_FN => {
                let ptr = self.r[1];
                let len = self.r[2] as usize;
                let mut pkt = Vec::with_capacity(len);
                for i in 0..len {
                    pkt.push(self.bus.read8(ptr + i as u32));
                }
                self.bus.hid_tx_log.push(pkt);
            }
            _ => return false,
        }
        self.r[15] = self.r[14] & !1;
        true
    }

    fn call(&mut self, entry: u32, args: &[u32]) -> u32 {
        self.r[13] = SRAM_BASE + SRAM_SIZE as u32 - 0x100;
        self.r[14] = RET_SENTINEL | 1;
        self.r[15] = entry & !1;
        for (i, &a) in args.iter().enumerate() {
            if i < 4 {
                self.r[i] = a;
            } else {
                // Push 5th+ args on stack per AAPCS
                let sp = self.r[13] - 4 * ((args.len() - 4) as u32);
                self.r[13] = sp;
                for (j, &extra) in args[4..].iter().enumerate() {
                    self.bus.write32(sp + (j as u32) * 4, extra);
                }
                break;
            }
        }
        self.run(200_000);
        self.r[0]
    }

    fn run(&mut self, max_steps: usize) {
        for _ in 0..max_steps {
            let pc = self.r[15];
            if pc == RET_SENTINEL {
                return;
            }
            if self.handle_rom_trap(pc) {
                continue;
            }
            self.step_one(pc);
        }
        panic!(
            "ARM emulator exceeded {} steps at PC=0x{:08X}",
            max_steps, self.r[15]
        );
    }

    fn step_one(&mut self, pc: u32) {
        let hw = self.bus.read16(pc);
        self.r[15] = pc + 2;

        // 32-bit Thumb-2 instructions (only BL / MRS / MSR / DSB / DMB / ISB exist in ARMv6-M)
        if (hw & 0xF800) == 0xF000 {
            let hw2 = self.bus.read16(pc + 2);
            self.r[15] = pc + 4;
            if (hw2 & 0xD000) == 0xD000 {
                // BL imm24
                let s = ((hw >> 10) & 1) as i32;
                let imm10 = (hw & 0x3FF) as i32;
                let j1 = ((hw2 >> 13) & 1) as i32;
                let j2 = ((hw2 >> 11) & 1) as i32;
                let imm11 = (hw2 & 0x7FF) as i32;
                let i1 = (!(j1 ^ s)) & 1;
                let i2 = (!(j2 ^ s)) & 1;
                let mut off = (s << 24) | (i1 << 23) | (i2 << 22) | (imm10 << 12) | (imm11 << 1);
                if s != 0 {
                    off -= 1 << 25;
                }
                self.r[14] = (pc + 4) | 1;
                self.r[15] = (pc + 4).wrapping_add(off as u32);
                return;
            }
            if hw == 0xF3BF {
                return; // DMB/DSB/ISB
            }
            panic!(
                "Unsupported 32-bit Thumb insn at 0x{:08X}: {:04X} {:04X}",
                pc, hw, hw2
            );
        }

        match hw >> 13 {
            // Shift (imm), add, subtract, move, compare
            0b000 => {
                let op = (hw >> 11) & 3;
                let rd = (hw & 7) as usize;
                let rm = ((hw >> 3) & 7) as usize;
                let imm5 = ((hw >> 6) & 0x1F) as u32;
                match op {
                    0 => {
                        let v = self.r[rm];
                        let res = if imm5 == 0 {
                            v
                        } else {
                            self.c = ((v >> (32 - imm5)) & 1) != 0;
                            v << imm5
                        };
                        self.r[rd] = res;
                        self.set_nz(res);
                    }
                    1 => {
                        let v = self.r[rm];
                        let sh = if imm5 == 0 { 32 } else { imm5 };
                        self.c = ((v >> (sh - 1)) & 1) != 0;
                        let res = if sh == 32 { 0 } else { v >> sh };
                        self.r[rd] = res;
                        self.set_nz(res);
                    }
                    2 => {
                        let v = self.r[rm] as i32;
                        let sh = if imm5 == 0 { 32 } else { imm5 };
                        self.c = (((v as u32) >> (sh - 1)) & 1) != 0;
                        let res = if sh == 32 {
                            if v < 0 {
                                !0u32
                            } else {
                                0
                            }
                        } else {
                            (v >> sh) as u32
                        };
                        self.r[rd] = res;
                        self.set_nz(res);
                    }
                    3 => {
                        let sub_op = (hw >> 9) & 3;
                        let rn_imm = ((hw >> 6) & 7) as usize;
                        let a = self.r[rm];
                        let res = match sub_op {
                            0 => self.add_with_carry(a, self.r[rn_imm], false),
                            1 => self.add_with_carry(a, !self.r[rn_imm], true),
                            2 => self.add_with_carry(a, rn_imm as u32, false),
                            _ => self.add_with_carry(a, !(rn_imm as u32), true),
                        };
                        self.r[rd] = res;
                    }
                    _ => unreachable!(),
                }
            }
            0b001 => {
                let op = (hw >> 11) & 3;
                let rdn = ((hw >> 8) & 7) as usize;
                let imm8 = (hw & 0xFF) as u32;
                match op {
                    0 => {
                        self.r[rdn] = imm8;
                        self.set_nz(imm8);
                    }
                    1 => {
                        self.add_with_carry(self.r[rdn], !imm8, true);
                    }
                    2 => {
                        self.r[rdn] = self.add_with_carry(self.r[rdn], imm8, false);
                    }
                    _ => {
                        self.r[rdn] = self.add_with_carry(self.r[rdn], !imm8, true);
                    }
                }
            }
            0b010 => {
                if (hw & 0xFC00) == 0x4000 {
                    // Data-processing (register)
                    let op = (hw >> 6) & 0xF;
                    let rdn = (hw & 7) as usize;
                    let rm = ((hw >> 3) & 7) as usize;
                    let a = self.r[rdn];
                    let b = self.r[rm];
                    match op {
                        0x0 => {
                            let res = a & b;
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0x1 => {
                            let res = a ^ b;
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0x2 => {
                            let sh = b & 0xFF;
                            let res = if sh == 0 {
                                a
                            } else if sh < 32 {
                                self.c = ((a >> (32 - sh)) & 1) != 0;
                                a << sh
                            } else if sh == 32 {
                                self.c = (a & 1) != 0;
                                0
                            } else {
                                self.c = false;
                                0
                            };
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0x3 => {
                            let sh = b & 0xFF;
                            let res = if sh == 0 {
                                a
                            } else if sh < 32 {
                                self.c = ((a >> (sh - 1)) & 1) != 0;
                                a >> sh
                            } else if sh == 32 {
                                self.c = (a >> 31) != 0;
                                0
                            } else {
                                self.c = false;
                                0
                            };
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0x4 => {
                            let sh = b & 0xFF;
                            let sa = a as i32;
                            let res = if sh == 0 {
                                a
                            } else if sh < 32 {
                                self.c = ((a >> (sh - 1)) & 1) != 0;
                                (sa >> sh) as u32
                            } else {
                                self.c = sa < 0;
                                if sa < 0 {
                                    !0u32
                                } else {
                                    0
                                }
                            };
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0x5 => self.r[rdn] = self.add_with_carry(a, b, self.c),
                        0x6 => self.r[rdn] = self.add_with_carry(a, !b, self.c),
                        0x7 => {
                            let sh = b & 0xFF;
                            let res = if sh == 0 {
                                a
                            } else {
                                let r = a.rotate_right(sh & 31);
                                self.c = (r >> 31) != 0;
                                r
                            };
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0x8 => self.set_nz(a & b),
                        0x9 => self.r[rdn] = self.add_with_carry(0, !b, true),
                        0xA => {
                            self.add_with_carry(a, !b, true);
                        }
                        0xB => {
                            self.add_with_carry(a, b, false);
                        }
                        0xC => {
                            let res = a | b;
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0xD => {
                            let res = a.wrapping_mul(b);
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        0xE => {
                            let res = a & !b;
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                        _ => {
                            let res = !b;
                            self.r[rdn] = res;
                            self.set_nz(res);
                        }
                    }
                } else if (hw & 0xFC00) == 0x4400 {
                    // Special data / BX / BLX
                    let op = (hw >> 8) & 3;
                    let rm = ((hw >> 3) & 0xF) as usize;
                    let rdn = (((hw >> 4) & 8) | (hw & 7)) as usize;
                    let rm_val = if rm == 15 { pc + 4 } else { self.r[rm] };
                    match op {
                        0 => {
                            let base = if rdn == 15 { pc + 4 } else { self.r[rdn] };
                            let res = base.wrapping_add(rm_val);
                            self.r[rdn] = if rdn == 15 { res & !1 } else { res };
                        }
                        1 => {
                            self.add_with_carry(self.r[rdn], !rm_val, true);
                        }
                        2 => {
                            self.r[rdn] = if rdn == 15 { rm_val & !1 } else { rm_val };
                        }
                        _ => {
                            if (hw & 0x0080) != 0 {
                                self.r[14] = (pc + 2) | 1;
                            }
                            self.r[15] = rm_val & !1;
                        }
                    }
                } else if (hw & 0xF800) == 0x4800 {
                    // LDR (literal)
                    let rt = ((hw >> 8) & 7) as usize;
                    let imm = ((hw & 0xFF) as u32) * 4;
                    let addr = ((pc + 4) & !3) + imm;
                    self.r[rt] = self.bus.read32(addr);
                } else {
                    // Load/store register offset (0101xx)
                    let op = (hw >> 9) & 7;
                    let rm = ((hw >> 6) & 7) as usize;
                    let rn = ((hw >> 3) & 7) as usize;
                    let rt = (hw & 7) as usize;
                    let addr = self.r[rn].wrapping_add(self.r[rm]);
                    match op {
                        0 => self.bus.write32(addr, self.r[rt]),
                        1 => self.bus.write16(addr, self.r[rt] as u16),
                        2 => self.bus.write8(addr, self.r[rt] as u8),
                        3 => self.r[rt] = (self.bus.read8(addr) as i8) as i32 as u32,
                        4 => self.r[rt] = self.bus.read32(addr),
                        5 => self.r[rt] = self.bus.read16(addr) as u32,
                        6 => self.r[rt] = self.bus.read8(addr) as u32,
                        _ => self.r[rt] = (self.bus.read16(addr) as i16) as i32 as u32,
                    }
                }
            }
            0b011 => {
                // STR/LDR/STRB/LDRB immediate
                let b_flag = (hw & 0x1000) != 0;
                let l_flag = (hw & 0x0800) != 0;
                let imm5 = ((hw >> 6) & 0x1F) as u32;
                let rn = ((hw >> 3) & 7) as usize;
                let rt = (hw & 7) as usize;
                let addr = self.r[rn].wrapping_add(if b_flag { imm5 } else { imm5 * 4 });
                match (b_flag, l_flag) {
                    (false, false) => self.bus.write32(addr, self.r[rt]),
                    (false, true) => self.r[rt] = self.bus.read32(addr),
                    (true, false) => self.bus.write8(addr, self.r[rt] as u8),
                    (true, true) => self.r[rt] = self.bus.read8(addr) as u32,
                }
            }
            0b100 => {
                if (hw & 0x1000) == 0 {
                    // STRH/LDRH immediate
                    let l_flag = (hw & 0x0800) != 0;
                    let imm = (((hw >> 6) & 0x1F) as u32) * 2;
                    let rn = ((hw >> 3) & 7) as usize;
                    let rt = (hw & 7) as usize;
                    let addr = self.r[rn].wrapping_add(imm);
                    if l_flag {
                        self.r[rt] = self.bus.read16(addr) as u32;
                    } else {
                        self.bus.write16(addr, self.r[rt] as u16);
                    }
                } else {
                    // STR/LDR SP-relative
                    let l_flag = (hw & 0x0800) != 0;
                    let rt = ((hw >> 8) & 7) as usize;
                    let addr = self.r[13].wrapping_add(((hw & 0xFF) as u32) * 4);
                    if l_flag {
                        self.r[rt] = self.bus.read32(addr);
                    } else {
                        self.bus.write32(addr, self.r[rt]);
                    }
                }
            }
            0b101 => {
                if (hw & 0x1000) == 0 {
                    // ADR / ADD SP+imm8
                    let rd = ((hw >> 8) & 7) as usize;
                    let imm = ((hw & 0xFF) as u32) * 4;
                    let base = if (hw & 0x0800) != 0 {
                        self.r[13]
                    } else {
                        (pc + 4) & !3
                    };
                    self.r[rd] = base.wrapping_add(imm);
                } else {
                    // Misc 16-bit (ADD/SUB SP, SXTH/UXTB, PUSH/POP, REV, NOP)
                    match (hw >> 8) & 0xF {
                        0x0 => {
                            let imm = ((hw & 0x7F) as u32) * 4;
                            if (hw & 0x80) != 0 {
                                self.r[13] = self.r[13].wrapping_sub(imm);
                            } else {
                                self.r[13] = self.r[13].wrapping_add(imm);
                            }
                        }
                        0x2 => {
                            let rd = (hw & 7) as usize;
                            let rm = ((hw >> 3) & 7) as usize;
                            let v = self.r[rm];
                            self.r[rd] = match (hw >> 6) & 3 {
                                0 => (v as i16) as i32 as u32,
                                1 => (v as i8) as i32 as u32,
                                2 => v & 0xFFFF,
                                _ => v & 0xFF,
                            };
                        }
                        0x4 | 0x5 => {
                            // PUSH
                            let mut list = (hw & 0xFF) as u32;
                            if (hw & 0x100) != 0 {
                                list |= 1 << 14;
                            }
                            let count = list.count_ones();
                            self.r[13] = self.r[13].wrapping_sub(count * 4);
                            let mut addr = self.r[13];
                            for reg in 0..16 {
                                if (list & (1 << reg)) != 0 {
                                    self.bus.write32(addr, self.r[reg]);
                                    addr += 4;
                                }
                            }
                        }
                        0xA => {
                            let rd = (hw & 7) as usize;
                            let rm = ((hw >> 3) & 7) as usize;
                            let v = self.r[rm];
                            self.r[rd] = match (hw >> 6) & 3 {
                                0 => v.swap_bytes(),
                                1 => {
                                    let lo = ((v & 0xFFFF) as u16).swap_bytes() as u32;
                                    let hi = (((v >> 16) & 0xFFFF) as u16).swap_bytes() as u32;
                                    (hi << 16) | lo
                                }
                                _ => ((v as u16).swap_bytes() as i16) as i32 as u32,
                            };
                        }
                        0xC | 0xD => {
                            // POP
                            let mut list = (hw & 0xFF) as u32;
                            let pop_pc = (hw & 0x100) != 0;
                            let mut addr = self.r[13];
                            for reg in 0..8 {
                                if (list & (1 << reg)) != 0 {
                                    self.r[reg] = self.bus.read32(addr);
                                    addr += 4;
                                }
                            }
                            if pop_pc {
                                let target = self.bus.read32(addr);
                                addr += 4;
                                self.r[15] = target & !1;
                            }
                            self.r[13] = addr;
                            let _ = &mut list;
                        }
                        0xF => {} // NOP / hints
                        _ => panic!("Unsupported misc Thumb insn at 0x{:08X}: {:04X}", pc, hw),
                    }
                }
            }
            0b110 => {
                if (hw & 0x1000) == 0 {
                    // STMIA / LDMIA
                    let l_flag = (hw & 0x0800) != 0;
                    let rn = ((hw >> 8) & 7) as usize;
                    let list = (hw & 0xFF) as u32;
                    let mut addr = self.r[rn];
                    for reg in 0..8 {
                        if (list & (1 << reg)) != 0 {
                            if l_flag {
                                self.r[reg] = self.bus.read32(addr);
                            } else {
                                self.bus.write32(addr, self.r[reg]);
                            }
                            addr += 4;
                        }
                    }
                    if !l_flag || (list & (1 << rn)) == 0 {
                        self.r[rn] = addr;
                    }
                } else {
                    // B<cond>
                    let cond = (hw >> 8) & 0xF;
                    let imm8 = (hw & 0xFF) as i8 as i32;
                    if self.cond_passed(cond) {
                        self.r[15] = (pc + 4).wrapping_add((imm8 * 2) as u32);
                    }
                }
            }
            0b111 => {
                // Unconditional B imm11
                let mut imm11 = (hw & 0x7FF) as i32;
                if (imm11 & 0x400) != 0 {
                    imm11 -= 0x800;
                }
                self.r[15] = (pc + 4).wrapping_add((imm11 * 2) as u32);
            }
            _ => unreachable!(),
        }
    }
}

fn load_compiled_firmware_elf() -> Option<Vec<u8>> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let elf_path = manifest_dir
        .join("..")
        .join("firmware")
        .join("target")
        .join("thumbv6m-none-eabi")
        .join("release")
        .join("micromod-fw");
    std::fs::read(elf_path).ok()
}

fn send_via_packet(cpu: &mut ArmV6mCpu, payload: &[u8]) -> Vec<u8> {
    let rx_buf = 0x0002_6000u32;
    cpu.bus.write8(rx_buf, 0xA2);
    cpu.bus.write8(rx_buf + 1, 0x05);
    for i in 0..32 {
        cpu.bus
            .write8(rx_buf + 2 + i as u32, *payload.get(i).unwrap_or(&0));
    }
    let before = cpu.bus.hid_tx_log.len();
    // ENTRY_VIA_RX_ASM expects r4 = buf, r5 = len
    cpu.r[4] = rx_buf;
    cpu.r[5] = 34;
    let mode = cpu.call(ENTRY_VIA_RX_ASM, &[]);
    assert_eq!(mode, 2, "VIA ASM wrapper must return K-Mode (2) in r0");
    assert_eq!(
        cpu.bus.hid_tx_log.len(),
        before + 1,
        "VIA must emit 1 HID reply"
    );
    cpu.bus.hid_tx_log.last().unwrap().clone()
}

#[test]
fn emu_real_arm_cold_boot_poisoned_bss_and_live_via_telemetry() {
    let Some(elf) = load_compiled_firmware_elf() else {
        return;
    };
    let mut cpu = ArmV6mCpu::new(&elf);

    // Put base MAC in SRAM and call real ARM micromod_mac_hook @ 0x0102B00C
    let mac_ptr = 0x0002_6100u32;
    let base_mac = [0x3Eu8, 0x1E, 0x02, 0xD8, 0x17, 0xE4];
    for (i, &b) in base_mac.iter().enumerate() {
        cpu.bus.write8(mac_ptr + i as u32, b);
    }
    cpu.call(ENTRY_MAC_HOOK, &[mac_ptr]);
    assert_eq!(cpu.bus.active_mac, base_mac);

    // Populate real stock battery & charging RAM variables
    cpu.bus.write8(BATTERY_PERCENT_ADDR, 67);
    cpu.bus.write8(USB_CHARGING_ADDR, 1);

    // Query Live VIA CMD_INFO (0x01) on REAL ARM code!
    let rep = send_via_packet(&mut cpu, &[0x01]);
    assert_eq!(rep.len(), 34);
    assert_eq!(rep[0], 0xA1);
    assert_eq!(rep[1], 0x05);
    assert_eq!(rep[2], 0x01);
    assert_eq!(&rep[3..5], b"MM");
    assert_eq!(rep[2 + 8], 1, "BT slot must be 1-based (BT 1)");
    assert_eq!(rep[2 + 9], 67, "Battery % must read real 0x00020300");
    assert_eq!(
        rep[2 + 10],
        0x0F,
        "All telemetry flags (batt|chg|slot|4layers) must be set"
    );
}

#[test]
fn emu_real_arm_4_editable_layers_flash_persistence_and_led_stealth() {
    let Some(elf) = load_compiled_firmware_elf() else {
        return;
    };
    let mut cpu = ArmV6mCpu::new(&elf);
    let mac_ptr = 0x0002_6100u32;
    cpu.call(ENTRY_MAC_HOOK, &[mac_ptr]);

    // Configure via real ARM Live VIA:
    // L0: L2 (slot 6) = MO(2) (0xF4), R2 (slot 7) = MO(3) (0xEE), A (slot 0) = 'A' (0x04)
    // L2: A (slot 0) = Mouse Left Click (0xD5)
    // L3: B (slot 1) = 'Z' (0x1D)
    send_via_packet(&mut cpu, &[0x05, 0, 6, 0, 0xF4, 0, 0, 0]);
    send_via_packet(&mut cpu, &[0x05, 0, 7, 0, 0xEE, 0, 0, 0]);
    send_via_packet(&mut cpu, &[0x05, 0, 0, 0, 0x04, 0, 0, 0]);
    send_via_packet(&mut cpu, &[0x05, 2, 0, 0, 0xD5, 0, 0, 0]);
    send_via_packet(&mut cpu, &[0x05, 3, 1, 0, 0x1D, 0, 0, 0]);
    // Enable Stealth LED (offset 0x58 = 1)
    send_via_packet(&mut cpu, &[0x03, 0x58, 1, 0, 1]);
    // Commit both record_micro and ExtraLayersStore to virtual Flash
    send_via_packet(&mut cpu, &[0x04]);
    send_via_packet(&mut cpu, &[0x0B]);

    // Simulate FULL POWER CYCLE: poison all NOLOAD .bss with 0xA5, reload record_micro from Flash!
    cpu.bus.poison_bss();
    let rec_flash = (0x0107_7000 - FLASH_BASE) as usize;
    for i in 0..180 {
        let b = cpu.bus.flash[rec_flash + i];
        cpu.bus.write8(RECORD_MICRO_ADDR + i as u32, b);
    }
    cpu.call(ENTRY_MAC_HOOK, &[mac_ptr]);

    // Test real ARM LED Stealth ASM wrapper @ 0x0102B000: r0=mask(7), r1=val(4) -> r4 must be 0!
    cpu.call(ENTRY_LED_FILTER, &[7, 4]);
    assert_eq!(cpu.r[5], 7);
    assert_eq!(cpu.r[4], 0, "Stealth LED must suppress LED val in r4");

    // Test real ARM QMK report builder @ 0x0102B004:
    // L2 (bit 10) + A (bit 4) -> Mouse Left Click over Report ID 0x02!
    let out_buf = 0x0002_6200u32;
    let len = cpu.call(ENTRY_QMK_REPORT, &[(1 << 10) | (1 << 4), 0, 0, out_buf, 2]);
    assert_eq!(len, 7);
    assert_eq!(cpu.bus.read8(out_buf), 0xA1);
    assert_eq!(cpu.bus.read8(out_buf + 1), 0x02);
    assert_eq!(
        cpu.bus.read8(out_buf + 2),
        0x01,
        "Layer 2 A must emit Mouse Left Click"
    );

    // Release, then R2 (bit 11) + B (bit 5) -> Layer 3 'Z' (0x1D)!
    cpu.bus.millis += 30;
    cpu.call(ENTRY_QMK_REPORT, &[0, 0, 0, out_buf, 2]);
    cpu.bus.millis += 30;
    let len3 = cpu.call(ENTRY_QMK_REPORT, &[(1 << 11) | (1 << 5), 0, 0, out_buf, 2]);
    assert_eq!(len3, 10);
    assert_eq!(cpu.bus.read8(out_buf + 1), 0x01);
    assert_eq!(
        cpu.bus.read8(out_buf + 4),
        0x1D,
        "Layer 3 B must emit 'Z' after cold reboot"
    );
}

#[test]
fn emu_real_arm_multihost_bt_switch_disconnect_blink_reset_and_new_mac() {
    let Some(elf) = load_compiled_firmware_elf() else {
        return;
    };
    let mut cpu = ArmV6mCpu::new(&elf);
    let mac_ptr = 0x0002_6100u32;
    let base_mac = [0x3Eu8, 0x1E, 0x02, 0xD8, 0x17, 0xE4];
    for (i, &b) in base_mac.iter().enumerate() {
        cpu.bus.write8(mac_ptr + i as u32, b);
    }
    cpu.call(ENTRY_MAC_HOOK, &[mac_ptr]);

    // Bind A (slot 0) = BT 2 (0xCD) via real ARM Live VIA
    send_via_packet(&mut cpu, &[0x05, 0, 0, 0, 0xCD, 0, 0, 0]);
    send_via_packet(&mut cpu, &[0x04]);

    // Press A (bit 4) on REAL ARM micromod_qmk_report -> triggers switch_bt_host(1)!
    let out_buf = 0x0002_6200u32;
    cpu.call(ENTRY_QMK_REPORT, &[1 << 4, 0, 0, out_buf, 2]);
    assert!(
        cpu.bus.hard_reset_triggered,
        "BT 2 switch must trigger HW_CHIP_RESET (0x010263A8)"
    );

    // Verify exact hardware ordering: bt_disconnect BEFORE 2 blue LED blinks BEFORE hw_chip_reset!
    let disc_idx = cpu
        .bus
        .events
        .iter()
        .position(|&e| e == "bt_disconnect")
        .unwrap();
    let first_led_idx = cpu.bus.events.iter().position(|&e| e == "led_set").unwrap();
    let reset_idx = cpu
        .bus
        .events
        .iter()
        .position(|&e| e == "hw_chip_reset")
        .unwrap();
    assert!(disc_idx < first_led_idx && first_led_idx < reset_idx);
    let blue_blinks = cpu
        .bus
        .led_log
        .iter()
        .filter(|&&(m, v)| m == 7 && v == 4)
        .count();
    assert_eq!(
        blue_blinks, 2,
        "BT 2 must blink BLUE LED (val=4) exactly twice"
    );

    // Simulate cold reboot into BT 2: re-poison .bss and call micromod_mac_hook with base MAC
    cpu.bus.hard_reset_triggered = false;
    cpu.bus.poison_bss();
    for (i, &b) in base_mac.iter().enumerate() {
        cpu.bus.write8(mac_ptr + i as u32, b);
    }
    cpu.call(ENTRY_MAC_HOOK, &[mac_ptr]);
    assert_eq!(
        cpu.bus.active_mac,
        [0x3F, 0x1E, 0x02, 0xD8, 0x17, 0xE4],
        "After rebooting into BT 2, MAC[0] must be offset by +1 (3E -> 3F)"
    );

    // Live VIA CMD_INFO on rebooted BT 2 must now report slot = 2!
    let rep = send_via_packet(&mut cpu, &[0x01]);
    assert_eq!(
        rep[2 + 8],
        2,
        "Live VIA must report active slot BT 2 after reboot"
    );
}
