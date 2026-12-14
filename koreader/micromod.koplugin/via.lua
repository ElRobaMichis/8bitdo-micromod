--[[--
MicroMod Wireless Live VIA (UsagePage 0xFF60, Report ID 0x05) over /dev/hidrawX.

Single responsibility: send and receive 32-byte Live VIA packets directly from
the Kindle to an 8BitDo Micro running MicroMod firmware, using LuaJIT FFI and
poll(2) for non-blocking timeouts without spawning external processes.
--]]--

local ffi = require("ffi")
local logger = require("logger")

pcall(ffi.cdef, [[
    struct pollfd {
        int fd;
        short events;
        short revents;
    };
    int poll(struct pollfd *fds, unsigned long nfds, int timeout);
]])
pcall(ffi.cdef, [[
    int open(const char *path, int flags);
    int close(int fd);
    long write(int fd, const void *buf, unsigned long count);
    long read(int fd, void *buf, unsigned long count);
]])

local Via = {}

local O_RDWR_NONBLOCK = 2050 -- O_RDWR (2) | O_NONBLOCK (2048) on Linux ARM
local POLLIN = 1
local REPORT_ID = 0x05
local PACKET_SIZE = 33 -- 1 byte Report ID + 32 byte payload

local CMD_INFO = 0x01
local CMD_WRITE = 0x03
local CMD_COMMIT = 0x04

local OFF_DISABLE_SLEEP = 0x03
local OFF_STEALTH_LED = 0x58

--- Send one 32-byte VIA command and await the matching response.
function Via.transact(hidraw_path, payload, timeout_ms)
    if not hidraw_path then
        return nil, "No hidraw device available"
    end
    local fd = ffi.C.open(hidraw_path, O_RDWR_NONBLOCK)
    if fd < 0 then
        return nil, "Cannot open " .. hidraw_path
    end

    local tx = ffi.new("uint8_t[?]", PACKET_SIZE)
    tx[0] = REPORT_ID
    for i = 1, math.min(#payload, 32) do
        tx[i] = payload[i]
    end

    local written = tonumber(ffi.C.write(fd, tx, PACKET_SIZE))
    if written ~= PACKET_SIZE then
        ffi.C.close(fd)
        return nil, "HID write failed"
    end

    local pfd = ffi.new("struct pollfd[1]")
    pfd[0].fd = fd
    pfd[0].events = POLLIN

    local rx = ffi.new("uint8_t[?]", PACKET_SIZE)
    local expected_cmd = payload[1]
    local deadline_tries = 4
    local per_try_ms = math.floor((timeout_ms or 600) / deadline_tries)

    for _ = 1, deadline_tries do
        local ready = ffi.C.poll(pfd, 1, per_try_ms)
        if ready > 0 then
            local n = tonumber(ffi.C.read(fd, rx, PACKET_SIZE))
            if n >= 2 and rx[0] == REPORT_ID and rx[1] == expected_cmd then
                local resp = {}
                for i = 1, n - 1 do
                    resp[i] = rx[i]
                end
                ffi.C.close(fd)
                return resp
            end
        end
    end

    ffi.C.close(fd)
    return nil, "Live VIA timeout"
end

--- Probe whether the connected controller is running MicroMod firmware.
function Via.probe(hidraw_path)
    local resp, err = Via.transact(hidraw_path, { CMD_INFO }, 500)
    if not resp then
        return nil, err
    end
    -- Response: [0x01, 'M'(0x4D), 'M'(0x4D), major, minor, disable_sleep, stealth_led, num_macros,
    --            bt_slot (1..4), battery_pct (1..100), status_flags (bit0=batt, bit1=chg, bit2=slot)]
    if resp[2] ~= 0x4D or resp[3] ~= 0x4D then
        return nil, "Not a MicroMod firmware response"
    end
    local flags = resp[11] or 0
    local batt_valid = (flags % 2) == 1
    local charging = (math.floor(flags / 2) % 2) == 1
    local slot_valid = (math.floor(flags / 4) % 2) == 1
    local bt_slot = (slot_valid and resp[9] and resp[9] >= 1 and resp[9] <= 4) and resp[9] or nil
    local battery_pct = (batt_valid and resp[10] and resp[10] >= 1 and resp[10] <= 100) and resp[10] or nil
    return {
        major = resp[4] or 0,
        minor = resp[5] or 0,
        disable_sleep = (resp[6] or 0) ~= 0,
        stealth_led = (resp[7] or 0) ~= 0,
        num_macros = resp[8] or 0,
        bt_slot = bt_slot,
        battery_pct = battery_pct,
        charging = charging,
    }
end

--- Write a single byte inside record_micro (RAM + Flash commit).
function Via.writeConfigByte(hidraw_path, offset, value)
    local _, err = Via.transact(hidraw_path, { CMD_WRITE, offset, 1, 0, value }, 600)
    if err then
        return false, err
    end
    local _, commit_err = Via.transact(hidraw_path, { CMD_COMMIT }, 1000)
    if commit_err then
        logger.warn("MicroMod VIA commit warning:", commit_err)
        return false, commit_err
    end
    return true
end

function Via.setStealthLed(hidraw_path, stealth_on)
    return Via.writeConfigByte(hidraw_path, OFF_STEALTH_LED, stealth_on and 1 or 0)
end

function Via.setDisableSleep(hidraw_path, disable_sleep)
    return Via.writeConfigByte(hidraw_path, OFF_DISABLE_SLEEP, disable_sleep and 1 or 0)
end

return Via
