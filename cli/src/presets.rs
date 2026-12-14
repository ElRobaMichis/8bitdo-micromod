use crate::protocol::{Button, MicroProfile};
use std::collections::BTreeMap;

fn map(pairs: &[(Button, &[&str])]) -> BTreeMap<Button, Vec<String>> {
    let mut m = BTreeMap::new();
    for btn in Button::ALL {
        m.insert(btn, Vec::new());
    }
    for (btn, keys) in pairs {
        m.insert(*btn, keys.iter().map(|s| s.to_string()).collect());
    }
    m
}

pub fn list_presets() -> Vec<(&'static str, &'static str)> {
    vec![
        (
            "anki",
            "Anki Desktop / iPad / Android (Space, 1-4, Undo, Bury, Suspend)",
        ),
        (
            "anki-mac",
            "Anki on macOS/iPad (Cmd+Z undo, Space, 1-4, Scroll)",
        ),
        (
            "kobo",
            "Kobo e-Reader page turner (Left/Right/PgUp/PgDn, Esc sleep, Home, Disable Sleep ON)",
        ),
        (
            "boox",
            "Onyx Boox e-Reader (Page turn, F4 e-ink refresh, Back, Home, Disable Sleep ON)",
        ),
        (
            "supernote",
            "Supernote e-Reader (Page turn + F10 refresh, Disable Sleep ON)",
        ),
        (
            "procreate",
            "Procreate on iPad (Cmd+Z undo, Cmd+Shift+Z redo, [ / ] brush size, Cmd+[ / ] 1%)",
        ),
        (
            "clipstudio",
            "Clip Studio Paint (Undo, Redo, Eyedropper, Flip, Brush size, Hand)",
        ),
        (
            "lightroom",
            "Adobe Lightroom photo culling (Pick P, Reject X, Unflag U, Stars 1-5, Arrows)",
        ),
        (
            "zwift",
            "Zwift indoor cycling (Arrows, Enter, Esc, Space power-up, F3 Ride On, PgUp/PgDn)",
        ),
        (
            "obs",
            "OBS Studio Scene Switcher (F13-F24 + Layer 1 Media & App Launchers — needs MicroMod)",
        ),
        (
            "media",
            "Media & Brightness Remote (Vol, Play/Pause, Next/Prev, Brightness — needs MicroMod)",
        ),
        (
            "qmk-demo",
            "QMK Power Remote (Tap-Dance, Dual Layers, App Launchers — needs MicroMod)",
        ),
        (
            "mouse",
            "Kinetic Mouse & Scroll Remote (Bluetooth HID Mouse + Precision/Turbo — needs MicroMod)",
        ),
        (
            "smarthome",
            "Smart Home Remote (Lights, Scenes & Garage Door via Bridge — needs MicroMod)",
        ),
        (
            "default",
            "Factory default K-mode mapping (resets custom flag)",
        ),
    ]
}

pub fn get_preset(name: &str) -> Option<MicroProfile> {
    use Button::*;
    match name.to_ascii_lowercase().as_str() {
        "anki" => Some(MicroProfile {
            name: "Anki (Windows/Linux)".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["Space"]),
                (B, &["1"]),
                (X, &["2"]),
                (Y, &["4"]),
                (L, &["LCtrl", "Z"]),
                (L2, &["-"]),
                (R, &["Space"]),
                (R2, &["3"]),
                (Up, &["Up"]),
                (Down, &["Down"]),
                (Left, &["Left"]),
                (Right, &["Right"]),
                (Minus, &["LShift", "2"]), // '@' = Suspend card in Anki
                (Plus, &["E"]),
                (Star, &["R"]),
            ]),
        }),
        "anki-mac" => Some(MicroProfile {
            name: "Anki (macOS / iPad)".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["Space"]),
                (B, &["1"]),
                (X, &["2"]),
                (Y, &["4"]),
                (L, &["LWin", "Z"]), // Cmd+Z on macOS/iPad
                (L2, &["-"]),
                (R, &["Space"]),
                (R2, &["3"]),
                (Up, &["Up"]),
                (Down, &["Down"]),
                (Left, &["PageUp"]),
                (Right, &["PageDown"]),
                (Minus, &["H"]),
                (Plus, &["E"]),
                (Star, &["R"]),
            ]),
        }),
        "kobo" => Some(MicroProfile {
            name: "Kobo Page Turner".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["Right"]),
                (B, &["Right"]),
                (X, &["Left"]),
                (Y, &["Left"]),
                (Up, &["PageUp"]),
                (Down, &["PageDown"]),
                (Left, &["Left"]),
                (Right, &["Right"]),
                (L, &["Left"]),
                (L2, &["Left"]),
                (R, &["Right"]),
                (R2, &["Right"]),
                (Minus, &["Esc"]),
                (Plus, &["Tab"]),
                (Star, &["Home"]),
            ]),
        }),
        "boox" => Some(MicroProfile {
            name: "Onyx Boox Page Turner".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["Right"]),
                (B, &["PageDown"]),
                (X, &["Left"]),
                (Y, &["F4"]), // E-ink full refresh
                (Up, &["Up"]),
                (Down, &["Down"]),
                (Left, &["Left"]),
                (Right, &["Right"]),
                (L, &["Left"]),
                (R, &["Right"]),
                (L2, &["-"]),
                (R2, &["="]),
                (Minus, &["Esc"]),
                (Plus, &["F4"]),
                (Star, &["Home"]),
            ]),
        }),
        "supernote" => Some(MicroProfile {
            name: "Supernote Page Turner".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["Right"]),
                (B, &["PageDown"]),
                (X, &["Left"]),
                (Y, &["F10"]), // Supernote screen refresh
                (Up, &["Up"]),
                (Down, &["Down"]),
                (Left, &["Left"]),
                (Right, &["Right"]),
                (L, &["Left"]),
                (R, &["Right"]),
                (Minus, &["Esc"]),
                (Plus, &["F10"]),
                (Star, &["Home"]),
            ]),
        }),
        "procreate" => Some(MicroProfile {
            name: "Procreate (iPad)".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["B"]),                    // Brush
                (B, &["E"]),                    // Eraser
                (X, &["S"]),                    // Smudge
                (Y, &["L"]),                    // Layers
                (L, &["LWin", "Z"]),            // Cmd+Z Undo
                (L2, &["LWin", "LShift", "Z"]), // Cmd+Shift+Z Redo
                (R, &["]"]),                    // Brush size +5%
                (R2, &["["]),                   // Brush size -5%
                (Plus, &["LWin", "]"]),         // Brush size +1%
                (Minus, &["LWin", "["]),        // Brush size -1%
                (Up, &["LWin", "0"]),           // Fit to screen
                (Down, &["LWin", "K"]),         // Clear layer
                (Left, &["LWin", "C"]),         // Copy
                (Right, &["LWin", "V"]),        // Paste
                (Star, &["Space"]),             // QuickMenu
            ]),
        }),
        "clipstudio" => Some(MicroProfile {
            name: "Clip Studio Paint".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (A, &["B"]),
                (B, &["E"]),
                (X, &["I"]),
                (Y, &["C"]),
                (L, &["LCtrl", "Z"]),
                (L2, &["LCtrl", "Y"]),
                (R, &["]"]),
                (R2, &["["]),
                (Up, &["Space"]),
                (Down, &["LShift"]),
                (Left, &["H"]),
                (Right, &["LCtrl", "T"]),
                (Minus, &["LCtrl", "-"]),
                (Plus, &["LCtrl", "="]),
                (Star, &["Enter"]),
            ]),
        }),
        "lightroom" => Some(MicroProfile {
            name: "Adobe Lightroom Culling".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (Left, &["Left"]),
                (Right, &["Right"]),
                (Up, &["P"]),   // Pick flag
                (Down, &["X"]), // Reject flag
                (A, &["P"]),
                (B, &["X"]),
                (X, &["U"]),     // Unflag
                (Y, &["Space"]), // Zoom toggle
                (L, &["1"]),
                (L2, &["2"]),
                (R, &["3"]),
                (R2, &["5"]),
                (Minus, &["LCtrl", "Z"]),
                (Plus, &["G"]), // Grid view
                (Star, &["D"]), // Develop module
            ]),
        }),
        "zwift" => Some(MicroProfile {
            name: "Zwift Indoor Cycling".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            layer1: BTreeMap::new(),
            buttons: map(&[
                (Up, &["Up"]),
                (Down, &["Down"]),
                (Left, &["Left"]),
                (Right, &["Right"]),
                (A, &["Enter"]),
                (B, &["Esc"]),
                (X, &["Space"]), // Power-up
                (Y, &["F3"]),    // Ride On!
                (L, &["1"]),     // Camera 1
                (R, &["3"]),     // Camera 3
                (L2, &["6"]),
                (R2, &["8"]),
                (Minus, &["PageDown"]), // Resistance -
                (Plus, &["PageUp"]),    // Resistance +
                (Star, &["F10"]),       // Screenshot
            ]),
        }),
        "obs" => Some(MicroProfile {
            name: "OBS Studio Scene Switcher".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            buttons: map(&[
                (Up, &["F13"]),
                (Down, &["F14"]),
                (Left, &["F15"]),
                (Right, &["F16"]),
                (A, &["F17"]),
                (B, &["F18"]),
                (X, &["F19"]),
                (Y, &["F20"]),
                (L, &["F21"]),
                (R, &["F22"]),
                (L2, &["MO(1)"]),
                (R2, &["F23"]),
                (Minus, &["F24"]),
                (Plus, &["LCtrl", "LShift", "F13"]),
                (Star, &["LCtrl", "LShift", "F14"]),
                (Heart, &["Mute"]),
            ]),
            layer1: map(&[
                (Up, &["Vol+"]),
                (Down, &["Vol-"]),
                (Left, &["Prev"]),
                (Right, &["Next"]),
                (A, &["Play/Pause"]),
                (B, &["Mute"]),
                (X, &["Calc"]),
                (Y, &["Explorer"]),
                (L, &["Browser"]),
                (R, &["MediaApp"]),
            ]),
        }),
        "media" => Some(MicroProfile {
            name: "Media & Brightness Remote".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            buttons: map(&[
                (Up, &["Vol+"]),
                (Down, &["Vol-"]),
                (Left, &["Prev"]),
                (Right, &["Next"]),
                (A, &["Play/Pause"]),
                (B, &["Mute"]),
                (X, &["Bright+"]),
                (Y, &["Bright-"]),
                (L, &["Vol-"]),
                (R, &["Vol+"]),
                (L2, &["Prev"]),
                (R2, &["Next"]),
                (Minus, &["Back"]),
                (Plus, &["Forward"]),
                (Star, &["Sleep"]),
                (Heart, &["AC Home"]),
            ]),
            layer1: BTreeMap::new(),
        }),
        "qmk-demo" => Some(MicroProfile {
            name: "QMK Power Remote".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: true,
            buttons: map(&[
                (Up, &["Vol+"]),
                (Down, &["Vol-"]),
                (Left, &["Prev"]),
                (Right, &["Next"]),
                (A, &["TapDance", "Play/Pause", "Next", "Mute"]),
                (B, &["TapDance", "Space", "Prev", "Calc"]),
                (X, &["Calc"]),
                (Y, &["Explorer"]),
                (L, &["Vol-"]),
                (R, &["Vol+"]),
                (L2, &["MO(1)"]),
                (R2, &["LT(1)", "Play/Pause"]),
                (Minus, &["Back"]),
                (Plus, &["Forward"]),
                (Star, &["TG(1)"]),
            ]),
            layer1: map(&[
                (Up, &["Up"]),
                (Down, &["Down"]),
                (Left, &["Left"]),
                (Right, &["Right"]),
                (A, &["1"]),
                (B, &["2"]),
                (X, &["3"]),
                (Y, &["4"]),
                (L, &["Browser"]),
                (R, &["MediaApp"]),
                (Minus, &["Search"]),
                (Plus, &["Mail"]),
            ]),
        }),
        "mouse" => Some(MicroProfile {
            name: "Kinetic Mouse & Scroll".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            buttons: map(&[
                (Up, &["MouseUp"]),
                (Down, &["MouseDn"]),
                (Left, &["MouseL"]),
                (Right, &["MouseR"]),
                (A, &["ClickL"]),
                (B, &["ClickR"]),
                (X, &["ScrollUp"]),
                (Y, &["ScrollDn"]),
                (L, &["ClickL"]),
                (R, &["ClickR"]),
                (L2, &["MsSlow"]),
                (R2, &["MsFast"]),
                (Minus, &["PanL"]),
                (Plus, &["PanR"]),
                (Star, &["ClickM"]),
            ]),
            layer1: BTreeMap::new(),
        }),
        "smarthome" => Some(MicroProfile {
            name: "Smart Home Remote".into(),
            disable_sleep: true,
            stealth_led: false,
            custom_enabled: true,
            buttons: map(&[
                (A, &["LCtrl", "LShift", "LAlt", "F13"]),
                (B, &["LCtrl", "LShift", "LAlt", "F14"]),
                (X, &["LCtrl", "LShift", "LAlt", "F15"]),
                (Y, &["LCtrl", "LShift", "LAlt", "F16"]),
                (Up, &["LCtrl", "LShift", "LAlt", "F17"]),
                (Down, &["LCtrl", "LShift", "LAlt", "F18"]),
                (Left, &["LCtrl", "LShift", "LAlt", "F19"]),
                (Right, &["LCtrl", "LShift", "LAlt", "F20"]),
                (L, &["Vol-"]),
                (R, &["Vol+"]),
                (L2, &["MO(2)"]),
                (R2, &["Play/Pause"]),
                (Minus, &["Leader"]),
                (Plus, &["Repeat"]),
                (Star, &["TG(2)"]),
            ]),
            layer1: BTreeMap::new(),
        }),
        "default" => Some(MicroProfile {
            name: "Factory Default".into(),
            disable_sleep: false,
            stealth_led: false,
            custom_enabled: false,
            buttons: BTreeMap::new(),
            layer1: BTreeMap::new(),
        }),
        _ => None,
    }
}
