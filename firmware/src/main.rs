#![no_std]
#![no_main]

mod engine;

use core::arch::global_asm;
use core::panic::PanicInfo;
use core::ptr::{read_volatile, write_volatile};
use engine::{
    BtHostStore, ExtraLayersStore, MacroStore, QmkState, BT_HOST_MAGIC, BT_KREC_SIZE,
    BT_NVRAM_SIZE, EXTRA_LAYERS_FLASH_MAGIC, EXTRA_LAYER_COUNT, EXTRA_LAYER_SIZE,
    MACRO_FLASH_MAGIC, MACRO_SLOT_SIZE, NUM_BT_HOSTS, NUM_MACROS,
};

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
const BT_HOST_FLASH_ADDR: usize = 0x0107_8000; // Unused 4KB flash sector for 4-host BT vault
const EXTRA_LAYERS_FLASH_ADDR: usize = 0x0107_9000; // Unused 4KB flash sector for editable Layer 2 & 3
const BT_PAIR_FLASH_ADDR: usize = 0x0107_E000; // Stock 3 x 28-byte mode pairing records (K @ +56)
const BT_NVRAM_FLASH_ADDR: usize = 0x0107_F000; // Stock 170-byte (0xAA) BTstack link-key NVRAM
const BT_CONN_STATE_ADDR: usize = 0x0002_0682; // u8 BT connection state (2 = connected)
const BATTERY_PERCENT_ADDR: usize = 0x0002_0300; // u8 battery percent (1..=100) updated by 0x01025BC0
const USB_CHARGING_ADDR: usize = 0x0002_06B2; // u8 non-zero when USB power / charging is active

const GET_MILLIS_FN: usize = 0x0102_48F4 | 1; // Thumb fn() -> u32 (ms = ticks * period)
const LED_SET_FN: usize = 0x0102_3C94 | 1; // Thumb fn(mask: u32, val: u32) (bit0=R, bit1=G, bit2=B)
const SAVE_RECORD_FN: usize = 0x0102_0988 | 1; // Thumb fn() -> saves record_micro to 0x01077000
const FLASH_ERASE_FN: usize = 0x0101_B9D4 | 1; // Thumb fn(addr: u32, len: u32)
const FLASH_WRITE_FN: usize = 0x0101_BA54 | 1; // Thumb fn(dst: u32, src: *const u32, words: u32)
const FLASH_READ_FN: usize = 0x0102_6284 | 1; // Thumb fn(src: u32, dst: *mut u8, len_bytes: u32)
const FLASH_ERASE_SEC_FN: usize = 0x0102_62C0 | 1; // Thumb fn(addr: u32) -> erases 4KB flash sector
const FLASH_WRITE_SEC_FN: usize = 0x0102_62E8 | 1; // Thumb fn(dst: u32, src: *const u8, len: u32)
const BT_SET_MAC_FN: usize = 0x0101_9FC8 | 1; // Thumb fn(mac6: *mut u8) -> u32
const BT_DISCONNECT_FN: usize = 0x0101_8AC8 | 1; // Thumb fn() -> drops active BT link cleanly
const DELAY_TICKS_FN: usize = 0x0101_B3C2 | 1; // Thumb fn(ticks: u32)
const READ_BUTTONS_FN: usize = 0x0102_00C4 | 1; // Thumb fn() -> u32 raw GPIO button bitmask
const HW_CHIP_RESET_FN: usize = 0x0102_63A8 | 1; // Thumb fn() -> ! (YC3121-L full silicon reset: 0x000F8574|=1, 0x000F857C=0x55)
const BT_GET_HANDLE_FN: usize = 0x0102_5B90 | 1; // Thumb fn(u32) -> u32
const BT_SEND_HID_FN: usize = 0x0102_60F4 | 1; // Thumb fn(handle: u32, buf: *const u8, len: u32)

// ============================================================================
// Fixed Entry Jump Table @ 0x0102B000 (.entry section)
//   +0x00: micromod_led_filter_asm (r0=mask, r1=val) -> r4=filtered val, r5=mask
//   +0x04: micromod_qmk_report(raw_buttons, r1, r2, out_buf, transport) -> len
//   +0x08: micromod_bt_out_hook_asm (r4=buf, r5=len) -> returns r0 = current_mode
//   +0x0C: micromod_mac_hook (r0=mac6) -> offsets K-Mode MAC by active BT slot (0..3)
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
        b micromod_mac_hook         @ 0x0102B00C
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
static mut EXTRA_LAYERS: ExtraLayersStore = ExtraLayersStore::new();
static mut EXTRA_LAYERS_INIT_MAGIC: u32 = 0;
static mut VIA_TX_BUF: [u8; 34] = [0u8; 34];
static mut BT_HOSTS: BtHostStore = BtHostStore::new();
static mut ACTIVE_BT_SLOT: u8 = 0;
// NOTE: .bss @ 0x00023800 is NOLOAD and NOT zeroed by stock startup!
// NEVER use bare `bool` statics — always use a 32-bit magic sentinel + boot init.
const MAGIC_FORCE_LED: u32 = 0x4C45_4431; // "LED1"
const MAGIC_BT_SWITCH: u32 = 0x4254_5357; // "BTSW"
static mut FORCE_LED_MAGIC: u32 = 0;
static mut BT_SWITCH_MAGIC: u32 = 0;

/// Blink the BLUE front LED (bit 2 = 0x04) `count` times (1..4) so the user always
/// sees which BT host is active (even if Stealth LED is enabled).
fn blink_bt_slot(count: u8) {
    unsafe {
        FORCE_LED_MAGIC = MAGIC_FORCE_LED;
        let led_fn: extern "C" fn(u32, u32) = core::mem::transmute(LED_SET_FN);
        let delay: extern "C" fn(u32) = core::mem::transmute(DELAY_TICKS_FN);
        led_fn(7, 0);
        delay(12);
        let mut k = 0;
        while k < count {
            led_fn(7, 4); // Bit 2 = Blue LED only (R=1, G=2, B=4)
            delay(15);
            led_fn(7, 0);
            delay(15);
            k += 1;
        }
        FORCE_LED_MAGIC = 0;
    }
}

/// Boot MAC hook @ 0x0101A790 (replaces `bl 0x01019FC8`).
/// Offsets K-Mode's local BD_ADDR[0] by active BT host slot (0..3) so each host
/// sees a distinct Bluetooth address and link keys never collide.
#[no_mangle]
pub extern "C" fn micromod_mac_hook(mac6: *mut u8) -> u32 {
    unsafe {
        ACTIVE_BT_SLOT = 0;
        FORCE_LED_MAGIC = 0;
        BT_SWITCH_MAGIC = 0;
        EXTRA_LAYERS_INIT_MAGIC = 0;
        if !mac6.is_null() && read_u8(MODE_VAR_ADDR) == 2 {
            let mut hdr = [0u8; 8];
            let read_fn: extern "C" fn(u32, *mut u8, u32) = core::mem::transmute(FLASH_READ_FN);
            read_fn(BT_HOST_FLASH_ADDR as u32, hdr.as_mut_ptr(), 8);
            let magic = u32::from_le_bytes([hdr[0], hdr[1], hdr[2], hdr[3]]);
            let slot = hdr[4];
            if magic == BT_HOST_MAGIC && (slot as usize) < NUM_BT_HOSTS {
                ACTIVE_BT_SLOT = slot;
                if slot != 0 {
                    let b0 = read_volatile(mac6);
                    write_volatile(mac6, b0.wrapping_add(slot));
                }
            }
        }
        let set_mac: extern "C" fn(*mut u8) -> u32 = core::mem::transmute(BT_SET_MAC_FN);
        set_mac(mac6)
    }
}

/// Atomically save the current host's K-Mode pairing + BTstack NVRAM into
/// `0x01078000`, swap in `target` (0..3), and soft-reset the YC3121-L so the
/// radio boots straight into the selected Bluetooth host in ~300 ms.
fn switch_bt_host(target: u8) {
    if (target as usize) >= NUM_BT_HOSTS {
        return;
    }
    unsafe {
        if BT_SWITCH_MAGIC == MAGIC_BT_SWITCH {
            return;
        }
        BT_SWITCH_MAGIC = MAGIC_BT_SWITCH;
        let read_fn: extern "C" fn(u32, *mut u8, u32) = core::mem::transmute(FLASH_READ_FN);
        let erase_sec: extern "C" fn(u32) = core::mem::transmute(FLASH_ERASE_SEC_FN);
        let write_sec: extern "C" fn(u32, *const u8, u32) =
            core::mem::transmute(FLASH_WRITE_SEC_FN);

        let vault = &mut *(&raw mut BT_HOSTS);
        let vault_len = core::mem::size_of::<BtHostStore>() as u32;
        read_fn(
            BT_HOST_FLASH_ADDR as u32,
            vault as *mut BtHostStore as *mut u8,
            vault_len,
        );

        let mut pair_all = [0u8; 84]; // 3 modes (S, D, K) x 28 bytes
        read_fn(BT_PAIR_FLASH_ADDR as u32, pair_all.as_mut_ptr(), 84);

        let mut nvram = [0u8; BT_NVRAM_SIZE];
        read_fn(
            BT_NVRAM_FLASH_ADDR as u32,
            nvram.as_mut_ptr(),
            BT_NVRAM_SIZE as u32,
        );

        let mut k_rec = [0u8; BT_KREC_SIZE];
        let mut i = 0;
        while i < BT_KREC_SIZE {
            k_rec[i] = pair_all[56 + i];
            i += 1;
        }

        if !vault.switch_slot(target, &mut k_rec, &mut nvram) {
            // Already on this slot: still blink BLUE (target + 1) times to confirm!
            blink_bt_slot(target + 1);
            BT_SWITCH_MAGIC = 0;
            return;
        }

        i = 0;
        while i < BT_KREC_SIZE {
            pair_all[56 + i] = k_rec[i];
            i += 1;
        }

        // Persist updated vault (0x01078000), K-mode record (0x0107E000), and NVRAM (0x0107F000)
        erase_sec(BT_HOST_FLASH_ADDR as u32);
        write_sec(
            BT_HOST_FLASH_ADDR as u32,
            vault as *const BtHostStore as *const u8,
            vault_len,
        );

        erase_sec(BT_PAIR_FLASH_ADDR as u32);
        write_sec(BT_PAIR_FLASH_ADDR as u32, pair_all.as_ptr(), 84);

        erase_sec(BT_NVRAM_FLASH_ADDR as u32);
        write_sec(
            BT_NVRAM_FLASH_ADDR as u32,
            nvram.as_ptr(),
            BT_NVRAM_SIZE as u32,
        );

        // Clean HCI disconnect first so the old host releases the link immediately,
        // then blink BLUE LED 1..4 times for BT 1..4, then YC3121-L full silicon
        // reset (0x010263A8: resets both Cortex-M0 and Bluetooth baseband core
        // identically to a power cycle, without powering off):
        let delay: extern "C" fn(u32) = core::mem::transmute(DELAY_TICKS_FN);
        if read_u8(BT_CONN_STATE_ADDR) == 2 {
            let bt_disc: extern "C" fn() = core::mem::transmute(BT_DISCONNECT_FN);
            bt_disc();
            delay(15);
        }
        blink_bt_slot(target + 1);
        let hw_reset: extern "C" fn() -> ! = core::mem::transmute(HW_CHIP_RESET_FN);
        hw_reset();
    }
}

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

fn ensure_extra_layers_loaded() -> &'static mut ExtraLayersStore {
    unsafe {
        let e = &mut *(&raw mut EXTRA_LAYERS);
        if EXTRA_LAYERS_INIT_MAGIC != 0x4C59_5233 {
            EXTRA_LAYERS_INIT_MAGIC = 0x4C59_5233;
            let flash_read: extern "C" fn(u32, *mut u8, u32) = core::mem::transmute(FLASH_READ_FN);
            flash_read(
                EXTRA_LAYERS_FLASH_ADDR as u32,
                (e as *mut ExtraLayersStore) as *mut u8,
                core::mem::size_of::<ExtraLayersStore>() as u32,
            );
            if e.magic != EXTRA_LAYERS_FLASH_MAGIC {
                e.magic = EXTRA_LAYERS_FLASH_MAGIC;
                let mut l = 0;
                while l < EXTRA_LAYER_COUNT {
                    let mut j = 0;
                    while j < EXTRA_LAYER_SIZE {
                        e.layers[l][j] = 0;
                        j += 1;
                    }
                    l += 1;
                }
            }
        }
        e
    }
}

fn save_extra_layers_to_flash(e: &ExtraLayersStore) {
    unsafe {
        let erase: extern "C" fn(u32, u32) = core::mem::transmute(FLASH_ERASE_FN);
        let write: extern "C" fn(u32, *const u32, u32) = core::mem::transmute(FLASH_WRITE_FN);
        erase(EXTRA_LAYERS_FLASH_ADDR as u32, 0x1000);
        let words = (core::mem::size_of::<ExtraLayersStore>() / 4) as u32;
        write(
            EXTRA_LAYERS_FLASH_ADDR as u32,
            (e as *const ExtraLayersStore) as *const u32,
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
    if unsafe { FORCE_LED_MAGIC == MAGIC_FORCE_LED } {
        return 0;
    }
    // Also poll BT 1..4 switches while disconnected in K-Mode so users can switch
    // out of an unpaired/sleeping slot without needing an active Bluetooth link!
    if unsafe { BT_SWITCH_MAGIC != MAGIC_BT_SWITCH }
        && read_u8(MODE_VAR_ADDR) == 2
        && read_u8(BT_CONN_STATE_ADDR) != 2
    {
        let raw_buttons = unsafe {
            let read_btns: extern "C" fn() -> u32 = core::mem::transmute(READ_BUTTONS_FN);
            read_btns()
        };
        if raw_buttons != 0 {
            let mut record = [0u8; 180];
            let mut i = 0;
            while i < 180 {
                record[i] = read_u8(RECORD_MICRO_ADDR + i);
                i += 1;
            }
            let mut masks = [0u32; 16];
            let mut slots = [0u8; 16];
            i = 0;
            while i < 16 {
                let entry = BUTTON_TABLE_ADDR + i * 12;
                masks[i] = read_u32(entry);
                slots[i] = read_u8(entry + 4);
                i += 1;
            }
            if let Some(target) =
                engine::detect_bt_switch_disconnected(raw_buttons, &record, &masks, &slots)
            {
                switch_bt_host(target);
            }
        }
    }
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
            let extra = ensure_extra_layers_loaded();
            let bt_slot = (unsafe { ACTIVE_BT_SLOT } & 0x03) + 1;
            let batt = read_u8(BATTERY_PERCENT_ADDR).min(100);
            let charging = read_u8(USB_CHARGING_ADDR) != 0;
            let telemetry = engine::ViaTelemetry {
                bt_slot,
                battery_pct: batt,
                charging,
            };
            let (reply_opt, should_save_rec, should_save_macros, should_save_extra) =
                engine::via_handle_packet_v2(&req, &mut record, extra, macros, telemetry);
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
            if should_save_extra {
                save_extra_layers_to_flash(extra);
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
    let extra = ensure_extra_layers_loaded();
    let out = engine::step_with_extra(
        st,
        now,
        raw_buttons,
        transport,
        &record,
        extra,
        &masks,
        &slots,
        &defaults,
        macros,
    );

    if let Some(target_slot) = out.bt_switch_slot {
        switch_bt_host(target_slot);
    }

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
