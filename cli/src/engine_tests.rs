//! Property-based regression tests — one property per real bug discovered & fixed
//! on 8BitDo Micro (`Yichip YC3121-L`) hardware.

// The firmware engine compiled for the host, so its logic can be tested here.
// Lints that would need changes to the firmware itself are silenced for this copy.
#[allow(dead_code, clippy::too_many_arguments, clippy::collapsible_match)]
#[path = "../../firmware/src/engine.rs"]
mod engine;

use crate::protocol::{Button, MicroProfile, CONFIG_SIZE};
use engine::{
    lookup_consumer, step, QmkState, COMBO_HOLD_MS, CONSUMER_TABLE, DOUBLE_TAP_WINDOW_MS,
    FLAG_ENABLE, HEART_TAP_MAX_MS, KC_MO1, KC_SLEEP, KC_TD, KC_TG1, PULSE_MS, TAP_HOLD_MS,
};
use std::collections::BTreeMap;

/// Deterministic xorshift64 PRNG so property tests are 100% reproducible offline.
struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Self {
        Self(seed)
    }
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn range(&mut self, lo: u32, hi: u32) -> u32 {
        lo + (self.next_u64() as u32) % (hi - lo)
    }
    fn pick<'a, T>(&mut self, slice: &'a [T]) -> &'a T {
        &slice[(self.next_u64() as usize) % slice.len()]
    }
}

/// Standard 16-button hardware table matching 8BitDo Micro runtime RAM @ 0x000201F4.
fn micro_hw_tables() -> ([u32; 16], [u8; 16], [u8; 16]) {
    let masks: [u32; 16] = std::array::from_fn(|i| 1u32 << i);
    // Physical slots: A=0, B=1, X=2, Y=3, L=4, R=5, L2=6, R2=7,
    // Minus=10, Plus=11, Star=12, Heart=13, Up=14, Down=15, Left=16, Right=17
    let slots = [0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17];
    let defaults = [
        0x0A, 0x0D, 0x0B, 0x0C, 0x0E, 0x10, 0x0F, 0x15, 0x11, 0x12, 0x00, 0x16, 0x06, 0x07, 0x08,
        0x09,
    ];
    (masks, slots, defaults)
}

fn mask_for_slot(slots: &[u8; 16], target_slot: u8) -> u32 {
    for (i, &s) in slots.iter().enumerate() {
        if s == target_slot {
            return 1u32 << i;
        }
    }
    panic!("slot {} not found", target_slot);
}

fn make_record(l0: &[(u8, [u8; 4])], l1: &[(u8, [u8; 4])], stealth_led: bool) -> [u8; 180] {
    let mut rec = [0u8; 180];
    rec[0x58] = if stealth_led { 1 } else { 0 };
    rec[0x04..0x08].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
    rec[0x08..0x0C].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
    for &(slot, keys) in l0 {
        let base = 0x0C + (slot as usize) * 4;
        rec[base..base + 4].copy_from_slice(&keys);
    }
    if !l1.is_empty() {
        rec[0x5C..0x60].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
        rec[0x60..0x64].copy_from_slice(&FLAG_ENABLE.to_le_bytes());
        for &(slot, keys) in l1 {
            let base = 0x64 + (slot as usize) * 4;
            rec[base..base + 4].copy_from_slice(&keys);
        }
    }
    rec
}

// ============================================================================
// Property 1: Stock Bluetooth HID Copy-Paste Bug (0x0101E9FC / 0x0101EB78)
// ============================================================================
#[test]
fn prop_bt_consumer_and_system_never_insert_extra_report_id_01() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a_mask = mask_for_slot(&slots, 0);

    // Exhaustive over all 18 Consumer Control usages + both transports (USB=1, BT=2)
    for &(code, expected_usage) in CONSUMER_TABLE {
        for transport in [1u32, 2u32] {
            let rec = make_record(&[(0, [code, 0, 0, 0])], &[], false);
            let mut st = QmkState::new();
            let out = step(
                &mut st, 1000, a_mask, transport, &rec, &masks, &slots, &defaults,
            );
            let lo = (expected_usage & 0xFF) as u8;
            let hi = (expected_usage >> 8) as u8;
            if transport == 2 {
                assert_eq!(
                    out.report_len, 4,
                    "BT Consumer report must be 4 bytes for 0x{:02X}",
                    code
                );
                assert_eq!(
                    &out.report[..4],
                    &[0xA1, 0x03, lo, hi],
                    "BT Consumer report must NOT insert 0x01 after 0xA1!"
                );
            } else {
                assert_eq!(out.report_len, 5);
                assert_eq!(&out.report[..3], &[0x03, lo, hi]);
            }
            assert!(
                out.need_tick,
                "Active consumer press must keep send_countdown ticking for release"
            );
        }
    }

    // System Sleep (0xB3) over BT & USB
    for transport in [1u32, 2u32] {
        let rec = make_record(&[(0, [KC_SLEEP, 0, 0, 0])], &[], false);
        let mut st = QmkState::new();
        let out = step(
            &mut st, 1000, a_mask, transport, &rec, &masks, &slots, &defaults,
        );
        if transport == 2 {
            assert_eq!(out.report_len, 3);
            assert_eq!(&out.report[..3], &[0xA1, 0x04, 0x01]);
        } else {
            assert_eq!(out.report_len, 2);
            assert_eq!(&out.report[..2], &[0x04, 0x01]);
        }
    }
}

// ============================================================================
// Property 2: Browser Key (0xBF) Maps to AC Home (0x0223) for Windows/macOS
// ============================================================================
#[test]
fn prop_browser_key_maps_to_ac_home_0x0223() {
    assert_eq!(
        lookup_consumer(0xBF),
        0x0223,
        "0xBF (Browser) must map to 0x0223 (AC Home) so Windows opens default browser (Brave/Chrome/Edge)"
    );
}

// ============================================================================
// Property 3: Tap-Dance 1x / 2x / Hold + send_countdown Keep-Alive Invariant
// ============================================================================
#[test]
fn prop_tap_dance_keep_alive_and_1x_2x_hold_invariants() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a_mask = mask_for_slot(&slots, 0);
    let mut rng = Rng::new(0x8B17_D020_2601);
    let kbd_pool: Vec<u8> = (0x04..=0x27).collect(); // A..Z, 1..0

    for _trial in 0..200 {
        let tap1 = *rng.pick(&kbd_pool);
        let mut tap2 = *rng.pick(&kbd_pool);
        while tap2 == tap1 {
            tap2 = *rng.pick(&kbd_pool);
        }
        let mut hold = *rng.pick(&kbd_pool);
        while hold == tap1 || hold == tap2 {
            hold = *rng.pick(&kbd_pool);
        }

        let rec = make_record(&[(0, [KC_TD, tap1, tap2, hold])], &[], false);

        // --- Sub-property A: Single tap emits ONLY tap1 after DOUBLE_TAP_WINDOW_MS and keeps need_tick=true ---
        {
            let mut st = QmkState::new();
            let mut t = rng.range(100, 100_000);
            let press_dur = rng.range(20, TAP_HOLD_MS - 30);

            // Press
            let o = step(&mut st, t, a_mask, 2, &rec, &masks, &slots, &defaults);
            assert!(o.need_tick, "Tap-Dance Down1 must keep BT tick alive");
            t = t.wrapping_add(press_dur);

            // Release -> enters WaitDouble
            let o = step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
            assert!(o.need_tick, "Tap-Dance WaitDouble must keep BT tick alive");

            // Simulate ticks every 10ms until pulse finishes
            let mut saw_tap1 = false;
            let mut saw_other = false;
            for _ in 0..((DOUBLE_TAP_WINDOW_MS + PULSE_MS + 80) / 10) {
                t = t.wrapping_add(10);
                let o = step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
                let k = o.report[4];
                if k == tap1 {
                    saw_tap1 = true;
                } else if k != 0 {
                    saw_other = true;
                }
            }
            assert!(saw_tap1, "Single tap must emit tap1 (0x{:02X})", tap1);
            assert!(!saw_other, "Single tap must never emit tap2 or hold");
            // Once pulse expires, need_tick must return to false (battery-safe)
            let idle = step(
                &mut st,
                t.wrapping_add(50),
                0,
                2,
                &rec,
                &masks,
                &slots,
                &defaults,
            );
            assert!(
                !idle.need_tick,
                "Idle Tap-Dance must let BT send_countdown drop to 0"
            );
        }

        // --- Sub-property B: Double tap within DOUBLE_TAP_WINDOW_MS emits ONLY tap2 ---
        {
            let mut st = QmkState::new();
            let mut t = rng.range(100, 100_000);
            let tap_dur = rng.range(20, 120);
            let gap = rng.range(20, DOUBLE_TAP_WINDOW_MS - 20);

            step(&mut st, t, a_mask, 2, &rec, &masks, &slots, &defaults);
            t = t.wrapping_add(tap_dur);
            step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
            t = t.wrapping_add(gap);
            let o = step(&mut st, t, a_mask, 2, &rec, &masks, &slots, &defaults);
            assert_eq!(
                o.report[4], tap2,
                "Double tap must emit tap2 immediately on 2nd press"
            );
            assert!(o.need_tick);
        }

        // --- Sub-property C: Hold >= TAP_HOLD_MS emits ONLY hold ---
        {
            let mut st = QmkState::new();
            let mut t = rng.range(100, 100_000);
            step(&mut st, t, a_mask, 2, &rec, &masks, &slots, &defaults);
            let mut saw_hold = false;
            let mut saw_tap = false;
            for _ in 0..((TAP_HOLD_MS + 60) / 10) {
                t = t.wrapping_add(10);
                let o = step(&mut st, t, a_mask, 2, &rec, &masks, &slots, &defaults);
                if o.report[4] == hold {
                    saw_hold = true;
                } else if o.report[4] == tap1 || o.report[4] == tap2 {
                    saw_tap = true;
                }
            }
            assert!(saw_hold, "Holding >= TAP_HOLD_MS must emit hold key");
            assert!(!saw_tap, "Holding must never emit tap1 or tap2");
        }
    }
}

// ============================================================================
// Property 4: Star + Minus Combo Never Triggers TG(1) or Layer 1 Sleep!
// ============================================================================
#[test]
fn prop_star_minus_combo_never_leaks_tg1_or_sleep_in_any_press_order() {
    let (masks, slots, defaults) = micro_hw_tables();
    let star = mask_for_slot(&slots, 12);
    let minus = mask_for_slot(&slots, 10);
    let mut rng = Rng::new(0xC04B_057A_1234);

    // Worst-case config that originally put the user's PC to sleep:
    // Star (L0) = TG(1), Minus (L0) = Back, Minus (L1) = Sleep (0xB3)
    let rec = make_record(
        &[(12, [KC_TG1, 0, 0, 0]), (10, [0xBB, 0, 0, 0])],
        &[(10, [KC_SLEEP, 0, 0, 0])],
        false,
    );

    for _trial in 0..200 {
        let mut st = QmkState::new();
        let mut t = rng.range(1000, 500_000);
        let stagger = rng.range(0, 40);
        let star_first = (rng.next_u64() & 1) == 0;
        let release_star_first = (rng.next_u64() & 1) == 0;

        // 1. Staggered press
        if stagger > 0 {
            let first = if star_first { star } else { minus };
            let o = step(&mut st, t, first, 2, &rec, &masks, &slots, &defaults);
            // Neither press should ever trigger System Sleep!
            assert_ne!(
                o.report[1], 0x04,
                "Staggered combo press must NEVER trigger System Sleep!"
            );
            t = t.wrapping_add(stagger);
        }

        // 2. Both held for COMBO_HOLD_MS + margin
        let mut led_toggles = 0;
        for _ in 0..((COMBO_HOLD_MS + 100) / 20) {
            let o = step(&mut st, t, star | minus, 2, &rec, &masks, &slots, &defaults);
            assert_ne!(
                o.report[1], 0x04,
                "Combo hold must NEVER trigger System Sleep!"
            );
            assert!(o.need_tick, "Active combo hold must keep BT tick alive");
            if o.led_refresh.is_some() {
                led_toggles += 1;
            }
            t = t.wrapping_add(20);
        }
        assert_eq!(
            led_toggles, 1,
            "Holding Star+Minus must toggle Stealth LED exactly once"
        );
        assert!(st.is_stealth_led(0), "Stealth LED must now be ON");
        assert_eq!(
            st.layer_locked, 0,
            "Star+Minus combo must NOT toggle Layer 1 (TG1)"
        );

        // 3. Staggered release — neither button may leak TG(1) or Sleep!
        let remaining = if release_star_first { minus } else { star };
        let o1 = step(&mut st, t, remaining, 2, &rec, &masks, &slots, &defaults);
        assert_ne!(
            o1.report[1], 0x04,
            "Releasing Star+Minus must NEVER leak Sleep!"
        );
        assert_eq!(
            st.layer_locked, 0,
            "Releasing Star+Minus must NEVER leak TG(1)!"
        );

        let o2 = step(
            &mut st,
            t.wrapping_add(30),
            0,
            2,
            &rec,
            &masks,
            &slots,
            &defaults,
        );
        assert_ne!(o2.report[1], 0x04);
        assert_eq!(st.layer_locked, 0);
    }
}

// ============================================================================
// Property 5: Heart (♥) Power-Button Guard (Hold >= 350ms Never Fires Key)
// ============================================================================
#[test]
fn prop_heart_power_hold_never_fires_mapped_key_while_quick_tap_does() {
    let (masks, slots, defaults) = micro_hw_tables();
    let heart = mask_for_slot(&slots, 13);
    let mut rng = Rng::new(0x4EA2_7B77_9999);

    for _trial in 0..200 {
        // Test both Consumer keys (like AC Home 0xD4 / Browser 0xBF) and Keyboard keys
        let mapped_code = if (rng.next_u64() & 1) == 0 {
            rng.pick(CONSUMER_TABLE).0
        } else {
            rng.range(0x04, 0x28) as u8
        };
        let rec = make_record(&[(13, [mapped_code, 0, 0, 0])], &[], false);

        // --- Sub-property A: Power-off hold (>= 350ms) NEVER emits mapped_code ---
        {
            let mut st = QmkState::new();
            let t0 = rng.range(1000, 500_000);
            let hold_ms = rng.range(HEART_TAP_MAX_MS, 8000);
            let o1 = step(&mut st, t0, heart, 2, &rec, &masks, &slots, &defaults);
            let o2 = step(
                &mut st,
                t0.wrapping_add(hold_ms),
                heart,
                2,
                &rec,
                &masks,
                &slots,
                &defaults,
            );
            let o3 = step(
                &mut st,
                t0.wrapping_add(hold_ms + 10),
                0,
                2,
                &rec,
                &masks,
                &slots,
                &defaults,
            );
            for o in [o1, o2, o3] {
                assert_ne!(
                    o.report[1], 0x03,
                    "Holding Heart >= 350ms must NEVER fire Consumer key!"
                );
                assert_eq!(
                    o.report[4], 0,
                    "Holding Heart >= 350ms must NEVER fire Keyboard key!"
                );
            }
        }

        // --- Sub-property B: Quick tap (< 350ms) DOES fire mapped_code on release ---
        {
            let mut st = QmkState::new();
            let t0 = rng.range(1000, 500_000);
            let tap_ms = rng.range(15, HEART_TAP_MAX_MS - 10);
            step(&mut st, t0, heart, 2, &rec, &masks, &slots, &defaults);
            let o = step(
                &mut st,
                t0.wrapping_add(tap_ms),
                0,
                2,
                &rec,
                &masks,
                &slots,
                &defaults,
            );
            if lookup_consumer(mapped_code) != 0 {
                assert_eq!(
                    o.report[1], 0x03,
                    "Quick tap on Heart must fire Consumer key"
                );
            } else {
                assert_eq!(
                    o.report[4], mapped_code,
                    "Quick tap on Heart must fire Keyboard key"
                );
            }
        }
    }
}

// ============================================================================
// Property 6: Dual Layers Override & Transparent Fallback + Profile Roundtrip
// ============================================================================
#[test]
fn prop_layer1_override_and_transparent_fallback() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a = mask_for_slot(&slots, 0);
    let b = mask_for_slot(&slots, 1);
    let l2 = mask_for_slot(&slots, 6);
    let mut rng = Rng::new(0x1A7E_2001_5555);

    for _trial in 0..100 {
        let a_l0 = rng.range(0x04, 0x1E) as u8;
        let a_l1 = rng.range(0x1E, 0x28) as u8; // 1..0
        let b_l0 = rng.range(0x04, 0x1E) as u8;

        // L2 = MO(1), A has L0 + L1 override, B has L0 only (transparent on L1)
        let rec = make_record(
            &[
                (0, [a_l0, 0, 0, 0]),
                (1, [b_l0, 0, 0, 0]),
                (6, [KC_MO1, 0, 0, 0]),
            ],
            &[(0, [a_l1, 0, 0, 0])],
            false,
        );
        let mut st = QmkState::new();
        // Layer 0: A -> a_l0
        let o0 = step(&mut st, 1000, a, 2, &rec, &masks, &slots, &defaults);
        assert_eq!(o0.report[4], a_l0);
        // Layer 1 (L2 held): A -> a_l1 (override)
        let o1 = step(&mut st, 1020, l2 | a, 2, &rec, &masks, &slots, &defaults);
        assert_eq!(o1.report[4], a_l1);
        // Layer 1 (L2 held): B -> b_l0 (transparent fallback)
        let o2 = step(&mut st, 1040, l2 | b, 2, &rec, &masks, &slots, &defaults);
        assert_eq!(o2.report[4], b_l0);
    }
}

#[test]
fn prop_record_micro_roundtrip_preserves_layers_stealth_and_qmk_codes() {
    let mut rng = Rng::new(0x5EED_CAFE_BABE);
    let valid_names = [
        "Space",
        "Enter",
        "A",
        "Z",
        "1",
        "0",
        "F13",
        "F24",
        "LCtrl",
        "LShift",
        "Vol+",
        "Vol-",
        "Mute",
        "Play/Pause",
        "Next",
        "Prev",
        "Calc",
        "Explorer",
        "Browser",
        "MediaApp",
        "AC Home",
        "Search",
        "Mail",
        "MO(1)",
        "TG(1)",
    ];

    for _trial in 0..100 {
        let mut l0 = BTreeMap::new();
        let mut l1 = BTreeMap::new();
        for btn in Button::ALL {
            let k0 = *rng.pick(&valid_names);
            l0.insert(btn, vec![k0.to_string()]);
            if (rng.next_u64() & 1) == 0 {
                let k1 = *rng.pick(&valid_names);
                l1.insert(btn, vec![k1.to_string()]);
            }
        }
        let prof = MicroProfile {
            name: "prop".into(),
            disable_sleep: (rng.next_u64() & 1) != 0,
            stealth_led: (rng.next_u64() & 1) != 0,
            custom_enabled: true,
            buttons: l0,
            layer1: l1,
        };
        let raw = prof.to_raw().expect("to_raw must succeed");
        assert_eq!(raw.len(), CONFIG_SIZE);
        let decoded = MicroProfile::from_raw(&raw).expect("from_raw must succeed");
        assert_eq!(decoded.disable_sleep, prof.disable_sleep);
        assert_eq!(decoded.stealth_led, prof.stealth_led);
        assert_eq!(decoded.custom_enabled, prof.custom_enabled);
        let reencoded = decoded.to_raw().expect("re-encode must succeed");
        assert_eq!(
            raw, reencoded,
            "180-byte record_micro must roundtrip byte-for-byte"
        );
    }
}

// ============================================================================
// Property 7: Every Built-in Preset Encodes & Roundtrips Without Unknown Keys
// ============================================================================
#[test]
fn prop_all_builtin_presets_encode_and_roundtrip_cleanly() {
    for (id, _desc) in crate::presets::list_presets() {
        let prof = crate::presets::get_preset(id).expect("preset must exist");
        let raw = prof
            .to_raw()
            .unwrap_or_else(|e| panic!("preset '{}' failed to_raw: {}", id, e));
        let decoded = MicroProfile::from_raw(&raw)
            .unwrap_or_else(|e| panic!("preset '{}' failed from_raw: {}", id, e));
        let raw2 = decoded
            .to_raw()
            .unwrap_or_else(|e| panic!("preset '{}' failed re-encode: {}", id, e));
        assert_eq!(raw, raw2, "preset '{}' must roundtrip byte-for-byte", id);
    }
}

// ============================================================================
// QMK-Ultra & Kinetic Mouse Property Tests
// ============================================================================

#[test]
fn prop_mouse_kinetic_mode_accelerates_and_decays_over_bt_report_id_02() {
    let (masks, slots, defaults) = micro_hw_tables();
    let up = mask_for_slot(&slots, 14);
    let right = mask_for_slot(&slots, 17);
    let a = mask_for_slot(&slots, 0);
    let l2 = mask_for_slot(&slots, 6);
    let rec = make_record(&[(6, [engine::KC_MO2, 0, 0, 0])], &[], false);
    // User configures Mouse keys freely on Layer 2
    let mut extra = engine::ExtraLayersStore::new();
    extra.layers[0][14 * 4] = engine::KC_MS_UP;
    extra.layers[0][17 * 4] = engine::KC_MS_RIGHT;
    extra.layers[0][0] = engine::KC_MS_BTN1;
    let macros = engine::MacroStore::new();
    let mut st = QmkState::new();

    // Hold L2 (MO2 -> Layer 2) + Right -> vx should accelerate monotonically > 0
    let mut prev_vx = 0i16;
    let mut max_dx = 0i8;
    let mut t = 1000u32;
    for _ in 0..12 {
        let o = engine::step_with_extra(
            &mut st,
            t,
            l2 | right,
            2,
            &rec,
            &extra,
            &masks,
            &slots,
            &defaults,
            &macros,
        );
        assert_eq!(o.report_len, 7, "BT Mouse report must be 7 bytes");
        assert_eq!(o.report[0], 0xA1);
        assert_eq!(o.report[1], 0x02, "BT Mouse must use Report ID 0x02");
        let dx = o.report[3] as i8;
        assert!(
            st.mouse_vx >= prev_vx,
            "Kinetic velocity must be monotonic while held"
        );
        prev_vx = st.mouse_vx;
        if dx > max_dx {
            max_dx = dx;
        }
        t += 15;
    }
    assert!(
        max_dx >= 8,
        "Kinetic mouse must accelerate smoothly (got max_dx={})",
        max_dx
    );

    // Release Right -> kinetic inertia must decay smoothly back to 0
    for _ in 0..20 {
        t += 15;
        engine::step_with_extra(
            &mut st, t, l2, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
        );
    }
    assert_eq!(
        st.mouse_vx, 0,
        "Kinetic velocity must decay cleanly to 0 after release"
    );

    // Left click (A on Layer 2) -> button bit 0x01
    let o_click = engine::step_with_extra(
        &mut st,
        t + 15,
        l2 | a | up,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(o_click.report[1], 0x02);
    assert_eq!(
        o_click.report[2] & 0x01,
        0x01,
        "A on Layer 2 must press Left Click"
    );
}

#[test]
fn prop_mod_tap_and_one_shot_modifier_invariants() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a = mask_for_slot(&slots, 0);
    let b = mask_for_slot(&slots, 1);
    let x = mask_for_slot(&slots, 2);

    // A = Mod-Tap(LCtrl, Space), B = 'Z' (0x1D), X = OSM(LShift)
    let rec = make_record(
        &[
            (0, [engine::KC_MT, 0xE0, 0x2C, 0]),
            (1, [0x1D, 0, 0, 0]),
            (2, [engine::KC_OSM, 0xE1, 0, 0]),
        ],
        &[],
        false,
    );

    // 1. Mod-Tap quick tap -> Space (0x2C), no Ctrl
    let mut st = QmkState::new();
    step(&mut st, 1000, a, 2, &rec, &masks, &slots, &defaults);
    let o = step(&mut st, 1080, 0, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(o.report[2], 0, "Mod-Tap quick tap must not send modifier");
    assert_eq!(o.report[4], 0x2C, "Mod-Tap quick tap must send Space");

    // 2. Mod-Tap hold + B -> LCtrl + Z!
    let mut st = QmkState::new();
    step(&mut st, 1000, a, 2, &rec, &masks, &slots, &defaults);
    let o = step(&mut st, 1300, a | b, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(o.report[2] & 0x01, 0x01, "Mod-Tap hold must apply LCtrl");
    assert_eq!(o.report[4], 0x1D, "Mod-Tap hold + B must send Ctrl+Z");

    // 3. One-Shot Modifier: tap X (OSM LShift), then tap B -> Shift+Z, then next B -> plain Z
    let mut st = QmkState::new();
    step(&mut st, 1000, x, 2, &rec, &masks, &slots, &defaults);
    step(&mut st, 1050, 0, 2, &rec, &masks, &slots, &defaults);
    let o1 = step(&mut st, 1100, b, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(
        o1.report[2] & 0x02,
        0x02,
        "OSM must apply LShift to next key"
    );
    assert_eq!(o1.report[4], 0x1D);
    step(&mut st, 1150, 0, 2, &rec, &masks, &slots, &defaults);
    let o2 = step(&mut st, 1200, b, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(o2.report[2], 0, "OSM must auto-clear after one keypress");
}

#[test]
fn prop_dynamic_macro_records_and_replays_arbitrary_sequences() {
    let (masks, slots, defaults) = micro_hw_tables();
    let rec_btn = mask_for_slot(&slots, 10); // Minus = DM Rec
    let ply_btn = mask_for_slot(&slots, 11); // Plus = DM Play
    let a = mask_for_slot(&slots, 0);
    let b = mask_for_slot(&slots, 1);

    let rec = make_record(
        &[
            (0, [0x04, 0, 0, 0]), // A -> 'A'
            (1, [0x05, 0, 0, 0]), // B -> 'B'
            (10, [engine::KC_DM_REC, 0, 0, 0]),
            (11, [engine::KC_DM_PLY, 0, 0, 0]),
        ],
        &[],
        false,
    );
    let mut st = QmkState::new();
    let mut t = 1000u32;

    // Start recording -> press A, B, A -> stop recording
    step(&mut st, t, rec_btn, 2, &rec, &masks, &slots, &defaults);
    t += 30;
    step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
    assert!(st.dm_recording);

    for m in [a, b, a] {
        t += 30;
        step(&mut st, t, m, 2, &rec, &masks, &slots, &defaults);
        t += 30;
        step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
    }

    t += 30;
    step(&mut st, t, rec_btn, 2, &rec, &masks, &slots, &defaults);
    t += 30;
    step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
    assert!(!st.dm_recording);
    assert_eq!(st.dm_len, 3);

    // Replay and verify sequence [0x04, 0x05, 0x04]
    t += 50;
    step(&mut st, t, ply_btn, 2, &rec, &masks, &slots, &defaults);
    t += 20;
    step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
    let mut replayed = Vec::new();
    let mut last_k = 0u8;
    for _ in 0..30 {
        let o = step(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults);
        if o.report[4] != 0 && o.report[4] != last_k {
            replayed.push(o.report[4]);
        }
        last_k = o.report[4];
        t += 15;
    }
    assert_eq!(replayed, vec![0x04, 0x05, 0x04]);
}

#[test]
fn prop_leader_key_and_tri_layer_smarthome_and_swap_hands_and_secure_lock() {
    let (masks, slots, defaults) = micro_hw_tables();
    let up = mask_for_slot(&slots, 14);
    let down = mask_for_slot(&slots, 15);
    let a = mask_for_slot(&slots, 0);
    let l = mask_for_slot(&slots, 4);
    let r = mask_for_slot(&slots, 5);
    let l2 = mask_for_slot(&slots, 6);
    let r2 = mask_for_slot(&slots, 7);
    let star = mask_for_slot(&slots, 12);

    // 1. Swap Hands mirror must be an involution: mirror(mirror(s)) == s for all slots
    for s in 0u8..20 {
        assert_eq!(engine::mirror_slot(engine::mirror_slot(s)), s);
    }

    // 2. Leader -> Down, Down triggers Smart Home Garage Door (Ctrl+Shift+Alt+F16)
    let rec = make_record(
        &[
            (12, [engine::KC_LEAD, 0, 0, 0]),
            (6, [engine::KC_MO1, 0, 0, 0]),
            (7, [engine::KC_MO2, 0, 0, 0]),
            (0, [engine::KC_GESC, 0, 0, 0]),
            (1, [0xE1, 0x2A, 0, 0]), // Shift + Backspace -> Key Override Delete (0x4C)
        ],
        &[],
        false,
    );
    let mut st = QmkState::new();
    step(&mut st, 1000, star, 2, &rec, &masks, &slots, &defaults);
    step(&mut st, 1040, 0, 2, &rec, &masks, &slots, &defaults);
    step(&mut st, 1100, down, 2, &rec, &masks, &slots, &defaults);
    step(&mut st, 1140, 0, 2, &rec, &masks, &slots, &defaults);
    step(&mut st, 1200, down, 2, &rec, &masks, &slots, &defaults);
    let o = step(&mut st, 1210, 0, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(o.report[2], 0x07, "Garage trigger must hold Ctrl+Shift+Alt");
    assert_eq!(o.report[4], 0x6B, "Garage trigger must send F16");

    // 3. Tri-Layer (L2=MO1 + R2=MO2) + Up -> user-configured Layer 3 F17!
    let mut extra = engine::ExtraLayersStore::new();
    extra.layers[1][14 * 4..14 * 4 + 4].copy_from_slice(&[0xE0, 0xE1, 0xE2, 0x6C]);
    let macros = engine::MacroStore::new();
    let mut st = QmkState::new();
    let o = engine::step_with_extra(
        &mut st,
        2000,
        l2 | r2 | up,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(o.report[2], 0x07);
    assert_eq!(o.report[4], 0x6C, "Tri-Layer Up must send Layer 3 F17");

    // 4. Key Override: Shift + Backspace -> Delete (0x4C) without Shift
    let mut st = QmkState::new();
    let b = mask_for_slot(&slots, 1);
    let o = step(&mut st, 3000, b, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(o.report[2], 0, "Shift+Backspace override must strip Shift");
    assert_eq!(o.report[4], 0x4C, "Shift+Backspace must emit Delete (0x4C)");

    // 5. Secure Pocket Lock: hold L + R + Star (600ms) -> blocks all keys until unlocked!
    let mut st = QmkState::new();
    step(
        &mut st,
        4000,
        l | r | star,
        2,
        &rec,
        &masks,
        &slots,
        &defaults,
    );
    step(
        &mut st,
        4650,
        l | r | star,
        2,
        &rec,
        &masks,
        &slots,
        &defaults,
    );
    assert!(st.secure_locked);
    let blocked = step(&mut st, 5000, a, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(blocked.report[4], 0, "Secure lock must block all keys");
}

#[test]
fn prop_locked_mouse_mode_l2_slow_r2_fast_and_star_middle_click_do_not_exit() {
    let (masks, slots, defaults) = micro_hw_tables();
    let right = mask_for_slot(&slots, 17);
    let l2 = mask_for_slot(&slots, 6);
    let r2 = mask_for_slot(&slots, 7);
    let star = mask_for_slot(&slots, 12);

    // Worst-case Layer 0 (exact qmk-demo): L2=MO(1), R2=LT(1), Star=TG(1)
    let rec = make_record(
        &[
            (6, [KC_MO1, 0, 0, 0]),
            (7, [engine::KC_LT1, 0xC2, 0, 0]),
            (12, [KC_TG1, 0, 0, 0]),
        ],
        &[],
        false,
    );
    // User configures Mouse keys on Layer 2
    let mut extra = engine::ExtraLayersStore::new();
    extra.layers[0][17 * 4] = engine::KC_MS_RIGHT;
    extra.layers[0][6 * 4] = engine::KC_MS_SLOW;
    extra.layers[0][7 * 4] = engine::KC_MS_FAST;
    extra.layers[0][12 * 4] = engine::KC_MS_BTN3;
    let macros = engine::MacroStore::new();
    let mut st = QmkState::new();

    // Enter locked Layer 2 via Star + L2 (400 ms)
    engine::step_with_extra(
        &mut st,
        1000,
        star | l2,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    engine::step_with_extra(
        &mut st,
        1450,
        star | l2,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    engine::step_with_extra(
        &mut st, 1500, 0, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );
    assert_eq!(st.layer_locked, 2, "Star+L2 must lock Layer 2");

    // 1. Pressing Star on Layer 2 must send Middle Click (bit 0x04) and STAY on Layer 2!
    let o_mid = engine::step_with_extra(
        &mut st, 1600, star, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );
    assert_eq!(o_mid.report[1], 0x02);
    assert_eq!(
        o_mid.report[2] & 0x04,
        0x04,
        "Star on Layer 2 must press Middle Click"
    );
    engine::step_with_extra(
        &mut st, 1650, 0, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );
    assert_eq!(
        st.layer_locked, 2,
        "Releasing Star on Layer 2 must NOT exit Layer 2!"
    );

    // 2. Compare steady-state velocity: L2 (Slow) < Normal < R2 (Fast)
    let measure_vx = |extra_mask: u32| -> i16 {
        let mut s = st.clone();
        let mut t = 2000u32;
        for _ in 0..25 {
            engine::step_with_extra(
                &mut s,
                t,
                right | extra_mask,
                2,
                &rec,
                &extra,
                &masks,
                &slots,
                &defaults,
                &macros,
            );
            t += 15;
        }
        s.mouse_vx
    };
    let vx_slow = measure_vx(l2);
    let vx_norm = measure_vx(0);
    let vx_fast = measure_vx(r2);
    assert!(
        vx_slow > 0 && vx_slow < vx_norm,
        "L2 must slow mouse ({} < {})",
        vx_slow,
        vx_norm
    );
    assert!(
        vx_fast > vx_norm,
        "R2 must speed up mouse ({} > {})",
        vx_fast,
        vx_norm
    );
}

#[test]
fn prop_via_raw_hid_live_read_write_single_button_and_commit() {
    let mut rng = Rng::new(0x71A0_0505_3131);
    let mut rec = [0u8; 180];

    // 1. INFO returns the MicroMod signature and version
    let mut req = [0u8; 32];
    req[0] = engine::VIA_CMD_INFO;
    let (rep, save) = engine::via_handle_packet(&req, &mut rec);
    let rep = rep.expect("INFO must reply");
    assert!(!save);
    assert_eq!(
        &rep[1..5],
        &[b'M', b'M', engine::VERSION_MAJOR, engine::VERSION_MINOR]
    );

    // 2. Randomized single-button live remaps on Layer 0 & Layer 1
    for _ in 0..100 {
        let layer = (rng.next_u64() & 1) as u8;
        let slot = (rng.next_u64() % 18) as u8;
        let keys = [
            rng.range(0x04, 0x28) as u8,
            rng.range(0x00, 0x28) as u8,
            0,
            0,
        ];
        let mut sreq = [0u8; 32];
        sreq[0] = engine::VIA_CMD_SET_BTN;
        sreq[1] = layer;
        sreq[2] = slot;
        sreq[4..8].copy_from_slice(&keys);
        let (srep, ssave) = engine::via_handle_packet(&sreq, &mut rec);
        assert_eq!(srep.unwrap()[3], 0);
        assert!(!ssave);

        // Read back via VIA_CMD_READ and verify exact match
        let off = if layer == 1 {
            0x64 + (slot as usize) * 4
        } else {
            0x0C + (slot as usize) * 4
        };
        let mut rreq = [0u8; 32];
        rreq[0] = engine::VIA_CMD_READ;
        rreq[1] = off as u8;
        rreq[2] = 4;
        let (rrep, _) = engine::via_handle_packet(&rreq, &mut rec);
        assert_eq!(&rrep.unwrap()[4..8], &keys);
    }

    // 3. Full 180-byte chunked write + readback + commit flag
    let mut target = [0u8; 180];
    for b in target.iter_mut() {
        *b = (rng.next_u64() & 0xFF) as u8;
    }
    let mut off = 0usize;
    while off < 180 {
        let len = (180 - off).min(24);
        let mut wreq = [0u8; 32];
        wreq[0] = engine::VIA_CMD_WRITE;
        wreq[1] = off as u8;
        wreq[2] = len as u8;
        wreq[4..4 + len].copy_from_slice(&target[off..off + len]);
        let (wrep, wsave) = engine::via_handle_packet(&wreq, &mut rec);
        assert_eq!(wrep.unwrap()[3], 0);
        assert!(!wsave);
        off += len;
    }
    assert_eq!(rec, target);

    let mut creq = [0u8; 32];
    creq[0] = engine::VIA_CMD_COMMIT;
    let (crep, csave) = engine::via_handle_packet(&creq, &mut rec);
    assert_eq!(crep.unwrap()[1], 0);
    assert!(csave, "COMMIT must trigger save_record_micro()");
}

#[test]
fn prop_scripted_macro_win_delay_hola_mundo_enter_and_via_sync() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a = mask_for_slot(&slots, 0);
    let mut rec = make_record(&[(0, [engine::KC_M0, 0, 0, 0])], &[], false);
    let mut macros = engine::MacroStore::new();

    // Build exact user-requested macro:
    //   1) Tap Win (LWin mod=0x08, key=0)
    //   2) Delay 1000 ms
    //   3) Type "hola mundo"
    //   4) Tap Enter (key=0x28)
    let mut script = Vec::new();
    script.extend_from_slice(&[engine::MACRO_OP_TAP, 0x08, 0x00]);
    script.extend_from_slice(&[engine::MACRO_OP_DELAY, 0xE8, 0x03]); // 1000 ms LE
    let txt = b"hola mundo";
    script.push(engine::MACRO_OP_TEXT);
    script.push(txt.len() as u8);
    script.extend_from_slice(txt);
    script.extend_from_slice(&[engine::MACRO_OP_TAP, 0x00, 0x28]);
    script.push(engine::MACRO_OP_END);

    // Upload via Live VIA MACRO_WRITE + MACRO_COMMIT
    let mut off = 0usize;
    while off < script.len() {
        let len = (script.len() - off).min(24);
        let mut req = [0u8; 32];
        req[0] = engine::VIA_CMD_MACRO_WRITE;
        req[1] = 0; // M0
        req[2] = off as u8;
        req[3] = len as u8;
        req[4..4 + len].copy_from_slice(&script[off..off + len]);
        let (rep, _, save_m) = engine::via_handle_packet_full(&req, &mut rec, &mut macros);
        assert_eq!(rep.unwrap()[3], 0);
        assert!(!save_m);
        off += len;
    }
    let mut creq = [0u8; 32];
    creq[0] = engine::VIA_CMD_MACRO_COMMIT;
    let (_, _, save_m) = engine::via_handle_packet_full(&creq, &mut rec, &mut macros);
    assert!(save_m, "MACRO_COMMIT must trigger flash save");

    // Press A -> play M0 and capture emitted (mod, key) transitions + timestamps!
    let mut st = QmkState::new();
    let mut t = 1000u32;
    engine::step_with_macros(&mut st, t, a, 2, &rec, &masks, &slots, &defaults, &macros);
    t += 10;

    let mut events: Vec<(u32, u8, u8)> = Vec::new();
    let mut last_pair = (0u8, 0u8);
    for _ in 0..220 {
        let o =
            engine::step_with_macros(&mut st, t, 0, 2, &rec, &masks, &slots, &defaults, &macros);
        let pair = (o.report[2], o.report[4]);
        if pair != (0, 0) && pair != last_pair {
            events.push((t, pair.0, pair.1));
        }
        last_pair = pair;
        t += 10;
        if !st.sm_active && last_pair == (0, 0) {
            break;
        }
    }

    // Verify Win tap -> >= 1000 ms gap -> "hola mundo" (10 chars) -> Enter (0x28)!
    assert_eq!(
        events.len(),
        12,
        "Expected 1 Win + 10 chars + 1 Enter = 12 events, got {:?}",
        events
    );
    assert_eq!(
        (events[0].1, events[0].2),
        (0x08, 0x00),
        "First event must be Win key"
    );
    assert!(
        events[1].0 - events[0].0 >= 1000,
        "Must wait at least 1000ms before typing 'h'"
    );
    let expected_keys: Vec<u8> = txt.iter().map(|&c| engine::ascii_to_hid(c).1).collect();
    let got_keys: Vec<u8> = events[1..11].iter().map(|e| e.2).collect();
    assert_eq!(
        got_keys, expected_keys,
        "Typed text must match 'hola mundo'"
    );
    assert_eq!(events[11].2, 0x28, "Final event must be Enter");
}

#[test]
fn prop_macro_store_zero_initialized_for_bss_and_live_reassign_triggers_immediately() {
    // Regression guard: MacroStore::new() MUST be all-zero so ARM firmware places it in .bss (NOLOAD),
    // never an orphaned .data section.
    let fresh = engine::MacroStore::new();
    assert_eq!(
        fresh.magic, 0,
        "MacroStore::new().magic must be 0 so it stays in .bss"
    );
    for slot in &fresh.slots {
        assert!(slot.iter().all(|&b| b == 0));
    }

    // Regression guard: VIA_CMD_SET_BTN replacing an existing key (e.g. 'I' = 0x0C) with M0..M7
    // must immediately fire the macro on the very next button press.
    let (masks, slots, defaults) = micro_hw_tables();
    let y = mask_for_slot(&slots, 3);
    let mut rec = make_record(&[(3, [0x0C, 0, 0, 0])], &[], false); // Y = 'I'
    let mut macros = engine::MacroStore::new();
    let mut st = QmkState::new();

    for m_id in 0..engine::NUM_MACROS as u8 {
        // Store a 1-char macro for each M0..M7
        let ch = b'a' + m_id;
        macros.slots[m_id as usize][0..4].copy_from_slice(&[engine::MACRO_OP_TEXT, 1, ch, 0]);

        // Replace Y with M{m_id} via Live VIA
        let mut req = [0u8; 32];
        req[0] = engine::VIA_CMD_SET_BTN;
        req[1] = 0; // Layer 0
        req[2] = 3; // slot 3 (Y)
        req[4] = engine::KC_M0 + m_id;
        engine::via_handle_packet_full(&req, &mut rec, &mut macros);

        // Press Y once -> must emit `ch` within 2 ticks, NOT old 'I' (0x0C)!
        let t0 = 5000 + (m_id as u32) * 500;
        engine::step_with_macros(&mut st, t0, y, 2, &rec, &masks, &slots, &defaults, &macros);
        engine::step_with_macros(
            &mut st,
            t0 + 10,
            0,
            2,
            &rec,
            &masks,
            &slots,
            &defaults,
            &macros,
        );
        let o = engine::step_with_macros(
            &mut st,
            t0 + 20,
            0,
            2,
            &rec,
            &masks,
            &slots,
            &defaults,
            &macros,
        );
        let expected_hid = engine::ascii_to_hid(ch).1;
        assert_eq!(
            o.report[4], expected_hid,
            "M{} must fire immediately after replacing Y",
            m_id
        );
        // Let macro finish cleanly
        engine::step_with_macros(
            &mut st,
            t0 + 100,
            0,
            2,
            &rec,
            &masks,
            &slots,
            &defaults,
            &macros,
        );
        engine::step_with_macros(
            &mut st,
            t0 + 150,
            0,
            2,
            &rec,
            &masks,
            &slots,
            &defaults,
            &macros,
        );
    }
}

/// The firmware and the CLI are released together, so their versions must match.
#[test]
fn firmware_version_matches_the_workspace() {
    let manifest = include_str!("../../firmware/Cargo.toml");
    let version = manifest
        .lines()
        .find_map(|line| line.strip_prefix("version = \""))
        .and_then(|rest| rest.strip_suffix('"'))
        .expect("firmware/Cargo.toml has a version");
    assert_eq!(version, env!("CARGO_PKG_VERSION"));
    let major_minor: Vec<u8> = version
        .split('.')
        .take(2)
        .map(|n| n.parse().unwrap())
        .collect();
    assert_eq!(major_minor, [engine::VERSION_MAJOR, engine::VERSION_MINOR]);
}

#[test]
fn prop_podcast_fast_forward_and_rewind_consumer_reports() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a = mask_for_slot(&slots, 0);
    let b = mask_for_slot(&slots, 1);

    let rec = make_record(
        &[
            (0, [0xB2, 0, 0, 0]), // Fast Forward -> 0x00B3
            (1, [0xB4, 0, 0, 0]), // Rewind       -> 0x00B4
        ],
        &[],
        false,
    );

    let mut st = QmkState::new();
    let ff = step(&mut st, 1000, a, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(ff.report_len, 4);
    assert_eq!(&ff.report[..4], &[0xA1, 0x03, 0xB3, 0x00]);

    step(&mut st, 1050, 0, 2, &rec, &masks, &slots, &defaults);

    let rw = step(&mut st, 1100, b, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(rw.report_len, 4);
    assert_eq!(&rw.report[..4], &[0xA1, 0x03, 0xB4, 0x00]);
}

#[test]
fn prop_multihost_bt_vault_and_switch_keycodes() {
    // 1. Vault preserves all 4 independent K-Mode pairings + BTstack NVRAM roundtrip
    let mut vault = engine::BtHostStore::new();
    let mut k_live = [0x11u8; engine::BT_KREC_SIZE];
    let mut nv_live = [0xA1u8; engine::BT_NVRAM_SIZE];

    // First switch 0 -> 1 backs up existing host 0 and loads blank host 1
    assert!(vault.switch_slot(1, &mut k_live, &mut nv_live));
    assert_eq!(vault.active_slot, 1);
    assert_eq!(k_live, [0u8; engine::BT_KREC_SIZE]);
    assert_eq!(nv_live, [0u8; engine::BT_NVRAM_SIZE]);

    // Simulate pairing host 1 (e.g. PC), then switching to host 2 (e.g. iPad)
    k_live = [0x22u8; engine::BT_KREC_SIZE];
    nv_live = [0xB2u8; engine::BT_NVRAM_SIZE];
    assert!(vault.switch_slot(2, &mut k_live, &mut nv_live));
    assert_eq!(vault.active_slot, 2);

    // Switching to same slot is a no-op (returns false)
    assert!(!vault.switch_slot(2, &mut k_live, &mut nv_live));

    // Switch back to host 0 (Kindle) -> exact original pairing restored!
    assert!(vault.switch_slot(0, &mut k_live, &mut nv_live));
    assert_eq!(k_live, [0x11u8; engine::BT_KREC_SIZE]);
    assert_eq!(nv_live, [0xA1u8; engine::BT_NVRAM_SIZE]);

    // Switch back to host 1 (PC) -> exact PC pairing restored!
    assert!(vault.switch_slot(1, &mut k_live, &mut nv_live));
    assert_eq!(k_live, [0x22u8; engine::BT_KREC_SIZE]);
    assert_eq!(nv_live, [0xB2u8; engine::BT_NVRAM_SIZE]);

    // 2. Engine emits bt_switch_slot on key-down edge only for BT1..BT4
    let (masks, slots, defaults) = micro_hw_tables();
    let a = mask_for_slot(&slots, 0);
    let b = mask_for_slot(&slots, 1);
    let x = mask_for_slot(&slots, 2);
    let y = mask_for_slot(&slots, 3);
    let rec = make_record(
        &[
            (0, [engine::KC_BT1, 0, 0, 0]),
            (1, [engine::KC_BT2, 0, 0, 0]),
            (2, [engine::KC_BT3, 0, 0, 0]),
            (3, [engine::KC_BT4, 0, 0, 0]),
        ],
        &[],
        false,
    );
    let mut st = QmkState::new();
    assert_eq!(
        step(&mut st, 1000, a, 2, &rec, &masks, &slots, &defaults).bt_switch_slot,
        Some(0)
    );
    // Holding the same button must NOT re-trigger
    assert_eq!(
        step(&mut st, 1020, a, 2, &rec, &masks, &slots, &defaults).bt_switch_slot,
        None
    );
    step(&mut st, 1040, 0, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(
        step(&mut st, 1060, b, 2, &rec, &masks, &slots, &defaults).bt_switch_slot,
        Some(1)
    );
    step(&mut st, 1080, 0, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(
        step(&mut st, 1100, x, 2, &rec, &masks, &slots, &defaults).bt_switch_slot,
        Some(2)
    );
    step(&mut st, 1120, 0, 2, &rec, &masks, &slots, &defaults);
    assert_eq!(
        step(&mut st, 1140, y, 2, &rec, &masks, &slots, &defaults).bt_switch_slot,
        Some(3)
    );

    // 3. Disconnected BT 1..4 detection works both on Layer 0 and with MO(1) held for Layer 1
    let l2 = mask_for_slot(&slots, 6);
    let rec_l1 = make_record(
        &[(6, [engine::KC_MO1, 0, 0, 0])],
        &[
            (0, [engine::KC_BT1, 0, 0, 0]),
            (1, [engine::KC_BT2, 0, 0, 0]),
        ],
        false,
    );
    assert_eq!(
        engine::detect_bt_switch_disconnected(a, &rec_l1, &masks, &slots),
        None
    );
    assert_eq!(
        engine::detect_bt_switch_disconnected(l2 | a, &rec_l1, &masks, &slots),
        Some(0)
    );
    assert_eq!(
        engine::detect_bt_switch_disconnected(l2 | b, &rec_l1, &masks, &slots),
        Some(1)
    );
}

#[test]
fn prop_multihost_bt_mac_offset_produces_four_distinct_macs_for_every_base() {
    for base in 0u8..=255u8 {
        let mut seen = [false; 256];
        for slot in 0u8..4u8 {
            let mac0 = base.wrapping_add(slot);
            assert!(
                !seen[mac0 as usize],
                "slot {} collided with another slot for base MAC byte 0x{:02X}",
                slot, base
            );
            seen[mac0 as usize] = true;
        }
    }
}

#[test]
fn prop_multihost_bt_vault_random_switch_sequence_preserves_every_slot() {
    let mut rng = Rng::new(0xB740_5107);
    let mut vault = engine::BtHostStore::new();

    // Expected model for each of the 4 slots
    let mut expected_k = [[0u8; engine::BT_KREC_SIZE]; 4];
    let mut expected_nv = [[0u8; engine::BT_NVRAM_SIZE]; 4];
    let mut k_live = [0u8; engine::BT_KREC_SIZE];
    let mut nv_live = [0u8; engine::BT_NVRAM_SIZE];

    // Seed initial slot 0 with distinct data
    for b in &mut k_live {
        *b = (rng.next_u64() & 0xFF) as u8;
    }
    for b in &mut nv_live {
        *b = (rng.next_u64() & 0xFF) as u8;
    }
    expected_k[0] = k_live;
    expected_nv[0] = nv_live;

    for _ in 0..200 {
        let target = (rng.next_u64() % 6) as u8; // includes invalid slots 4, 5
        let prev = vault.active_slot;
        // Mutate live data before switching to simulate fresh pairing on current slot
        if (rng.next_u64() & 3) == 0 {
            k_live[0] = (rng.next_u64() & 0xFF) as u8;
            nv_live[0] = (rng.next_u64() & 0xFF) as u8;
            expected_k[prev as usize] = k_live;
            expected_nv[prev as usize] = nv_live;
        }
        let switched = vault.switch_slot(target, &mut k_live, &mut nv_live);
        if target >= 4 || target == prev {
            assert!(!switched, "invalid or same-slot switch must return false");
            assert_eq!(vault.active_slot, prev);
            assert_eq!(k_live, expected_k[prev as usize]);
            assert_eq!(nv_live, expected_nv[prev as usize]);
        } else {
            assert!(switched, "valid cross-slot switch must return true");
            assert_eq!(vault.active_slot, target);
            assert_eq!(k_live, expected_k[target as usize]);
            assert_eq!(nv_live, expected_nv[target as usize]);
        }
    }
}

#[test]
fn prop_multihost_bt_disconnected_switch_respects_layer_and_rejects_non_bt_keys() {
    let mut rng = Rng::new(0xD15C_0B70);
    let (masks, slots, _defaults) = micro_hw_tables();
    let bt_codes = [
        engine::KC_BT1,
        engine::KC_BT2,
        engine::KC_BT3,
        engine::KC_BT4,
    ];
    let fn_mask = mask_for_slot(&slots, 10); // Star = MO(1)

    for _ in 0..100 {
        let mut l0 = [(0u8, [0u8; 4]); 16];
        let mut l1 = [(0u8, [0u8; 4]); 16];
        for i in 0..16 {
            let s = slots[i];
            l0[i] = (s, [0x04 + (i as u8), 0, 0, 0]);
            l1[i] = (s, [0x1E + (i as u8), 0, 0, 0]);
        }
        // Star (slot 10) = MO(1)
        let star_idx = slots.iter().position(|&s| s == 10).unwrap();
        l0[star_idx] = (10, [engine::KC_MO1, 0, 0, 0]);

        // Place a random BT slot on a random non-Star button on Layer 1
        let target_slot = (rng.next_u64() % 4) as usize;
        let btn_idx = loop {
            let idx = (rng.next_u64() % 16) as usize;
            if idx != star_idx {
                break idx;
            }
        };
        let btn_slot = slots[btn_idx];
        l1[btn_idx] = (btn_slot, [bt_codes[target_slot], 0, 0, 0]);

        let rec = make_record(&l0, &l1, false);
        let btn_mask = masks[btn_idx];

        // Without MO(1), pressing btn must NOT trigger BT switch
        assert_eq!(
            engine::detect_bt_switch_disconnected(btn_mask, &rec, &masks, &slots),
            None
        );
        // With MO(1), pressing btn MUST trigger target_slot
        assert_eq!(
            engine::detect_bt_switch_disconnected(fn_mask | btn_mask, &rec, &masks, &slots),
            Some(target_slot as u8)
        );
    }
}

#[test]
fn prop_via_info_telemetry_encodes_slot_battery_and_charging_flags() {
    let mut rec = [0u8; 180];
    let mut macros = engine::MacroStore::new();
    let mut req = [0u8; 32];
    req[0] = engine::VIA_CMD_INFO;

    for bt_slot in 0u8..=6u8 {
        for battery_pct in [0u8, 1, 42, 100, 101, 255] {
            for charging in [false, true] {
                let telemetry = engine::ViaTelemetry {
                    bt_slot,
                    battery_pct,
                    charging,
                };
                let (rep_opt, save_rec, save_mac) = engine::via_handle_packet_with_telemetry(
                    &req,
                    &mut rec,
                    &mut macros,
                    telemetry,
                );
                assert!(!save_rec && !save_mac);
                let rep = rep_opt.expect("VIA_CMD_INFO must return a reply");
                assert_eq!(rep[0], engine::VIA_CMD_INFO);
                assert_eq!(rep[1], b'M');
                assert_eq!(rep[2], b'M');

                let flags = rep[10];
                if (1..=4).contains(&bt_slot) {
                    assert_eq!(rep[8], bt_slot, "bt_slot must be 1-based (1..=4)");
                    assert_ne!(flags & engine::VIA_STATUS_SLOT_VALID, 0);
                } else {
                    assert_eq!(rep[8], 0);
                    assert_eq!(flags & engine::VIA_STATUS_SLOT_VALID, 0);
                }
                if (1..=100).contains(&battery_pct) {
                    assert_eq!(rep[9], battery_pct);
                    assert_ne!(flags & engine::VIA_STATUS_BATTERY_VALID, 0);
                } else {
                    assert_eq!(rep[9], 0);
                    assert_eq!(flags & engine::VIA_STATUS_BATTERY_VALID, 0);
                }
                assert_eq!((flags & engine::VIA_STATUS_CHARGING) != 0, charging);
                assert_ne!(flags & engine::VIA_STATUS_4LAYERS, 0);
            }
        }
    }
}

#[test]
fn prop_four_editable_layers_default_empty_and_via_sync() {
    let (masks, slots, defaults) = micro_hw_tables();
    let a = mask_for_slot(&slots, 0);
    let b = mask_for_slot(&slots, 1);
    let l2 = mask_for_slot(&slots, 6);
    let r2 = mask_for_slot(&slots, 7);

    // Layer 0: A='A'(0x04), B='B'(0x05), L2=MO(2), R2=MO(3). Layers 1, 2, 3 start empty!
    let mut rec = make_record(
        &[
            (0, [0x04, 0, 0, 0]),
            (1, [0x05, 0, 0, 0]),
            (6, [engine::KC_MO2, 0, 0, 0]),
            (7, [engine::KC_MO3, 0, 0, 0]),
        ],
        &[],
        false,
    );
    let mut extra = engine::ExtraLayersStore::new();
    let mut macros = engine::MacroStore::new();
    let mut st = QmkState::new();

    // Empty Layer 2 & Layer 3 fall through cleanly to Layer 0 (no hardcoded Mouse/SmartHome!)
    let o_l2 = engine::step_with_extra(
        &mut st,
        1000,
        l2 | a,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(
        o_l2.report[1], 0x01,
        "Empty Layer 2 must fall through to Layer 0 keyboard key"
    );
    assert_eq!(o_l2.report[4], 0x04);
    engine::step_with_extra(
        &mut st, 1020, 0, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );

    let o_l3 = engine::step_with_extra(
        &mut st,
        1040,
        r2 | b,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(
        o_l3.report[1], 0x01,
        "Empty Layer 3 must fall through to Layer 0 keyboard key"
    );
    assert_eq!(o_l3.report[4], 0x05);
    engine::step_with_extra(
        &mut st, 1060, 0, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );

    // Edit Layer 2 slot 0 = 'X'(0x1B) and Layer 3 slot 1 = 'Y'(0x1C) via Live VIA SET_BTN
    let mut req = [0u8; 32];
    req[0] = engine::VIA_CMD_SET_BTN;
    req[1] = 2;
    req[2] = 0;
    req[4] = 0x1B;
    let (rep2, _, _, _) = engine::via_handle_packet_v2(
        &req,
        &mut rec,
        &mut extra,
        &mut macros,
        engine::ViaTelemetry::default(),
    );
    assert_eq!(rep2.unwrap()[3], 0);

    req[1] = 3;
    req[2] = 1;
    req[4] = 0x1C;
    let (rep3, _, _, _) = engine::via_handle_packet_v2(
        &req,
        &mut rec,
        &mut extra,
        &mut macros,
        engine::ViaTelemetry::default(),
    );
    assert_eq!(rep3.unwrap()[3], 0);

    // Now Layer 2 + A -> 'X', Layer 3 + B -> 'Y', while unbound Layer 2 + B still falls through to 'B'
    let o_l2_x = engine::step_with_extra(
        &mut st,
        1100,
        l2 | a,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(o_l2_x.report[4], 0x1B);
    engine::step_with_extra(
        &mut st, 1120, 0, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );

    let o_l3_y = engine::step_with_extra(
        &mut st,
        1140,
        r2 | b,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(o_l3_y.report[4], 0x1C);
    engine::step_with_extra(
        &mut st, 1160, 0, 2, &rec, &extra, &masks, &slots, &defaults, &macros,
    );

    let o_l2_b = engine::step_with_extra(
        &mut st,
        1180,
        l2 | b,
        2,
        &rec,
        &extra,
        &masks,
        &slots,
        &defaults,
        &macros,
    );
    assert_eq!(
        o_l2_b.report[4], 0x05,
        "Unbound slot on Layer 2 must remain transparent"
    );

    // Verify VIA_CMD_EXTRA_READ and VIA_CMD_EXTRA_COMMIT
    let mut r_req = [0u8; 32];
    r_req[0] = engine::VIA_CMD_EXTRA_READ;
    r_req[1] = 0; // Layer 2
    r_req[2] = 0;
    r_req[3] = 4;
    let (r_rep, _, _, _) = engine::via_handle_packet_v2(
        &r_req,
        &mut rec,
        &mut extra,
        &mut macros,
        engine::ViaTelemetry::default(),
    );
    assert_eq!(r_rep.unwrap()[4], 0x1B);

    let mut c_req = [0u8; 32];
    c_req[0] = engine::VIA_CMD_EXTRA_COMMIT;
    let (_, _, _, save_extra) = engine::via_handle_packet_v2(
        &c_req,
        &mut rec,
        &mut extra,
        &mut macros,
        engine::ViaTelemetry::default(),
    );
    assert!(save_extra);
}
