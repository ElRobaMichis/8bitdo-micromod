--[[--
Linux evdev bridge for KOReader.

Single responsibility: attach the controller's /dev/input/eventX device to
KOReader's Input loop, intercept EV_KEY key-down events with anti-double-skip
debounce, support interactive "Learn Button" capture, and dispatch mapped
actions without ever touching the Kindle's physical power button or touchscreen.
--]]--

local Device = require("device")
local UIManager = require("ui/uimanager")
local logger = require("logger")

local InputBridge = {}
InputBridge.__index = InputBridge

-- Process-wide singleton state: Device.input persists across FileManager <->
-- ReaderUI switches, so we register exactly ONE hook on Device.input and route
-- all events to whichever MicroMod instance is currently active.
InputBridge._hook_registered = false
InputBridge._active = nil
InputBridge._opened_paths = {}

local EV_SYN = 0
local EV_KEY = 1
local KEY_DOWN = 1

-- Hardware keys that belong to the Kindle itself and must never be intercepted.
local PROTECTED_KEYS = {
    [116] = true, -- KEY_POWER (Kindle sleep/wake button)
    [330] = true, -- BTN_TOUCH (touchscreen contact)
}

local function eventTimeMs(ev)
    if ev.time and ev.time.sec then
        return (ev.time.sec * 1000) + math.floor((ev.time.usec or 0) / 1000)
    end
    return math.floor(os.clock() * 1000)
end

function InputBridge:new(deps)
    local instance = setmetatable({
        settings = deps.settings,
        actions = deps.actions,
        capture_cb = nil,
        last_fire_ms = {},
    }, self)
    InputBridge._active = instance
    instance:_ensureHook()
    return instance
end

function InputBridge:attach(event_path, force_reopen)
    if not event_path then
        return false
    end
    InputBridge._active = self
    self:_ensureHook()
    if InputBridge._opened_paths[event_path] and not force_reopen then
        return true
    end
    -- Always close any stale entry in KOReader's Input.opened_devices hashmap first:
    -- when a Bluetooth HID device disconnects, ko-input closes the fd on ENODEV
    -- internally without clearing Input.opened_devices[path], which would otherwise
    -- cause Device.input:open(path) to silently no-op on reconnect.
    if Device.input.close then
        pcall(Device.input.close, Device.input, event_path)
    end
    local ok, err = pcall(Device.input.open, Device.input, event_path)
    if not ok then
        logger.warn("MicroMod: failed to open", event_path, err)
        return false
    end
    InputBridge._opened_paths[event_path] = true
    logger.info("MicroMod: attached input device", event_path)
    return true
end

function InputBridge:clearAttached()
    -- Close stale paths in KOReader's Input.opened_devices so a freshly
    -- reconnected /dev/input/eventX is genuinely re-opened by ko-input.
    if Device.input.close then
        for path in pairs(InputBridge._opened_paths) do
            pcall(Device.input.close, Device.input, path)
        end
    end
    InputBridge._opened_paths = {}
end

function InputBridge:startCapture(callback)
    InputBridge._active = self
    self.capture_cb = callback
end

function InputBridge:cancelCapture()
    self.capture_cb = nil
end

function InputBridge:_ensureHook()
    if InputBridge._hook_registered then
        return
    end
    InputBridge._hook_registered = true
    Device.input:registerEventAdjustHook(function(_, ev)
        local active = InputBridge._active
        if active then
            active:_onRawEvent(ev)
        end
    end)
end

function InputBridge:_onRawEvent(ev)
    if not ev or ev.type ~= EV_KEY or PROTECTED_KEYS[ev.code] then
        return
    end
    if not self.settings:get("enabled") then
        return
    end

    -- Interactive "Learn Button" capture mode
    if self.capture_cb then
        if ev.value == KEY_DOWN then
            local cb = self.capture_cb
            local code = ev.code
            self.capture_cb = nil
            UIManager:nextTick(function()
                cb(code)
            end)
        end
        ev.type = EV_SYN
        return
    end

    local binding = self.settings:getBinding(ev.code)
    if not binding then
        return
    end

    -- Consume key-up and key-repeat for mapped buttons so they don't leak
    if ev.value ~= KEY_DOWN then
        ev.type = EV_SYN
        return
    end

    -- Anti-double-skip debounce (prevents accidental double page turns)
    local debounce_ms = tonumber(self.settings:get("debounce_ms")) or 0
    local now_ms = eventTimeMs(ev)
    local prev_ms = self.last_fire_ms[ev.code]
    if debounce_ms > 0 and prev_ms and (now_ms - prev_ms) >= 0 and (now_ms - prev_ms) < debounce_ms then
        ev.type = EV_SYN
        return
    end
    self.last_fire_ms[ev.code] = now_ms

    ev.type = EV_SYN
    UIManager:nextTick(function()
        self.actions.execute(binding)
    end)
end

return InputBridge
