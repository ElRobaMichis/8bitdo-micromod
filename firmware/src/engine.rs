//! Pure `#![no_std]` QMK-Ultra Engine for 8BitDo Micro (MicroMod).
//!
//! Features:
//! - QMK Mouse Keys + Kinetic Mode (smooth acceleration, inertia, vertical & horizontal scroll)
//! - 4 Layers + Tri-Layer (`L1 + L2 -> L3`) + Layer Lock (`QK_LLCK`)
//! - Tap-Dance (`[0xF3, tap1, tap2, hold]`), Mod-Tap (`[0xF7, mod, tap, 0]`)
//! - One-Shot Modifiers (`OSM`) & One-Shot Layer (`OSL(1)`)
//! - Repeat Key (`QK_REP`), Key Lock (`QK_LOCK`), Grave Escape (`QK_GESC`), Key Overrides
//! - Dynamic Macros (`DM_REC` / `DM_PLY`, up to 24 steps in SRAM)
//! - Leader Key (`QK_LEAD`) sequences (screenshots, Lock PC, Smart Home triggers)
//! - Swap Hands (`SH_TG`: mirrors Left <-> Right for 1-handed left/right use)
//! - Hardware Combos (`★+-` Stealth LED, `★++` Layer 1, `★+L2` Mouse Layer, `★+R2` Swap Hands,
//!   `L+R+★` Secure Pocket Lock)
//! - Heart (`♥`) power-button tap-only guard (< 350 ms)
//! - Spec-compliant Bluetooth HID Consumer, System, and Mouse (Report ID 0x02) reports

pub const FLAG_ENABLE: u32 = 0x2020_0911;

/// MicroMod's version as `INFO` reports it, taken from `Cargo.toml`.
pub const VERSION_MAJOR: u8 = parse_u8(env!("CARGO_PKG_VERSION_MAJOR"));
pub const VERSION_MINOR: u8 = parse_u8(env!("CARGO_PKG_VERSION_MINOR"));

const fn parse_u8(digits: &str) -> u8 {
    let bytes = digits.as_bytes();
    let mut value = 0u8;
    let mut i = 0;
    while i < bytes.len() {
        value = value * 10 + (bytes[i] - b'0');
        i += 1;
    }
    value
}

// === Special QMK-Ultra keycodes (unused in USB HID Usage Page 0x07) ===
pub const KC_SLEEP: u8 = 0xB3;
pub const KC_GESC: u8 = 0xC3; // Grave Escape (Esc normally, ` when Shift/GUI held)

// Programmable Scripted Macros (M0..M7: Text + Delay + Tap/Chord, stored in Flash 0x01076000)
pub const KC_M0: u8 = 0xC4;
pub const KC_M7: u8 = 0xCB;
pub const NUM_MACROS: usize = 8;
pub const MACRO_SLOT_SIZE: usize = 128;
pub const MACRO_FLASH_MAGIC: u32 = 0x4D41_4331; // "MAC1"
pub const EXTRA_LAYERS_FLASH_MAGIC: u32 = 0x4C59_5232; // "LYR2"
pub const EXTRA_LAYER_SIZE: usize = 80; // 20 slots x 4 bytes
pub const EXTRA_LAYER_COUNT: usize = 2; // Layer 2 & Layer 3

/// Persistent storage for editable Layer 2 and Layer 3 (stored in Flash @ 0x01079000).
/// Starts all-zero so Layer 2 and Layer 3 are completely empty (transparent) by default.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct ExtraLayersStore {
    pub magic: u32,
    pub layers: [[u8; EXTRA_LAYER_SIZE]; EXTRA_LAYER_COUNT],
}

impl ExtraLayersStore {
    pub const fn new() -> Self {
        Self {
            magic: 0,
            layers: [[0u8; EXTRA_LAYER_SIZE]; EXTRA_LAYER_COUNT],
        }
    }

    #[inline(always)]
    pub fn read_slot(&self, layer: u8, slot: u8) -> [u8; 4] {
        if (layer != 2 && layer != 3) || slot >= 20 {
            return [0; 4];
        }
        let idx = (layer - 2) as usize;
        let base = (slot as usize) * 4;
        [
            self.layers[idx][base],
            self.layers[idx][base + 1],
            self.layers[idx][base + 2],
            self.layers[idx][base + 3],
        ]
    }
}

pub const MACRO_OP_END: u8 = 0x00;
pub const MACRO_OP_TEXT: u8 = 0x01; // [0x01, len, ascii...]
pub const MACRO_OP_DELAY: u8 = 0x02; // [0x02, ms_lo, ms_hi]
pub const MACRO_OP_TAP: u8 = 0x03; // [0x03, mod_mask, hid_key]

#[repr(C, align(4))]
#[derive(Clone)]
pub struct MacroStore {
    pub magic: u32,
    pub slots: [[u8; MACRO_SLOT_SIZE]; NUM_MACROS],
}

impl MacroStore {
    pub const fn new() -> Self {
        Self {
            magic: 0, // Must be zero-initialized so static MACROS lives in .bss (NOLOAD)!
            slots: [[0u8; MACRO_SLOT_SIZE]; NUM_MACROS],
        }
    }
}

/// Convert an ASCII byte to `(mod_mask, hid_keycode)` (US ANSI layout).
#[inline(always)]
pub fn ascii_to_hid(ch: u8) -> (u8, u8) {
    match ch {
        b'a'..=b'z' => (0x00, 0x04 + (ch - b'a')),
        b'A'..=b'Z' => (0x02, 0x04 + (ch - b'A')),
        b'1'..=b'9' => (0x00, 0x1E + (ch - b'1')),
        b'0' => (0x00, 0x27),
        b'\n' | b'\r' => (0x00, 0x28),
        b'\t' => (0x00, 0x2B),
        b' ' => (0x00, 0x2C),
        b'-' => (0x00, 0x2D),
        b'_' => (0x02, 0x2D),
        b'=' => (0x00, 0x2E),
        b'+' => (0x02, 0x2E),
        b'[' => (0x00, 0x2F),
        b'{' => (0x02, 0x2F),
        b']' => (0x00, 0x30),
        b'}' => (0x02, 0x30),
        b'\\' => (0x00, 0x31),
        b'|' => (0x02, 0x31),
        b';' => (0x00, 0x33),
        b':' => (0x02, 0x33),
        b'\'' => (0x00, 0x34),
        b'"' => (0x02, 0x34),
        b'`' => (0x00, 0x35),
        b'~' => (0x02, 0x35),
        b',' => (0x00, 0x36),
        b'<' => (0x02, 0x36),
        b'.' => (0x00, 0x37),
        b'>' => (0x02, 0x37),
        b'/' => (0x00, 0x38),
        b'?' => (0x02, 0x38),
        b'!' => (0x02, 0x1E),
        b'@' => (0x02, 0x1F),
        b'#' => (0x02, 0x20),
        b'$' => (0x02, 0x21),
        b'%' => (0x02, 0x22),
        b'^' => (0x02, 0x23),
        b'&' => (0x02, 0x24),
        b'*' => (0x02, 0x25),
        b'(' => (0x02, 0x26),
        b')' => (0x02, 0x27),
        _ => (0, 0),
    }
}

// Multi-Host Bluetooth Profile Switching (BT 1..4, Easy-Switch style)
pub const KC_BT1: u8 = 0xCC;
pub const KC_BT2: u8 = 0xCD;
pub const KC_BT3: u8 = 0xCF;
pub const KC_BT4: u8 = 0xDE;

pub const BT_HOST_MAGIC: u32 = 0x4254_3453; // "BT4S"
pub const NUM_BT_HOSTS: usize = 4;
pub const BT_KREC_SIZE: usize = 28; // 0x1C bytes per mode in 0x0107E000 (K-Mode @ +56)
pub const BT_NVRAM_SIZE: usize = 170; // 0xAA bytes in 0x0107F000 (5 x 34-byte BTstack entries)

#[inline(always)]
pub fn bt_host_for_keycode(code: u8) -> Option<u8> {
    match code {
        KC_BT1 => Some(0),
        KC_BT2 => Some(1),
        KC_BT3 => Some(2),
        KC_BT4 => Some(3),
        _ => None,
    }
}

/// Detect a `BT 1..4` key press directly from raw GPIO buttons while disconnected
/// (when `micromod_qmk_report` is not running). Supports both Layer 0 and Layer 1
/// (`MO(1)` / `LT(1)` held simultaneously with `BT 1..4`).
pub fn detect_bt_switch_disconnected(
    raw_buttons: u32,
    record_micro: &[u8; 180],
    masks: &[u32; 16],
    slots: &[u8; 16],
) -> Option<u8> {
    if raw_buttons == 0 || read_u32_le(record_micro, 0x04) != FLAG_ENABLE {
        return None;
    }
    let has_l1 = read_u32_le(record_micro, 0x5C) == FLAG_ENABLE;
    let mut l1_held = false;
    if has_l1 {
        let mut i = 0;
        while i < 16 {
            if (raw_buttons & masks[i]) != 0 && slots[i] < 20 {
                let k0 = record_micro[0x0C + (slots[i] as usize) * 4];
                if k0 == KC_MO1 || k0 == KC_LT1 {
                    l1_held = true;
                    break;
                }
            }
            i += 1;
        }
    }
    let mut i = 0;
    while i < 16 {
        if (raw_buttons & masks[i]) != 0 && slots[i] < 20 {
            let slot = slots[i] as usize;
            let k0 = if l1_held {
                let l1k = record_micro[0x64 + slot * 4];
                if l1k != 0 {
                    l1k
                } else {
                    record_micro[0x0C + slot * 4]
                }
            } else {
                record_micro[0x0C + slot * 4]
            };
            if let Some(target) = bt_host_for_keycode(k0) {
                return Some(target);
            }
        }
        i += 1;
    }
    None
}

/// Persistent 4-host Bluetooth pairing vault stored in unused 4KB flash sector `0x01078000`.
/// Must stay zero-initialized (`magic == 0`) so any static instance lives in `.bss` (NOLOAD).
#[repr(C, align(4))]
#[derive(Clone)]
pub struct BtHostStore {
    pub magic: u32,
    pub active_slot: u8,
    pub _pad: [u8; 3],
    pub k_records: [[u8; BT_KREC_SIZE]; NUM_BT_HOSTS],
    pub nvram: [[u8; BT_NVRAM_SIZE]; NUM_BT_HOSTS],
}

impl BtHostStore {
    pub const fn new() -> Self {
        Self {
            magic: 0,
            active_slot: 0,
            _pad: [0; 3],
            k_records: [[0u8; BT_KREC_SIZE]; NUM_BT_HOSTS],
            nvram: [[0u8; BT_NVRAM_SIZE]; NUM_BT_HOSTS],
        }
    }

    /// Save the currently active host's live K-Mode pairing + BTstack NVRAM,
    /// then swap in `target` (`0..3`). Returns `true` if a slot change occurred.
    pub fn switch_slot(
        &mut self,
        target: u8,
        live_k_rec: &mut [u8; BT_KREC_SIZE],
        live_nvram: &mut [u8; BT_NVRAM_SIZE],
    ) -> bool {
        if target as usize >= NUM_BT_HOSTS {
            return false;
        }
        if self.magic != BT_HOST_MAGIC || self.active_slot as usize >= NUM_BT_HOSTS {
            *self = Self::new();
            self.magic = BT_HOST_MAGIC;
            self.active_slot = 0;
        }
        let cur = self.active_slot as usize;
        let dst = target as usize;
        // Always snapshot the current host's latest link keys first.
        self.k_records[cur] = *live_k_rec;
        self.nvram[cur] = *live_nvram;
        if cur == dst {
            return false;
        }
        *live_k_rec = self.k_records[dst];
        *live_nvram = self.nvram[dst];
        self.active_slot = target;
        true
    }
}

// Mouse Keys (Report ID 0x02: [buttons, dx, dy, wheel, pan])
pub const KC_MS_UP: u8 = 0xD0;
pub const KC_MS_DOWN: u8 = 0xD1;
pub const KC_MS_LEFT: u8 = 0xD2;
pub const KC_MS_RIGHT: u8 = 0xD3;
// 0xD4 is stock AC Home
pub const KC_MS_BTN1: u8 = 0xD5;
pub const KC_MS_BTN2: u8 = 0xD6;
pub const KC_MS_BTN3: u8 = 0xD7;
pub const KC_MS_WH_UP: u8 = 0xD8;
pub const KC_MS_WH_DN: u8 = 0xD9;
pub const KC_MS_WH_L: u8 = 0xDA;
pub const KC_MS_WH_R: u8 = 0xDB;
pub const KC_MS_SLOW: u8 = 0xDC; // Precision mouse speed (0.35x)
pub const KC_MS_FAST: u8 = 0xDD; // Turbo mouse speed (2.0x)

// QMK Layer / Tap-Hold / Macro Actions
pub const KC_MO3: u8 = 0xEE; // Momentary Layer 3 while held
pub const KC_TG3: u8 = 0xEF; // Toggle Layer 3 (on release)
pub const KC_MO1: u8 = 0xF0; // Momentary Layer 1 while held
pub const KC_TG1: u8 = 0xF1; // Toggle Layer 1 (on release)
pub const KC_LT1: u8 = 0xF2; // Layer-Tap: [0xF2, tap_key, tap_mod, 0]
pub const KC_TD: u8 = 0xF3; // Tap-Dance: [0xF3, tap1, tap2, hold]
pub const KC_MO2: u8 = 0xF4; // Momentary Layer 2 (Built-in Kinetic Mouse Layer!)
pub const KC_TG2: u8 = 0xF5; // Toggle Layer 2 (Mouse Layer)
pub const KC_LLCK: u8 = 0xF6; // Layer Lock (locks currently held momentary layer)
pub const KC_MT: u8 = 0xF7; // Mod-Tap: [0xF7, mod_code (0xE0..0xE7), tap_key, 0]
pub const KC_OSM: u8 = 0xF8; // One-Shot Modifier: [0xF8, mod_code, 0, 0]
pub const KC_OSL1: u8 = 0xF9; // One-Shot Layer 1
pub const KC_REP: u8 = 0xFA; // Repeat last pressed key/chord
pub const KC_KLOCK: u8 = 0xFB; // Key Lock (next tapped button stays held until tapped again)
pub const KC_DM_REC: u8 = 0xFC; // Dynamic Macro Record start/stop (up to 24 steps)
pub const KC_DM_PLY: u8 = 0xFD; // Dynamic Macro Play
pub const KC_LEAD: u8 = 0xFE; // Leader Key (next 2 taps fire a macro / smart home action)
pub const KC_SWAP: u8 = 0xFF; // Swap Hands toggle (mirrors Left <-> Right)

pub const TAP_HOLD_MS: u32 = 240;
pub const DOUBLE_TAP_WINDOW_MS: u32 = 200;
pub const PULSE_MS: u32 = 45;
pub const COMBO_HOLD_MS: u32 = 400;
pub const SECURE_HOLD_MS: u32 = 600;
pub const HEART_TAP_MAX_MS: u32 = 350;
pub const LEADER_TIMEOUT_MS: u32 = 1200;
pub const MAX_DM_STEPS: usize = 24;

pub const CONSUMER_TABLE: &[(u8, u16)] = &[
    (0xE9, 0x00E9), // Volume Up
    (0xEA, 0x00EA), // Volume Down
    (0xCE, 0x00E2), // Mute
    (0xC2, 0x00CD), // Play / Pause
    (0xB5, 0x00B5), // Next Track
    (0xB6, 0x00B6), // Previous Track
    (0xB2, 0x00B3), // Fast Forward (skip +15s/30s in podcasts on iOS/iPadOS/Android)
    (0xB4, 0x00B4), // Rewind (skip -15s in podcasts on iOS/iPadOS/Android)
    (0xB7, 0x00B7), // Stop
    (0xB8, 0x006F), // Brightness Up
    (0xB9, 0x0070), // Brightness Down
    (0xBA, 0x0221), // AC Search
    (0xBB, 0x0224), // AC Back
    (0xBC, 0x0225), // AC Forward
    (0xBD, 0x0192), // AL Calculator
    (0xBE, 0x0194), // AL Local Machine Browser (File Explorer)
    (0xBF, 0x0223), // AC Home (opens default web browser on Windows/macOS)
    (0xC0, 0x0183), // AL Consumer Control Config (Media Player)
    (0xD4, 0x0223), // AC Home
    (0xB1, 0x018A), // AL Email Reader
];

#[inline(always)]
pub fn lookup_consumer(code: u8) -> u16 {
    let mut i = 0;
    while i < CONSUMER_TABLE.len() {
        let (k, u) = CONSUMER_TABLE[i];
        if k == code {
            return u;
        }
        i += 1;
    }
    0
}

#[inline(always)]
pub fn is_mouse_code(code: u8) -> bool {
    (KC_MS_UP..=KC_MS_RIGHT).contains(&code) || (KC_MS_BTN1..=KC_MS_FAST).contains(&code)
}

/// Swap-Hands mirror table (Left <-> Right physical layout)
#[inline(always)]
pub fn mirror_slot(slot: u8) -> u8 {
    match slot {
        // D-Pad (14=Up, 15=Down, 16=Left, 17=Right) <-> Face (3=Y/Left, 2=X/Up, 1=B/Down, 0=A/Right)
        14 => 2,
        2 => 14,
        15 => 1,
        1 => 15,
        16 => 3,
        3 => 16,
        17 => 0,
        0 => 17,
        // Shoulders: L(4) <-> R(5), L2(6) <-> R2(7)
        4 => 5,
        5 => 4,
        6 => 7,
        7 => 6,
        // Center: Minus(10) <-> Plus(11)
        10 => 11,
        11 => 10,
        other => other,
    }
}

/// Built-in Layer 2: Kinetic Mouse + Scroll Wheel + Clicks (zero config needed!)
#[inline(always)]
pub fn builtin_mouse_layer_slot(slot: u8) -> [u8; 4] {
    match slot {
        14 => [KC_MS_UP, 0, 0, 0],    // D-Pad Up -> Cursor Up
        15 => [KC_MS_DOWN, 0, 0, 0],  // D-Pad Down -> Cursor Down
        16 => [KC_MS_LEFT, 0, 0, 0],  // D-Pad Left -> Cursor Left
        17 => [KC_MS_RIGHT, 0, 0, 0], // D-Pad Right -> Cursor Right
        0 => [KC_MS_BTN1, 0, 0, 0],   // A -> Left Click
        1 => [KC_MS_BTN2, 0, 0, 0],   // B -> Right Click
        2 => [KC_MS_WH_UP, 0, 0, 0],  // X -> Scroll Up
        3 => [KC_MS_WH_DN, 0, 0, 0],  // Y -> Scroll Down
        4 => [KC_MS_BTN1, 0, 0, 0],   // L -> Left Click (one-hand ergonomic)
        5 => [KC_MS_BTN2, 0, 0, 0],   // R -> Right Click
        6 => [KC_MS_SLOW, 0, 0, 0],   // L2 -> Precision speed
        7 => [KC_MS_FAST, 0, 0, 0],   // R2 -> Turbo speed
        10 => [KC_MS_WH_L, 0, 0, 0],  // Minus -> Pan Left
        11 => [KC_MS_WH_R, 0, 0, 0],  // Plus -> Pan Right
        12 => [KC_MS_BTN3, 0, 0, 0],  // Star -> Middle Click
        _ => [0, 0, 0, 0],
    }
}

/// Built-in Layer 3 (Tri-Layer = L1 + L2): Smart Home & System Macro Triggers
/// Uses Ctrl+Shift+Alt + F13..F20 (caught cleanly by `smarthome/bridge.py` with zero app conflicts!)
#[inline(always)]
pub fn builtin_smarthome_layer_slot(slot: u8) -> [u8; 4] {
    match slot {
        0 => [0xE0, 0xE1, 0xE2, 0x68], // A -> Smart Home Action 1 (F13: Main Lights Toggle)
        1 => [0xE0, 0xE1, 0xE2, 0x69], // B -> Smart Home Action 2 (F14: Desk Lamp Toggle)
        2 => [0xE0, 0xE1, 0xE2, 0x6A], // X -> Smart Home Action 3 (F15: Dim / Night Scene)
        3 => [0xE0, 0xE1, 0xE2, 0x6B], // Y -> Smart Home Action 4 (F16: Garage Door Toggle)
        14 => [0xE0, 0xE1, 0xE2, 0x6C], // Up -> Smart Home Action 5 (F17: Brightness +)
        15 => [0xE0, 0xE1, 0xE2, 0x6D], // Down -> Smart Home Action 6 (F18: Brightness -)
        16 => [0xE0, 0xE1, 0xE2, 0x6E], // Left -> Smart Home Action 7 (F19: All Lights Off)
        17 => [0xE0, 0xE1, 0xE2, 0x6F], // Right -> Smart Home Action 8 (F20: Movie Scene)
        _ => [0, 0, 0, 0],
    }
}

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum TdPhase {
    Idle = 0,
    Down1 = 1,
    WaitDouble = 2,
    Down2 = 3,
    Holding = 4,
}

#[derive(Copy, Clone, Debug)]
pub struct BtnState {
    pub phase: TdPhase,
    pub ts: u32,
    pub pulse_code: u8,
    pub pulse_mod: u8,
    pub pulse_until: u32,
    pub lt_used_layer: bool,
}

impl BtnState {
    pub const fn new() -> Self {
        Self {
            phase: TdPhase::Idle,
            ts: 0,
            pulse_code: 0,
            pulse_mod: 0,
            pulse_until: 0,
            lt_used_layer: false,
        }
    }
}

#[derive(Copy, Clone, Debug)]
pub struct DmStep {
    pub mod_mask: u8,
    pub key: u8,
}

impl DmStep {
    pub const fn empty() -> Self {
        Self {
            mod_mask: 0,
            key: 0,
        }
    }
}

#[derive(Clone, Debug)]
pub struct QmkState {
    pub init_magic: u32,
    pub prev_buttons: u32,
    pub layer_locked: u8, // 0, 1, or 2
    pub stealth_toggle: u8,
    pub swap_hands: bool,
    pub secure_locked: bool,

    // Hardware combos
    pub combo_stealth_ts: u32,
    pub combo_stealth_fired: bool,
    pub combo_layer_ts: u32,
    pub combo_layer_fired: bool,
    pub combo_mouse_ts: u32,
    pub combo_mouse_fired: bool,
    pub combo_swap_ts: u32,
    pub combo_swap_fired: bool,
    pub combo_secure_ts: u32,
    pub combo_secure_fired: bool,
    pub combo_suppress_release: u32,

    // Heart (♥) power-button guard
    pub heart_down_ts: u32,
    pub heart_held_long: bool,

    // One-Shot Modifiers & Layer
    pub osm_mods: u8,
    pub osm_locked: u8,
    pub osl1_active: bool,

    // Repeat Key & Key Lock
    pub last_repeat: [u8; 4],
    pub key_lock_arm: bool,
    pub key_lock_mask: u32,

    // Dynamic Macro (Record & Playback in SRAM)
    pub dm_recording: bool,
    pub dm_len: u8,
    pub dm_steps: [DmStep; MAX_DM_STEPS],
    pub dm_playing: bool,
    pub dm_play_idx: u8,
    pub dm_play_ts: u32,

    // Programmable Scripted Macro Player (M0..M7: Text + Delay + Tap)
    pub sm_active: bool,
    pub sm_id: u8,
    pub sm_pc: u8,
    pub sm_text_rem: u8,
    pub sm_key_down: bool,
    pub sm_cur_mod: u8,
    pub sm_cur_key: u8,
    pub sm_next_ts: u32,

    // Leader Key (2-slot sequence)
    pub leader_active: bool,
    pub leader_ts: u32,
    pub leader_seq: [u8; 2],
    pub leader_len: u8,
    pub leader_pulse: [u8; 4],
    pub leader_pulse_until: u32,

    // Kinetic Mouse physics state (sub-pixel fixed point: 1/64 px)
    pub mouse_vx: i16,
    pub mouse_vy: i16,
    pub mouse_rem_x: i16,
    pub mouse_rem_y: i16,
    pub mouse_last_ts: u32,
    pub mouse_scroll_ts: u32,
    pub last_mouse_btns: u8,

    // Previous HID reports
    pub last_consumer: u16,
    pub last_system: u8,
    pub btns: [BtnState; 16],
}

impl QmkState {
    pub const fn new() -> Self {
        Self {
            init_magic: 0,
            prev_buttons: 0,
            layer_locked: 0,
            stealth_toggle: 0,
            swap_hands: false,
            secure_locked: false,
            combo_stealth_ts: 0,
            combo_stealth_fired: false,
            combo_layer_ts: 0,
            combo_layer_fired: false,
            combo_mouse_ts: 0,
            combo_mouse_fired: false,
            combo_swap_ts: 0,
            combo_swap_fired: false,
            combo_secure_ts: 0,
            combo_secure_fired: false,
            combo_suppress_release: 0,
            heart_down_ts: 0,
            heart_held_long: false,
            osm_mods: 0,
            osm_locked: 0,
            osl1_active: false,
            last_repeat: [0; 4],
            key_lock_arm: false,
            key_lock_mask: 0,
            dm_recording: false,
            dm_len: 0,
            dm_steps: [DmStep::empty(); MAX_DM_STEPS],
            dm_playing: false,
            dm_play_idx: 0,
            dm_play_ts: 0,
            sm_active: false,
            sm_id: 0,
            sm_pc: 0,
            sm_text_rem: 0,
            sm_key_down: false,
            sm_cur_mod: 0,
            sm_cur_key: 0,
            sm_next_ts: 0,
            leader_active: false,
            leader_ts: 0,
            leader_seq: [0; 2],
            leader_len: 0,
            leader_pulse: [0; 4],
            leader_pulse_until: 0,
            mouse_vx: 0,
            mouse_vy: 0,
            mouse_rem_x: 0,
            mouse_rem_y: 0,
            mouse_last_ts: 0,
            mouse_scroll_ts: 0,
            last_mouse_btns: 0,
            last_consumer: 0,
            last_system: 0,
            btns: [BtnState::new(); 16],
        }
    }

    pub fn ensure_init(&mut self) {
        if self.init_magic != 0x4D4D_3330 {
            *self = Self::new();
            self.init_magic = 0x4D4D_3330;
        }
    }

    pub fn is_stealth_led(&self, cfg_stealth_byte: u8) -> bool {
        let cfg = if cfg_stealth_byte != 0 { 1u8 } else { 0u8 };
        let toggle = if self.init_magic == 0x4D4D_3330 {
            self.stealth_toggle
        } else {
            0
        };
        (cfg ^ toggle) != 0
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub struct TickOutput {
    pub report: [u8; 10],
    pub report_len: u32,
    pub need_tick: bool,
    pub led_refresh: Option<u32>,
    pub bt_switch_slot: Option<u8>,
}

#[inline(always)]
fn read_u32_le(buf: &[u8; 180], off: usize) -> u32 {
    u32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
}

#[inline(always)]
pub fn read_slot_keys(
    record_micro: &[u8; 180],
    defaults: &[u8; 16],
    slot: u8,
    layer: u8,
    btn_idx: usize,
) -> [u8; 4] {
    static EMPTY_EXTRA: ExtraLayersStore = ExtraLayersStore::new();
    read_slot_keys_with_extra(record_micro, &EMPTY_EXTRA, defaults, slot, layer, btn_idx)
}

#[inline(always)]
pub fn read_slot_keys_with_extra(
    record_micro: &[u8; 180],
    extra: &ExtraLayersStore,
    defaults: &[u8; 16],
    slot: u8,
    layer: u8,
    btn_idx: usize,
) -> [u8; 4] {
    if (layer == 2 || layer == 3) && slot < 20 {
        let k = extra.read_slot(layer, slot);
        if k[0] != 0 || k[1] != 0 || k[2] != 0 || k[3] != 0 {
            return k;
        }
    }

    let custom_l0 = read_u32_le(record_micro, 0x04) == FLAG_ENABLE;
    if !custom_l0 || slot >= 20 {
        return [defaults[btn_idx], 0, 0, 0];
    }

    if layer == 1 && read_u32_le(record_micro, 0x5C) == FLAG_ENABLE {
        let base = 0x64 + (slot as usize) * 4;
        let k = [
            record_micro[base],
            record_micro[base + 1],
            record_micro[base + 2],
            record_micro[base + 3],
        ];
        if k[0] != 0 || k[1] != 0 || k[2] != 0 || k[3] != 0 {
            return k;
        }
    }

    let base = 0x0C + (slot as usize) * 4;
    [
        record_micro[base],
        record_micro[base + 1],
        record_micro[base + 2],
        record_micro[base + 3],
    ]
}

#[inline(always)]
fn emit_code(
    code: u8,
    kbd_mod: &mut u8,
    kbd_keys: &mut [u8; 6],
    kbd_len: &mut usize,
    consumer: &mut u16,
    system: &mut u8,
) {
    if code == 0 || is_mouse_code(code) {
        return;
    }
    if code == KC_SLEEP {
        *system = 1;
        return;
    }
    if code == KC_GESC {
        // Grave Escape: Esc normally, ` (0x35) when Shift or GUI is held
        let actual = if (*kbd_mod & 0xAA) != 0 { 0x35 } else { 0x29 };
        emit_code(actual, kbd_mod, kbd_keys, kbd_len, consumer, system);
        return;
    }
    let cu = lookup_consumer(code);
    if cu != 0 {
        if *consumer == 0 {
            *consumer = cu;
        }
        return;
    }
    if (0xE0..=0xE7).contains(&code) {
        *kbd_mod |= 1u8 << (code - 0xE0);
        return;
    }
    if *kbd_len < 6 {
        let mut dup = false;
        let mut j = 0;
        while j < *kbd_len {
            if kbd_keys[j] == code {
                dup = true;
                break;
            }
            j += 1;
        }
        if !dup {
            kbd_keys[*kbd_len] = code;
            *kbd_len += 1;
        }
    }
}

/// Resolve a 2-slot Leader sequence to an action chord
#[inline(always)]
fn resolve_leader_sequence(s0: u8, s1: u8) -> [u8; 4] {
    match (s0, s1) {
        // Leader -> Up, Up: Smart Home Main Lights Toggle (Ctrl+Shift+Alt+F13)
        (14, 14) => [0xE0, 0xE1, 0xE2, 0x68],
        // Leader -> Down, Down: Smart Home Garage Door Toggle (Ctrl+Shift+Alt+F16)
        (15, 15) => [0xE0, 0xE1, 0xE2, 0x6B],
        // Leader -> Left, Left: Smart Home All Lights Off (Ctrl+Shift+Alt+F19)
        (16, 16) => [0xE0, 0xE1, 0xE2, 0x6E],
        // Leader -> Right, Right: Smart Home Movie Scene (Ctrl+Shift+Alt+F20)
        (17, 17) => [0xE0, 0xE1, 0xE2, 0x6F],
        // Leader -> X, Y: Windows Snipping Tool (Win+Shift+S)
        (2, 3) => [0xE3, 0xE1, 0x16, 0],
        // Leader -> L, R: Lock PC (Win+L)
        (4, 5) => [0xE3, 0x0F, 0, 0],
        // Leader -> A, A: Reopen closed browser tab (Ctrl+Shift+T)
        (0, 0) => [0xE0, 0xE1, 0x17, 0],
        // Leader -> B, B: Task Manager (Ctrl+Shift+Esc)
        (1, 1) => [0xE0, 0xE1, 0x29, 0],
        _ => [0, 0, 0, 0],
    }
}

#[inline(always)]
fn clamp_i16(v: i32, lo: i16, hi: i16) -> i16 {
    if v < lo as i32 {
        lo
    } else if v > hi as i32 {
        hi
    } else {
        v as i16
    }
}

/// Pure QMK-Ultra report builder step.
/// `transport`: `1` = USB, `2` = Bluetooth.
pub fn step(
    st: &mut QmkState,
    now: u32,
    raw_buttons: u32,
    transport: u32,
    record_micro: &[u8; 180],
    masks: &[u32; 16],
    slots: &[u8; 16],
    defaults: &[u8; 16],
) -> TickOutput {
    static EMPTY_MACROS: MacroStore = MacroStore::new();
    step_with_macros(
        st,
        now,
        raw_buttons,
        transport,
        record_micro,
        masks,
        slots,
        defaults,
        &EMPTY_MACROS,
    )
}

/// Full QMK-Ultra step with Programmable Scripted Macros (`M0..M7`).
pub fn step_with_macros(
    st: &mut QmkState,
    now: u32,
    raw_buttons: u32,
    transport: u32,
    record_micro: &[u8; 180],
    masks: &[u32; 16],
    slots: &[u8; 16],
    defaults: &[u8; 16],
    macros: &MacroStore,
) -> TickOutput {
    static EMPTY_EXTRA: ExtraLayersStore = ExtraLayersStore::new();
    step_with_extra(
        st,
        now,
        raw_buttons,
        transport,
        record_micro,
        &EMPTY_EXTRA,
        masks,
        slots,
        defaults,
        macros,
    )
}

/// Full QMK-Ultra step with 4 Editable Layers (`record_micro` + `ExtraLayersStore`) and Macros.
#[allow(clippy::too_many_arguments)]
pub fn step_with_extra(
    st: &mut QmkState,
    now: u32,
    raw_buttons: u32,
    transport: u32,
    record_micro: &[u8; 180],
    extra: &ExtraLayersStore,
    masks: &[u32; 16],
    slots: &[u8; 16],
    defaults: &[u8; 16],
    macros: &MacroStore,
) -> TickOutput {
    st.ensure_init();

    let mut star_mask = 0u32;
    let mut minus_mask = 0u32;
    let mut plus_mask = 0u32;
    let mut l_mask = 0u32;
    let mut r_mask = 0u32;
    let mut l2_mask = 0u32;
    let mut r2_mask = 0u32;

    let mut i = 0;
    while i < 16 {
        let m = masks[i];
        match slots[i] {
            4 => l_mask = m,
            5 => r_mask = m,
            6 => l2_mask = m,
            7 => r2_mask = m,
            10 => minus_mask = m,
            11 => plus_mask = m,
            12 => star_mask = m,
            _ => {}
        }
        i += 1;
    }

    let mut suppressed_mask = 0u32;
    let mut led_refresh: Option<u32> = None;

    // 1. Secure Pocket Lock Combo: Hold L + R + Star (600 ms)
    if l_mask != 0 && r_mask != 0 && star_mask != 0 {
        let combo = l_mask | r_mask | star_mask;
        if (raw_buttons & combo) == combo {
            suppressed_mask |= combo;
            st.combo_suppress_release |= combo;
            if st.combo_secure_ts == 0 {
                st.combo_secure_ts = now;
            } else if !st.combo_secure_fired
                && now.wrapping_sub(st.combo_secure_ts) >= SECURE_HOLD_MS
            {
                st.combo_secure_fired = true;
                st.secure_locked = !st.secure_locked;
                led_refresh = Some(if st.secure_locked { 0 } else { 2 });
            }
        } else {
            st.combo_secure_ts = 0;
            st.combo_secure_fired = false;
        }
    }

    // If Secure Pocket Lock is active, suppress all HID output until unlocked!
    if st.secure_locked {
        st.combo_suppress_release &= raw_buttons;
        let mut report = [0u8; 10];
        let report_len = if transport == 2 {
            report[0] = 0xA1;
            report[1] = 0x01;
            10
        } else {
            8
        };
        return TickOutput {
            report,
            report_len,
            need_tick: st.combo_secure_ts != 0,
            led_refresh,
            bt_switch_slot: None,
        };
    }

    // 2. Hardware Combos (400 ms):
    //    - Star + Minus -> Stealth LED toggle
    //    - Star + Plus  -> Layer 0 <-> Layer 1 toggle
    //    - Star + L2    -> Mouse Layer (Layer 2) toggle
    //    - Star + R2    -> Swap Hands toggle
    if star_mask != 0 && minus_mask != 0 {
        let combo = star_mask | minus_mask;
        if (raw_buttons & combo) == combo {
            suppressed_mask |= combo;
            st.combo_suppress_release |= combo;
            if st.combo_stealth_ts == 0 {
                st.combo_stealth_ts = now;
            } else if !st.combo_stealth_fired
                && now.wrapping_sub(st.combo_stealth_ts) >= COMBO_HOLD_MS
            {
                st.combo_stealth_fired = true;
                st.stealth_toggle ^= 1;
                led_refresh = Some(if st.is_stealth_led(record_micro[0x58]) {
                    0
                } else {
                    2
                });
            }
        } else {
            st.combo_stealth_ts = 0;
            st.combo_stealth_fired = false;
        }
    }

    if star_mask != 0 && plus_mask != 0 {
        let combo = star_mask | plus_mask;
        if (raw_buttons & combo) == combo {
            suppressed_mask |= combo;
            st.combo_suppress_release |= combo;
            if st.combo_layer_ts == 0 {
                st.combo_layer_ts = now;
            } else if !st.combo_layer_fired && now.wrapping_sub(st.combo_layer_ts) >= COMBO_HOLD_MS
            {
                st.combo_layer_fired = true;
                st.layer_locked = if st.layer_locked == 1 { 0 } else { 1 };
            }
        } else {
            st.combo_layer_ts = 0;
            st.combo_layer_fired = false;
        }
    }

    if star_mask != 0 && l2_mask != 0 {
        let combo = star_mask | l2_mask;
        if (raw_buttons & combo) == combo {
            suppressed_mask |= combo;
            st.combo_suppress_release |= combo;
            if st.combo_mouse_ts == 0 {
                st.combo_mouse_ts = now;
            } else if !st.combo_mouse_fired && now.wrapping_sub(st.combo_mouse_ts) >= COMBO_HOLD_MS
            {
                st.combo_mouse_fired = true;
                st.layer_locked = if st.layer_locked == 2 { 0 } else { 2 };
            }
        } else {
            st.combo_mouse_ts = 0;
            st.combo_mouse_fired = false;
        }
    }

    if star_mask != 0 && r2_mask != 0 {
        let combo = star_mask | r2_mask;
        if (raw_buttons & combo) == combo {
            suppressed_mask |= combo;
            st.combo_suppress_release |= combo;
            if st.combo_swap_ts == 0 {
                st.combo_swap_ts = now;
            } else if !st.combo_swap_fired && now.wrapping_sub(st.combo_swap_ts) >= COMBO_HOLD_MS {
                st.combo_swap_fired = true;
                st.swap_hands = !st.swap_hands;
            }
        } else {
            st.combo_swap_ts = 0;
            st.combo_swap_fired = false;
        }
    }

    st.combo_suppress_release &= raw_buttons;
    let base_eff = raw_buttons & !(suppressed_mask | st.combo_suppress_release);

    // Apply Key Lock (locked buttons stay virtually pressed until tapped again)
    i = 0;
    while i < 16 {
        let m = masks[i];
        let down = (base_eff & m) != 0;
        let was_down = (st.prev_buttons & m) != 0;
        if down && !was_down {
            if (st.key_lock_mask & m) != 0 {
                st.key_lock_mask &= !m;
            } else if st.key_lock_arm {
                let s = if st.swap_hands {
                    mirror_slot(slots[i])
                } else {
                    slots[i]
                };
                let k0 = read_slot_keys(record_micro, defaults, s, st.layer_locked, i)[0];
                if k0 != KC_KLOCK {
                    st.key_lock_mask |= m;
                    st.key_lock_arm = false;
                }
            }
        }
        i += 1;
    }
    let eff_buttons = base_eff | st.key_lock_mask;

    // 3. Pass 1: Layer keys on Layer 0
    // When locked on Layer 2 or Layer 3, a button with an explicit custom binding on that
    // layer takes precedence over Layer 0's MO1/TG1/LT1; empty slots stay transparent.
    let mut mo1_active = false;
    let mut mo2_active = false;
    let mut mo3_active = false;
    let in_locked_extra = st.layer_locked >= 2;
    i = 0;
    while i < 16 {
        let m = masks[i];
        let down = (eff_buttons & m) != 0;
        let was_down = (st.prev_buttons & m) != 0;
        let eff_slot = if st.swap_hands {
            mirror_slot(slots[i])
        } else {
            slots[i]
        };
        let l0 = read_slot_keys_with_extra(record_micro, extra, defaults, eff_slot, 0, i);
        let extra_has_override = in_locked_extra && {
            let ek = extra.read_slot(st.layer_locked, eff_slot);
            ek[0] != 0 || ek[1] != 0 || ek[2] != 0 || ek[3] != 0
        };

        match l0[0] {
            KC_MO1 if !extra_has_override => {
                if down {
                    mo1_active = true;
                }
            }
            KC_TG1 if !extra_has_override => {
                if !down
                    && was_down
                    && (st.combo_suppress_release & m) == 0
                    && (suppressed_mask & m) == 0
                {
                    st.layer_locked = if st.layer_locked == 1 { 0 } else { 1 };
                }
            }
            KC_MO2 => {
                if down {
                    mo2_active = true;
                }
            }
            KC_TG2 => {
                if !down
                    && was_down
                    && (st.combo_suppress_release & m) == 0
                    && (suppressed_mask & m) == 0
                {
                    st.layer_locked = if st.layer_locked == 2 { 0 } else { 2 };
                }
            }
            KC_MO3 => {
                if down {
                    mo3_active = true;
                }
            }
            KC_TG3 => {
                if !down
                    && was_down
                    && (st.combo_suppress_release & m) == 0
                    && (suppressed_mask & m) == 0
                {
                    st.layer_locked = if st.layer_locked == 3 { 0 } else { 3 };
                }
            }
            KC_OSL1 if !extra_has_override => {
                if down && !was_down {
                    st.osl1_active = !st.osl1_active;
                }
            }
            KC_SWAP => {
                if down && !was_down {
                    st.swap_hands = !st.swap_hands;
                }
            }
            KC_LT1 if !extra_has_override => {
                let bs = &mut st.btns[i];
                if down && !was_down {
                    bs.phase = TdPhase::Down1;
                    bs.ts = now;
                    bs.lt_used_layer = false;
                } else if down && bs.phase == TdPhase::Down1 {
                    if now.wrapping_sub(bs.ts) >= 200 || (eff_buttons & !m) != 0 {
                        bs.phase = TdPhase::Holding;
                        bs.lt_used_layer = true;
                        mo1_active = true;
                    }
                } else if down && bs.phase == TdPhase::Holding {
                    mo1_active = true;
                } else if !down && was_down {
                    if bs.phase == TdPhase::Down1 && !bs.lt_used_layer {
                        bs.pulse_code = l0[1];
                        bs.pulse_mod = l0[2];
                        bs.pulse_until = now.wrapping_add(PULSE_MS);
                    }
                    bs.phase = TdPhase::Idle;
                }
            }
            _ => {}
        }
        i += 1;
    }

    // Layer resolution: MO3 or Tri-Layer (L1 + L2) -> Layer 3, MO2 -> Layer 2, MO1/OSL1 -> Layer 1
    let l1_on = mo1_active || st.osl1_active || st.layer_locked == 1;
    let l2_on = mo2_active || st.layer_locked == 2;
    let active_layer: u8 = if mo3_active || (l1_on && l2_on) {
        3
    } else if mo2_active {
        2
    } else if mo1_active || st.osl1_active {
        1
    } else {
        st.layer_locked
    };

    // 4. Pass 2: Evaluate all actions (Tap-Dance, Mod-Tap, OSM, Leader, Dynamic Macros, Mouse, Keys)
    let mut kbd_mod: u8 = st.osm_mods | st.osm_locked;
    let mut kbd_keys: [u8; 6] = [0; 6];
    let mut kbd_len: usize = 0;
    let mut consumer: u16 = 0;
    let mut system: u8 = 0;

    let mut ms_up = false;
    let mut ms_down = false;
    let mut ms_left = false;
    let mut ms_right = false;
    let mut ms_wh_up = false;
    let mut ms_wh_dn = false;
    let mut ms_wh_l = false;
    let mut ms_wh_r = false;
    let mut ms_slow = false;
    let mut ms_fast = false;
    let mut ms_btns: u8 = 0;

    let mut bt_switch_slot: Option<u8> = None;
    let mut need_tick = st.combo_stealth_ts != 0
        || st.combo_layer_ts != 0
        || st.combo_mouse_ts != 0
        || st.combo_swap_ts != 0
        || st.combo_secure_ts != 0
        || st.leader_active
        || st.dm_playing
        || st.sm_active;

    // Scripted Macro Player (M0..M7: OP_TEXT, OP_DELAY, OP_TAP)
    if st.sm_active {
        let buf = &macros.slots[(st.sm_id as usize) % NUM_MACROS];
        if (now.wrapping_sub(st.sm_next_ts) as i32) >= 0 {
            if st.sm_key_down {
                // Release current key and pause 20ms so repeated chars ('ll', 'oo') register cleanly!
                st.sm_key_down = false;
                st.sm_cur_mod = 0;
                st.sm_cur_key = 0;
                st.sm_next_ts = now.wrapping_add(20);
            } else if st.sm_text_rem > 0 && (st.sm_pc as usize) < MACRO_SLOT_SIZE {
                let ch = buf[st.sm_pc as usize];
                st.sm_pc += 1;
                st.sm_text_rem -= 1;
                let (m, k) = ascii_to_hid(ch);
                if m != 0 || k != 0 {
                    st.sm_key_down = true;
                    st.sm_cur_mod = m;
                    st.sm_cur_key = k;
                    st.sm_next_ts = now.wrapping_add(25);
                }
            } else if (st.sm_pc as usize) < MACRO_SLOT_SIZE {
                let op = buf[st.sm_pc as usize];
                st.sm_pc += 1;
                match op {
                    MACRO_OP_TEXT => {
                        if (st.sm_pc as usize) < MACRO_SLOT_SIZE {
                            let len = buf[st.sm_pc as usize];
                            st.sm_pc += 1;
                            st.sm_text_rem = len.min((MACRO_SLOT_SIZE - st.sm_pc as usize) as u8);
                            st.sm_next_ts = now;
                        } else {
                            st.sm_active = false;
                        }
                    }
                    MACRO_OP_DELAY => {
                        if (st.sm_pc as usize) + 1 < MACRO_SLOT_SIZE {
                            let ms = u16::from_le_bytes([
                                buf[st.sm_pc as usize],
                                buf[st.sm_pc as usize + 1],
                            ]) as u32;
                            st.sm_pc += 2;
                            st.sm_next_ts = now.wrapping_add(ms);
                        } else {
                            st.sm_active = false;
                        }
                    }
                    MACRO_OP_TAP => {
                        if (st.sm_pc as usize) + 1 < MACRO_SLOT_SIZE {
                            let m = buf[st.sm_pc as usize];
                            let k = buf[st.sm_pc as usize + 1];
                            st.sm_pc += 2;
                            st.sm_key_down = true;
                            st.sm_cur_mod = m;
                            st.sm_cur_key = k;
                            st.sm_next_ts = now.wrapping_add(35);
                        } else {
                            st.sm_active = false;
                        }
                    }
                    _ => {
                        st.sm_active = false;
                    }
                }
            } else {
                st.sm_active = false;
            }
        }
        if st.sm_active {
            if st.sm_key_down {
                kbd_mod |= st.sm_cur_mod;
                if st.sm_cur_key != 0 {
                    emit_code(
                        st.sm_cur_key,
                        &mut kbd_mod,
                        &mut kbd_keys,
                        &mut kbd_len,
                        &mut consumer,
                        &mut system,
                    );
                }
            }
            need_tick = true;
        }
    }

    // Leader timeout check
    if st.leader_active && now.wrapping_sub(st.leader_ts) >= LEADER_TIMEOUT_MS {
        st.leader_active = false;
        st.leader_len = 0;
    }

    // Active Leader output pulse
    if st.leader_pulse[0] != 0 {
        if (now.wrapping_sub(st.leader_pulse_until) as i32) < 0 {
            let mut k = 0;
            while k < 4 {
                emit_code(
                    st.leader_pulse[k],
                    &mut kbd_mod,
                    &mut kbd_keys,
                    &mut kbd_len,
                    &mut consumer,
                    &mut system,
                );
                k += 1;
            }
            need_tick = true;
        } else {
            st.leader_pulse = [0; 4];
        }
    }

    // Dynamic Macro Playback (45ms down, 25ms gap per step)
    if st.dm_playing {
        let elapsed = now.wrapping_sub(st.dm_play_ts);
        if (st.dm_play_idx as usize) >= (st.dm_len as usize) {
            st.dm_playing = false;
        } else if elapsed < 45 {
            let step_rec = st.dm_steps[st.dm_play_idx as usize];
            kbd_mod |= step_rec.mod_mask;
            emit_code(
                step_rec.key,
                &mut kbd_mod,
                &mut kbd_keys,
                &mut kbd_len,
                &mut consumer,
                &mut system,
            );
            need_tick = true;
        } else if elapsed >= 70 {
            st.dm_play_idx += 1;
            st.dm_play_ts = now;
            if (st.dm_play_idx as usize) >= (st.dm_len as usize) {
                st.dm_playing = false;
            } else {
                need_tick = true;
            }
        } else {
            need_tick = true;
        }
    }

    let mut consumed_oneshot = false;

    i = 0;
    while i < 16 {
        let m = masks[i];
        let down = (eff_buttons & m) != 0;
        let was_down = (st.prev_buttons & m) != 0;
        let eff_slot = if st.swap_hands {
            mirror_slot(slots[i])
        } else {
            slots[i]
        };
        let l0_k0 = read_slot_keys_with_extra(record_micro, extra, defaults, eff_slot, 0, i)[0];
        let extra_has_override = in_locked_extra && {
            let ek = extra.read_slot(st.layer_locked, eff_slot);
            ek[0] != 0 || ek[1] != 0 || ek[2] != 0 || ek[3] != 0
        };
        // Skip active momentary/toggle layer keys (unless overridden on locked L2/L3)
        if (l0_k0 == KC_MO2 && mo2_active)
            || (l0_k0 == KC_MO3 && mo3_active)
            || (!extra_has_override && (l0_k0 == KC_MO1 || l0_k0 == KC_TG1 || l0_k0 == KC_LT1))
        {
            i += 1;
            continue;
        }
        let keys =
            read_slot_keys_with_extra(record_micro, extra, defaults, eff_slot, active_layer, i);
        let bs = &mut st.btns[i];

        // Intercept taps while Leader Key is active
        if st.leader_active && down && !was_down && keys[0] != KC_LEAD {
            st.leader_seq[st.leader_len as usize] = eff_slot;
            st.leader_len += 1;
            st.leader_ts = now;
            if st.leader_len >= 2 {
                st.leader_pulse = resolve_leader_sequence(st.leader_seq[0], st.leader_seq[1]);
                st.leader_pulse_until = now.wrapping_add(PULSE_MS);
                st.leader_active = false;
                st.leader_len = 0;
                if st.leader_pulse[0] != 0 {
                    need_tick = true;
                }
            }
            i += 1;
            continue;
        }

        match keys[0] {
            KC_MO1 | KC_TG1 | KC_LT1 | KC_MO2 | KC_TG2 | KC_MO3 | KC_TG3 | KC_OSL1 | KC_SWAP => {}
            KC_BT1 | KC_BT2 | KC_BT3 | KC_BT4 => {
                if down && !was_down {
                    bt_switch_slot = bt_host_for_keycode(keys[0]);
                }
            }
            KC_LLCK => {
                if down && !was_down {
                    if mo2_active {
                        st.layer_locked = if st.layer_locked == 2 { 0 } else { 2 };
                    } else if mo1_active {
                        st.layer_locked = if st.layer_locked == 1 { 0 } else { 1 };
                    } else if st.layer_locked != 0 {
                        st.layer_locked = 0;
                    }
                }
            }
            KC_KLOCK => {
                if down && !was_down {
                    if st.key_lock_mask != 0 {
                        st.key_lock_mask = 0;
                        st.key_lock_arm = false;
                    } else {
                        st.key_lock_arm = !st.key_lock_arm;
                    }
                }
            }
            KC_LEAD => {
                if down && !was_down {
                    st.leader_active = true;
                    st.leader_len = 0;
                    st.leader_ts = now;
                    need_tick = true;
                }
            }
            KC_DM_REC => {
                if down && !was_down {
                    if st.dm_recording {
                        st.dm_recording = false;
                    } else {
                        st.dm_recording = true;
                        st.dm_len = 0;
                    }
                }
            }
            KC_DM_PLY => {
                if down && !was_down && !st.dm_recording && st.dm_len > 0 {
                    st.dm_playing = true;
                    st.dm_play_idx = 0;
                    st.dm_play_ts = now;
                    need_tick = true;
                }
            }
            KC_OSM => {
                if down && !was_down && (0xE0..=0xE7).contains(&keys[1]) {
                    let bit = 1u8 << (keys[1] - 0xE0);
                    if (st.osm_locked & bit) != 0 {
                        st.osm_locked &= !bit;
                        st.osm_mods &= !bit;
                    } else if (st.osm_mods & bit) != 0 {
                        // Second tap locks the modifier!
                        st.osm_locked |= bit;
                    } else {
                        st.osm_mods |= bit;
                    }
                }
            }
            KC_REP => {
                if down {
                    let mut k = 0;
                    while k < 4 {
                        emit_code(
                            st.last_repeat[k],
                            &mut kbd_mod,
                            &mut kbd_keys,
                            &mut kbd_len,
                            &mut consumer,
                            &mut system,
                        );
                        k += 1;
                    }
                }
            }
            KC_MT => {
                // Mod-Tap: [0xF7, mod_code (0xE0..0xE7), tap_key, 0]
                let mod_code = keys[1];
                let tap_key = keys[2];
                match bs.phase {
                    TdPhase::Idle => {
                        if down && !was_down {
                            bs.phase = TdPhase::Down1;
                            bs.ts = now;
                        }
                    }
                    TdPhase::Down1 => {
                        if !down {
                            bs.pulse_code = tap_key;
                            bs.pulse_mod = 0;
                            bs.pulse_until = now.wrapping_add(PULSE_MS);
                            bs.phase = TdPhase::Idle;
                            consumed_oneshot = true;
                        } else if now.wrapping_sub(bs.ts) >= TAP_HOLD_MS || (eff_buttons & !m) != 0
                        {
                            bs.phase = TdPhase::Holding;
                            emit_code(
                                mod_code,
                                &mut kbd_mod,
                                &mut kbd_keys,
                                &mut kbd_len,
                                &mut consumer,
                                &mut system,
                            );
                        }
                    }
                    TdPhase::Holding => {
                        if down {
                            emit_code(
                                mod_code,
                                &mut kbd_mod,
                                &mut kbd_keys,
                                &mut kbd_len,
                                &mut consumer,
                                &mut system,
                            );
                        } else {
                            bs.phase = TdPhase::Idle;
                        }
                    }
                    _ => {
                        bs.phase = TdPhase::Idle;
                    }
                }
            }
            KC_TD => {
                let tap1 = keys[1];
                let tap2 = keys[2];
                let hold = keys[3];
                match bs.phase {
                    TdPhase::Idle => {
                        if down && !was_down {
                            bs.phase = TdPhase::Down1;
                            bs.ts = now;
                        }
                    }
                    TdPhase::Down1 => {
                        if !down {
                            if tap2 == 0 {
                                bs.pulse_code = tap1;
                                bs.pulse_mod = 0;
                                bs.pulse_until = now.wrapping_add(PULSE_MS);
                                bs.phase = TdPhase::Idle;
                                consumed_oneshot = true;
                            } else {
                                bs.phase = TdPhase::WaitDouble;
                                bs.ts = now;
                            }
                        } else if hold != 0 && now.wrapping_sub(bs.ts) >= TAP_HOLD_MS {
                            bs.phase = TdPhase::Holding;
                        }
                    }
                    TdPhase::WaitDouble => {
                        if down && !was_down {
                            bs.pulse_code = tap2;
                            bs.pulse_mod = 0;
                            bs.pulse_until = now.wrapping_add(PULSE_MS);
                            bs.phase = TdPhase::Down2;
                            consumed_oneshot = true;
                        } else if now.wrapping_sub(bs.ts) >= DOUBLE_TAP_WINDOW_MS {
                            bs.pulse_code = tap1;
                            bs.pulse_mod = 0;
                            bs.pulse_until = now.wrapping_add(PULSE_MS);
                            bs.phase = TdPhase::Idle;
                            consumed_oneshot = true;
                        }
                    }
                    TdPhase::Down2 => {
                        if !down {
                            bs.phase = TdPhase::Idle;
                        }
                    }
                    TdPhase::Holding => {
                        if down {
                            emit_code(
                                hold,
                                &mut kbd_mod,
                                &mut kbd_keys,
                                &mut kbd_len,
                                &mut consumer,
                                &mut system,
                            );
                        } else {
                            bs.phase = TdPhase::Idle;
                        }
                    }
                }
            }
            _ if (KC_M0..=KC_M7).contains(&keys[0]) => {
                if down && !was_down {
                    st.sm_active = true;
                    st.sm_id = keys[0] - KC_M0;
                    st.sm_pc = 0;
                    st.sm_text_rem = 0;
                    st.sm_key_down = false;
                    st.sm_cur_mod = 0;
                    st.sm_cur_key = 0;
                    st.sm_next_ts = now;
                    need_tick = true;
                }
            }
            _ if slots[i] == 13 && keys[0] != 0 => {
                // Heart (♥, slot 13) power-button guard: tap-only (< 350 ms)
                if down && !was_down {
                    st.heart_down_ts = now;
                    st.heart_held_long = false;
                } else if down {
                    if now.wrapping_sub(st.heart_down_ts) >= HEART_TAP_MAX_MS {
                        st.heart_held_long = true;
                    }
                } else if !down && was_down {
                    if !st.heart_held_long && now.wrapping_sub(st.heart_down_ts) < HEART_TAP_MAX_MS
                    {
                        bs.pulse_code = keys[0];
                        bs.pulse_mod = if keys[1] != 0 { keys[1] } else { 0 };
                        bs.pulse_until = now.wrapping_add(PULSE_MS);
                    }
                    st.heart_down_ts = 0;
                    st.heart_held_long = false;
                }
            }
            _ if down => {
                let mut k = 0;
                while k < 4 {
                    let c = keys[k];
                    match c {
                        KC_MS_UP => ms_up = true,
                        KC_MS_DOWN => ms_down = true,
                        KC_MS_LEFT => ms_left = true,
                        KC_MS_RIGHT => ms_right = true,
                        KC_MS_BTN1 => ms_btns |= 0x01,
                        KC_MS_BTN2 => ms_btns |= 0x02,
                        KC_MS_BTN3 => ms_btns |= 0x04,
                        KC_MS_WH_UP => ms_wh_up = true,
                        KC_MS_WH_DN => ms_wh_dn = true,
                        KC_MS_WH_L => ms_wh_l = true,
                        KC_MS_WH_R => ms_wh_r = true,
                        KC_MS_SLOW => ms_slow = true,
                        KC_MS_FAST => ms_fast = true,
                        _ => emit_code(
                            c,
                            &mut kbd_mod,
                            &mut kbd_keys,
                            &mut kbd_len,
                            &mut consumer,
                            &mut system,
                        ),
                    }
                    k += 1;
                }
                if !was_down && keys[0] != 0 && !is_mouse_code(keys[0]) {
                    st.last_repeat = keys;
                    consumed_oneshot = true;
                    // Record into Dynamic Macro if recording!
                    if st.dm_recording && (st.dm_len as usize) < MAX_DM_STEPS {
                        let mut rec_mod = 0u8;
                        let mut rec_key = 0u8;
                        let mut r = 0;
                        while r < 4 {
                            let c = keys[r];
                            if (0xE0..=0xE7).contains(&c) {
                                rec_mod |= 1u8 << (c - 0xE0);
                            } else if c != 0 && rec_key == 0 {
                                rec_key = c;
                            }
                            r += 1;
                        }
                        if rec_key != 0 {
                            st.dm_steps[st.dm_len as usize] = DmStep {
                                mod_mask: rec_mod | kbd_mod,
                                key: rec_key,
                            };
                            st.dm_len += 1;
                        }
                    }
                }
            }
            _ => {}
        }

        if bs.pulse_code != 0 {
            if (now.wrapping_sub(bs.pulse_until) as i32) < 0 {
                if bs.pulse_mod != 0 {
                    emit_code(
                        bs.pulse_mod,
                        &mut kbd_mod,
                        &mut kbd_keys,
                        &mut kbd_len,
                        &mut consumer,
                        &mut system,
                    );
                }
                emit_code(
                    bs.pulse_code,
                    &mut kbd_mod,
                    &mut kbd_keys,
                    &mut kbd_len,
                    &mut consumer,
                    &mut system,
                );
            } else {
                bs.pulse_code = 0;
                bs.pulse_mod = 0;
            }
        }

        if bs.phase != TdPhase::Idle || bs.pulse_code != 0 {
            need_tick = true;
        }

        i += 1;
    }

    // Key Override: Shift + Backspace (0x2A) -> Delete (0x4C)
    if (kbd_mod & 0x22) != 0 {
        let mut j = 0;
        while j < kbd_len {
            if kbd_keys[j] == 0x2A {
                kbd_keys[j] = 0x4C;
                kbd_mod &= !0x22;
            }
            j += 1;
        }
    }

    // Consume One-Shot Modifiers & One-Shot Layer after a real keypress
    if consumed_oneshot {
        st.osm_mods = 0;
        st.osl1_active = false;
    }

    // 5. Kinetic Mouse Physics (time-integrated + sub-pixel accumulator for silky-smooth BT motion)
    let mut mouse_dx: i8 = 0;
    let mut mouse_dy: i8 = 0;
    let mut mouse_wheel: i8 = 0;
    let mut mouse_pan: i8 = 0;

    let any_mouse_dir = ms_up || ms_down || ms_left || ms_right;
    let dt_ms = now.wrapping_sub(st.mouse_last_ts);
    if any_mouse_dir || st.mouse_vx != 0 || st.mouse_vy != 0 {
        if dt_ms >= 8 || st.mouse_last_ts == 0 {
            let dt: i32 = if st.mouse_last_ts == 0 || dt_ms > 40 {
                10
            } else {
                dt_ms as i32
            };
            st.mouse_last_ts = now;

            // Velocities in 1/64 px per 10ms (64 = 1 px per 10ms = 100 px/sec)
            let init_v: i32 = if ms_slow {
                48
            } else if ms_fast {
                192
            } else {
                96
            };
            let accel_per_10ms: i32 = if ms_slow {
                18
            } else if ms_fast {
                120
            } else {
                52
            };
            let max_v: i32 = if ms_slow {
                220
            } else if ms_fast {
                1280
            } else {
                700
            };
            let step_a: i32 = (accel_per_10ms * dt) / 10;

            // X velocity
            if ms_right && !ms_left {
                let base = if st.mouse_vx < init_v as i16 {
                    init_v
                } else {
                    st.mouse_vx as i32 + step_a
                };
                st.mouse_vx = clamp_i16(base, -max_v as i16, max_v as i16);
            } else if ms_left && !ms_right {
                let base = if st.mouse_vx > -(init_v as i16) {
                    -init_v
                } else {
                    st.mouse_vx as i32 - step_a
                };
                st.mouse_vx = clamp_i16(base, -max_v as i16, max_v as i16);
            } else {
                st.mouse_vx = ((st.mouse_vx as i32 * 5) / 8) as i16;
                if st.mouse_vx.abs() < 24 {
                    st.mouse_vx = 0;
                    st.mouse_rem_x = 0;
                }
            }

            // Y velocity
            if ms_down && !ms_up {
                let base = if st.mouse_vy < init_v as i16 {
                    init_v
                } else {
                    st.mouse_vy as i32 + step_a
                };
                st.mouse_vy = clamp_i16(base, -max_v as i16, max_v as i16);
            } else if ms_up && !ms_down {
                let base = if st.mouse_vy > -(init_v as i16) {
                    -init_v
                } else {
                    st.mouse_vy as i32 - step_a
                };
                st.mouse_vy = clamp_i16(base, -max_v as i16, max_v as i16);
            } else {
                st.mouse_vy = ((st.mouse_vy as i32 * 5) / 8) as i16;
                if st.mouse_vy.abs() < 24 {
                    st.mouse_vy = 0;
                    st.mouse_rem_y = 0;
                }
            }

            // Sub-pixel time integration: prevents jitter when BT poll interval varies
            let acc_x = st.mouse_rem_x as i32 + (st.mouse_vx as i32 * dt) / 10;
            let acc_y = st.mouse_rem_y as i32 + (st.mouse_vy as i32 * dt) / 10;
            let dx_i = acc_x / 64;
            let dy_i = acc_y / 64;
            st.mouse_rem_x = (acc_x - dx_i * 64) as i16;
            st.mouse_rem_y = (acc_y - dy_i * 64) as i16;
            mouse_dx = clamp_i16(dx_i, -127, 127) as i8;
            mouse_dy = clamp_i16(dy_i, -127, 127) as i8;
        }
        need_tick = true;
    }

    if ms_wh_up || ms_wh_dn || ms_wh_l || ms_wh_r {
        if now.wrapping_sub(st.mouse_scroll_ts) >= 75 || st.mouse_scroll_ts == 0 {
            st.mouse_scroll_ts = now;
            if ms_wh_up {
                mouse_wheel = 1;
            } else if ms_wh_dn {
                mouse_wheel = -1;
            }
            if ms_wh_r {
                mouse_pan = 1;
            } else if ms_wh_l {
                mouse_pan = -1;
            }
        }
        need_tick = true;
    }

    st.prev_buttons = base_eff;
    if consumer != 0 || system != 0 || ms_btns != 0 {
        need_tick = true;
    }

    // 6. Emit HID Report (Mouse -> Consumer -> System -> Keyboard)
    let mut report = [0u8; 10];
    let mouse_event = mouse_dx != 0
        || mouse_dy != 0
        || mouse_wheel != 0
        || mouse_pan != 0
        || ms_btns != st.last_mouse_btns;

    let report_len = if mouse_event && transport == 2 {
        st.last_mouse_btns = ms_btns;
        // Bluetooth HID Mouse Report (Report ID 0x02): [0xA1, 0x02, btns, dx, dy, wheel, pan] (7 bytes)
        report[0] = 0xA1;
        report[1] = 0x02;
        report[2] = ms_btns;
        report[3] = mouse_dx as u8;
        report[4] = mouse_dy as u8;
        report[5] = mouse_wheel as u8;
        report[6] = mouse_pan as u8;
        7
    } else if consumer != st.last_consumer {
        st.last_consumer = consumer;
        if transport == 1 {
            report[0] = 0x03;
            report[1] = (consumer & 0xFF) as u8;
            report[2] = (consumer >> 8) as u8;
            5
        } else {
            report[0] = 0xA1;
            report[1] = 0x03;
            report[2] = (consumer & 0xFF) as u8;
            report[3] = (consumer >> 8) as u8;
            4
        }
    } else if system != st.last_system {
        st.last_system = system;
        if transport == 1 {
            report[0] = 0x04;
            report[1] = system;
            2
        } else {
            report[0] = 0xA1;
            report[1] = 0x04;
            report[2] = system;
            3
        }
    } else if transport == 2 {
        report[0] = 0xA1;
        report[1] = 0x01;
        report[2] = kbd_mod;
        report[3] = 0;
        let mut k = 0;
        while k < 6 {
            report[4 + k] = kbd_keys[k];
            k += 1;
        }
        10
    } else {
        report[0] = kbd_mod;
        report[1] = 0;
        let mut k = 0;
        while k < 6 {
            report[2 + k] = kbd_keys[k];
            k += 1;
        }
        8
    };

    TickOutput {
        report,
        report_len,
        need_tick,
        led_refresh,
        bt_switch_slot,
    }
}

// ============================================================================
// Live VIA Raw HID Protocol (UsagePage 0xFF60, Report ID 0x05, 32B payload)
// ============================================================================
pub const VIA_CMD_INFO: u8 = 0x01;
pub const VIA_CMD_READ: u8 = 0x02;
pub const VIA_CMD_WRITE: u8 = 0x03;
pub const VIA_CMD_COMMIT: u8 = 0x04;
pub const VIA_CMD_SET_BTN: u8 = 0x05;
pub const VIA_CMD_MACRO_READ: u8 = 0x06;
pub const VIA_CMD_MACRO_WRITE: u8 = 0x07;
pub const VIA_CMD_MACRO_COMMIT: u8 = 0x08;
pub const VIA_CMD_EXTRA_READ: u8 = 0x09;
pub const VIA_CMD_EXTRA_WRITE: u8 = 0x0A;
pub const VIA_CMD_EXTRA_COMMIT: u8 = 0x0B;

pub const VIA_STATUS_BATTERY_VALID: u8 = 0x01;
pub const VIA_STATUS_CHARGING: u8 = 0x02;
pub const VIA_STATUS_SLOT_VALID: u8 = 0x04;
pub const VIA_STATUS_4LAYERS: u8 = 0x08;

/// Live runtime telemetry reported in `VIA_CMD_INFO` bytes 8..=10.
#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
pub struct ViaTelemetry {
    /// Active Multi-Host Bluetooth slot (`1..=4`), or `0` if unavailable.
    pub bt_slot: u8,
    /// Battery percentage (`1..=100`), or `0` if not yet sampled.
    pub battery_pct: u8,
    /// True when USB power / charging is active.
    pub charging: bool,
}

/// Process a 32-byte Live VIA Raw HID request against `record_micro` (and optionally `macros`).
/// Returns `(Some(reply_32b), should_save_record, should_save_macros)`.
pub fn via_handle_packet(req: &[u8; 32], record: &mut [u8; 180]) -> (Option<[u8; 32]>, bool) {
    let mut dummy = MacroStore::new();
    let (rep, save_rec, _) =
        via_handle_packet_with_telemetry(req, record, &mut dummy, ViaTelemetry::default());
    (rep, save_rec)
}

pub fn via_handle_packet_full(
    req: &[u8; 32],
    record: &mut [u8; 180],
    macros: &mut MacroStore,
) -> (Option<[u8; 32]>, bool, bool) {
    via_handle_packet_with_telemetry(req, record, macros, ViaTelemetry::default())
}

pub fn via_handle_packet_with_telemetry(
    req: &[u8; 32],
    record: &mut [u8; 180],
    macros: &mut MacroStore,
    telemetry: ViaTelemetry,
) -> (Option<[u8; 32]>, bool, bool) {
    let mut dummy_extra = ExtraLayersStore::new();
    let (rep, save_rec, save_mac, _) =
        via_handle_packet_v2(req, record, &mut dummy_extra, macros, telemetry);
    (rep, save_rec, save_mac)
}

/// Full Live VIA handler supporting 4 editable layers (`record` + `extra`), macros, and telemetry.
/// Returns `(reply, should_save_record, should_save_macros, should_save_extra_layers)`.
pub fn via_handle_packet_v2(
    req: &[u8; 32],
    record: &mut [u8; 180],
    extra: &mut ExtraLayersStore,
    macros: &mut MacroStore,
    telemetry: ViaTelemetry,
) -> (Option<[u8; 32]>, bool, bool, bool) {
    let cmd = req[0];
    let mut rep = [0u8; 32];
    rep[0] = cmd;

    match cmd {
        VIA_CMD_INFO => {
            // MicroMod signature 'M','M', then the version (major, minor)
            rep[1] = b'M';
            rep[2] = b'M';
            rep[3] = VERSION_MAJOR;
            rep[4] = VERSION_MINOR;
            rep[5] = record[0x03]; // disable_sleep
            rep[6] = record[0x58]; // stealth_led
            rep[7] = NUM_MACROS as u8;
            let mut flags = VIA_STATUS_4LAYERS;
            if (1..=4).contains(&telemetry.bt_slot) {
                rep[8] = telemetry.bt_slot;
                flags |= VIA_STATUS_SLOT_VALID;
            }
            if (1..=100).contains(&telemetry.battery_pct) {
                rep[9] = telemetry.battery_pct;
                flags |= VIA_STATUS_BATTERY_VALID;
            }
            if telemetry.charging {
                flags |= VIA_STATUS_CHARGING;
            }
            rep[10] = flags;
            (Some(rep), false, false, false)
        }
        VIA_CMD_READ => {
            let off = req[1] as usize;
            let len = (req[2] as usize).min(24);
            if off >= 180 {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            let actual = len.min(180 - off);
            rep[1] = off as u8;
            rep[2] = actual as u8;
            let mut i = 0;
            while i < actual {
                rep[4 + i] = record[off + i];
                i += 1;
            }
            (Some(rep), false, false, false)
        }
        VIA_CMD_WRITE => {
            let off = req[1] as usize;
            let len = (req[2] as usize).min(24);
            if off >= 180 {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            let actual = len.min(180 - off);
            let mut i = 0;
            while i < actual {
                record[off + i] = req[4 + i];
                i += 1;
            }
            rep[1] = off as u8;
            rep[2] = actual as u8;
            rep[3] = 0;
            (Some(rep), false, false, false)
        }
        VIA_CMD_COMMIT => {
            rep[1] = 0;
            (Some(rep), true, false, false)
        }
        VIA_CMD_SET_BTN => {
            let layer = req[1];
            let slot = req[2] as usize;
            if slot >= 20 || layer > 3 {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            if layer >= 2 {
                extra.magic = EXTRA_LAYERS_FLASH_MAGIC;
                let idx = (layer - 2) as usize;
                let base = slot * 4;
                let mut j = 0;
                while j < 4 {
                    extra.layers[idx][base + j] = req[4 + j];
                    j += 1;
                }
            } else {
                let magic = FLAG_ENABLE.to_le_bytes();
                let mut k = 0;
                while k < 4 {
                    record[0x04 + k] = magic[k];
                    record[0x08 + k] = magic[k];
                    if layer == 1 {
                        record[0x5C + k] = magic[k];
                        record[0x60 + k] = magic[k];
                    }
                    k += 1;
                }
                let base = if layer == 1 {
                    0x64 + slot * 4
                } else {
                    0x0C + slot * 4
                };
                let mut j = 0;
                while j < 4 {
                    record[base + j] = req[4 + j];
                    j += 1;
                }
            }
            rep[1] = layer;
            rep[2] = slot as u8;
            rep[3] = 0;
            (Some(rep), false, false, false)
        }
        VIA_CMD_MACRO_READ => {
            let id = req[1] as usize;
            let off = req[2] as usize;
            let len = (req[3] as usize).min(24);
            if id >= NUM_MACROS || off >= MACRO_SLOT_SIZE {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            let actual = len.min(MACRO_SLOT_SIZE - off);
            rep[1] = id as u8;
            rep[2] = off as u8;
            rep[3] = actual as u8;
            let mut i = 0;
            while i < actual {
                rep[4 + i] = macros.slots[id][off + i];
                i += 1;
            }
            (Some(rep), false, false, false)
        }
        VIA_CMD_MACRO_WRITE => {
            let id = req[1] as usize;
            let off = req[2] as usize;
            let len = (req[3] as usize).min(24);
            if id >= NUM_MACROS || off >= MACRO_SLOT_SIZE {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            let actual = len.min(MACRO_SLOT_SIZE - off);
            let mut i = 0;
            while i < actual {
                macros.slots[id][off + i] = req[4 + i];
                i += 1;
            }
            rep[1] = id as u8;
            rep[2] = off as u8;
            rep[3] = 0;
            (Some(rep), false, false, false)
        }
        VIA_CMD_MACRO_COMMIT => {
            macros.magic = MACRO_FLASH_MAGIC;
            rep[1] = 0;
            (Some(rep), false, true, false)
        }
        VIA_CMD_EXTRA_READ => {
            let idx = req[1] as usize;
            let off = req[2] as usize;
            let len = (req[3] as usize).min(24);
            if idx >= EXTRA_LAYER_COUNT || off >= EXTRA_LAYER_SIZE {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            let actual = len.min(EXTRA_LAYER_SIZE - off);
            rep[1] = idx as u8;
            rep[2] = off as u8;
            rep[3] = actual as u8;
            let mut i = 0;
            while i < actual {
                rep[4 + i] = extra.layers[idx][off + i];
                i += 1;
            }
            (Some(rep), false, false, false)
        }
        VIA_CMD_EXTRA_WRITE => {
            let idx = req[1] as usize;
            let off = req[2] as usize;
            let len = (req[3] as usize).min(24);
            if idx >= EXTRA_LAYER_COUNT || off >= EXTRA_LAYER_SIZE {
                rep[3] = 0xFF;
                return (Some(rep), false, false, false);
            }
            let actual = len.min(EXTRA_LAYER_SIZE - off);
            extra.magic = EXTRA_LAYERS_FLASH_MAGIC;
            let mut i = 0;
            while i < actual {
                extra.layers[idx][off + i] = req[4 + i];
                i += 1;
            }
            rep[1] = idx as u8;
            rep[2] = off as u8;
            rep[3] = 0;
            (Some(rep), false, false, false)
        }
        VIA_CMD_EXTRA_COMMIT => {
            extra.magic = EXTRA_LAYERS_FLASH_MAGIC;
            rep[1] = 0;
            (Some(rep), false, false, true)
        }
        _ => (None, false, false, false),
    }
}
