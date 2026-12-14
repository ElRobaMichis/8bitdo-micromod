--[[--
KOReader Dispatcher adapter, curated reading action catalog, & keycode labels.

Single responsibility: define curated reading actions, discover user profiles,
compare action tables, format evdev keycodes, and execute any KOReader built-in
action, profile, or installed plugin action through KOReader's native Dispatcher.
--]]--

local DataStorage = require("datastorage")
local Dispatcher = require("dispatcher")
local LuaSettings = require("luasettings")
local logger = require("logger")
local _ = require("gettext")

local Actions = {}

-- Common Linux evdev keycodes (input-event-codes.h)
local KEY_NAMES = {
    [1] = "Esc", [2] = "1", [3] = "2", [4] = "3", [5] = "4", [6] = "5",
    [7] = "6", [8] = "7", [9] = "8", [10] = "9", [11] = "0",
    [12] = "-", [13] = "=", [14] = "Backspace", [15] = "Tab",
    [16] = "Q", [17] = "W", [18] = "E", [19] = "R", [20] = "T",
    [21] = "Y", [22] = "U", [23] = "I", [24] = "O", [25] = "P",
    [26] = "[", [27] = "]", [28] = "Enter", [29] = "LCtrl",
    [30] = "A", [31] = "S", [32] = "D", [33] = "F", [34] = "G",
    [35] = "H", [36] = "J", [37] = "K", [38] = "L", [39] = ";",
    [40] = "'", [41] = "`", [42] = "LShift", [43] = "\\",
    [44] = "Z", [45] = "X", [46] = "C", [47] = "V", [48] = "B",
    [49] = "N", [50] = "M", [51] = ",", [52] = ".", [53] = "/",
    [54] = "RShift", [56] = "LAlt", [57] = "Space",
    [59] = "F1", [60] = "F2", [61] = "F3", [62] = "F4",
    [63] = "F5", [64] = "F6", [65] = "F7", [66] = "F8",
    [67] = "F9", [68] = "F10", [87] = "F11", [88] = "F12",
    [102] = "Home", [103] = "Up", [104] = "PageUp", [105] = "Left",
    [106] = "Right", [107] = "End", [108] = "Down", [109] = "PageDown",
    [113] = "Mute", [114] = "Vol-", [115] = "Vol+",
    [163] = "NextTrack", [164] = "Play/Pause", [165] = "PrevTrack", [166] = "Stop",
    [183] = "F13", [184] = "F14", [185] = "F15", [186] = "F16",
    [187] = "F17", [188] = "F18", [189] = "F19", [190] = "F20",
    [191] = "F21", [192] = "F22", [193] = "F23", [194] = "F24",
    [224] = "Bright-", [225] = "Bright+",
}

-- Factory K-Mode physical button hints for 8BitDo Micro
local MICRO_FACTORY_HINTS = {
    [34] = "A", [36] = "B", [35] = "X", [23] = "Y",
    [37] = "L", [50] = "R", [38] = "L2", [19] = "R2",
    [46] = "Up", [32] = "Down", [18] = "Left", [33] = "Right",
    [49] = "Minus", [24] = "Plus", [31] = "Heart",
}

-- Curated, action-first reading controls shown directly in Button Mappings.
Actions.CURATED = {
    { title = _("Next page"), action = { page_jmp = 1 } },
    { title = _("Previous page"), action = { page_jmp = -1 } },
    { title = _("Next chapter"), action = { next_chapter = true } },
    { title = _("Previous chapter"), action = { prev_chapter = true } },
    { title = _("Brightness +"), action = { increase_frontlight = 2 } },
    { title = _("Brightness −"), action = { decrease_frontlight = 2 } },
    { title = _("Warmth +"), action = { increase_frontlight_warmth = 2 } },
    { title = _("Warmth −"), action = { decrease_frontlight_warmth = 2 } },
    { title = _("Toggle frontlight"), action = { toggle_frontlight = true } },
    { title = _("Toggle Night Mode"), action = { toggle_nightmode = true } },
    { title = _("Font size +"), action = { increase_font = 1 } },
    { title = _("Font size −"), action = { decrease_font = 1 } },
    { title = _("Full screen refresh"), action = { full_refresh = true } },
    { title = _("Table of contents"), action = { show_toc = true } },
    { title = _("Bookmark page"), action = { toggle_bookmark = true } },
    { title = _("Go to page"), action = { go_to = true } },
    { title = _("Sleep Kindle"), action = { suspend = true } },
}

function Actions.formatKeyCode(ev_code)
    local code = tonumber(ev_code)
    if not code then
        return tostring(ev_code)
    end
    local hint = MICRO_FACTORY_HINTS[code]
    local key = KEY_NAMES[code] or ("Key " .. tostring(code))
    if hint then
        return string.format("%s (%s)", hint, key)
    end
    return key
end

function Actions.formatKeyList(codes)
    if not codes or #codes == 0 then
        return _("Not set")
    end
    local labels = {}
    for _, code in ipairs(codes) do
        table.insert(labels, Actions.formatKeyCode(code))
    end
    return table.concat(labels, ", ")
end

function Actions.sameAction(a, b)
    if type(a) ~= "table" or type(b) ~= "table" then
        return false
    end
    local count_a, count_b = 0, 0
    for k, v in pairs(a) do
        if k ~= "settings" then
            count_a = count_a + 1
            if b[k] ~= v then
                return false
            end
        end
    end
    for k in pairs(b) do
        if k ~= "settings" then
            count_b = count_b + 1
        end
    end
    return count_a > 0 and count_a == count_b
end

function Actions.copyAction(action)
    local copy = {}
    for k, v in pairs(action) do
        copy[k] = v
    end
    return copy
end

--- Discover all user profiles created in KOReader's profiles.koplugin.
function Actions.listProfiles()
    local path = DataStorage:getSettingsDir() .. "/profiles.lua"
    local f = io.open(path, "r")
    if not f then
        return {}
    end
    f:close()
    local store = LuaSettings:open(path)
    local profiles = {}
    for name, val in pairs(store.data or {}) do
        if type(name) == "string" and type(val) == "table" then
            table.insert(profiles, {
                title = name,
                action = { ["profile_exec_" .. name] = true },
            })
        end
    end
    table.sort(profiles, function(a, b) return a.title < b.title end)
    return profiles
end

function Actions.describe(action_settings)
    if type(action_settings) ~= "table" or next(action_settings) == nil then
        return _("Unassigned")
    end
    for _, item in ipairs(Actions.CURATED) do
        if Actions.sameAction(item.action, action_settings) then
            return item.title
        end
    end
    local ok, text = pcall(Dispatcher.menuTextFunc, Dispatcher, action_settings)
    if ok and type(text) == "string" and text ~= "" then
        return text
    end
    local parts = {}
    for k, v in pairs(action_settings) do
        if k ~= "settings" then
            table.insert(parts, v == true and tostring(k) or (tostring(k) .. "=" .. tostring(v)))
        end
    end
    return #parts > 0 and table.concat(parts, ", ") or _("Unassigned")
end

--- Execute a Dispatcher action table (supports built-in actions, profiles, and plugins).
function Actions.execute(action_settings)
    if type(action_settings) ~= "table" or next(action_settings) == nil then
        return false
    end
    local ok, err = pcall(Dispatcher.execute, Dispatcher, action_settings)
    if not ok then
        logger.warn("MicroMod: Dispatcher execute failed:", err)
        return false
    end
    return true
end

--- Attach KOReader's full native action/profile/plugin submenu to a menu entry.
function Actions.attachDispatcherSubMenu(caller, menu_item, action_settings)
    Dispatcher:init()
    Dispatcher:addSubMenu(caller, menu_item, "micromod", action_settings)
end

return Actions
