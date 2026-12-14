--[[--
Kindle Bluetooth & HID hardware layer.

Single responsibility: manage /dev/uhid permissions, Kindle Bluetooth radio
state (strictly independent of Wi-Fi so Airplane Mode stays intact), pairing
via ace_bt_cli, and Linux evdev/hidraw device discovery.
--]]--

local logger = require("logger")

local Bluetooth = {}
Bluetooth.__index = Bluetooth

local UHID_PATH = "/dev/uhid"
local INPUT_DEVICES_PATH = "/proc/bus/input/devices"
local BTSNOOP_PATH = "/mnt/us/bt_snoop_log"
local MICRO_VENDOR = "2dc8"
local MICRO_PRODUCT = "9021"
local MICRO_OUI_PREFIX = "E4:17:D8:"

local function runCapture(cmd)
    local pipe = io.popen(cmd .. " 2>/dev/null", "r")
    if not pipe then
        return ""
    end
    local out = pipe:read("*a") or ""
    pipe:close()
    return out
end

local function runAceBtCli(script, timeout_s)
    local cmd = string.format("(%s; echo exit) | timeout %d ace_bt_cli", script, timeout_s or 4)
    return runCapture(cmd)
end

local function trim(s)
    return (s or ""):gsub("^%s+", ""):gsub("%s+$", "")
end

local function isValidMac(mac)
    return type(mac) == "string" and mac:match("^%x%x:%x%x:%x%x:%x%x:%x%x:%x%x$") ~= nil
end

function Bluetooth:new(opts)
    return setmetatable({
        name_match = (opts and opts.name_match) or "8BitDo Micro",
    }, self)
end

--- Grant btmanagerd access to /dev/uhid (stock Kindle leaves it root:root 0660).
function Bluetooth:ensureUhidAccess()
    local f = io.open(UHID_PATH, "r")
    if f then
        f:close()
    end
    local ok = os.execute("chmod 666 " .. UHID_PATH .. " 2>/dev/null")
    return ok == 0 or ok == true
end

--- Check whether Kindle Bluetooth radio is currently enabled (never touches Wi-Fi).
function Bluetooth:isEnabled()
    local state = trim(runCapture("lipc-get-prop com.lab126.btfd BTstate"))
    if state == "1" then
        return true
    end
    local out = runAceBtCli("echo radiostate; sleep 1", 3)
    return out:match("getRadioState[^\n]*state:1") ~= nil
end

--- Enable or disable Bluetooth without affecting Wi-Fi / Airplane Mode.
function Bluetooth:setEnabled(enable)
    if enable then
        self:ensureUhidAccess()
        os.execute("lipc-set-prop com.lab126.btfd BTenable 1 2>/dev/null")
        runAceBtCli("echo enable; sleep 1", 4)
        logger.info("MicroMod: Bluetooth enabled (Wi-Fi untouched)")
    else
        os.execute("lipc-set-prop com.lab126.btfd BTenable 0 2>/dev/null")
        runAceBtCli("echo disable; sleep 1", 4)
        logger.info("MicroMod: Bluetooth disabled")
    end
    return self:isEnabled()
end

--- Return list of bonded Bluetooth MAC addresses.
function Bluetooth:getBondedDevices()
    local out = runAceBtCli("echo bondedlist; sleep 1", 4)
    local devices = {}
    local seen = {}
    for mac in out:gmatch("(%x%x:%x%x:%x%x:%x%x:%x%x:%x%x)") do
        local up = mac:upper()
        if not seen[up] then
            seen[up] = true
            table.insert(devices, up)
        end
    end
    return devices
end

--- Parse Complete/Shortened Local Name from Bluetooth Extended Inquiry Response (EIR).
local function parseEirName(eir)
    local i = 1
    local len = #eir
    while i <= len do
        local field_len = eir:byte(i)
        if not field_len or field_len == 0 or (i + field_len) > len then
            break
        end
        local field_type = eir:byte(i + 1)
        if field_type == 0x08 or field_type == 0x09 then
            return eir:sub(i + 2, i + field_len)
        end
        i = i + 1 + field_len
    end
    return ""
end

--- Parse raw HCI Inquiry Results from a Fluoride btsnoop log.
-- Amazon's btmanagerd filters out HID devices (CoD=Peripheral) from classic scan
-- callbacks, so reading raw HCI 0x2F / 0x22 / 0x02 events discovers keyboards
-- and controllers automatically with zero MAC typing.
local function parseBtsnoopDevices(path)
    local f = io.open(path, "rb")
    if not f then
        return {}
    end
    local data = f:read("*a") or ""
    f:close()

    local found = {}
    local pos = 17 -- skip 16-byte btsnoop header
    local total = #data

    while pos + 24 <= total do
        local b1, b2, b3, b4 = data:byte(pos + 4, pos + 7)
        local inc_len = ((b1 * 256 + b2) * 256 + b3) * 256 + b4
        local pkt_start = pos + 24
        local pkt_end = pkt_start + inc_len - 1
        if pkt_end > total then
            break
        end

        local hci_type, evt_code = data:byte(pkt_start, pkt_start + 1)
        if hci_type == 0x04 and (evt_code == 0x2F or evt_code == 0x22 or evt_code == 0x02) then
            local m1, m2, m3, m4, m5, m6 = data:byte(pkt_start + 4, pkt_start + 9)
            if m6 then
                local mac = string.format("%02X:%02X:%02X:%02X:%02X:%02X", m6, m5, m4, m3, m2, m1)
                local name = ""
                local rssi = -100
                if evt_code == 0x2F and inc_len >= 19 then
                    local raw_rssi = data:byte(pkt_start + 17)
                    if raw_rssi then
                        rssi = raw_rssi > 127 and (raw_rssi - 256) or raw_rssi
                    end
                    name = parseEirName(data:sub(pkt_start + 18, pkt_end))
                end
                local entry = found[mac]
                if not entry then
                    found[mac] = { mac = mac, name = name, rssi = rssi }
                else
                    if name ~= "" then
                        entry.name = name
                    end
                    if rssi > entry.rssi then
                        entry.rssi = rssi
                    end
                end
            end
        end
        pos = pkt_end + 1
    end

    local list = {}
    for _, dev in pairs(found) do
        table.insert(list, dev)
    end
    table.sort(list, function(a, b)
        local a_micro = a.mac:sub(1, #MICRO_OUI_PREFIX) == MICRO_OUI_PREFIX
            or a.name:lower():find("8bitdo", 1, true) ~= nil
        local b_micro = b.mac:sub(1, #MICRO_OUI_PREFIX) == MICRO_OUI_PREFIX
            or b.name:lower():find("8bitdo", 1, true) ~= nil
        if a_micro ~= b_micro then
            return a_micro
        end
        if (a.name ~= "") ~= (b.name ~= "") then
            return a.name ~= ""
        end
        return a.rssi > b.rssi
    end)
    return list
end

--- Scan nearby Classic Bluetooth devices (including HID controllers hidden by stock UI).
function Bluetooth:scanDevices(duration_s)
    local secs = tonumber(duration_s) or 6
    self:ensureUhidAccess()
    if not self:isEnabled() then
        self:setEnabled(true)
    end
    os.remove(BTSNOOP_PATH)
    local script = string.format(
        "echo enableHCI; sleep 1; echo 'classic scan'; sleep %d; echo 'classic stopscan'; sleep 1; echo disableHCI; sleep 1",
        secs
    )
    runAceBtCli(script, secs + 6)
    local devices = parseBtsnoopDevices(BTSNOOP_PATH)
    os.remove(BTSNOOP_PATH)
    logger.info("MicroMod: scan discovered", #devices, "device(s)")
    return devices
end

function Bluetooth:_isBonded(normalized_mac)
    for _, mac in ipairs(self:getBondedDevices()) do
        if mac == normalized_mac then
            return true
        end
    end
    return false
end

--- Pair a Classic Bluetooth HID device directly by MAC address.
-- Automatically clears any stale bond for the same MAC so re-pairing never
-- fails with ACE_STATUS_ALREADY_BONDED (-1507).
function Bluetooth:pair(mac)
    local normalized = trim(mac):upper():gsub("%-", ":")
    if not isValidMac(normalized) then
        return false, "Invalid MAC address (expected AA:BB:CC:DD:EE:FF)"
    end
    self:ensureUhidAccess()
    if not self:isEnabled() then
        self:setEnabled(true)
    end
    if self:_isBonded(normalized) then
        logger.info("MicroMod: clearing stale bond before re-pairing", normalized)
        self:unpair(normalized)
    end
    local script = string.format("echo 'pair %s'; sleep 6", normalized)
    local out = runAceBtCli(script, 9)
    if out:match("state:%s*BONDED") then
        logger.info("MicroMod: bonded with", normalized)
        return true, normalized
    end
    if out:match("status:%s*%-1507") then
        self:unpair(normalized)
        out = runAceBtCli(script, 9)
        if out:match("state:%s*BONDED") then
            logger.info("MicroMod: bonded on retry with", normalized)
            return true, normalized
        end
    end
    return false, "Pairing timed out. Ensure the controller is in K-Mode pairing (fast blink)."
end

--- Unpair a bonded Bluetooth MAC address.
function Bluetooth:unpair(mac)
    local normalized = trim(mac):upper():gsub("%-", ":")
    if not isValidMac(normalized) then
        return false, "Invalid MAC address"
    end
    runAceBtCli(string.format("echo 'unpair %s'; sleep 2", normalized), 5)
    return true
end

--- Find the hidraw device node (/dev/hidrawX) belonging to the 8BitDo Micro (2DC8:9021).
function Bluetooth:findHidrawDevice()
    local out = runCapture("grep -l -i 'HID_ID=0005:00002DC8:00009021' /sys/class/hidraw/hidraw*/device/uevent")
    local dev = out:match("/sys/class/hidraw/(hidraw%d+)/")
    if dev then
        return "/dev/" .. dev
    end
    -- Fallback: match by HID_NAME
    local name_out = runCapture("grep -l -i '8BitDo Micro' /sys/class/hidraw/hidraw*/device/uevent")
    local name_dev = name_out:match("/sys/class/hidraw/(hidraw%d+)/")
    if name_dev then
        return "/dev/" .. name_dev
    end
    return nil
end

--- Parse /proc/bus/input/devices to locate the controller's /dev/input/eventX node.
function Bluetooth:findInputDevice(custom_match)
    local f = io.open(INPUT_DEVICES_PATH, "r")
    if not f then
        return nil
    end
    local content = f:read("*a") or ""
    f:close()

    local needle = (custom_match or self.name_match or "8BitDo Micro"):lower()
    for block in content:gmatch("(.-)\n\n") do
        local name = block:match('N:%s*Name="([^"]+)"') or ""
        local vendor = (block:match("Vendor=(%x+)") or ""):lower()
        local product = (block:match("Product=(%x+)") or ""):lower()
        local event_node = block:match("H:%s*Handlers=[^\n]*(event%d+)")
        local sysfs_path = trim(block:match("S:%s*Sysfs=([^\n]+)") or "")

        local is_micro = (vendor == MICRO_VENDOR and product == MICRO_PRODUCT)
        local matches_name = (needle ~= "" and name:lower():find(needle, 1, true) ~= nil)

        if event_node and (is_micro or matches_name) then
            return {
                name = name,
                event_path = "/dev/input/" .. event_node,
                sysfs_path = sysfs_path,
                hidraw_path = self:findHidrawDevice(),
                vendor = vendor,
                product = product,
            }
        end
    end
    return nil
end

return Bluetooth
