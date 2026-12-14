--[[--
KOReader menu & dialog builder for MicroMod Controller.

Single responsibility: construct the plugin's Tools menu, Learn-Button capture
dialog, MAC pairing dialog, and live MicroMod hardware toggles.
--]]--

local ButtonDialog = require("ui/widget/buttondialog")
local ConfirmBox = require("ui/widget/confirmbox")
local InfoMessage = require("ui/widget/infomessage")
local InputDialog = require("ui/widget/inputdialog")
local UIManager = require("ui/uimanager")
local T = require("ffi/util").template
local _ = require("gettext")

local UI = {}
UI.__index = UI

local DEBOUNCE_PRESETS = {
    { label = _("Off (0 ms)"), value = 0 },
    { label = _("Fast (100 ms)"), value = 100 },
    { label = _("Balanced (150 ms)"), value = 150 },
    { label = _("Strict (250 ms)"), value = 250 },
}

function UI:new(deps)
    return setmetatable({
        plugin = deps.plugin,
        settings = deps.settings,
        bluetooth = deps.bluetooth,
        via = deps.via,
        actions = deps.actions,
        input_bridge = deps.input_bridge,
    }, self)
end

function UI:_toast(text, timeout)
    UIManager:show(InfoMessage:new{
        text = text,
        timeout = timeout or 2.5,
    })
end

function UI:_statusText()
    local dev = self.plugin:getDeviceInfo()
    if dev then
        local via_info = self.plugin:getViaInfo()
        if via_info then
            local parts = { T(_("Connected: %1"), dev.name) }
            if via_info.bt_slot then
                table.insert(parts, string.format("BT %d", via_info.bt_slot))
            end
            if via_info.battery_pct then
                local suffix = via_info.charging and " ⚡" or ""
                table.insert(parts, string.format("%d%%%s", via_info.battery_pct, suffix))
            end
            if #parts == 1 then
                return T(_("Connected: %1 (MicroMod v%2.%3)"), dev.name, via_info.major, via_info.minor)
            end
            return table.concat(parts, " · ")
        end
        return T(_("Connected: %1"), dev.name)
    end
    if self.bluetooth:isEnabled() then
        return _("Standby — press any button on controller")
    end
    return _("Bluetooth is off")
end

local function refreshMenu(touchmenu_instance)
    if touchmenu_instance and touchmenu_instance.updateItems then
        touchmenu_instance:updateItems()
    end
end

function UI:_buildActionMenuItem(title, action_table)
    return {
        text_func = function()
            local keys = self.settings:findKeysForAction(action_table, self.actions.sameAction)
            return string.format("%s  [%s]", title, self.actions.formatKeyList(keys))
        end,
        keep_menu_open = true,
        callback = function(touchmenu_instance)
            self:_openBindActionDialog(title, action_table, touchmenu_instance)
        end,
    }
end

function UI:_buildProfilesSubMenu()
    local profiles = self.actions.listProfiles()
    if #profiles == 0 then
        return {
            {
                text = _("No profiles found (create one in Tools → Profiles)"),
                enabled = false,
            },
        }
    end
    local items = {}
    for _, prof in ipairs(profiles) do
        table.insert(items, self:_buildActionMenuItem(prof.title, prof.action))
    end
    return items
end

function UI:_buildCustomPluginsSubMenu()
    local items = {
        {
            text = _("Capture a new button for any plugin..."),
            separator = true,
            callback = function()
                self:_openCaptureForCustomPlugin()
            end,
        },
    }
    local bindings = self.settings:getBindings()
    local codes = {}
    for code_str in pairs(bindings) do
        table.insert(codes, tonumber(code_str) or 0)
    end
    table.sort(codes)

    for _, code in ipairs(codes) do
        local action_settings = bindings[tostring(code)]
        local entry = {
            text_func = function()
                return string.format(
                    "%s  →  %s",
                    self.actions.formatKeyCode(code),
                    self.actions.describe(action_settings)
                )
            end,
            hold_callback = function()
                UIManager:show(ConfirmBox:new{
                    text = T(_("Remove binding for %1?"), self.actions.formatKeyCode(code)),
                    ok_text = _("Remove"),
                    ok_callback = function()
                        self.settings:setBinding(code, nil)
                        self:_toast(_("Binding removed."))
                    end,
                })
            end,
        }
        self.actions.attachDispatcherSubMenu(self.plugin, entry, action_settings)
        table.insert(items, entry)
    end
    return items
end

function UI:_buildBindingsSubMenu()
    local items = {
        {
            text = _("Grip layout presets"),
            sub_item_table = {
                {
                    text = _("Horizontal (two hands)"),
                    keep_menu_open = true,
                    callback = function(touchmenu_instance)
                        self.settings:applyPreset("horizontal")
                        refreshMenu(touchmenu_instance)
                        self:_toast(_("Applied Horizontal preset."))
                    end,
                },
                {
                    text = _("Vertical one-handed (Kindle Click style)"),
                    keep_menu_open = true,
                    callback = function(touchmenu_instance)
                        self.settings:applyPreset("vertical")
                        refreshMenu(touchmenu_instance)
                        self:_toast(_("Applied Vertical one-handed preset:\nA/B Next · Y/X Prev · R/L Brightness · R2/L2 Warmth"), 4)
                    end,
                },
            },
        },
        {
            text = _("Swap next / previous page"),
            keep_menu_open = true,
            callback = function(touchmenu_instance)
                local count = self.settings:swapPageDirection()
                refreshMenu(touchmenu_instance)
                self:_toast(T(_("Swapped %1 page-turn bindings."), count))
            end,
        },
        {
            text_func = function()
                return T(_("Anti-double-skip debounce: %1 ms"), self.settings:get("debounce_ms"))
            end,
            sub_item_table = self:_buildDebounceSubMenu(),
        },
        {
            text = _("Bind a KOReader Profile..."),
            sub_item_table_func = function()
                return self:_buildProfilesSubMenu()
            end,
        },
        {
            text = _("Advanced: all plugins & custom actions..."),
            sub_item_table_func = function()
                return self:_buildCustomPluginsSubMenu()
            end,
            separator = true,
        },
    }

    -- Action-first list: tap any action -> press a button on your 8BitDo Micro!
    for _, item in ipairs(self.actions.CURATED) do
        table.insert(items, self:_buildActionMenuItem(item.title, item.action))
    end

    table.insert(items, {
        text = _("Reset all bindings to defaults"),
        keep_menu_open = true,
        callback = function(touchmenu_instance)
            UIManager:show(ConfirmBox:new{
                text = _("Reset all MicroMod button bindings to factory defaults?"),
                ok_text = _("Reset"),
                ok_callback = function()
                    self.settings:resetBindings()
                    refreshMenu(touchmenu_instance)
                    self:_toast(_("Bindings reset to defaults."))
                end,
            })
        end,
    })

    return items
end

function UI:_buildDebounceSubMenu()
    local items = {}
    for _, preset in ipairs(DEBOUNCE_PRESETS) do
        table.insert(items, {
            text = preset.label,
            checked_func = function()
                return self.settings:get("debounce_ms") == preset.value
            end,
            callback = function()
                self.settings:set("debounce_ms", preset.value)
            end,
        })
    end
    return items
end

function UI:_openBindActionDialog(title, action_table, touchmenu_instance)
    if not self.plugin:refreshConnection() then
        self:_toast(_("Controller not detected yet. Press any button on it and try again."), 3.5)
        return
    end

    local current_keys = self.settings:findKeysForAction(action_table, self.actions.sameAction)
    local dialog
    dialog = ConfirmBox:new{
        text = T(
            _("Press any button on your 8BitDo Micro for:\n\n%1\n\nCurrently: %2"),
            title,
            self.actions.formatKeyList(current_keys)
        ),
        ok_text = _("Unbind"),
        cancel_text = _("Cancel"),
        ok_callback = function()
            self.input_bridge:cancelCapture()
            local removed = self.settings:unbindAction(action_table, self.actions.sameAction)
            refreshMenu(touchmenu_instance)
            if removed > 0 then
                self:_toast(T(_("Unbound %1."), title), 1.5)
            else
                self:_toast(T(_("%1 has no buttons bound."), title), 1.5)
            end
        end,
        cancel_callback = function()
            self.input_bridge:cancelCapture()
        end,
    }
    UIManager:show(dialog)

    self.input_bridge:startCapture(function(ev_code)
        UIManager:close(dialog)
        local previous = self.settings:getBinding(ev_code)
        local prev_desc = previous and self.actions.describe(previous) or nil
        -- Assigning ev_code automatically replaces whatever it was bound to before.
        self.settings:setBinding(ev_code, self.actions.copyAction(action_table))
        refreshMenu(touchmenu_instance)
        local key_label = self.actions.formatKeyCode(ev_code)
        if prev_desc and prev_desc ~= title then
            self:_toast(T(_("Bound %1 → %2\n(replaced %3)"), key_label, title, prev_desc), 2)
        else
            self:_toast(T(_("Bound %1 → %2"), key_label, title), 1.5)
        end
    end)
end

function UI:_openCaptureForCustomPlugin()
    if not self.plugin:refreshConnection() then
        self:_toast(_("Controller not detected yet. Press any button on it and try again."), 3.5)
        return
    end

    local dialog
    dialog = ConfirmBox:new{
        text = _("Press any button on your 8BitDo Micro to add it to the custom list..."),
        ok_text = _("Cancel"),
        cancel_text = _("Cancel"),
        ok_callback = function()
            self.input_bridge:cancelCapture()
        end,
        cancel_callback = function()
            self.input_bridge:cancelCapture()
        end,
    }
    UIManager:show(dialog)

    self.input_bridge:startCapture(function(ev_code)
        UIManager:close(dialog)
        if not self.settings:getBinding(ev_code) then
            self.settings:setBinding(ev_code, {})
        end
        self:_toast(
            T(_("Added %1! Tap it in the list to pick any KOReader plugin or action."),
              self.actions.formatKeyCode(ev_code)),
            3.5
        )
    end)
end

function UI:_pairAndNotify(mac, display_name)
    local target = (display_name and display_name ~= "")
        and string.format("%s (%s)", display_name, mac)
        or mac
    local pairing_msg = InfoMessage:new{
        text = T(_("Pairing with %1...\nPlease wait."), target),
    }
    UIManager:show(pairing_msg)
    UIManager:setDirty("all", "full")
    UIManager:forceRePaint()

    UIManager:scheduleIn(0.1, function()
        local ok, res = self.bluetooth:pair(mac)
        UIManager:close(pairing_msg)
        UIManager:setDirty("all", "full")
        local result_text
        if ok then
            self.settings:set("paired_mac", res)
            self.plugin:refreshConnection()
            result_text = T(_("Paired with %1!\nPress any button on the controller to connect."), res)
        else
            result_text = T(_("Pairing failed: %1"), res)
        end
        UIManager:show(InfoMessage:new{
            text = result_text,
            timeout = 4,
            dismiss_callback = function()
                UIManager:setDirty("all", "full")
            end,
        })
    end)
end

function UI:_openScanAndPairDialog()
    local scanning = InfoMessage:new{
        text = _("Scanning for Bluetooth controllers (6s)...\n\nMake sure your 8BitDo Micro is in K-Mode and blinking rapidly (hold Pair 3s)."),
    }
    UIManager:show(scanning)
    UIManager:forceRePaint()

    UIManager:scheduleIn(0.1, function()
        local devices = self.bluetooth:scanDevices(6)
        UIManager:close(scanning)
        UIManager:setDirty("all", "full")

        local buttons = {}
        for _, dev in ipairs(devices) do
            local label = dev.name ~= ""
                and string.format("%s  (%s)", dev.name, dev.mac)
                or dev.mac
            table.insert(buttons, {
                {
                    text = label,
                    callback = function()
                        UIManager:close(self._scan_dialog)
                        self._scan_dialog = nil
                        self:_pairAndNotify(dev.mac, dev.name)
                    end,
                },
            })
        end

        table.insert(buttons, {
            {
                text = _("Rescan"),
                callback = function()
                    UIManager:close(self._scan_dialog)
                    self._scan_dialog = nil
                    self:_openScanAndPairDialog()
                end,
            },
            {
                text = _("Enter MAC..."),
                callback = function()
                    UIManager:close(self._scan_dialog)
                    self._scan_dialog = nil
                    self:_openPairDialog()
                end,
            },
            {
                text = _("Cancel"),
                callback = function()
                    UIManager:close(self._scan_dialog)
                    self._scan_dialog = nil
                    UIManager:setDirty("all", "full")
                end,
            },
        })

        local title = #devices > 0
            and _("Tap your controller to pair:")
            or _("No controllers found. Hold Pair for 3s (fast blink) and tap Rescan.")

        self._scan_dialog = ButtonDialog:new{
            title = title,
            buttons = buttons,
        }
        UIManager:show(self._scan_dialog)
    end)
end

function UI:_openPairDialog()
    local dialog
    dialog = InputDialog:new{
        title = _("Pair controller by MAC"),
        input = self.settings:get("paired_mac") or "",
        input_hint = "E4:17:D8:XX:XX:XX",
        description = _("Put your 8BitDo Micro in K-Mode and hold Pair for 3s (fast blink), then enter its Bluetooth MAC."),
        buttons = {
            {
                {
                    text = _("Cancel"),
                    callback = function()
                        UIManager:close(dialog)
                    end,
                },
                {
                    text = _("Pair"),
                    is_enter_default = true,
                    callback = function()
                        local mac = dialog:getInputText()
                        UIManager:close(dialog)
                        self:_pairAndNotify(mac)
                    end,
                },
            },
        },
    }
    UIManager:show(dialog)
    dialog:onShowKeyboard()
end

function UI:_buildBluetoothSubMenu()
    return {
        {
            text = _("Bluetooth radio (Wi-Fi untouched)"),
            checked_func = function()
                return self.bluetooth:isEnabled()
            end,
            callback = function()
                local next_state = not self.bluetooth:isEnabled()
                self.bluetooth:setEnabled(next_state)
                if next_state then
                    self.plugin:refreshConnection()
                end
                self:_toast(next_state and _("Bluetooth turned on (Wi-Fi untouched).") or _("Bluetooth turned off."))
            end,
        },
        {
            text = _("Auto-connect on wake"),
            checked_func = function()
                return self.settings:get("auto_connect_on_wake")
            end,
            callback = function()
                self.settings:set("auto_connect_on_wake", not self.settings:get("auto_connect_on_wake"))
            end,
        },
        {
            text = _("Battery saver: turn Bluetooth off on sleep"),
            checked_func = function()
                return self.settings:get("bt_off_on_suspend")
            end,
            callback = function()
                self.settings:set("bt_off_on_suspend", not self.settings:get("bt_off_on_suspend"))
            end,
        },
        {
            text = _("Reconnect / rescan controller"),
            callback = function()
                local dev = self.plugin:refreshConnection()
                if dev then
                    self:_toast(T(_("Connected to %1"), dev.name))
                else
                    self:_toast(_("Controller not found yet. Press any button on it and retry."), 3)
                end
            end,
        },
        {
            text = _("Scan & pair controller..."),
            callback = function()
                self:_openScanAndPairDialog()
            end,
        },
        {
            text = _("Bonded devices"),
            sub_item_table_func = function()
                local list = self.bluetooth:getBondedDevices()
                if #list == 0 then
                    return { { text = _("No bonded devices"), enabled = false } }
                end
                local items = {}
                for _, mac in ipairs(list) do
                    table.insert(items, {
                        text = mac,
                        callback = function()
                            UIManager:show(ConfirmBox:new{
                                text = T(_("Unpair %1?"), mac),
                                ok_text = _("Unpair"),
                                ok_callback = function()
                                    self.bluetooth:unpair(mac)
                                    self:_toast(T(_("Unpaired %1."), mac))
                                end,
                            })
                        end,
                    })
                end
                return items
            end,
        },
    }
end

function UI:_buildHardwareSubMenu()
    return {
        {
            text = _("Stealth LED (turn off controller light)"),
            enabled_func = function()
                return self.plugin:getViaInfo() ~= nil
            end,
            checked_func = function()
                local info = self.plugin:getViaInfo()
                return info ~= nil and info.stealth_led
            end,
            callback = function()
                local dev = self.plugin:getDeviceInfo()
                local info = self.plugin:getViaInfo()
                if not dev or not dev.hidraw_path or not info then
                    return
                end
                local next_val = not info.stealth_led
                local ok, err = self.via.setStealthLed(dev.hidraw_path, next_val)
                if ok then
                    info.stealth_led = next_val
                    self:_toast(next_val and _("Stealth LED enabled (light off).") or _("Stealth LED disabled."))
                else
                    self:_toast(T(_("Failed to update Stealth LED: %1"), err or "unknown"))
                end
            end,
        },
        {
            text = _("Keep controller awake (disable auto-sleep)"),
            enabled_func = function()
                return self.plugin:getViaInfo() ~= nil
            end,
            checked_func = function()
                local info = self.plugin:getViaInfo()
                return info ~= nil and info.disable_sleep
            end,
            callback = function()
                local dev = self.plugin:getDeviceInfo()
                local info = self.plugin:getViaInfo()
                if not dev or not dev.hidraw_path or not info then
                    return
                end
                local next_val = not info.disable_sleep
                local ok, err = self.via.setDisableSleep(dev.hidraw_path, next_val)
                if ok then
                    info.disable_sleep = next_val
                    self:_toast(next_val and _("Controller auto-sleep disabled.") or _("Controller auto-sleep enabled."))
                else
                    self:_toast(T(_("Failed to update auto-sleep: %1"), err or "unknown"))
                end
            end,
        },
    }
end

function UI:buildMainMenuItem()
    return {
        text = _("MicroMod Controller"),
        sorting_hint = "tools",
        sub_item_table_func = function()
            self.plugin:refreshConnection()
            return {
                {
                    text_func = function()
                        return self:_statusText()
                    end,
                    enabled = false,
                    separator = true,
                },
                {
                    text = _("Enable MicroMod Controller"),
                    checked_func = function()
                        return self.settings:get("enabled")
                    end,
                    callback = function()
                        local next_val = not self.settings:get("enabled")
                        self.settings:set("enabled", next_val)
                        if next_val then
                            self.plugin:refreshConnection()
                        end
                    end,
                },
                {
                    text = _("Button mappings"),
                    sub_item_table_func = function()
                        return self:_buildBindingsSubMenu()
                    end,
                },
                {
                    text = _("Bluetooth & power"),
                    sub_item_table = self:_buildBluetoothSubMenu(),
                },
                {
                    text = _("MicroMod hardware (Live VIA)"),
                    enabled_func = function()
                        return self.plugin:getViaInfo() ~= nil
                    end,
                    sub_item_table = self:_buildHardwareSubMenu(),
                },
            }
        end,
    }
end

return UI
