#![no_std]
#![no_main]

mod engine;

use core::arch::global_asm;
use core::panic::PanicInfo;
use core::ptr::{read_volatile, write_volatile};
use engine::{MacroStore, QmkState, MACRO_FLASH_MAGIC, MACRO_SLOT_SIZE, NUM_MACROS};

#[panic_handler]
fn panic(_info: &PanicInfo) -> ! {
    loop {}
}

// ============================================================================
// Stock 8BitDo Micro v1.05 RAM / ROM Addresses (verified on live YC3121-L)
// ============================================================================
const RECORD_MICRO_ADDR: usize = 0x0002_206C; // 180-byte K-mode config in RAM
const BUTTON_TABLE_ADDR: usize = 0x0002_01F4; // 16 x 12-byte hardware button table
const SEND_COUNTDOWN_ADDR: usize = 0x0002_033E; // u16 BT HID report repeat countdown
const MODE_VAR_ADDR: usize = 0x0002_01AC; // u8 active controller mode (2 = K-Mode)
const DIRTY_FLASH_ADDR: usize = 0x0002_06E0; // u8 dirty flag checked by save_record_micro()
const DEFAULT_KEYS_ADDR: usize = 0x0102_95F3; // 16-byte factory default K-mode keys
const MACRO_FLASH_ADDR: usize = 0x0107_6000; // Unused 4KB flash sector for M0..M7 macros

const GET_MILLIS_FN: usize = 0x0102_48F4 | 1; // Thumb fn() -> u32 (ms = ticks * period)
const LED_SET_FN: usize = 0x0102_3C94 | 1; // Thumb fn(mask: u32, val: u32)
const SAVE_RECORD_FN: usize = 0x0102_0988 | 1; // Thumb fn() -> saves record_micro to 0x01077000
const FLASH_ERASE_FN: usize = 0x0101_B9D4 | 1; // Thumb fn(addr: u32, len: u32)
const FLASH_WRITE_FN: usize = 0x0101_BA54 | 1; // Thumb fn(dst: u32, src: *const u32, words: u32)
const FLASH_READ_FN: usize = 0x0102_6284 | 1; // Thumb fn(src: u32, dst: *mut u8, len_bytes: u32)
const BT_GET_HANDLE_FN: usize = 0x0102_5B90 | 1; // Thumb fn(u32) -> u32
const BT_SEND_HID_FN: usize = 0x0102_60F4 | 1; // Thumb fn(handle: u32, buf: *const u8, len: u32)

// ============================================================================
// Fixed Entry Jump Table @ 0x0102B000 (.entry section)
//   +0x00: micromod_led_filter_asm (r0=mask, r1=val) -> r4=filtered val, r5=mask
//   +0x04: micromod_qmk_report(raw_buttons, r1, r2, out_buf, transport) -> len
//   +0x08: micromod_bt_out_hook_asm (r4=buf, r5=len) -> returns r0 = current_mode
// ============================================================================
global_asm!(
    r#"
    .section .entry, "ax"
    .thumb
    .align 2
    .global _entry_table
    _entry_table:
        b micromod_led_filter_asm   @ 0x0102B000
        nop
        b micromod_qmk_report       @ 0x0102B004
        nop
        b micromod_bt_out_hook_asm  @ 0x0102B008
        nop
    "#
);

// Thin ASM wrapper for BT_HID_DataOut hook @ 0x0101B590 (replaces `ldr r0, =0x201AC; ldrb r0, [r0]`)
global_asm!(
    r#"
    .section .text.micromod_bt_out_hook_asm, "ax"
    .thumb
    .thumb_func
    .global micromod_bt_out_hook_asm
    micromod_bt_out_hook_asm:
        push {{r1, r2, r3, lr}}
        mov  r0, r4
        mov  r1, r5
        bl   micromod_via_rx
        pop  {{r1, r2, r3, pc}}
    "#
);

// Thin ASM wrapper for LED_Set hook @ 0x01023C96 (replaces `mov r5, r0; mov r4, r1`)
global_asm!(
    r#"
    .section .text.micromod_led_filter_asm, "ax"
    .thumb
    .thumb_func
    .global micromod_led_filter_asm
    micromod_led_filter_asm:
        mov  r5, r0
        mov  r4, r1
        push {{r0, r1, r2, r3, lr}}
        bl   micromod_is_stealth_led
        cmp  r0, #0
        beq  1f
        movs r4, #0
    1:
        pop  {{r0, r1, r2, r3, pc}}
    "#
);

static mut STATE: QmkState = QmkState::new();
static mut MACROS: MacroStore = MacroStore::new();
static mut MACROS_INIT_MAGIC: u32 = 0;
static mut VIA_TX_BUF: [u8; 34] = [0u8; 34];

fn ensure_macros_loaded() -> &'static mut MacroStore {
    unsafe {
        let m = &mut *(&raw mut MACROS);
        if MACROS_INIT_MAGIC != 0x4D41_4332 {
            MACROS_INIT_MAGIC = 0x4D41_4332;
            let flash_read: extern "C" fn(u32, *mut u8, u32) = core::mem::transmute(FLASH_READ_FN);
            flash_read(
                MACRO_FLASH_ADDR as u32,
                (m as *mut MacroStore) as *mut u8,
                core::mem::size_of::<MacroStore>() as u32,
            );
            if m.magic != MACRO_FLASH_MAGIC {
                m.magic = MACRO_FLASH_MAGIC;
                let mut id = 0;
                while id < NUM_MACROS {
                    let mut j = 0;
                    while j < MACRO_SLOT_SIZE {
                        m.slots[id][j] = 0;
                        j += 1;
                    }
                    id += 1;
                }
            }
        }
        m
    }
}

fn save_macros_to_flash(m: &MacroStore) {
    unsafe {
        let erase: extern "C" fn(u32, u32) = core::mem::transmute(FLASH_ERASE_FN);
        let write: extern "C" fn(u32, *const u32, u32) = core::mem::transmute(FLASH_WRITE_FN);
        erase(MACRO_FLASH_ADDR as u32, 0x1000);
        let words = (core::mem::size_of::<MacroStore>() / 4) as u32;
        write(
            MACRO_FLASH_ADDR as u32,
            (m as *const MacroStore) as *const u32,
            words,
        );
    }
}

#[inline(always)]
fn get_millis() -> u32 {
    unsafe {
        let f: extern "C" fn() -> u32 = core::mem::transmute(GET_MILLIS_FN);
        f()
    }
}

#[inline(always)]
fn read_u8(addr: usize) -> u8 {
    unsafe { read_volatile(addr as *const u8) }
}

#[inline(always)]
fn read_u32(addr: usize) -> u32 {
    unsafe { read_volatile(addr as *const u32) }
}

#[no_mangle]
pub extern "C" fn micromod_is_stealth_led() -> u32 {
    let cfg_stealth = read_u8(RECORD_MICRO_ADDR + 0x58);
    let st = unsafe { &*(&raw const STATE) };
    if st.is_stealth_led(cfg_stealth) {
        1
    } else {
        0
    }
}

/// Live VIA Raw HID receiver hooked into BT_HID_DataOut @ 0x0101B590.
/// Returns `*(u8*)MODE_VAR_ADDR` in r0 so the caller continues cleanly.
#[no_mangle]
pub extern "C" fn micromod_via_rx(buf: *const u8, len: u32) -> u32 {
    let mode = read_u8(MODE_VAR_ADDR) as u32;
    if !buf.is_null() && len >= 3 {
        let b0 = unsafe { read_volatile(buf) };
        let b1 = unsafe { read_volatile(buf.add(1)) };
        // Accept both BT HID DATA_OUT (0xA2, macOS/Linux) and SET_REPORT (0x52, Windows) + Report ID 0x05
        if (b0 == 0xA2 || b0 == 0x52) && b1 == 0x05 {
            let mut req = [0u8; 32];
            let avail = ((len - 2) as usize).min(32);
            let mut i = 0;
            while i < avail {
                req[i] = unsafe { read_volatile(buf.add(2 + i)) };
                i += 1;
            }
            let mut record = [0u8; 180];
            i = 0;
            while i < 180 {
                record[i] = read_u8(RECORD_MICRO_ADDR + i);
                i += 1;
            }
            let macros = ensure_macros_loaded();
            let (reply_opt, should_save_rec, should_save_macros) =
                engine::via_handle_packet_full(&req, &mut record, macros);
            // Copy updated record_micro back into RAM immediately (live in < 1ms!)
            i = 0;
            while i < 180 {
                unsafe { write_volatile((RECORD_MICRO_ADDR + i) as *mut u8, record[i]) };
                i += 1;
            }
            if should_save_rec {
                unsafe {
                    write_volatile(DIRTY_FLASH_ADDR as *mut u8, 1);
                    let save_fn: extern "C" fn() = core::mem::transmute(SAVE_RECORD_FN);
                    save_fn();
                }
            }
            if should_save_macros {
                save_macros_to_flash(macros);
            }
            if let Some(rep) = reply_opt {
                // MUST live in static SRAM (NOT stack!) because BT_SendHidInterruptData (0x01019E52)
                // passes the buffer pointer asynchronously to the radio core IPC queue.
                unsafe {
                    let tx = &mut *(&raw mut VIA_TX_BUF);
                    tx[0] = 0xA1;
                    tx[1] = 0x05;
                    i = 0;
                    while i < 32 {
                        tx[2 + i] = rep[i];
                        i += 1;
                    }
                    let get_h: extern "C" fn(u32) -> u32 = core::mem::transmute(BT_GET_HANDLE_FN);
                    let send_h: extern "C" fn(u32, *const u8, u32) =
                        core::mem::transmute(BT_SEND_HID_FN);
                    let handle = get_h(2);
                    send_h(handle, tx.as_ptr(), 34);
                }
            }
        }
    }
    mode
}

/// Complete K-Mode HID Report Builder (replaces stock 0x0101E89C).
#[no_mangle]
pub extern "C" fn micromod_qmk_report(
    raw_buttons: u32,
    _r1: u32,
    _r2: u32,
    out_buf: *mut u8,
    transport: u32,
) -> u32 {
    let now = get_millis();
    let st = unsafe { &mut *(&raw mut STATE) };

    let mut record = [0u8; 180];
    let mut i = 0;
    while i < 180 {
        record[i] = read_u8(RECORD_MICRO_ADDR + i);
        i += 1;
    }

    let mut masks = [0u32; 16];
    let mut slots = [0u8; 16];
    let mut defaults = [0u8; 16];
    i = 0;
    while i < 16 {
        let entry = BUTTON_TABLE_ADDR + i * 12;
        masks[i] = read_u32(entry);
        slots[i] = read_u8(entry + 4);
        defaults[i] = read_u8(DEFAULT_KEYS_ADDR + i);
        i += 1;
    }

    let macros = ensure_macros_loaded();
    let out = engine::step_with_macros(
        st,
        now,
        raw_buttons,
        transport,
        &record,
        &masks,
        &slots,
        &defaults,
        macros,
    );

    if let Some(led_val) = out.led_refresh {
        unsafe {
            let led_fn: extern "C" fn(u32, u32) = core::mem::transmute(LED_SET_FN);
            led_fn(7, led_val);
        }
    }

    if out.need_tick {
        unsafe {
            write_volatile(SEND_COUNTDOWN_ADDR as *mut u16, 2);
        }
    }

    unsafe {
        let mut z = 0;
        while z < 10 {
            write_volatile(out_buf.add(z), out.report[z]);
            z += 1;
        }
    }

    out.report_len
}
