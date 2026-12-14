#!/usr/bin/env python3
"""
MicroMod builder and USB bootloader flasher for the 8BitDo Micro (Yichip YC3121-L).

Uses the Python standard library only. It never redistributes 8BitDo's firmware:
the official v1.05 image is downloaded from 8BitDo's own server on demand and its
checksum verified. The open-source engine (`firmware/`) is linked into it, the result
is encrypted with the Yichip bootloader cipher and, optionally, flashed over USB HID
(`VID 0x2DC8 / PID 0x3208`).

The Yichip cipher is based on 8CryptDo v2.0 (MIT License, AeroModes); see THIRD_PARTY_NOTICES.md.

Usage:
  python tools/micromod.py build             # Build build/micromod-<version>.dat
  python tools/micromod.py flash             # Build, then flash it over the USB bootloader
  python tools/micromod.py flash file.dat    # Flash any .dat file over the USB bootloader
  python tools/micromod.py restore           # Flash the official 8BitDo v1.05 firmware
  python tools/micromod.py package           # Build the files a GitHub release ships
"""

import argparse
import ctypes
import datetime
import hashlib
import json
import platform
import re
import struct
import subprocess
import time
import urllib.request
from pathlib import Path

# ============================================================================
# Constants (verified on 8BitDo Micro hardware, Yichip YC3121-L)
# ============================================================================
STOCK_FW_TYPE = "60"  # 8BitDo Micro
STOCK_V105_MD5 = "a08fbc8e7a9fcf83d64b23fb83c1b4d3"
STOCK_V105_LEN = 77824
BASE_ADDR = 0x01018000
MICRO_PID = 0x9020
FW_VERSION = 105
MICROMOD_ENTRY = 0x0102B000  # LED hook at +0x00, QMK report builder at +0x04
WEB_INSTALLER_URL = "https://elrobamichis.github.io/8bitdo-micromod/"

BLOCK = 128
HEADER_SIZE = 28
UINT32_MAX = 0xFFFFFFFF

SEED_TABLE = (
    0xF428, 0x50C3, 0x3071, 0x722A, 0x848D, 0x0DD7, 0x5B3E, 0x56EF, 0x3AD3,
    0x510A, 0x0147, 0x417A, 0x886C, 0x12AE, 0x3C9C, 0x5DD3, 0x2D6E, 0x615B,
    0xD68B, 0x5BCC, 0xD3E3, 0x2D48, 0xC15B, 0xA342, 0x5E54, 0x4D90, 0xAF30,
    0x7A74, 0x05A8, 0x5E0B, 0x53B4, 0xC56A, 0xDB56, 0x6F88, 0x367E, 0x3814,
    0x4E53, 0x184E, 0x2227, 0x0024, 0x7705, 0x4FD0, 0x42AE, 0x71C5, 0x5004,
    0xBFF0, 0x1E71, 0x3330, 0xF02A, 0x470B, 0x4142, 0x2EA0, 0x56EC, 0x424F,
    0x7982, 0x1361, 0xD7C3, 0x0DC8, 0x1552, 0x5537, 0xA2B9, 0x4E96, 0x7243,
    0xA00A, 0xC620, 0xED93, 0xE24F, 0x82DC, 0x0BE4, 0x240B, 0x7118, 0xDD34,
    0xF0D2, 0xE406, 0x7F07, 0xF800, 0x327B, 0xDB9C, 0x547A, 0xFCC2, 0x8835,
    0x539A, 0x320D, 0xF492, 0xE6EC, 0x26BC, 0x6FC3, 0xA9C8, 0x00E9, 0xC11B,
    0xD224, 0x199A, 0x2484, 0x1F47, 0xCE36, 0x2F14, 0x9972, 0x6801, 0x6C86,
    0x5C33, 0x8274, 0x0E1F, 0xF5F6, 0x885F, 0x02B3, 0x9605, 0x39BC, 0xDBBD,
    0x9E2D, 0xED7D, 0x5968, 0xE436, 0xA8DD, 0x1981, 0x5B9A, 0x93F4, 0x91D5,
    0x4CBE, 0x5CFC, 0x8FC3, 0x1484, 0x101C, 0x4251, 0x17BF, 0xFB91, 0xF156,
    0x0B4A, 0x2205, 0x949F, 0x1E4E, 0xC9F0, 0xB66C, 0xACCF, 0x5C44, 0xE3BB,
    0x5BFD, 0xF3EC, 0xA47C, 0x6BC8, 0x46B3, 0xB5CD, 0xD223, 0x7022, 0x046F,
    0xB7C8, 0x0B51, 0xD416, 0x5041, 0x95D1, 0xB7F0, 0x456F, 0xEC16, 0xE119,
    0x8BD4, 0x43AD, 0xC04F, 0x16B2, 0x802D, 0xD7E2, 0x16AC, 0x833F, 0x1660,
    0x993E, 0xD4F4, 0x9AC7, 0xE9A1, 0x12A5, 0x0504, 0x931E, 0xECC2, 0x157D,
    0xE013, 0x8562, 0x8693, 0x9237, 0xD7F7, 0xC59D, 0xEAC2, 0x7CD0, 0xBA88,
    0x5BD1, 0x09B5, 0x9C15, 0xACC0, 0xAA02, 0x0FDE, 0x434D, 0xE9E5, 0x8BE7,
    0x601E, 0x8B55, 0x2E39, 0x1C1D, 0x0CDC, 0x1E81, 0xE405, 0x82AF, 0xF6C2,
    0x53E9, 0x3E0A, 0x09DD, 0x173E, 0xA207, 0xD23D, 0x5DDF, 0x182E, 0x1A62,
    0xC02E, 0xEDB9, 0x0D6A, 0x6687, 0x37B4, 0x1EDC, 0xEACD, 0xC515, 0x495B,
    0x39B2, 0x9972, 0x9E49, 0xAC4E, 0xD364, 0x96B7, 0xBBB5, 0x412E, 0x8BB7,
    0xA647, 0x3A9C, 0x93CF, 0x0AD3, 0x388C, 0x9C1C, 0x8268, 0x0BCD, 0xC814,
    0x6521, 0x608A, 0x7120, 0xDBCA, 0xD2D0, 0xFA37, 0xC9A5, 0x56C8, 0x2066,
    0xF8C9, 0x1872, 0x352B, 0x1908, 0x991E, 0xA478, 0x45A3, 0x0E8C, 0x2486,
    0xE293, 0x8D55, 0x2912, 0x2129,
)

INDEX_XOR = (
    (0x00, 0x82, 0x83, 0x81, 0x03, 0x81, 0x83, 0x81),
    (0x86, 0x83, 0x81, 0x82, 0x03, 0x05, 0x82, 0x82),
)


# ============================================================================
# Yichip cipher (8CryptDo v2.0 algorithm)
# ============================================================================
def _rotr(x: int, r: int) -> int:
    r &= 31
    x &= UINT32_MAX
    return ((x >> r) | (x << (32 - r))) & UINT32_MAX if r else x


def _yichip_keystream(block: int, pos: int) -> int:
    base = (block * 0x01200210 + (block >> 8)) & UINT32_MAX
    counter = (base + pos * 0xEE97FAFA) & UINT32_MAX
    e = (block + (block >> 8)) & 0xFF
    si1 = e ^ INDEX_XOR[e >> 7][e & 7]
    e2 = e ^ 0xF9
    si2 = e2 ^ INDEX_XOR[e2 >> 7][e2 & 7]
    bkey = (SEED_TABLE[si1] << 16) | SEED_TABLE[si2]
    mask = _rotr(bkey, 16 * pos)
    return counter ^ mask


def yichip_decrypt_dat(dat: bytes) -> bytes:
    ver, addr, plen, pid = struct.unpack_from("<IIII", dat, 0)
    if addr != BASE_ADDR or pid != MICRO_PID or HEADER_SIZE + plen > len(dat):
        raise ValueError(f"Unexpected .dat header: ver={ver} addr=0x{addr:08X} len={plen} pid=0x{pid:04X}")
    words = list(struct.unpack(f"<{plen // 4}I", dat[HEADER_SIZE:HEADER_SIZE + plen]))
    out = []
    for i, c in enumerate(words):
        block, pos = i // BLOCK, i % BLOCK
        dechained = c if pos == 0 else c ^ _rotr(words[i - 1], 18)
        out.append(dechained ^ _yichip_keystream(block, pos))
    return struct.pack(f"<{len(out)}I", *out)


def yichip_encrypt_dat(plain: bytes, version: int = FW_VERSION, addr: int = BASE_ADDR, pid: int = MICRO_PID) -> bytes:
    pad = (-len(plain)) % (BLOCK * 4)
    padded = plain + b"\xFF" * pad
    words = list(struct.unpack(f"<{len(padded) // 4}I", padded))
    enc = []
    for i, p in enumerate(words):
        block, pos = i // BLOCK, i % BLOCK
        dechained = p ^ _yichip_keystream(block, pos)
        enc.append(dechained if pos == 0 else dechained ^ _rotr(enc[i - 1], 18))
    header = struct.pack("<IIII12s", version, addr, len(padded), pid, b"\x00" * 12)
    return header + struct.pack(f"<{len(enc)}I", *enc)


# ============================================================================
# ARM Thumb-2 BL Encoder & ELF Loader
# ============================================================================
def encode_thumb_bl(src_pc: int, dst: int) -> bytes:
    offset = dst - (src_pc + 4)
    if offset < -(1 << 24) or offset >= (1 << 24) or (offset & 1):
        raise ValueError(f"BL out of range: 0x{src_pc:08X} -> 0x{dst:08X}")
    S = (offset >> 24) & 1
    I1 = (offset >> 23) & 1
    I2 = (offset >> 22) & 1
    imm10 = (offset >> 12) & 0x3FF
    imm11 = (offset >> 1) & 0x7FF
    J1 = (~(I1 ^ S)) & 1
    J2 = (~(I2 ^ S)) & 1
    hw1 = 0xF000 | (S << 10) | imm10
    hw2 = 0xD000 | (J1 << 13) | (1 << 12) | (J2 << 11) | imm11
    return struct.pack("<HH", hw1, hw2)


def extract_elf_load_segment(elf_path: Path, expected_vaddr: int) -> bytes:
    elf = elf_path.read_bytes()
    if elf[:4] != b"\x7fELF":
        raise ValueError(f"Not an ELF file: {elf_path}")
    # Safety guard: ensure no initialized .data section exists (firmware has no .data copy startup)
    e_shoff = struct.unpack_from("<I", elf, 32)[0]
    e_shentsize, e_shnum, e_shstrndx = struct.unpack_from("<HHH", elf, 46)
    shstr_off = struct.unpack_from("<I", elf, e_shoff + e_shstrndx * e_shentsize + 16)[0]
    for i in range(e_shnum):
        n_off, _, sh_flags, _, _, sh_size = struct.unpack_from("<IIIIII", elf, e_shoff + i * e_shentsize)
        name = elf[shstr_off + n_off : elf.find(b"\x00", shstr_off + n_off)].decode("ascii", "ignore")
        if name == ".data" and sh_size > 0 and (sh_flags & 2):
            raise RuntimeError("ELF contains non-empty .data section! All statics must be zero-initialized (.bss).")
    e_phoff = struct.unpack_from("<I", elf, 28)[0]
    e_phentsize, e_phnum = struct.unpack_from("<HH", elf, 42)
    for i in range(e_phnum):
        p_type, p_offset, p_vaddr, _, p_filesz, _ = struct.unpack_from("<IIIIII", elf, e_phoff + i * e_phentsize)
        if p_type == 1 and p_vaddr == expected_vaddr and p_filesz > 0:
            return elf[p_offset:p_offset + p_filesz]
    raise RuntimeError(f"No PT_LOAD segment at 0x{expected_vaddr:08X} in {elf_path}")


# ============================================================================
# Official 8BitDo Stock v1.05 Downloader
# ============================================================================
def fetch_stock_v105(cache_dir: Path) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached = cache_dir / "stock_micro_v1.05.dat"
    if cached.exists() and hashlib.md5(cached.read_bytes()).hexdigest() == STOCK_V105_MD5:
        print(f"Using cached official v1.05: {cached}")
        return cached

    print("Querying 8BitDo firmware server for official Micro v1.05...")
    # The server answers this query only as a POST; a GET returns an empty body.
    req = urllib.request.Request(
        "http://dl.8bitdo.com:8080/firmware/select",
        data=b"",
        headers={"Type": STOCK_FW_TYPE, "User-Agent": "8BitDo-Ultimate-Software"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    target = None
    for item in data.get("list", []):
        if str(item.get("md5", "")).lower() == STOCK_V105_MD5 or abs(float(item.get("version", 0)) - 1.05) < 0.005:
            target = item
            break
    if not target:
        raise RuntimeError("Could not find official 8BitDo Micro v1.05 on 8BitDo's server.")

    url = "http://dl.8bitdo.com:8080" + target["filePathName"]
    print(f"Downloading {url} ...")
    with urllib.request.urlopen(url, timeout=30) as resp:
        raw = resp.read()
    digest = hashlib.md5(raw).hexdigest()
    if digest != STOCK_V105_MD5:
        raise RuntimeError(f"MD5 mismatch for stock v1.05: got {digest}, expected {STOCK_V105_MD5}")
    cached.write_bytes(raw)
    print(f"Verified official v1.05 (MD5 {digest})")
    return cached


# Standard 69-byte HID Mouse Descriptor (Report ID 0x02: 5 buttons, X, Y, Wheel, AC Pan)
MOUSE_HID_DESC = bytes.fromhex(
    "05010902a10185020901a100"
    "05091901290515002501950575018102950175038103"
    "05010930093109381581257f750895038106"
    "050c0a38021581257f750895018106"
    "c0c0"
)
assert len(MOUSE_HID_DESC) == 69

# Standard 27-byte QMK VIA Raw HID Descriptor (UsagePage 0xFF60, Report ID 0x05, 32B IN + 32B OUT)
VIA_RAWHID_DESC = bytes.fromhex(
    "0660ff0961a1018505"
    "0962150026ff00952075088102"
    "09639102c0"
)
assert len(VIA_RAWHID_DESC) == 27

EXTRA_HID_DESC = MOUSE_HID_DESC + VIA_RAWHID_DESC
assert len(EXTRA_HID_DESC) == 96


def build_mouse_sdp_record(stock_bin: bytes) -> bytes:
    """Relocate 508-byte K-Mode SDP record (0x0102A13F) and splice in Mouse (0x02) + VIA Raw HID (0x05)."""
    sdp_off = 0x0102A13F - BASE_ADDR
    sdp = bytearray(stock_bin[sdp_off : sdp_off + 508])
    if sdp[13] != 0x36 or sdp[204:207] != b"\x09\x02\x06":
        raise RuntimeError("Unexpected K-Mode SDP record layout in stock v1.05")
    add_len = len(EXTRA_HID_DESC)
    # Update outer SDP sequence length (u16 BE @ +14)
    old_outer = (sdp[14] << 8) | sdp[15]
    new_outer = old_outer + add_len
    sdp[14] = (new_outer >> 8) & 0xFF
    sdp[15] = new_outer & 0xFF
    # Update Attribute 0x0206 nested sequence & string lengths (+208, +210, +214)
    sdp[208] += add_len
    sdp[210] += add_len
    sdp[214] += add_len
    # Splice Mouse + VIA Raw HID descriptors right before Attribute 0x0207 (offset 337)
    if sdp[337:340] != b"\x09\x02\x07":
        raise RuntimeError("Unexpected Attribute 0x0207 offset in K-Mode SDP record")
    sdp[337:337] = EXTRA_HID_DESC
    # 508 + 96 = 604 bytes (0x25C = 0x97 << 2, exact 4-byte Thumb-1 length load!)
    assert len(sdp) == 604
    return bytes(sdp)


def firmware_version(repo_root: Path) -> str:
    """The MicroMod version, taken from firmware/Cargo.toml (the single source of truth)."""
    manifest = (repo_root / "firmware" / "Cargo.toml").read_text(encoding="utf-8")
    match = re.search(r'^version\s*=\s*"([^"]+)"', manifest, re.MULTILINE)
    if not match:
        raise RuntimeError("Could not find the version in firmware/Cargo.toml")
    return match.group(1)


def build_micromod(repo_root: Path, out_dir: Path) -> tuple[Path, Path]:
    fw_dir = repo_root / "firmware"
    elf_path = fw_dir / "target" / "thumbv6m-none-eabi" / "release" / "micromod-fw"
    print("Building Rust ARM Cortex-M0 firmware (firmware/)...")
    res = subprocess.run(["cargo", "build", "--release"], cwd=fw_dir)
    if res.returncode != 0 or not elf_path.exists():
        raise RuntimeError("Failed to compile firmware/. Make sure `rustup target add thumbv6m-none-eabi` is installed.")

    stock_dat = fetch_stock_v105(out_dir)
    stock_bin = yichip_decrypt_dat(stock_dat.read_bytes())
    if len(stock_bin) != STOCK_V105_LEN:
        raise RuntimeError(f"Unexpected decrypted v1.05 size: {len(stock_bin)} != {STOCK_V105_LEN}")

    mm_code = extract_elf_load_segment(elf_path, MICROMOD_ENTRY)
    pad = (-len(mm_code)) % 512
    mm_padded = mm_code + b"\xFF" * pad

    # Relocated Bluetooth K-Mode SDP record with Report ID 0x02 Mouse + Scroll Wheel
    sdp_mouse = build_mouse_sdp_record(stock_bin)
    sdp_addr = MICROMOD_ENTRY + len(mm_padded)
    sdp_pad = (-len(sdp_mouse)) % 512
    sdp_padded = sdp_mouse + b"\xFF" * sdp_pad

    fw = bytearray(stock_bin) + bytearray(mm_padded) + bytearray(sdp_padded)
    # 1. LED_Set hook @ 0x01023C96 -> bl 0x0102B000
    fw[0x01023C96 - BASE_ADDR : 0x01023C9A - BASE_ADDR] = encode_thumb_bl(0x01023C96, MICROMOD_ENTRY)
    # 2. BT K-mode report builder @ 0x0101F9F6 -> bl 0x0102B004
    fw[0x0101F9F6 - BASE_ADDR : 0x0101F9FA - BASE_ADDR] = encode_thumb_bl(0x0101F9F6, MICROMOD_ENTRY + 4)
    # 3. USB K-mode report builder @ 0x0101FB9C -> bl 0x0102B004
    fw[0x0101FB9C - BASE_ADDR : 0x0101FBA0 - BASE_ADDR] = encode_thumb_bl(0x0101FB9C, MICROMOD_ENTRY + 4)
    # 4. BT HID send exact report length: @ 0x0101FA2A `movs r2, #0xa` (0a 22) -> `mov r2, r4` (22 46)
    assert fw[0x0101FA2A - BASE_ADDR : 0x0101FA2C - BASE_ADDR] == b"\x0a\x22"
    fw[0x0101FA2A - BASE_ADDR : 0x0101FA2C - BASE_ADDR] = b"\x22\x46"
    # 5. Point K-Mode BT_SetSDP_SERVICE to relocated Mouse+VIA SDP record (len = 604 = 0x97 << 2)
    assert fw[0x01020448 - BASE_ADDR : 0x0102044C - BASE_ADDR] == b"\xff\x21\xfd\x31"
    fw[0x01020448 - BASE_ADDR : 0x0102044C - BASE_ADDR] = struct.pack("<HH", 0x2197, 0x0089)
    struct.pack_into("<I", fw, 0x010205F8 - BASE_ADDR, sdp_addr)
    # 6. Hook BT HID RX dispatcher @ 0x0101EFAA (`06 48 00 78`) BEFORE `cmp mode, #1` skips K-Mode!
    assert fw[0x0101EFAA - BASE_ADDR : 0x0101EFAE - BASE_ADDR] == b"\x06\x48\x00\x78"
    fw[0x0101EFAA - BASE_ADDR : 0x0101EFAE - BASE_ADDR] = encode_thumb_bl(0x0101EFAA, MICROMOD_ENTRY + 8)
    # 7. Hook BT local MAC setup @ 0x0101A790 (`bl 0x01019FC8`) -> `bl 0x0102B00C` (Multi-Host BT 1..4)
    assert fw[0x0101A790 - BASE_ADDR : 0x0101A794 - BASE_ADDR] == encode_thumb_bl(0x0101A790, 0x01019FC8)
    fw[0x0101A790 - BASE_ADDR : 0x0101A794 - BASE_ADDR] = encode_thumb_bl(0x0101A790, MICROMOD_ENTRY + 12)

    version = firmware_version(repo_root)
    out_bin = out_dir / f"micromod-{version}.bin"
    out_dat = out_dir / f"micromod-{version}.dat"
    out_bin.write_bytes(fw)
    out_dat.write_bytes(yichip_encrypt_dat(bytes(fw)))
    print(f"Built {out_dat} ({out_dat.stat().st_size} bytes, engine={len(mm_code)} B, SDP Mouse+VIA @ 0x{sdp_addr:08X})")
    return out_dat, out_bin


# ============================================================================
# Release packaging (used by .github/workflows/release.yml)
# ============================================================================
def _patched_ranges(stock: bytes, image: bytes) -> list[dict]:
    """Every run of bytes MicroMod changes inside the official image (runs closer than 4 bytes merge)."""
    ranges: list[list[int]] = []
    for i in range(len(stock)):
        if stock[i] == image[i]:
            continue
        if ranges and i - ranges[-1][1] < 4:
            ranges[-1][1] = i + 1
        else:
            ranges.append([i, i + 1])
    return [
        {"address": f"0x{BASE_ADDR + a:08X}", "original": stock[a:b].hex(), "patched": image[a:b].hex()}
        for a, b in ranges
    ]


def package_release(repo_root: Path, out_dir: Path) -> Path:
    """Write the files a GitHub release ships: MicroMod's own engine and a manifest.

    Nothing from 8BitDo's firmware goes in them. The manifest only lists hashes of the
    official image and the few bytes MicroMod patches, so the web installer can rebuild
    this exact image from the firmware already on the user's controller and check it.
    """
    version = firmware_version(repo_root)
    _, bin_path = build_micromod(repo_root, out_dir)
    image = bin_path.read_bytes()
    stock_dat = fetch_stock_v105(out_dir).read_bytes()
    stock = yichip_decrypt_dat(stock_dat)
    stock_version = struct.unpack_from("<I", stock_dat, 0)[0]
    elf_path = repo_root / "firmware" / "target" / "thumbv6m-none-eabi" / "release" / "micromod-fw"
    engine = extract_elf_load_segment(elf_path, MICROMOD_ENTRY)

    release_dir = out_dir / "release"
    release_dir.mkdir(parents=True, exist_ok=True)
    engine_name = f"micromod-{version}-engine.bin"
    (release_dir / engine_name).write_bytes(engine)
    manifest = {
        "schema": 1,
        "version": version,
        "date": datetime.date.today().isoformat(),
        "base": {
            "firmware": "1.05",
            "address": f"0x{BASE_ADDR:08X}",
            "size": len(stock),
            "sha256": hashlib.sha256(stock).hexdigest(),
            "reportedVersion": stock_version,
        },
        "patches": _patched_ranges(stock, image[: len(stock)]),
        "engine": {
            "file": engine_name,
            "address": f"0x{MICROMOD_ENTRY:08X}",
            "size": len(engine),
            "sha256": hashlib.sha256(engine).hexdigest(),
        },
        # reportedVersion is the number written to the bootloader's version slot (0x01017040).
        "image": {"size": len(image), "sha256": hashlib.sha256(image).hexdigest(), "reportedVersion": FW_VERSION},
    }
    manifest_path = release_dir / f"micromod-{version}.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Packaged {engine_name} and {manifest_path.name} in {release_dir}")
    return release_dir


# ============================================================================
# Windows Native Win32 HID USB Bootloader Flasher (VID 0x2DC8 / PID 0x3208)
# ============================================================================
def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if (crc & 1) else (crc >> 1)
    return crc


def flash_usb_windows(dat_path: Path, verify_bin: bytes | None = None) -> None:
    if platform.system() != "Windows":
        raise SystemExit(
            "USB flashing from this script uses Win32 HID, so it only runs on Windows.\n"
            f"On macOS or Linux, use the web installer in Chrome or Edge: {WEB_INSTALLER_URL}"
        )

    from ctypes import wintypes

    setupapi = ctypes.windll.setupapi
    hid = ctypes.windll.hid
    kernel32 = ctypes.windll.kernel32

    class GUID(ctypes.Structure):
        _fields_ = [("Data1", wintypes.DWORD), ("Data2", wintypes.WORD),
                    ("Data3", wintypes.WORD), ("Data4", ctypes.c_ubyte * 8)]

    class SP_DEVICE_INTERFACE_DATA(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.DWORD), ("InterfaceClassGuid", GUID),
                    ("Flags", wintypes.DWORD), ("Reserved", ctypes.POINTER(wintypes.ULONG))]

    class OVERLAPPED(ctypes.Structure):
        _fields_ = [("Internal", ctypes.c_void_p), ("InternalHigh", ctypes.c_void_p),
                    ("Offset", wintypes.DWORD), ("OffsetHigh", wintypes.DWORD),
                    ("hEvent", wintypes.HANDLE)]

    setupapi.SetupDiGetClassDevsW.restype = wintypes.HANDLE
    setupapi.SetupDiGetClassDevsW.argtypes = [ctypes.POINTER(GUID), wintypes.LPCWSTR, wintypes.HWND, wintypes.DWORD]
    setupapi.SetupDiEnumDeviceInterfaces.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.POINTER(GUID), wintypes.DWORD, ctypes.POINTER(SP_DEVICE_INTERFACE_DATA)]
    setupapi.SetupDiGetDeviceInterfaceDetailW.argtypes = [wintypes.HANDLE, ctypes.POINTER(SP_DEVICE_INTERFACE_DATA), ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p]
    setupapi.SetupDiDestroyDeviceInfoList.argtypes = [wintypes.HANDLE]
    kernel32.CreateFileW.restype = wintypes.HANDLE
    kernel32.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    kernel32.CreateEventW.restype = wintypes.HANDLE
    kernel32.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    kernel32.GetOverlappedResult.argtypes = [wintypes.HANDLE, ctypes.POINTER(OVERLAPPED), ctypes.POINTER(wintypes.DWORD), wintypes.BOOL]
    kernel32.CancelIo.argtypes = [wintypes.HANDLE]
    kernel32.WriteFile.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.POINTER(OVERLAPPED)]
    kernel32.ReadFile.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.POINTER(OVERLAPPED)]
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]

    raw = dat_path.read_bytes()
    ver, addr, payload_len, pid = struct.unpack_from("<IIII", raw, 0)
    payload = raw[HEADER_SIZE:HEADER_SIZE + payload_len]
    if addr != BASE_ADDR or pid != MICRO_PID or len(payload) != payload_len:
        raise SystemExit(f"Invalid 8BitDo Micro .dat image: addr=0x{addr:08X} pid=0x{pid:04X}")

    hid_guid = GUID()
    hid.HidD_GetHidGuid(ctypes.byref(hid_guid))
    hdev = setupapi.SetupDiGetClassDevsW(ctypes.byref(hid_guid), None, None, 0x12)
    dev_path = None
    idx = 0
    while True:
        did = SP_DEVICE_INTERFACE_DATA()
        did.cbSize = ctypes.sizeof(did)
        if not setupapi.SetupDiEnumDeviceInterfaces(hdev, None, ctypes.byref(hid_guid), idx, ctypes.byref(did)):
            break
        idx += 1
        req = wintypes.DWORD(0)
        setupapi.SetupDiGetDeviceInterfaceDetailW(hdev, ctypes.byref(did), None, 0, ctypes.byref(req), None)
        buf = ctypes.create_string_buffer(req.value)
        struct.pack_into("<I", buf, 0, 8 if ctypes.sizeof(ctypes.c_void_p) == 8 else 6)
        if setupapi.SetupDiGetDeviceInterfaceDetailW(hdev, ctypes.byref(did), buf, req.value, None, None):
            p = ctypes.wstring_at(ctypes.addressof(buf) + 4)
            if "vid_2dc8&pid_3208" in p.lower():
                dev_path = p
                break
    setupapi.SetupDiDestroyDeviceInfoList(hdev)

    if not dev_path:
        raise SystemExit(
            "Bootloader VID_2DC8&PID_3208 not found.\n"
            "Enter bootloader: power off Micro -> hold L + R -> plug USB-C (LED blinks green)."
        )

    h = kernel32.CreateFileW(dev_path, 0xC0000000, 0x03, None, 3, 0x40000000, None)
    if h == ctypes.c_void_p(-1).value:
        raise SystemExit(f"Failed to open bootloader HID device: error {kernel32.GetLastError()}")

    def xfer(cmd, subcmd, chunk_len, total_len, offset, data=b"", timeout_ms=2000, crc_override=None):
        crc = crc_override if crc_override is not None else (crc16_modbus(data) if data else 0)
        pkt = (bytes([0x00, 0x05]) + struct.pack("<HHHHII", cmd, subcmd, chunk_len, crc, total_len, offset) + data).ljust(65, b"\x00")
        for is_read in (False, True):
            ev = kernel32.CreateEventW(None, True, False, None)
            ov = OVERLAPPED(hEvent=ev)
            n = wintypes.DWORD(0)
            if not is_read:
                ok = kernel32.WriteFile(h, pkt, 65, ctypes.byref(n), ctypes.byref(ov))
            else:
                rbuf = ctypes.create_string_buffer(65)
                ok = kernel32.ReadFile(h, rbuf, 65, ctypes.byref(n), ctypes.byref(ov))
            if not ok:
                err = kernel32.GetLastError()
                if err != 997:
                    kernel32.CloseHandle(ev)
                    raise RuntimeError(f"HID I/O error {err}")
                if kernel32.WaitForSingleObject(ev, timeout_ms) != 0:
                    kernel32.CancelIo(h)
                    kernel32.CloseHandle(ev)
                    raise RuntimeError("HID I/O timeout")
                kernel32.GetOverlappedResult(h, ctypes.byref(ov), ctypes.byref(n), False)
            kernel32.CloseHandle(ev)
        rx = rbuf.raw[:n.value]
        r_cmd, r_sub, r_len, r_crc, r_tot, r_off = struct.unpack_from("<HHHHII", rx, 3)
        return r_cmd, r_sub, r_len, rx[19:19 + r_len]

    try:
        # Safety check: verify target PID is 8BitDo Micro (0x9020)
        _, _, _, id_data = xfer(0x0008, 0x0000, 0, 0, 0, crc_override=0xFFFF)
        if len(id_data) >= 2:
            dev_pid = struct.unpack_from("<H", id_data, 0)[0]
            if dev_pid != MICRO_PID:
                raise RuntimeError(f"Safety abort: expected PID 0x9020 (Micro), got 0x{dev_pid:04X}")

        print(f"Erasing {payload_len} bytes at 0x{addr:08X}...")
        rc, rs, _, _ = xfer(0x0004, 0, 0, payload_len, addr, timeout_ms=5000, crc_override=0xFFFF)
        if rc != 0 or rs != 4:
            raise RuntimeError(f"Erase failed: cmd={rc} sub={rs}")

        t0 = time.time()
        last_pct = -1
        for pos in range(0, payload_len, 32):
            chunk = payload[pos:pos + 32]
            rc, rs, _, _ = xfer(0x0003, 0, len(chunk), payload_len, addr + pos, chunk)
            if rc != 0 or rs != 3:
                raise RuntimeError(f"Write failed at 0x{addr + pos:08X}")
            pct = (pos + len(chunk)) * 100 // payload_len
            if pct >= last_pct + 10:
                print(f"  Flashing... {pct}%")
                last_pct = pct
        print(f"Flashed in {time.time() - t0:.2f}s.")

        if verify_bin is not None:
            for off in (0, 0x8000, payload_len - 32):
                _, _, _, rb = xfer(0x0005, 0x005B, 32, 32, addr + off)
                if rb != verify_bin[off:off + 32]:
                    raise RuntimeError(f"Readback verification FAILED at 0x{addr + off:08X}! Not committing version.")
            print("Readback verification PASSED!")

        # Commit version metadata at 0x01017040 & reboot into app
        xfer(0x0004, 0, 0, 0x20, 0x01017040, timeout_ms=3000, crc_override=0xFFFF)
        xfer(0x0002, 0, 4, 4, 0x01017040, struct.pack("<I", ver))
        print("Version committed. Rebooting 8BitDo Micro into app...")
        try:
            xfer(0x0007, 0, 0, 0, 0, timeout_ms=1000, crc_override=0xFFFF)
        except Exception:
            pass
        print("Done! Micro rebooted.")
    finally:
        kernel32.CloseHandle(h)


def main():
    parser = argparse.ArgumentParser(description="MicroMod builder and USB flasher for the 8BitDo Micro")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("build", help="Download the official v1.05, compile the engine and build build/micromod-<version>.dat")
    p_flash = sub.add_parser("flash", help="Build (or take a .dat path) and flash over USB bootloader")
    p_flash.add_argument("dat", nargs="?", type=Path, help="Optional .dat file to flash")
    sub.add_parser("restore", help="Download and flash the official 8BitDo v1.05 firmware")
    sub.add_parser("package", help="Build the engine and manifest a GitHub release ships (build/release/)")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    out_dir = repo_root / "build"

    if args.cmd == "build":
        build_micromod(repo_root, out_dir)
    elif args.cmd == "flash":
        if args.dat:
            flash_usb_windows(args.dat)
        else:
            dat_path, bin_path = build_micromod(repo_root, out_dir)
            flash_usb_windows(dat_path, bin_path.read_bytes())
    elif args.cmd == "package":
        package_release(repo_root, out_dir)
    elif args.cmd == "restore":
        stock_dat = fetch_stock_v105(out_dir)
        stock_bin = yichip_decrypt_dat(stock_dat.read_bytes())
        flash_usb_windows(stock_dat, stock_bin)


if __name__ == "__main__":
    main()
