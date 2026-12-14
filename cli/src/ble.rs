use crate::protocol::{
    build_packet, MicroProfile, ResponsePacket, BLE_ADV_NAME, CHAR_FF13, CHAR_FF23,
    CMD_READ_CONFIG, CMD_READ_VERSION, CMD_SAVE_CONFIG, CMD_WRITE_CONFIG, CONFIG_SIZE,
    MAX_CHUNK_LEN, OUI_PREFIX, SERVICE_FF10, SERVICE_FF20, SUBCMD_SAVE_CONFIG, VERSION_OFFSET,
};
use btleplug::api::{
    Central, Characteristic, Manager as _, Peripheral as _, ScanFilter, WriteType,
};
use btleplug::platform::{Manager, Peripheral};
use futures::stream::{BoxStream, StreamExt};
use std::time::Duration;
use tokio::time;
use uuid::Uuid;

pub struct MicroDevice {
    peripheral: Peripheral,
    char_rw: Characteristic,
    notifs: BoxStream<'static, btleplug::api::ValueNotification>,
    pub name: String,
    pub address: String,
}

impl MicroDevice {
    /// Scan over BLE and connect to the first 8BitDo Micro found.
    pub async fn connect(scan_secs: u64) -> Result<Self, Box<dyn std::error::Error>> {
        let manager = Manager::new().await?;
        let adapters = manager.adapters().await?;
        let central = adapters
            .into_iter()
            .next()
            .ok_or("No Bluetooth adapter found")?;

        central.start_scan(ScanFilter::default()).await?;
        let svc_ff10 = Uuid::from_u128(SERVICE_FF10);
        let svc_ff20 = Uuid::from_u128(SERVICE_FF20);

        let mut found: Option<(Peripheral, String, String)> = None;
        let deadline = time::Instant::now() + Duration::from_secs(scan_secs);

        while time::Instant::now() < deadline {
            let peripherals = central.peripherals().await?;
            for p in peripherals {
                let props = p.properties().await?;
                let name = props
                    .as_ref()
                    .and_then(|pr| pr.local_name.clone())
                    .unwrap_or_default();
                let addr_str = p.address().to_string().to_uppercase();
                let svcs = props
                    .as_ref()
                    .map(|pr| pr.services.clone())
                    .unwrap_or_default();

                if name == BLE_ADV_NAME
                    || name.to_lowercase().contains("8bitdo")
                    || name.to_lowercase().contains("micro")
                    || addr_str.starts_with(OUI_PREFIX)
                    || svcs.contains(&svc_ff10)
                    || svcs.contains(&svc_ff20)
                {
                    found = Some((p, name, addr_str));
                    break;
                }
            }
            if found.is_some() {
                break;
            }
            time::sleep(Duration::from_millis(250)).await;
        }
        central.stop_scan().await?;

        let (peripheral, name, address) = found.ok_or(
            "8BitDo Micro not found over BLE. Make sure it is in K mode, powered on, and NOT connected to another device (hold Pair/Select for 3s so the LED blinks fast).",
        )?;

        peripheral.connect().await?;
        peripheral.discover_services().await?;

        let chars = peripheral.characteristics();
        let chr_ff13 = Uuid::from_u128(CHAR_FF13);
        let chr_ff23 = Uuid::from_u128(CHAR_FF23);

        let char_rw = chars
            .iter()
            .find(|c| c.uuid == chr_ff13)
            .or_else(|| chars.iter().find(|c| c.uuid == chr_ff23))
            .cloned()
            .ok_or("Could not find 8BitDo config characteristic (0xFF13 / 0xFF23)")?;

        peripheral.subscribe(&char_rw).await?;
        let notifs = peripheral.notifications().await?;

        Ok(Self {
            peripheral,
            char_rw,
            notifs,
            name,
            address,
        })
    }

    async fn send_and_wait(
        &mut self,
        pkt: &[u8],
    ) -> Result<ResponsePacket, Box<dyn std::error::Error>> {
        self.peripheral
            .write(&self.char_rw, pkt, WriteType::WithResponse)
            .await?;
        let notif = time::timeout(Duration::from_secs(3), self.notifs.next())
            .await
            .map_err(|_| "Timed out waiting for BLE notification from 8BitDo Micro")?
            .ok_or("BLE notification stream closed unexpectedly")?;
        let resp = ResponsePacket::parse(&notif.value)?;
        if !resp.verify_crc() {
            return Err(format!(
                "CRC-16 mismatch on response cmd=0x{:04X} offset={}",
                resp.cmd, resp.offset
            )
            .into());
        }
        Ok(resp)
    }

    /// Read firmware version (e.g. `104` -> `v1.04`).
    pub async fn read_version(&mut self) -> Result<u32, Box<dyn std::error::Error>> {
        let pkt = build_packet(CMD_READ_VERSION, 0, 4, 4, VERSION_OFFSET, &[]);
        let resp = self.send_and_wait(&pkt).await?;
        if resp.payload.len() < 4 {
            return Err("Version response payload too short".into());
        }
        Ok(u32::from_le_bytes([
            resp.payload[0],
            resp.payload[1],
            resp.payload[2],
            resp.payload[3],
        ]))
    }

    /// Read the full 180-byte `record_micro` configuration from the controller.
    pub async fn read_raw_config(
        &mut self,
    ) -> Result<[u8; CONFIG_SIZE], Box<dyn std::error::Error>> {
        let mut buf = [0u8; CONFIG_SIZE];
        let mut offset = 0usize;
        while offset < CONFIG_SIZE {
            let want = (CONFIG_SIZE - offset).min(MAX_CHUNK_LEN);
            let pkt = build_packet(
                CMD_READ_CONFIG,
                0,
                want as u32,
                CONFIG_SIZE as u32,
                offset as u32,
                &[],
            );
            let resp = self.send_and_wait(&pkt).await?;
            if resp.payload.is_empty() {
                return Err("Empty payload while reading config".into());
            }
            let copy_len = resp.payload.len().min(CONFIG_SIZE - offset);
            buf[offset..offset + copy_len].copy_from_slice(&resp.payload[..copy_len]);
            offset += copy_len;
        }
        Ok(buf)
    }

    /// Read and decode the current `MicroProfile`.
    pub async fn read_profile(&mut self) -> Result<MicroProfile, Box<dyn std::error::Error>> {
        let raw = self.read_raw_config().await?;
        Ok(MicroProfile::from_raw(&raw)?)
    }

    /// Write a 180-byte `record_micro` buffer in 45-byte CRC-16 chunks and commit to flash.
    pub async fn write_raw_config(
        &mut self,
        raw: &[u8; CONFIG_SIZE],
    ) -> Result<(), Box<dyn std::error::Error>> {
        let mut offset = 0usize;
        while offset < CONFIG_SIZE {
            let len = (CONFIG_SIZE - offset).min(MAX_CHUNK_LEN);
            let chunk = &raw[offset..offset + len];
            let pkt = build_packet(
                CMD_WRITE_CONFIG,
                0,
                len as u32,
                CONFIG_SIZE as u32,
                offset as u32,
                chunk,
            );
            let _resp = self.send_and_wait(&pkt).await?;
            offset += len;
        }

        // Commit to flash: CMD 0x0006, subcmd 0x005B
        let save_pkt = build_packet(CMD_SAVE_CONFIG, SUBCMD_SAVE_CONFIG, 0, 0, 0, &[]);
        let _resp = self.send_and_wait(&save_pkt).await?;
        Ok(())
    }

    /// Encode and flash a `MicroProfile` to the controller.
    pub async fn write_profile(
        &mut self,
        profile: &MicroProfile,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let raw = profile.to_raw()?;
        self.write_raw_config(&raw).await
    }

    pub async fn disconnect(self) -> Result<(), Box<dyn std::error::Error>> {
        self.peripheral.disconnect().await?;
        Ok(())
    }
}
