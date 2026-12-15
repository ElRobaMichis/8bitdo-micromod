#[cfg(test)]
mod arm_emu_tests;
mod ble;
#[cfg(test)]
mod engine_tests;
mod presets;
mod protocol;

use ble::MicroDevice;
use clap::{Parser, Subcommand};
use protocol::{Button, MicroProfile};
use std::fs;
use std::path::PathBuf;

#[derive(Parser)]
#[command(
    name = "micromod",
    version,
    about = "Open-source CLI configurator for the 8BitDo Micro over Bluetooth LE"
)]
struct Cli {
    /// Seconds to scan for the 8BitDo Micro over BLE
    #[arg(long, default_value_t = 8, global = true)]
    scan_secs: u64,

    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Show connected Micro firmware version, BLE MAC, and current button mappings
    Info,
    /// Read the current profile from the Micro and optionally save it as JSON
    Read {
        /// Output JSON file path
        #[arg(short, long)]
        output: Option<PathBuf>,
    },
    /// Write a preset or JSON profile to the Micro's onboard flash
    Write {
        /// Built-in preset name (run `presets` to list)
        #[arg(short, long, conflicts_with = "input")]
        preset: Option<String>,
        /// Input JSON profile file path
        #[arg(short, long, conflicts_with = "preset")]
        input: Option<PathBuf>,
        /// Override Disable Sleep setting (true/false)
        #[arg(long)]
        disable_sleep: Option<bool>,
        /// Override Stealth LED setting (true/false — requires MicroMod firmware)
        #[arg(long)]
        stealth_led: Option<bool>,
        /// Verify by reading back from flash after writing
        #[arg(long, default_value_t = true)]
        verify: bool,
    },
    /// Reset the Micro back to factory default K-mode mapping
    Reset,
    /// List all built-in community presets
    Presets,
    /// Generate a ready-to-paste Kobo NickelMenu Bluetooth config snippet
    KoboNm {
        /// Optional K-mode Classic BT MAC address (XX:XX:XX:XX:XX:XX)
        #[arg(short, long)]
        mac: Option<String>,
    },
}

fn print_profile(profile: &MicroProfile) {
    println!("Profile:       {}", profile.name);
    println!(
        "Custom active: {}",
        if profile.custom_enabled {
            "yes"
        } else {
            "no (factory default)"
        }
    );
    println!(
        "Disable sleep: {}",
        if profile.disable_sleep { "ON" } else { "OFF" }
    );
    println!(
        "Stealth LED:   {}",
        if profile.stealth_led {
            "ON (MicroMod)"
        } else {
            "OFF"
        }
    );
    println!("\nLayer 0 button mappings:");
    for btn in Button::ALL {
        let keys = profile
            .buttons
            .get(&btn)
            .map(|k| {
                if k.is_empty() {
                    "(unmapped)".to_string()
                } else {
                    k.join(" + ")
                }
            })
            .unwrap_or_else(|| "(unmapped)".to_string());
        println!("  {:12} -> {}", btn.label(), keys);
    }
    if !profile.layer1.is_empty() {
        println!("\nLayer 1 button mappings (MicroMod):");
        for btn in Button::ALL {
            if let Some(k) = profile.layer1.get(&btn) {
                if !k.is_empty() {
                    println!("  {:12} -> {}", btn.label(), k.join(" + "));
                }
            }
        }
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let cli = Cli::parse();

    match cli.command {
        Commands::Presets => {
            println!("Built-in presets:");
            for (id, desc) in presets::list_presets() {
                println!("  {:12} {}", id, desc);
            }
        }
        Commands::KoboNm { mac } => {
            let mac_addr = match mac {
                Some(m) => m.to_uppercase(),
                None => {
                    println!("Scanning for 8BitDo Micro BLE address...");
                    let dev = MicroDevice::connect(cli.scan_secs).await?;
                    let addr = dev.address.clone();
                    dev.disconnect().await?;
                    println!("Note: BLE config MAC is {}. If Kobo pairs over Classic BT, use your K-mode Classic BT MAC if different.\n", addr);
                    addr
                }
            };
            println!("# Paste into KOBOeReader/.adds/nm/nmconfig (NickelMenu v0.6.0+)");
            println!("menu_item :main :8BitDo Connect :nickel_bluetooth :enable");
            println!("  chain_always :nickel_setting :enable:force_wifi");
            println!(
                "  chain_always :cmd_spawn :quiet :sleep 3 && bluetoothctl connect {}",
                mac_addr
            );
            println!("menu_item :main :8BitDo Disconnect :nickel_bluetooth :disable");
            println!("  chain_always :nickel_setting :disable:force_wifi");
            println!("menu_item :reader :Connect 8BitDo :cmd_output :9999 :quiet :bluetoothctl connect {}", mac_addr);
            println!("  chain_success :skip :2");
            println!("  chain_failure :dbg_toast :Could not connect to 8BitDo");
            println!("  chain_always :skip :1");
            println!("  chain_success :dbg_toast :Connected to 8BitDo!");
        }
        Commands::Info => {
            println!("Scanning for 8BitDo Micro over BLE...");
            let mut dev = MicroDevice::connect(cli.scan_secs).await?;
            let ver = dev.read_version().await?;
            let profile = dev.read_profile().await?;
            println!("Device:        {} ({})", dev.name, dev.address);
            println!("Firmware:      v{}.{:02}", ver / 100, ver % 100);
            print_profile(&profile);
            dev.disconnect().await?;
        }
        Commands::Read { output } => {
            println!("Scanning for 8BitDo Micro over BLE...");
            let mut dev = MicroDevice::connect(cli.scan_secs).await?;
            let profile = dev.read_profile().await?;
            let json = serde_json::to_string_pretty(&profile)?;
            if let Some(path) = output {
                fs::write(&path, &json)?;
                println!("Saved profile to {}", path.display());
            } else {
                println!("{}", json);
            }
            dev.disconnect().await?;
        }
        Commands::Write {
            preset,
            input,
            disable_sleep,
            stealth_led,
            verify,
        } => {
            let mut profile = if let Some(preset_name) = preset {
                presets::get_preset(&preset_name).ok_or_else(|| {
                    format!("Unknown preset '{}'. Run `presets` to list.", preset_name)
                })?
            } else if let Some(path) = input {
                let text = fs::read_to_string(&path)?;
                serde_json::from_str::<MicroProfile>(&text)?
            } else {
                return Err("Specify either --preset <name> or --input <file.json>".into());
            };

            if let Some(ds) = disable_sleep {
                profile.disable_sleep = ds;
            }
            if let Some(sl) = stealth_led {
                profile.stealth_led = sl;
            }

            println!("Profile to flash:");
            print_profile(&profile);
            println!("\nScanning for 8BitDo Micro over BLE...");
            let mut dev = MicroDevice::connect(cli.scan_secs).await?;
            println!(
                "Connected to {} ({}). Writing 180 bytes + committing to flash...",
                dev.name, dev.address
            );
            dev.write_profile(&profile).await?;
            println!("Flash write committed!");

            if verify {
                let readback = dev.read_raw_config().await?;
                let expected = profile.to_raw()?;
                if readback[0x03..0xB4] == expected[0x03..0xB4] {
                    println!("Verification PASSED: flash matches written profile byte-for-byte!");
                } else {
                    println!("WARNING: Readback differed from written bytes!");
                }
            }
            dev.disconnect().await?;
        }
        Commands::Reset => {
            let profile = presets::get_preset("default").unwrap();
            println!("Scanning for 8BitDo Micro over BLE...");
            let mut dev = MicroDevice::connect(cli.scan_secs).await?;
            dev.write_profile(&profile).await?;
            println!("Factory default K-mode profile restored!");
            dev.disconnect().await?;
        }
    }

    Ok(())
}
