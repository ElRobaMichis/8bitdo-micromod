--[[--
MicroMod Controller — KOReader Plugin Orchestrator.

Single responsibility: wire dependencies (Settings, Bluetooth, Via, Actions,
InputBridge, UI) and manage KOReader's WidgetContainer lifecycle hooks
(init, onResume, onSuspend, onCloseWidget, addToMainMenu).
--]]--

local UIManager = require("ui/uimanager")
local WidgetContainer = require("ui/widget/container/widgetcontainer")
local logger = require("logger")

local Actions = require("actions")
local Bluetooth = require("bluetooth")
local InputBridge = require("input_bridge")
local Settings = require("settings")
local UI = require("ui")
local Via = require("via")

local MicroMod = WidgetContainer:extend{
    name = "micromod",
    is_doc_only = false,
}

function MicroMod:init()
    self.settings = Settings:new()
    self.bluetooth = Bluetooth:new{
        name_match = self.settings:get("device_name_match"),
    }
    self.input_bridge = InputBridge:new{
        settings = self.settings,
        actions = Actions,
    }
    self.ui_builder = UI:new{
        plugin = self,
        settings = self.settings,
        bluetooth = self.bluetooth,
        via = Via,
        actions = Actions,
        input_bridge = self.input_bridge,
    }

    self.device_info = nil
    self.via_info = nil
    self._watch_cb = nil

    self.ui.menu:registerToMainMenu(self)

    if self.settings:get("enabled") then
        self.bluetooth:ensureUhidAccess()
        self:refreshConnection()
        self:_startReconnectWatch()
    end
end

function MicroMod:_stopReconnectWatch()
    if self._watch_cb then
        UIManager:unschedule(self._watch_cb)
        self._watch_cb = nil
    end
end

function MicroMod:_startReconnectWatch()
    self:_stopReconnectWatch()
    if not self.settings:get("enabled") then
        return
    end
    self._watch_cb = function()
        self._watch_cb = nil
        if not self.settings:get("enabled") then
            return
        end
        -- Lightweight check: re-attach automatically if controller wakes up or
        -- reconnects (sysfs_path increments on every BT HID reconnect even when
        -- Linux reuses the same /dev/input/eventX node).
        local dev = self.bluetooth:findInputDevice(self.settings:get("device_name_match"))
        local changed = dev and (
            not self.device_info
            or self.device_info.event_path ~= dev.event_path
            or self.device_info.sysfs_path ~= dev.sysfs_path
        )
        if changed then
            self:refreshConnection()
        elseif not dev and self.device_info then
            self.device_info = nil
            self.via_info = nil
            self.input_bridge:clearAttached()
        end
        self:_startReconnectWatch()
    end
    UIManager:scheduleIn(4, self._watch_cb)
end

function MicroMod:getDeviceInfo()
    return self.device_info
end

function MicroMod:getViaInfo()
    return self.via_info
end

function MicroMod:refreshConnection()
    self.bluetooth:ensureUhidAccess()
    local dev = self.bluetooth:findInputDevice(self.settings:get("device_name_match"))
    if not dev then
        self.device_info = nil
        self.via_info = nil
        self.input_bridge:clearAttached()
        return nil
    end

    local prev = self.device_info
    local force_reopen = (prev == nil)
        or (prev.event_path ~= dev.event_path)
        or (prev.sysfs_path ~= dev.sysfs_path)
    self.device_info = dev
    self.input_bridge:attach(dev.event_path, force_reopen)

    if dev.hidraw_path then
        local info = Via.probe(dev.hidraw_path)
        self.via_info = info
        if info then
            logger.info("MicroMod: detected Live VIA firmware v" .. info.major .. "." .. info.minor)
        end
    else
        self.via_info = nil
    end
    return dev
end

function MicroMod:addToMainMenu(menu_items)
    menu_items.micromod = self.ui_builder:buildMainMenuItem()
end

function MicroMod:onSuspend()
    self:_stopReconnectWatch()
    self.input_bridge:cancelCapture()
    if self.settings:get("enabled") and self.settings:get("bt_off_on_suspend") then
        self.bluetooth:setEnabled(false)
        self.device_info = nil
        self.via_info = nil
        self.input_bridge:clearAttached()
    end
end

function MicroMod:onResume()
    if not self.settings:get("enabled") then
        return
    end
    self.bluetooth:ensureUhidAccess()
    if self.settings:get("auto_connect_on_wake") and not self.bluetooth:isEnabled() then
        self.bluetooth:setEnabled(true)
    end
    -- Re-probe after a short delay to catch Bluetooth reconnection on wake
    UIManager:scheduleIn(2, function()
        self:refreshConnection()
        self:_startReconnectWatch()
    end)
end

function MicroMod:onCloseWidget()
    self:_stopReconnectWatch()
    self.input_bridge:cancelCapture()
    self.settings.store:flush()
end

function MicroMod:onFlushSettings()
    self.settings.store:flush()
end

return MicroMod
