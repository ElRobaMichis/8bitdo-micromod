#!/usr/bin/env python3
"""Property-based regression tests for tools/micromod.py (Yichip cipher, Thumb-2 BL, safety guards)."""

import importlib.util
import random
import struct
import unittest
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "micromod_cli", Path(__file__).resolve().parent / "micromod.py"
)
mm = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mm)


def decode_thumb_bl(src_pc: int, ins_bytes: bytes) -> int:
    hw1, hw2 = struct.unpack("<HH", ins_bytes)
    assert (hw1 & 0xF800) == 0xF000 and (hw2 & 0xD000) == 0xD000
    S = (hw1 >> 10) & 1
    imm10 = hw1 & 0x3FF
    J1 = (hw2 >> 13) & 1
    J2 = (hw2 >> 11) & 1
    imm11 = hw2 & 0x7FF
    I1 = (~(J1 ^ S)) & 1
    I2 = (~(J2 ^ S)) & 1
    off = (S << 24) | (I1 << 23) | (I2 << 22) | (imm10 << 12) | (imm11 << 1)
    if S:
        off -= (1 << 25)
    return src_pc + 4 + off


class MicroModPropertyTests(unittest.TestCase):
    def test_prop_yichip_cipher_roundtrip(self):
        rng = random.Random(0x8B17D0)
        for _ in range(100):
            blocks = rng.randint(1, 20)
            payload = rng.randbytes(blocks * 512)
            ver = rng.randint(100, 999)
            dat = mm.yichip_encrypt_dat(payload, version=ver, addr=mm.BASE_ADDR, pid=mm.MICRO_PID)
            self.assertEqual(len(dat), mm.HEADER_SIZE + len(payload))
            decrypted = mm.yichip_decrypt_dat(dat)
            self.assertEqual(decrypted, payload)

    def test_prop_thumb_bl_encode_decode_roundtrip(self):
        rng = random.Random(0xC07E0)
        for _ in range(500):
            src = mm.BASE_ADDR + rng.randrange(0, 0x20000, 2)
            dst = mm.BASE_ADDR + rng.randrange(0, 0x50000, 2)
            enc = mm.encode_thumb_bl(src, dst)
            self.assertEqual(decode_thumb_bl(src, enc), dst)

    def test_bootloader_safety_constants(self):
        # Verified against live 8BitDo Micro v1.05 hardware
        self.assertEqual(mm.BASE_ADDR, 0x01018000)
        self.assertEqual(mm.MICRO_PID, 0x9020)
        self.assertEqual(mm.MICROMOD_ENTRY, 0x0102B000)
        self.assertEqual(mm.STOCK_V105_MD5, "a08fbc8e7a9fcf83d64b23fb83c1b4d3")
        # Never allow erasing below 0x01017000 (bootloader + BT radio ROM)
        self.assertGreaterEqual(mm.BASE_ADDR, 0x01018000)

    def test_mouse_sdp_descriptor_splice_lengths(self):
        n = len(mm.EXTRA_HID_DESC)
        self.assertEqual(n, 96)
        # Verify synthetic stock SDP record transforms cleanly from 508 -> 604 bytes (Mouse + VIA Raw HID)
        fake_fw = bytearray(mm.STOCK_V105_LEN)
        sdp_off = 0x0102A13F - mm.BASE_ADDR
        fake_fw[sdp_off + 13] = 0x36
        fake_fw[sdp_off + 14] = 0x01
        fake_fw[sdp_off + 15] = 0x73
        fake_fw[sdp_off + 204 : sdp_off + 215] = bytes.fromhex("0902063580357e0822257a")
        fake_fw[sdp_off + 337 : sdp_off + 340] = b"\x09\x02\x07"
        sdp = mm.build_mouse_sdp_record(bytes(fake_fw))
        self.assertEqual(len(sdp), 604)
        self.assertEqual((sdp[14] << 8) | sdp[15], 0x0173 + n)
        self.assertEqual(sdp[208], 0x80 + n)
        self.assertEqual(sdp[210], 0x7E + n)
        self.assertEqual(sdp[214], 0x7A + n)
        self.assertEqual(sdp[337 : 337 + n], mm.EXTRA_HID_DESC)
        self.assertEqual(sdp[337 + n : 337 + n + 3], b"\x09\x02\x07")

    def test_compiled_firmware_elf_has_zero_data_section(self):
        elf_path = Path(__file__).resolve().parent.parent / "firmware" / "target" / "thumbv6m-none-eabi" / "release" / "micromod-fw"
        if elf_path.exists():
            # extract_elf_load_segment raises RuntimeError if any non-empty .data section exists!
            code = mm.extract_elf_load_segment(elf_path, mm.MICROMOD_ENTRY)
            self.assertGreater(len(code), 0)

    def test_koreader_plugin_regression_invariants(self):
        repo_root = Path(__file__).resolve().parent.parent
        ko_dir = repo_root / "koreader" / "micromod.koplugin"
        bt_lua = (ko_dir / "bluetooth.lua").read_text(encoding="utf-8")
        ui_lua = (ko_dir / "ui.lua").read_text(encoding="utf-8")
        bridge_lua = (ko_dir / "input_bridge.lua").read_text(encoding="utf-8")
        main_lua = (ko_dir / "main.lua").read_text(encoding="utf-8")

        # 1. Every ace_bt_cli invocation must exit cleanly via `echo exit` (prevents 1MB EOF stdout flood)
        self.assertIn("echo exit", bt_lua)
        self.assertEqual(bt_lua.count("ace_bt_cli"), 2)  # comment + runAceBtCli helper only

        # 2. Pair must clear stale bonds to avoid ACE_STATUS_ALREADY_BONDED (-1507)
        self.assertIn("_isBonded", bt_lua)
        self.assertIn("1507", bt_lua)

        # 3. Scan & pair UI must repaint immediately and force full EPD refresh on close
        self.assertIn("UIManager:forceRePaint()", ui_lua)
        self.assertIn('UIManager:setDirty("all", "full")', ui_lua)
        self.assertIn("UIManager:scheduleIn(", ui_lua)

        # 4. Reconnect must close stale Input.opened_devices entry and track sysfs_path
        self.assertIn("Device.input.close", bridge_lua)
        self.assertIn("sysfs_path", bt_lua)
        self.assertIn("sysfs_path", main_lua)

    def test_firmware_multihost_hardware_safety_invariants(self):
        repo_root = Path(__file__).resolve().parent.parent
        fw_main = (repo_root / "firmware" / "src" / "main.rs").read_text(encoding="utf-8")

        # Never use power-off latch 0x0101E1F8 for BT host switch; must use silicon reset 0x010263A8
        self.assertIn("0x0102_63A8", fw_main)
        # Blue LED bit is 4 (not Red = 1)
        self.assertIn("led_fn(7, 4)", fw_main)
        # Disconnected switch guard must use 32-bit magic sentinel (NOLOAD .bss is not zero-initialized)
        self.assertIn("BT_SWITCH_MAGIC", fw_main)
        # Disconnect must happen before the post-save blink + hw_reset
        disc_pos = fw_main.rindex("bt_disc()")
        blink_pos = fw_main.rindex("blink_bt_slot(target + 1)")
        reset_pos = fw_main.rindex("hw_reset()")
        self.assertLess(disc_pos, blink_pos)
        self.assertLess(blink_pos, reset_pos)
        # Live VIA telemetry + 4 editable layers wired, never overwrite byte 8 with 0-based slot
        self.assertIn("0x0002_0300", fw_main)
        self.assertIn("0x0002_06B2", fw_main)
        self.assertIn("0x0107_9000", fw_main)
        self.assertIn("EXTRA_LAYERS_INIT_MAGIC", fw_main)
        self.assertIn("via_handle_packet_v2", fw_main)
        self.assertNotIn("tx[2 + 8] = ACTIVE_BT_SLOT", fw_main)


if __name__ == "__main__":
    unittest.main()
