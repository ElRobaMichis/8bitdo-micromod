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


if __name__ == "__main__":
    unittest.main()
