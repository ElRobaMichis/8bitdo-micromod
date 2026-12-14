use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

// BLE GATT service and characteristic UUIDs for the 8BitDo Micro configuration.
// The digits are grouped like a written UUID (8-4-4-4-12), not in equal groups.
#[allow(clippy::unusual_byte_groupings)]
pub const SERVICE_FF10: u128 = 0x0000ff10_0000_1000_8000_00805f9b34fb;
#[allow(clippy::unusual_byte_groupings)]
pub const CHAR_FF13: u128 = 0x0000ff13_0000_1000_8000_00805f9b34fb;
#[allow(clippy::unusual_byte_groupings)]
pub const SERVICE_FF20: u128 = 0x0000ff20_0000_1000_8000_00805f9b34fb;
#[allow(clippy::unusual_byte_groupings)]
pub const CHAR_FF23: u128 = 0x0000ff23_0000_1000_8000_00805f9b34fb;

/// Default BLE advertised local name of the 8BitDo Micro in config/advertising mode.
pub const BLE_ADV_NAME: &str = "80EL";
/// 8BitDo Bluetooth MAC OUI prefix.
pub const OUI_PREFIX: &str = "E4:17:D8";

/// Total size of `record_micro` in bytes.
pub const CONFIG_SIZE: usize = 180; // 0xB4
/// Maximum payload bytes per chunk (`MAX_ATT_MTU(63) - 18 = 45`).
pub const MAX_CHUNK_LEN: usize = 45;

/// Magic flag enabling custom K-Mode mappings (`2020-09-11`).
pub const FLAG_ENABLE: u32 = 0x2020_0911;

/// Packet command opcodes.
pub const CMD_WRITE_CONFIG: u16 = 0x0001;
pub const CMD_READ_CONFIG: u16 = 0x0002;
pub const CMD_SAVE_CONFIG: u16 = 0x0006;
pub const SUBCMD_SAVE_CONFIG: u16 = 0x005B;
pub const CMD_READ_VERSION: u16 = 0x000B;
pub const VERSION_OFFSET: u32 = 0x0101_7040;

/// CRC-16/MODBUS (poly 0xA001, init 0xFFFF), verified byte-for-byte against 8BitDo Micro v1.04.
pub fn crc16_modbus(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &b in data {
        crc ^= b as u16;
        for _ in 0..8 {
            if (crc & 1) != 0 {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    crc
}

/// Build an outbound 8BitDo Micro BLE packet (`0x04` prefix + 16-byte header + payload).
pub fn build_packet(
    cmd: u16,
    subcmd: u16,
    chunk_len: u32,
    total_len: u32,
    offset: u32,
    payload: &[u8],
) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(17 + payload.len());
    pkt.push(0x04);
    pkt.extend_from_slice(&cmd.to_le_bytes());
    pkt.extend_from_slice(&subcmd.to_le_bytes());

    // Bytes [4..8] of header: lower 16 bits = chunk_len, upper 16 bits = CRC16(payload) when payload present.
    let len_lo = (chunk_len & 0xFFFF) as u16;
    let crc_hi = if !payload.is_empty() {
        crc16_modbus(payload)
    } else {
        ((chunk_len >> 16) & 0xFFFF) as u16
    };
    pkt.extend_from_slice(&len_lo.to_le_bytes());
    pkt.extend_from_slice(&crc_hi.to_le_bytes());

    pkt.extend_from_slice(&total_len.to_le_bytes());
    pkt.extend_from_slice(&offset.to_le_bytes());
    pkt.extend_from_slice(payload);
    pkt
}

/// Parsed inbound response packet from `0xFF13` notifications (16-byte header + payload).
#[allow(dead_code)]
#[derive(Debug, Clone)]
pub struct ResponsePacket {
    pub pkt_type: u16,
    pub cmd: u16,
    pub chunk_len: u16,
    pub crc16: u16,
    pub total_len: u32,
    pub offset: u32,
    pub payload: Vec<u8>,
}

impl ResponsePacket {
    pub fn parse(raw: &[u8]) -> Result<Self, String> {
        if raw.len() < 16 {
            return Err(format!("Response too short: {} bytes", raw.len()));
        }
        let pkt_type = u16::from_le_bytes([raw[0], raw[1]]);
        let cmd = u16::from_le_bytes([raw[2], raw[3]]);
        let chunk_len = u16::from_le_bytes([raw[4], raw[5]]);
        let crc16 = u16::from_le_bytes([raw[6], raw[7]]);
        let total_len = u32::from_le_bytes([raw[8], raw[9], raw[10], raw[11]]);
        let offset = u32::from_le_bytes([raw[12], raw[13], raw[14], raw[15]]);
        let payload = raw[16..].to_vec();
        Ok(Self {
            pkt_type,
            cmd,
            chunk_len,
            crc16,
            total_len,
            offset,
            payload,
        })
    }

    pub fn verify_crc(&self) -> bool {
        if self.payload.is_empty() {
            return true;
        }
        crc16_modbus(&self.payload) == self.crc16
    }
}

/// Physical buttons on the 8BitDo Micro and their exact slot index in `record_micro[0x0C..0x5C]`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Button {
    A,
    B,
    X,
    Y,
    L,
    R,
    L2,
    R2,
    Minus,
    Plus,
    Star,
    Heart,
    Up,
    Down,
    Left,
    Right,
}

impl Button {
    pub const ALL: [Button; 16] = [
        Button::Up,
        Button::Down,
        Button::Left,
        Button::Right,
        Button::A,
        Button::B,
        Button::X,
        Button::Y,
        Button::L,
        Button::L2,
        Button::R,
        Button::R2,
        Button::Minus,
        Button::Plus,
        Button::Star,
        Button::Heart,
    ];

    pub fn slot_index(self) -> usize {
        match self {
            Button::A => 0,
            Button::B => 1,
            Button::X => 2,
            Button::Y => 3,
            Button::L => 4,
            Button::R => 5,
            Button::L2 => 6,
            Button::R2 => 7,
            Button::Minus => 10,
            Button::Plus => 11,
            Button::Star => 12,
            Button::Heart => 13,
            Button::Up => 14,
            Button::Down => 15,
            Button::Left => 16,
            Button::Right => 17,
        }
    }

    pub fn factory_default_hid(self) -> u8 {
        match self {
            Button::A => 0x0A,     // g
            Button::B => 0x0D,     // j
            Button::X => 0x0B,     // h
            Button::Y => 0x0C,     // i
            Button::L => 0x0E,     // k
            Button::R => 0x10,     // m
            Button::L2 => 0x0F,    // l
            Button::R2 => 0x15,    // r
            Button::Minus => 0x11, // n
            Button::Plus => 0x12,  // o
            Button::Star => 0x00,  // unmapped by default
            Button::Heart => 0x16, // s
            Button::Up => 0x06,    // c
            Button::Down => 0x07,  // d
            Button::Left => 0x08,  // e
            Button::Right => 0x09, // f
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Button::A => "A",
            Button::B => "B",
            Button::X => "X",
            Button::Y => "Y",
            Button::L => "L",
            Button::R => "R",
            Button::L2 => "L2",
            Button::R2 => "R2",
            Button::Minus => "Minus (-)",
            Button::Plus => "Plus (+)",
            Button::Star => "Star (★)",
            Button::Heart => "Heart (♥)",
            Button::Up => "D-Pad Up",
            Button::Down => "D-Pad Down",
            Button::Left => "D-Pad Left",
            Button::Right => "D-Pad Right",
        }
    }
}

/// High-level profile representation serialized to/from JSON and 180-byte `record_micro`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MicroProfile {
    pub name: String,
    pub disable_sleep: bool,
    #[serde(default)]
    pub stealth_led: bool,
    pub custom_enabled: bool,
    /// Layer 0: Up to 4 keycodes per button (e.g. `["LCtrl", "Z"]` or `["TapDance", "PlayPause", "Next", "Mute"]`).
    pub buttons: BTreeMap<Button, Vec<String>>,
    /// Layer 1 (MicroMod only): Optional secondary QMK layer stored in `record_micro[0x5C..0xB4]`.
    #[serde(default)]
    pub layer1: BTreeMap<Button, Vec<String>>,
}

impl MicroProfile {
    pub fn from_raw(raw: &[u8]) -> Result<Self, String> {
        if raw.len() != CONFIG_SIZE {
            return Err(format!("Expected {} bytes, got {}", CONFIG_SIZE, raw.len()));
        }
        let disable_sleep = raw[0x03] != 0;
        let stealth_led = raw[0x58] != 0;
        let flag = u32::from_le_bytes([raw[0x04], raw[0x05], raw[0x06], raw[0x07]]);
        let flag_l1 = u32::from_le_bytes([raw[0x5C], raw[0x5D], raw[0x5E], raw[0x5F]]);
        let custom_enabled = flag == FLAG_ENABLE;

        let mut buttons = BTreeMap::new();
        let mut layer1 = BTreeMap::new();
        for btn in Button::ALL {
            let base = 0x0C + btn.slot_index() * 4;
            let mut keys = Vec::new();
            for &code in &raw[base..base + 4] {
                if code != 0 {
                    keys.push(hid_code_to_name(code));
                }
            }
            if !custom_enabled && keys.is_empty() {
                keys.push(hid_code_to_name(btn.factory_default_hid()));
            }
            buttons.insert(btn, keys);

            if flag_l1 == FLAG_ENABLE {
                let base1 = 0x64 + btn.slot_index() * 4;
                let mut k1 = Vec::new();
                for &code in &raw[base1..base1 + 4] {
                    if code != 0 {
                        k1.push(hid_code_to_name(code));
                    }
                }
                if !k1.is_empty() {
                    layer1.insert(btn, k1);
                }
            }
        }

        Ok(Self {
            name: if custom_enabled {
                "Custom Profile".into()
            } else {
                "Factory Default".into()
            },
            disable_sleep,
            stealth_led,
            custom_enabled,
            buttons,
            layer1,
        })
    }

    pub fn to_raw(&self) -> Result<[u8; CONFIG_SIZE], String> {
        let mut raw = [0u8; CONFIG_SIZE];
        raw[0x03] = if self.disable_sleep { 1 } else { 0 };
        raw[0x58] = if self.stealth_led { 1 } else { 0 };
        if self.custom_enabled {
            raw[0x04..0x08].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
            raw[0x08..0x0C].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
            for (btn, key_names) in &self.buttons {
                if key_names.len() > 4 {
                    return Err(format!(
                        "Button {:?} has {} keys, max is 4",
                        btn,
                        key_names.len()
                    ));
                }
                let base = 0x0C + btn.slot_index() * 4;
                for (i, name) in key_names.iter().enumerate() {
                    let code = name_to_hid_code(name)
                        .ok_or_else(|| format!("Unknown HID key name: {:?}", name))?;
                    raw[base + i] = code;
                }
            }
            if !self.layer1.is_empty() {
                raw[0x5C..0x60].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
                raw[0x60..0x64].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
                for (btn, key_names) in &self.layer1 {
                    if key_names.len() > 4 {
                        return Err(format!(
                            "Layer 1 button {:?} has {} keys, max is 4",
                            btn,
                            key_names.len()
                        ));
                    }
                    let base = 0x64 + btn.slot_index() * 4;
                    for (i, name) in key_names.iter().enumerate() {
                        let code = name_to_hid_code(name)
                            .ok_or_else(|| format!("Unknown HID key name: {:?}", name))?;
                        raw[base + i] = code;
                    }
                }
            }
        }
        Ok(raw)
    }
}

/// Convert a human-readable key name (or hex like `0x80`) to USB HID Usage Page 0x07 code.
pub fn name_to_hid_code(name: &str) -> Option<u8> {
    let s = name.trim();
    if let Some(hex) = s.strip_prefix("0x").or_else(|| s.strip_prefix("0X")) {
        return u8::from_str_radix(hex, 16).ok();
    }
    match s.to_ascii_lowercase().as_str() {
        "none" | "null" => Some(0x00),
        "a" => Some(0x04),
        "b" => Some(0x05),
        "c" => Some(0x06),
        "d" => Some(0x07),
        "e" => Some(0x08),
        "f" => Some(0x09),
        "g" => Some(0x0A),
        "h" => Some(0x0B),
        "i" => Some(0x0C),
        "j" => Some(0x0D),
        "k" => Some(0x0E),
        "l" => Some(0x0F),
        "m" => Some(0x10),
        "n" => Some(0x11),
        "o" => Some(0x12),
        "p" => Some(0x13),
        "q" => Some(0x14),
        "r" => Some(0x15),
        "s" => Some(0x16),
        "t" => Some(0x17),
        "u" => Some(0x18),
        "v" => Some(0x19),
        "w" => Some(0x1A),
        "x" => Some(0x1B),
        "y" => Some(0x1C),
        "z" => Some(0x1D),
        "1" => Some(0x1E),
        "2" => Some(0x1F),
        "3" => Some(0x20),
        "4" => Some(0x21),
        "5" => Some(0x22),
        "6" => Some(0x23),
        "7" => Some(0x24),
        "8" => Some(0x25),
        "9" => Some(0x26),
        "0" => Some(0x27),
        "enter" | "return" => Some(0x28),
        "esc" | "escape" => Some(0x29),
        "backspace" | "bksp" => Some(0x2A),
        "tab" => Some(0x2B),
        "space" | "spacebar" => Some(0x2C),
        "-" | "minus" | "sub" => Some(0x2D),
        "=" | "equal" | "equals" => Some(0x2E),
        "[" | "lbracket" | "leftbracket" => Some(0x2F),
        "]" | "rbracket" | "rightbracket" => Some(0x30),
        "\\" | "backslash" => Some(0x31),
        ";" | "semicolon" => Some(0x33),
        "'" | "quote" => Some(0x34),
        "`" | "grave" | "tilde" => Some(0x35),
        "," | "comma" => Some(0x36),
        "." | "dot" | "period" => Some(0x37),
        "/" | "slash" | "question" => Some(0x38),
        "capslock" | "caps" => Some(0x39),
        "f1" => Some(0x3A),
        "f2" => Some(0x3B),
        "f3" => Some(0x3C),
        "f4" => Some(0x3D),
        "f5" => Some(0x3E),
        "f6" => Some(0x3F),
        "f7" => Some(0x40),
        "f8" => Some(0x41),
        "f9" => Some(0x42),
        "f10" => Some(0x43),
        "f11" => Some(0x44),
        "f12" => Some(0x45),
        "printscreen" | "prtscr" => Some(0x46),
        "scrolllock" => Some(0x47),
        "pause" => Some(0x48),
        "insert" | "ins" => Some(0x49),
        "home" => Some(0x4A),
        "pageup" | "pgup" => Some(0x4B),
        "delete" | "del" => Some(0x4C),
        "end" => Some(0x4D),
        "pagedown" | "pgdn" => Some(0x4E),
        "right" => Some(0x4F),
        "left" => Some(0x50),
        "down" => Some(0x51),
        "up" => Some(0x52),
        "numlock" => Some(0x53),
        "num/" | "kpdiv" => Some(0x54),
        "num*" | "kpmul" => Some(0x55),
        "num-" | "kpsub" => Some(0x56),
        "num+" | "kpadd" => Some(0x57),
        "numenter" | "kpenter" => Some(0x58),
        "num1" => Some(0x59),
        "num2" => Some(0x5A),
        "num3" => Some(0x5B),
        "num4" => Some(0x5C),
        "num5" => Some(0x5D),
        "num6" => Some(0x5E),
        "num7" => Some(0x5F),
        "num8" => Some(0x60),
        "num9" => Some(0x61),
        "num0" => Some(0x62),
        "num." => Some(0x63),
        "f13" => Some(0x68),
        "f14" => Some(0x69),
        "f15" => Some(0x6A),
        "f16" => Some(0x6B),
        "f17" => Some(0x6C),
        "f18" => Some(0x6D),
        "f19" => Some(0x6E),
        "f20" => Some(0x6F),
        "f21" => Some(0x70),
        "f22" => Some(0x71),
        "f23" => Some(0x72),
        "f24" => Some(0x73),
        // Consumer Control & System Control (verified on stock + MicroMod)
        "mail" => Some(0xB1),
        "fastforward" | "ff" => Some(0xB2),
        "sleep" => Some(0xB3),
        "rewind" | "rw" => Some(0xB4),
        "next" | "nexttrack" => Some(0xB5),
        "prev" | "prevtrack" => Some(0xB6),
        "stop" => Some(0xB7),
        "brightup" | "bright+" | "brightnessup" => Some(0xB8),
        "brightdown" | "bright-" | "brightnessdown" => Some(0xB9),
        "search" => Some(0xBA),
        "browserback" | "back" => Some(0xBB),
        "browserforward" | "forward" => Some(0xBC),
        "calc" | "calculator" => Some(0xBD),
        "explorer" | "files" => Some(0xBE),
        "browser" => Some(0xBF),
        "mediaapp" | "mediaplayer" => Some(0xC0),
        "playpause" | "play/pause" | "play" => Some(0xC2),
        "graveesc" | "gesc" => Some(0xC3),
        "m0" | "macro0" => Some(0xC4),
        "m1" | "macro1" => Some(0xC5),
        "m2" | "macro2" => Some(0xC6),
        "m3" | "macro3" => Some(0xC7),
        "m4" | "macro4" => Some(0xC8),
        "m5" | "macro5" => Some(0xC9),
        "m6" | "macro6" => Some(0xCA),
        "m7" | "macro7" => Some(0xCB),
        "bt1" | "bt_host1" | "host1" => Some(0xCC),
        "bt2" | "bt_host2" | "host2" => Some(0xCD),
        "mute" => Some(0xCE),
        "bt3" | "bt_host3" | "host3" => Some(0xCF),
        "mouseup" | "ms_up" => Some(0xD0),
        "mousedn" | "mousedown" | "ms_down" => Some(0xD1),
        "mousel" | "mouseleft" | "ms_left" => Some(0xD2),
        "mouser" | "mouseright" | "ms_right" => Some(0xD3),
        "achome" | "ac home" => Some(0xD4),
        "clickl" | "ms_btn1" => Some(0xD5),
        "clickr" | "ms_btn2" => Some(0xD6),
        "clickm" | "ms_btn3" => Some(0xD7),
        "scrollup" | "ms_wh_up" => Some(0xD8),
        "scrolldn" | "scrolldown" | "ms_wh_dn" => Some(0xD9),
        "panl" | "ms_wh_l" => Some(0xDA),
        "panr" | "ms_wh_r" => Some(0xDB),
        "msslow" | "ms_slow" => Some(0xDC),
        "msfast" | "ms_fast" => Some(0xDD),
        "bt4" | "bt_host4" | "host4" => Some(0xDE),
        "volup" | "vol+" | "volumeup" => Some(0xE9),
        "voldown" | "vol-" | "volumedown" => Some(0xEA),
        // MicroMod QMK-Ultra actions
        "mo1" | "mo(1)" => Some(0xF0),
        "tg1" | "tg(1)" => Some(0xF1),
        "lt1" | "lt(1)" => Some(0xF2),
        "tapdance" | "td" => Some(0xF3),
        "mo2" | "mo(2)" | "mo(2) mouse" => Some(0xF4),
        "tg2" | "tg(2)" | "tg(2) mouse" => Some(0xF5),
        "mo3" | "mo(3)" => Some(0xEE),
        "tg3" | "tg(3)" => Some(0xEF),
        "layerlock" | "llck" => Some(0xF6),
        "modtap" | "mod-tap" | "mt" => Some(0xF7),
        "osm" => Some(0xF8),
        "osl1" | "osl(1)" => Some(0xF9),
        "repeat" | "rep" => Some(0xFA),
        "keylock" | "klock" => Some(0xFB),
        "dmrec" | "dm rec" => Some(0xFC),
        "dmply" | "dm play" => Some(0xFD),
        "leader" | "lead" => Some(0xFE),
        "swaphands" | "swap" => Some(0xFF),
        // Modifiers
        "lctrl" | "ctrl" => Some(0xE0),
        "lshift" | "shift" => Some(0xE1),
        "lalt" | "alt" | "opt" | "option" => Some(0xE2),
        "lwin" | "win" | "lcmd" | "cmd" | "super" | "meta" => Some(0xE3),
        "rctrl" => Some(0xE4),
        "rshift" => Some(0xE5),
        "ralt" | "ropt" => Some(0xE6),
        "rwin" | "rcmd" => Some(0xE7),
        _ => None,
    }
}

/// Convert USB HID Usage Page 0x07 code back to a canonical display name.
pub fn hid_code_to_name(code: u8) -> String {
    match code {
        0x00 => "None".into(),
        0x04..=0x1D => ((b'A' + (code - 0x04)) as char).to_string(),
        0x1E..=0x26 => ((b'1' + (code - 0x1E)) as char).to_string(),
        0x27 => "0".into(),
        0x28 => "Enter".into(),
        0x29 => "Esc".into(),
        0x2A => "Backspace".into(),
        0x2B => "Tab".into(),
        0x2C => "Space".into(),
        0x2D => "-".into(),
        0x2E => "=".into(),
        0x2F => "[".into(),
        0x30 => "]".into(),
        0x31 => "\\".into(),
        0x33 => ";".into(),
        0x34 => "'".into(),
        0x35 => "`".into(),
        0x36 => ",".into(),
        0x37 => ".".into(),
        0x38 => "/".into(),
        0x39 => "CapsLock".into(),
        0x3A..=0x45 => format!("F{}", code - 0x3A + 1),
        0x46 => "PrintScreen".into(),
        0x47 => "ScrollLock".into(),
        0x48 => "Pause".into(),
        0x49 => "Insert".into(),
        0x4A => "Home".into(),
        0x4B => "PageUp".into(),
        0x4C => "Delete".into(),
        0x4D => "End".into(),
        0x4E => "PageDown".into(),
        0x4F => "Right".into(),
        0x50 => "Left".into(),
        0x51 => "Down".into(),
        0x52 => "Up".into(),
        0x53 => "NumLock".into(),
        0x54 => "Num/".into(),
        0x55 => "Num*".into(),
        0x56 => "Num-".into(),
        0x57 => "Num+".into(),
        0x58 => "NumEnter".into(),
        0x59..=0x61 => format!("Num{}", code - 0x59 + 1),
        0x62 => "Num0".into(),
        0x63 => "Num.".into(),
        0x68..=0x73 => format!("F{}", code - 0x68 + 13),
        0xB1 => "Mail".into(),
        0xB2 => "FastForward".into(),
        0xB3 => "Sleep".into(),
        0xB4 => "Rewind".into(),
        0xB5 => "Next".into(),
        0xB6 => "Prev".into(),
        0xB7 => "Stop".into(),
        0xB8 => "Bright+".into(),
        0xB9 => "Bright-".into(),
        0xBA => "Search".into(),
        0xBB => "Back".into(),
        0xBC => "Forward".into(),
        0xBD => "Calc".into(),
        0xBE => "Explorer".into(),
        0xBF => "Browser".into(),
        0xC0 => "MediaApp".into(),
        0xC2 => "PlayPause".into(),
        0xC3 => "GraveEsc".into(),
        0xC4..=0xCB => format!("M{}", code - 0xC4),
        0xCC => "BT1".into(),
        0xCD => "BT2".into(),
        0xCE => "Mute".into(),
        0xCF => "BT3".into(),
        0xD0 => "MouseUp".into(),
        0xD1 => "MouseDn".into(),
        0xD2 => "MouseL".into(),
        0xD3 => "MouseR".into(),
        0xD4 => "ACHome".into(),
        0xD5 => "ClickL".into(),
        0xD6 => "ClickR".into(),
        0xD7 => "ClickM".into(),
        0xD8 => "ScrollUp".into(),
        0xD9 => "ScrollDn".into(),
        0xDA => "PanL".into(),
        0xDB => "PanR".into(),
        0xDC => "MsSlow".into(),
        0xDD => "MsFast".into(),
        0xDE => "BT4".into(),
        0xE0 => "LCtrl".into(),
        0xE1 => "LShift".into(),
        0xE2 => "LAlt".into(),
        0xE3 => "LWin".into(),
        0xE4 => "RCtrl".into(),
        0xE5 => "RShift".into(),
        0xE6 => "RAlt".into(),
        0xE7 => "RWin".into(),
        0xE9 => "Vol+".into(),
        0xEA => "Vol-".into(),
        0xF0 => "MO(1)".into(),
        0xF1 => "TG(1)".into(),
        0xF2 => "LT(1)".into(),
        0xF3 => "TapDance".into(),
        0xF4 => "MO(2)".into(),
        0xF5 => "TG(2)".into(),
        0xEE => "MO(3)".into(),
        0xEF => "TG(3)".into(),
        0xF6 => "LayerLock".into(),
        0xF7 => "Mod-Tap".into(),
        0xF8 => "OSM".into(),
        0xF9 => "OSL(1)".into(),
        0xFA => "Repeat".into(),
        0xFB => "KeyLock".into(),
        0xFC => "DM Rec".into(),
        0xFD => "DM Play".into(),
        0xFE => "Leader".into(),
        0xFF => "SwapHands".into(),
        other => format!("0x{:02X}", other),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc16_matches_live_hardware() {
        assert_eq!(crc16_modbus(&[0x68, 0x00, 0x00, 0x00]), 0x441C);
        assert_eq!(crc16_modbus(&[0u8; 45]), 0xCF30);
        assert_eq!(crc16_modbus(&[0u8; 4]), 0x2400);
        assert_eq!(crc16_modbus(&[0u8; 1]), 0x40BF);
    }

    #[test]
    fn roundtrip_profile() {
        let mut buttons = BTreeMap::new();
        buttons.insert(Button::A, vec!["Space".into()]);
        buttons.insert(Button::L, vec!["LCtrl".into(), "Z".into()]);
        buttons.insert(
            Button::Star,
            vec!["LCtrl".into(), "LWin".into(), "Q".into()],
        );
        let mut layer1 = BTreeMap::new();
        layer1.insert(Button::A, vec!["F13".into()]);
        let prof = MicroProfile {
            name: "Test".into(),
            disable_sleep: true,
            stealth_led: true,
            custom_enabled: true,
            buttons,
            layer1,
        };
        let raw = prof.to_raw().unwrap();
        assert_eq!(raw[0x03], 1);
        assert_eq!(raw[0x58], 1);
        assert_eq!(
            u32::from_le_bytes(raw[4..8].try_into().unwrap()),
            FLAG_ENABLE
        );
        assert_eq!(
            u32::from_le_bytes(raw[0x5C..0x60].try_into().unwrap()),
            FLAG_ENABLE
        );
        assert_eq!(raw[0x0C], 0x2C); // A -> Space
        assert_eq!(raw[0x64], 0x68); // Layer 1 A -> F13
        assert_eq!(&raw[0x1C..0x1E], &[0xE0, 0x1D]); // L -> LCtrl+Z
        assert_eq!(&raw[0x3C..0x3F], &[0xE0, 0xE3, 0x14]); // Star -> LCtrl+LWin+Q
        let decoded = MicroProfile::from_raw(&raw).unwrap();
        assert!(decoded.disable_sleep);
        assert!(decoded.stealth_led);
        assert!(decoded.custom_enabled);
        assert_eq!(decoded.buttons[&Button::A], vec!["Space"]);
        assert_eq!(decoded.buttons[&Button::L], vec!["LCtrl", "Z"]);
        assert_eq!(decoded.layer1[&Button::A], vec!["F13"]);
    }
}
