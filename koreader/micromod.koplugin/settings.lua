--[[--
Persistent settings store for MicroMod Controller.

Single responsibility: schema defaults, typed accessors, and LuaSettings
persistence in KOReader's settings directory.
--]]--

local DataStorage = require("datastorage")
local LuaSettings = require("luasettings")

local Settings = {}
Settings.__index = Settings

-- Standard Linux evdev keycodes (input-event-codes.h) matching 8BitDo Micro
-- factory K-Mode defaults so page turning works out of the box.
--   A (G=34), B (J=36), X (H=35), Y (I=23), L (K=37), R (M=50),
--   L2 (L=38), R2 (R=19), Up (C=46), Down (D=32), Left (E=18), Right (F=33),
--   Minus (N=49), Plus (O=24), Heart (S=31)
local DEFAULT_BINDINGS = {
    ["34"] = { page_jmp = 1 },                 -- A -> Next page
    ["36"] = { page_jmp = -1 },                -- B -> Previous page
    ["33"] = { page_jmp = 1 },                 -- D-Pad Right -> Next page
    ["18"] = { page_jmp = -1 },                -- D-Pad Left -> Previous page
    ["46"] = { increase_frontlight = 2 },      -- D-Pad Up -> Brightness +
    ["32"] = { decrease_frontlight = 2 },      -- D-Pad Down -> Brightness -
    ["50"] = { increase_frontlight_warmth = 2 }, -- R -> Warmth +
    ["37"] = { decrease_frontlight_warmth = 2 }, -- L -> Warmth -
    ["35"] = { toggle_nightmode = true },      -- X -> Night mode
    ["23"] = { full_refresh = true },          -- Y -> Full screen refresh
    ["24"] = { show_toc = true },              -- Plus -> Table of contents
    ["49"] = { toggle_bookmark = true },       -- Minus -> Bookmark page
}

-- Vertical one-handed grip (Kindle Click style: A top, X left, B right, Y bottom,
-- R upper-left side, L lower-left side).
local VERTICAL_BINDINGS = {
    ["34"] = { page_jmp = 1 },                   -- A (top) -> Next page
    ["36"] = { page_jmp = 1 },                   -- B (right) -> Next page
    ["23"] = { page_jmp = -1 },                  -- Y (bottom) -> Previous page
    ["35"] = { page_jmp = -1 },                  -- X (left) -> Previous page
    ["50"] = { increase_frontlight = 2 },        -- R (upper-left side) -> Brightness +
    ["37"] = { decrease_frontlight = 2 },        -- L (lower-left side) -> Brightness -
    ["19"] = { increase_frontlight_warmth = 2 }, -- R2 -> Warmth +
    ["38"] = { decrease_frontlight_warmth = 2 }, -- L2 -> Warmth -
    ["24"] = { show_toc = true },                -- Plus -> Table of contents
    ["49"] = { toggle_bookmark = true },         -- Minus -> Bookmark
    ["46"] = { toggle_nightmode = true },        -- D-Pad Up -> Night mode
    ["32"] = { full_refresh = true },            -- D-Pad Down -> Full refresh
}

local DEFAULTS = {
    enabled = true,
    auto_connect_on_wake = true,
    bt_off_on_suspend = false,
    debounce_ms = 150,
    device_name_match = "8BitDo Micro",
    paired_mac = "",
    bindings = nil, -- deep-copied from DEFAULT_BINDINGS on first run
}

local function deepCopy(val)
    if type(val) ~= "table" then
        return val
    end
    local copy = {}
    for k, v in pairs(val) do
        copy[k] = deepCopy(v)
    end
    return copy
end

function Settings:new(settings_path)
    local path = settings_path or (DataStorage:getSettingsDir() .. "/micromod.lua")
    local store = LuaSettings:open(path)
    local instance = setmetatable({
        store = store,
    }, self)
    instance:_ensureDefaults()
    return instance
end

function Settings:_ensureDefaults()
    local dirty = false
    for key, default_val in pairs(DEFAULTS) do
        if self.store:readSetting(key) == nil then
            self.store:saveSetting(key, default_val)
            dirty = true
        end
    end
    if self.store:readSetting("bindings") == nil then
        self.store:saveSetting("bindings", deepCopy(DEFAULT_BINDINGS))
        dirty = true
    end
    if dirty then
        self.store:flush()
    end
end

function Settings:get(key)
    local val = self.store:readSetting(key)
    if val == nil then
        return DEFAULTS[key]
    end
    return val
end

function Settings:set(key, value)
    self.store:saveSetting(key, value)
    self.store:flush()
end

function Settings:getBindings()
    return self.store:readSetting("bindings") or {}
end

function Settings:getBinding(ev_code)
    local bindings = self:getBindings()
    return bindings[tostring(ev_code)]
end

function Settings:setBinding(ev_code, action_settings)
    local bindings = self:getBindings()
    local key = tostring(ev_code)
    if action_settings == nil or next(action_settings) == nil then
        bindings[key] = nil
    else
        bindings[key] = action_settings
    end
    self.store:saveSetting("bindings", bindings)
    self.store:flush()
end

function Settings:resetBindings()
    self.store:saveSetting("bindings", deepCopy(DEFAULT_BINDINGS))
    self.store:flush()
end

function Settings:applyPreset(preset_name)
    local source = preset_name == "vertical" and VERTICAL_BINDINGS or DEFAULT_BINDINGS
    self.store:saveSetting("bindings", deepCopy(source))
    self.store:flush()
end

function Settings:swapPageDirection()
    local bindings = self:getBindings()
    local changed = 0
    for _, action in pairs(bindings) do
        if type(action) == "table" and type(action.page_jmp) == "number" then
            action.page_jmp = -action.page_jmp
            changed = changed + 1
        end
    end
    if changed > 0 then
        self.store:saveSetting("bindings", bindings)
        self.store:flush()
    end
    return changed
end

function Settings:findKeysForAction(action_table, comparator)
    local bindings = self:getBindings()
    local matched = {}
    for code_str, bound in pairs(bindings) do
        if comparator(bound, action_table) then
            table.insert(matched, tonumber(code_str) or 0)
        end
    end
    table.sort(matched)
    return matched
end

function Settings:unbindAction(action_table, comparator)
    local bindings = self:getBindings()
    local removed = 0
    for code_str, bound in pairs(bindings) do
        if comparator(bound, action_table) then
            bindings[code_str] = nil
            removed = removed + 1
        end
    end
    if removed > 0 then
        self.store:saveSetting("bindings", bindings)
        self.store:flush()
    end
    return removed
end

return Settings
