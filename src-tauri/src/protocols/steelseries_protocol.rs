//! SteelSeries unified USB & Bluetooth HID protocol driver (`VID 0x1038`, BLE `VID 0x0111`).
//!
//! Covers all 35 modern commercial SteelSeries gaming mice (2015–2026) across 6 verified
//! primary-source protocol families extracted from:
//! - Live **SteelSeries GG Web** (`https://gg.steelseries.com/dashboard/assets/index-S4pUqo5f.js`)
//! - Official **SteelSeries GG 126.0.0** Windows installer (`apps/engine/db/migrations/*.sql`)
//! - **flozz/rivalcfg** (master + `device_aerox3_wireless_gen2` + BLE vendor channel PR `#300`)
//! - **libratbag** (`src/driver-steelseries.c`)
//!
//! Protocol families:
//! 1. **SenseiRivalProUwb** (`Sensei Pro`, `Sensei Pro Mini`, `Rival Pro`, `Rival Pro Mini`):
//!    `0x1038:0x1880` (Base Station) & `0x1038:0x1882` (Travel Dongle), Usage Page `0xFFC0:0x01`
//!    (MAIN) & `0xFFC1:0x01` (SYNC), 64-byte Output/Input reports, `0xC4` model & `0xC3` color
//!    disambiguation, `0x92` dual battery, `0xB4`/`0x34` 5-stage XY DPI + LOD, `0xAD`/`0x2D`
//!    125–8000 Hz polling/report profiles, `0x18` motion sync, `0x1C` click response, `0x29` sleep,
//!    `0x09` save.
//! 2. **Quantum2Ep3** (`Aerox 3 WL Gen 2`, `Rival 3 Gen 2`, `Aerox 3/3 WL/CS2 DLE`,
//!    `Aerox 5/5 WL/D2/D4`, `Aerox 9 WL/WoW`, `Prime Mini/WL/Mini WL`, `Rival 5/D2`):
//!    64-byte Output reports on Interface 3 (Rival 5 on IF0); 2.4 GHz dongle ORs opcode with `0x40`;
//!    BLE enumerates as `0x0111:<wired_pid>` on Usage Page `0xFFC0` with Report ID `0x04`.
//! 3. **Rival3Wireless** (`Rival 3 Wireless`, `Rival 3 Wireless Gen 2`):
//!    IF3 64-byte Output reports, DPI `0x20` (Gen 1) / `0x2C` (Gen 2 XY), polling `0x17`,
//!    battery `0xAA 0x01`, save `0x09`; BLE `0x0111:<pid>`.
//! 4. **PrimeWiredEp0** (`Prime`, `Prime R6S Black Ice`, `Prime Neo Noir`, `Prime+`):
//!    IF0 Output reports, DPI `0x61` (50–18,000 step 50, 2B LE), polling `0x5D`, save `0x59`.
//! 5. **Sensei310Ten** (`Rival 310/Howl/PUBG`, `Sensei 310`, `Sensei Ten/Neon Rider`):
//!    IF0 Output reports, DPI `0x53` (310) / `0x55` (Ten), polling `0x54`, save `0x59`.
//! 6. **ClassicRival** (`Rival 3`, `Rival 600/Dota 2`, `Rival 650 WL`, `Rival 710/700/500`,
//!    `Rival 300S/110/106/105/300/100/95`):
//!    IF0/IF3 Output reports, classic `0x03`/`0x0B`/`0x15` DPI, `0x04`/`0x17` polling,
//!    `0xAA 0x01` battery (Rival 650 WL), `0x09` save.

use crate::hid_protocol::ConnectionMode;
use hidapi::{HidApi, HidDevice};
use std::thread;
use std::time::Duration;

pub const STEELSERIES_VID: u16 = 0x1038;
pub const STEELSERIES_BT_VID: u16 = 0x0111;

pub const SS_REPORT_LEN: usize = 65; // Report ID (0x00 USB / 0x04 BLE) + 64-byte payload
pub const SS_BLE_REPORT_ID: u8 = 0x04;
pub const SS_WIRELESS_CMD_FLAG: u8 = 0x40;

pub const SS_USAGE_PAGE_MAIN: u16 = 0xFFC0;
pub const SS_USAGE_PAGE_SYNC: u16 = 0xFFC1;
pub const SS_USAGE_MAIN: u16 = 0x0001;

// 2026 UWB Sensei Pro / Rival Pro PIDs
pub const SS_UWB_BASE_STATION_PID: u16 = 0x1880;
pub const SS_UWB_DONGLE_PID: u16 = 0x1882;
pub const SS_UWB_BASE_BOOTLOADER_PID: u16 = 0x1881;
pub const SS_UWB_DONGLE_BOOTLOADER_PID: u16 = 0x1883;

// UWB Sensei/Rival Pro opcodes (Read = 0x80 | Write)
pub const UWB_CMD_SAVE: u8 = 0x09;
pub const UWB_CMD_SET_SCROLL_JUMP: u8 = 0x16;
pub const UWB_CMD_SET_MOTION_SYNC: u8 = 0x18;
pub const UWB_CMD_SET_HIGH_EFFICIENCY: u8 = 0x19;
pub const UWB_CMD_SET_LAN_MODE: u8 = 0x1A;
pub const UWB_CMD_SET_MAX_PERF: u8 = 0x1B;
pub const UWB_CMD_SET_CLICK_RESPONSE: u8 = 0x1C;
pub const UWB_CMD_SET_LED_INDICATOR: u8 = 0x25;
pub const UWB_CMD_SET_SLEEP_TIMER: u8 = 0x29;
pub const UWB_CMD_SET_BUTTONS: u8 = 0x2A;
pub const UWB_CMD_SET_POLLING_PROFILES: u8 = 0x2D;
pub const UWB_CMD_SET_DPI_LEVELS: u8 = 0x34;

pub const UWB_CMD_GET_FW_VERSIONS: u8 = 0x90;
pub const UWB_CMD_GET_BATTERY: u8 = 0x92;
pub const UWB_CMD_GET_SCROLL_JUMP: u8 = 0x96;
pub const UWB_CMD_GET_MOTION_SYNC: u8 = 0x98;
pub const UWB_CMD_GET_HIGH_EFFICIENCY: u8 = 0x99;
pub const UWB_CMD_GET_LAN_MODE: u8 = 0x9A;
pub const UWB_CMD_GET_MAX_PERF: u8 = 0x9B;
pub const UWB_CMD_GET_CLICK_RESPONSE: u8 = 0x9C;
pub const UWB_CMD_GET_LED_INDICATOR: u8 = 0xA5;
pub const UWB_CMD_GET_SLEEP_TIMER: u8 = 0xA9;
pub const UWB_CMD_GET_BUTTONS: u8 = 0xAA;
pub const UWB_CMD_GET_POLLING_PROFILES: u8 = 0xAD;
pub const UWB_CMD_GET_DPI_LEVELS: u8 = 0xB4;
pub const UWB_CMD_GET_CONNECTION_STATUS: u8 = 0xBC;
pub const UWB_CMD_GET_COLOR_SPIN: u8 = 0xC3;
pub const UWB_CMD_GET_DEVICE_MODEL: u8 = 0xC4;
pub const UWB_CMD_FACTORY_RESET: u8 = 0xFD;

// Quantum 2.0 / Modern Ep3 opcodes (wired; 2.4 GHz wireless ORs with 0x40)
pub const Q2_CMD_SAVE: u8 = 0x11;
pub const Q2_CMD_RGB_ZONE: u8 = 0x21;
pub const Q2_CMD_SLEEP_TIMER: u8 = 0x29;
pub const Q2_CMD_POLLING_RATE: u8 = 0x2B;
pub const Q2_CMD_DPI: u8 = 0x2D;
pub const Q2_CMD_DPI_XY: u8 = 0x34; // Rival 3 Gen 2 & Aerox 3 WL Gen 2
pub const Q2_CMD_FW_VERSION: u8 = 0x90;
pub const Q2_CMD_BATTERY: u8 = 0x92;

// Rival 3 Wireless / Rival 650 Wireless opcodes
pub const R3WL_CMD_SAVE: u8 = 0x09;
pub const R3WL_CMD_POLLING_RATE: u8 = 0x17;
pub const R3WL_CMD_DPI_GEN1: u8 = 0x20;
pub const R3WL_CMD_DPI_GEN2: u8 = 0x2C;
pub const R3WL_CMD_BATTERY: u8 = 0xAA;

// Prime Wired Ep0 opcodes
pub const PRIME_CMD_SAVE: u8 = 0x59;
pub const PRIME_CMD_POLLING_RATE: u8 = 0x5D;
pub const PRIME_CMD_DPI: u8 = 0x61;

// Sensei 310 / Rival 310 / Sensei Ten opcodes
pub const S310_CMD_DPI_310: u8 = 0x53;
pub const S310_CMD_POLLING_RATE: u8 = 0x54;
pub const S310_CMD_DPI_TEN: u8 = 0x55;
pub const S310_CMD_SAVE: u8 = 0x59;

// Classic Rival opcodes
pub const CLASSIC_CMD_DPI: u8 = 0x03;
pub const CLASSIC_CMD_POLLING_RATE: u8 = 0x04;
pub const CLASSIC_CMD_SAVE: u8 = 0x09;
pub const CLASSIC_CMD_DPI_RIVAL3: u8 = 0x0B;
pub const CLASSIC_CMD_DPI_RIVAL650: u8 = 0x15;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SteelSeriesFamily {
    SenseiRivalProUwb,
    Quantum2Ep3,
    Rival3Wireless,
    PrimeWiredEp0,
    Sensei310Ten,
    ClassicRival,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SteelSeriesPidEntry {
    pub pid: u16,
    pub family: SteelSeriesFamily,
    pub mode: ConnectionMode,
    pub interface_number: i32,
    pub has_battery: bool,
    pub is_gen2_battery: bool,
    pub device_kind: &'static str,
}

/// Complete whitelisted USB (`0x1038`) & BLE (`0x0111`) PID table for all 35 modern SteelSeries
/// gaming mice (2015–2026). Strictly excludes non-mouse SteelSeries peripherals (keyboards,
/// headsets, gamepads), OEM Acer Predator (`0x1714`), and bootloader PIDs (`0x1881`, `0x1883`,
/// `0xB007`).
pub const STEELSERIES_PID_TABLE: &[SteelSeriesPidEntry] = &[
    // --- Family 1: SenseiRivalProUwb (shared PIDs, disambiguated via 0xC4 model + 0xC3 color) ---
    SteelSeriesPidEntry { pid: 0x1880, family: SteelSeriesFamily::SenseiRivalProUwb, mode: ConnectionMode::Wireless24G, interface_number: -1, has_battery: true, is_gen2_battery: true, device_kind: "steelseries-sensei-pro" },
    SteelSeriesPidEntry { pid: 0x1882, family: SteelSeriesFamily::SenseiRivalProUwb, mode: ConnectionMode::Wireless24G, interface_number: -1, has_battery: true, is_gen2_battery: true, device_kind: "steelseries-sensei-pro" },

    // --- Family 2: Quantum2Ep3 ---
    // Aerox 3 Wireless Gen 2 (2026)
    SteelSeriesPidEntry { pid: 0x1890, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: true, device_kind: "steelseries-aerox-3-wireless-gen-2" },
    SteelSeriesPidEntry { pid: 0x1892, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: true, device_kind: "steelseries-aerox-3-wireless-gen-2" },
    // Rival 3 Gen 2 (2025, wired-only)
    SteelSeriesPidEntry { pid: 0x1870, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-3-gen-2" },
    // Aerox 3 (2022, wired-only)
    SteelSeriesPidEntry { pid: 0x1836, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-aerox-3-2022" },
    // Aerox 3 Wireless (2022 + CS2 Dragon Lore Edition)
    SteelSeriesPidEntry { pid: 0x1838, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-3-wireless-2022" },
    SteelSeriesPidEntry { pid: 0x183A, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-3-wireless-2022" },
    SteelSeriesPidEntry { pid: 0x1878, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-3-wireless-2022" },
    SteelSeriesPidEntry { pid: 0x187A, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-3-wireless-2022" },
    // Aerox 5 (wired-only)
    SteelSeriesPidEntry { pid: 0x1850, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-aerox-5" },
    // Aerox 5 Wireless (+ Destiny 2 Lightfall + Diablo IV)
    SteelSeriesPidEntry { pid: 0x1852, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-5-wireless" },
    SteelSeriesPidEntry { pid: 0x1854, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-5-wireless" },
    SteelSeriesPidEntry { pid: 0x185C, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-5-wireless" },
    SteelSeriesPidEntry { pid: 0x185E, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-5-wireless" },
    SteelSeriesPidEntry { pid: 0x1860, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-5-wireless" },
    SteelSeriesPidEntry { pid: 0x1862, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-5-wireless" },
    // Aerox 9 Wireless (+ World of Warcraft Edition)
    SteelSeriesPidEntry { pid: 0x1858, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-9-wireless" },
    SteelSeriesPidEntry { pid: 0x185A, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-9-wireless" },
    SteelSeriesPidEntry { pid: 0x1874, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-9-wireless" },
    SteelSeriesPidEntry { pid: 0x1876, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-aerox-9-wireless" },
    // Prime Mini (wired-only, Ep3)
    SteelSeriesPidEntry { pid: 0x184D, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-prime-mini" },
    // Prime Wireless (no Bluetooth)
    SteelSeriesPidEntry { pid: 0x1840, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-prime-wireless" },
    SteelSeriesPidEntry { pid: 0x1842, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-prime-wireless" },
    // Prime Mini Wireless (no Bluetooth)
    SteelSeriesPidEntry { pid: 0x1848, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-prime-mini-wireless" },
    SteelSeriesPidEntry { pid: 0x184A, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-prime-mini-wireless" },
    // Rival 5 (+ Destiny 2 Edition, Ep0)
    SteelSeriesPidEntry { pid: 0x183C, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-5" },
    SteelSeriesPidEntry { pid: 0x183E, family: SteelSeriesFamily::Quantum2Ep3, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-5" },

    // --- Family 3: Rival3Wireless ---
    SteelSeriesPidEntry { pid: 0x1830, family: SteelSeriesFamily::Rival3Wireless, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-rival-3-wireless" },
    SteelSeriesPidEntry { pid: 0x1872, family: SteelSeriesFamily::Rival3Wireless, mode: ConnectionMode::Wireless24G, interface_number: 3, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-rival-3-wireless-gen-2" },

    // --- Family 4: PrimeWiredEp0 ---
    SteelSeriesPidEntry { pid: 0x182E, family: SteelSeriesFamily::PrimeWiredEp0, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-prime" },
    SteelSeriesPidEntry { pid: 0x182A, family: SteelSeriesFamily::PrimeWiredEp0, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-prime" },
    SteelSeriesPidEntry { pid: 0x1856, family: SteelSeriesFamily::PrimeWiredEp0, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-prime" },
    SteelSeriesPidEntry { pid: 0x182C, family: SteelSeriesFamily::PrimeWiredEp0, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-prime-plus" },

    // --- Family 5: Sensei310Ten ---
    SteelSeriesPidEntry { pid: 0x1720, family: SteelSeriesFamily::Sensei310Ten, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-310" },
    SteelSeriesPidEntry { pid: 0x171E, family: SteelSeriesFamily::Sensei310Ten, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-310" },
    SteelSeriesPidEntry { pid: 0x1736, family: SteelSeriesFamily::Sensei310Ten, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-310" },
    SteelSeriesPidEntry { pid: 0x1722, family: SteelSeriesFamily::Sensei310Ten, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-sensei-310" },
    SteelSeriesPidEntry { pid: 0x1832, family: SteelSeriesFamily::Sensei310Ten, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-sensei-ten" },
    SteelSeriesPidEntry { pid: 0x1834, family: SteelSeriesFamily::Sensei310Ten, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-sensei-ten" },

    // --- Family 6: ClassicRival ---
    SteelSeriesPidEntry { pid: 0x1824, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 3, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-3" },
    SteelSeriesPidEntry { pid: 0x184C, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 3, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-3" },
    SteelSeriesPidEntry { pid: 0x1724, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-600" },
    SteelSeriesPidEntry { pid: 0x172E, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-600" },
    SteelSeriesPidEntry { pid: 0x1726, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wireless24G, interface_number: 0, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-rival-650-wireless" },
    SteelSeriesPidEntry { pid: 0x172B, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: true, is_gen2_battery: false, device_kind: "steelseries-rival-650-wireless" },
    SteelSeriesPidEntry { pid: 0x1730, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-710" },
    SteelSeriesPidEntry { pid: 0x1700, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-700" },
    SteelSeriesPidEntry { pid: 0x170E, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-500" },
    SteelSeriesPidEntry { pid: 0x1810, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300s" },
    SteelSeriesPidEntry { pid: 0x1729, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-110" },
    SteelSeriesPidEntry { pid: 0x1816, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-106" },
    SteelSeriesPidEntry { pid: 0x1814, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-105" },
    SteelSeriesPidEntry { pid: 0x1710, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x1394, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x1712, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x1716, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x1718, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x171A, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x171C, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-300" },
    SteelSeriesPidEntry { pid: 0x1702, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-100" },
    SteelSeriesPidEntry { pid: 0x170A, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-100" },
    SteelSeriesPidEntry { pid: 0x170B, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-100" },
    SteelSeriesPidEntry { pid: 0x170C, family: SteelSeriesFamily::ClassicRival, mode: ConnectionMode::Wired, interface_number: 0, has_battery: false, is_gen2_battery: false, device_kind: "steelseries-rival-100" },
];

#[derive(Debug, Clone)]
pub struct SteelSeriesDeviceInfo {
    pub vid: u16,
    pub pid: u16,
    pub family: SteelSeriesFamily,
    pub connection_mode: ConnectionMode,
    pub is_ble: bool,
    pub has_battery: bool,
    pub is_gen2_battery: bool,
    pub device_kind: String,
    pub product_name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UwbDpiLevel {
    pub x_dpi: u16,
    pub y_dpi: u16,
    pub lift_off_distance: u8,
    pub landing_distance: u8,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UwbPollingProfile {
    pub report_rate_hz: u16,
    pub polling_rate_hz: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UwbBatteryStatus {
    pub mouse_battery_level: Option<u8>,
    pub is_charging: bool,
    pub charger_battery_level: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SteelSeriesUwbSettings {
    pub model_kind: Option<&'static str>,
    pub color_id: Option<&'static str>,
    pub endpoint_fw: Option<String>,
    pub mouse_fw: Option<String>,
    pub is_connected: bool,
    pub battery: UwbBatteryStatus,
    pub dpi_num_levels: u8,
    pub dpi_active_index: u8,
    pub dpi_levels: Vec<UwbDpiLevel>,
    pub polling_active_index: u8,
    pub polling_profiles: Vec<UwbPollingProfile>,
    pub motion_sync: bool,
    pub lan_mode: bool,
    pub max_performance: bool,
    pub click_response_ms: u32,
    pub sleep_timer_ms: u32,
}

pub struct SteelSeriesHidClient {
    device: HidDevice,
    pub info: SteelSeriesDeviceInfo,
}

pub fn is_steelseries_device_kind(kind: &str) -> bool {
    let spec = crate::mouse_specs::get_spec_for_device(kind);
    matches!(
        spec.protocol.as_str(),
        "steelseries"
            | "steelseries_uwb"
            | "steelseries_q2"
            | "steelseries_r3wl"
            | "steelseries_prime"
            | "steelseries_310"
            | "steelseries_classic"
    )
}

/// Looks up a whitelisted SteelSeries mouse PID for USB (`0x1038`) or BLE (`0x0111`).
pub fn lookup_steelseries_pid(vid: u16, pid: u16) -> Option<&'static SteelSeriesPidEntry> {
    if vid != STEELSERIES_VID && vid != STEELSERIES_BT_VID {
        return None;
    }
    STEELSERIES_PID_TABLE.iter().find(|e| e.pid == pid)
}

/// Classifies a SteelSeries `(vid, pid)` into its wire protocol family.
pub fn classify_steelseries_family(vid: u16, pid: u16) -> Option<SteelSeriesFamily> {
    lookup_steelseries_pid(vid, pid).map(|e| e.family)
}

/// Returns true if `pid` is a 2026 UWB Sensei Pro / Rival Pro shared endpoint (`0x1880`/`0x1882`).
pub fn is_uwb_shared_pid(pid: u16) -> bool {
    matches!(pid, SS_UWB_BASE_STATION_PID | SS_UWB_DONGLE_PID)
}

/// Builds a 65-byte Windows `hidapi` Output Report (`[report_id, cmd, payload...]`).
pub fn build_ss_report(report_id: u8, cmd: u8, payload: &[u8]) -> [u8; SS_REPORT_LEN] {
    let mut buf = [0u8; SS_REPORT_LEN];
    buf[0] = report_id;
    buf[1] = cmd;
    let copy_len = payload.len().min(63);
    buf[2..2 + copy_len].copy_from_slice(&payload[..copy_len]);
    buf
}

/// Patches a Quantum 2.0 wired opcode for 2.4 GHz wireless dongle transport (`cmd | 0x40`).
pub fn patch_wireless_cmd(cmd: u8, mode: ConnectionMode, is_ble: bool) -> u8 {
    if mode == ConnectionMode::Wireless24G && !is_ble {
        cmd | SS_WIRELESS_CMD_FLAG
    } else {
        cmd
    }
}

// =============================================================================
// Family 1: SenseiRivalProUwb codecs (live gg.steelseries.com WebHID spec)
// =============================================================================

/// Maps UWB `read_device_model` (`0xC4`) byte `[2]` to canonical MOUSE DECK device kind.
pub fn parse_uwb_device_model(resp: &[u8]) -> Option<&'static str> {
    if resp.len() <= 2 {
        return None;
    }
    match resp[2] {
        0 => Some("steelseries-sensei-pro"),
        1 => Some("steelseries-sensei-pro-mini"),
        2 => Some("steelseries-rival-pro"),
        3 => Some("steelseries-rival-pro-mini"),
        _ => None,
    }
}

/// Maps UWB `read_color_spin` (`0xC3`) byte `[2]` to color ID (`black` / `white`).
pub fn parse_uwb_color_spin(resp: &[u8]) -> Option<&'static str> {
    if resp.len() <= 2 {
        return None;
    }
    match resp[2] {
        0 => Some("black"),
        1 => Some("white"),
        _ => None,
    }
}

/// Decodes UWB polling/report rate code (`0=8000, 1=4000, 2=2000, 3=1000, 4=500, 5=250, 6=125`).
pub fn decode_uwb_polling(code: u8) -> Option<u16> {
    match code {
        0 => Some(8000),
        1 => Some(4000),
        2 => Some(2000),
        3 => Some(1000),
        4 => Some(500),
        5 => Some(250),
        6 => Some(125),
        _ => None,
    }
}

/// Encodes Hz to UWB polling/report rate code.
pub fn encode_uwb_polling(hz: u16) -> u8 {
    match hz {
        8000..=u16::MAX => 0,
        4000..=7999 => 1,
        2000..=3999 => 2,
        1000..=1999 => 3,
        500..=999 => 4,
        250..=499 => 5,
        _ => 6,
    }
}

/// Parses UWB `0x90` (`read_fw_versions`): endpoint FW `[2..32]`, mouse FW `[32..62]`.
pub fn parse_uwb_fw_versions(resp: &[u8]) -> (Option<String>, Option<String>) {
    fn read_cstr(slice: &[u8]) -> Option<String> {
        let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
        let s = std::str::from_utf8(&slice[..end]).ok()?.trim();
        if s.is_empty() {
            None
        } else {
            Some(s.to_string())
        }
    }
    let endpoint = if resp.len() >= 32 {
        read_cstr(&resp[2..32])
    } else {
        None
    };
    let mouse = if resp.len() >= 62 {
        read_cstr(&resp[32..62])
    } else {
        None
    };
    (endpoint, mouse)
}

/// Parses UWB `0x92` (`read_battery_status`).
pub fn parse_uwb_battery(resp: &[u8], is_travel_dongle: bool) -> Option<UwbBatteryStatus> {
    if resp.len() <= 2 {
        return None;
    }
    let mouse_raw = resp[2];
    let mouse_battery_level = if mouse_raw == 255 {
        None
    } else {
        Some(mouse_raw.min(100))
    };
    let is_charging = !is_travel_dongle && resp.len() > 3 && resp[3] == 1;
    let charger_raw = if !is_travel_dongle && resp.len() > 4 {
        resp[4]
    } else {
        255
    };
    let charger_battery_level = if is_travel_dongle || charger_raw == 255 {
        None
    } else {
        Some(charger_raw.min(100))
    };
    Some(UwbBatteryStatus {
        mouse_battery_level,
        is_charging,
        charger_battery_level,
    })
}

/// Parses UWB `0xB4` (`read_batch_xy_resolution`).
pub fn parse_uwb_dpi_levels(resp: &[u8]) -> Option<(u8, u8, Vec<UwbDpiLevel>)> {
    if resp.len() < 34 {
        return None;
    }
    let num_levels = resp[2].clamp(1, 5);
    let active_index = resp[3].min(num_levels.saturating_sub(1));
    let mut levels = Vec::with_capacity(5);
    for i in 0..5 {
        let off = 4 + 6 * i;
        let x_dpi = u16::from_le_bytes([resp[off], resp[off + 1]]);
        let y_dpi = u16::from_le_bytes([resp[off + 2], resp[off + 3]]);
        let lift_off_distance = resp[off + 4];
        let landing_distance = resp[off + 5];
        levels.push(UwbDpiLevel {
            x_dpi,
            y_dpi,
            lift_off_distance,
            landing_distance,
        });
    }
    Some((num_levels, active_index, levels))
}

/// Builds UWB `0x34` (`batch_xy_resolution`) 32-byte payload.
pub fn build_uwb_dpi_payload(
    num_levels: u8,
    active_index: u8,
    levels: &[UwbDpiLevel],
) -> Vec<u8> {
    let clamped_num = num_levels.clamp(1, 5);
    let clamped_idx = active_index.min(clamped_num.saturating_sub(1));
    let mut out = Vec::with_capacity(32);
    out.push(clamped_num);
    out.push(clamped_idx);
    for i in 0..5 {
        let lv = levels.get(i).cloned().unwrap_or(UwbDpiLevel {
            x_dpi: 800,
            y_dpi: 800,
            lift_off_distance: 1,
            landing_distance: 1,
        });
        let [xl, xh] = lv.x_dpi.clamp(1, 65_000).to_le_bytes();
        let [yl, yh] = lv.y_dpi.clamp(1, 65_000).to_le_bytes();
        out.extend_from_slice(&[xl, xh, yl, yh, lv.lift_off_distance, lv.landing_distance]);
    }
    out
}

/// Parses UWB `0xAD` (`read_batch_polling_and_report_rate`).
pub fn parse_uwb_polling_profiles(resp: &[u8]) -> Option<(u8, Vec<UwbPollingProfile>)> {
    if resp.len() < 14 {
        return None;
    }
    let num_levels = resp[2].clamp(1, 5) as usize;
    let active_index = resp[3].min(num_levels.saturating_sub(1) as u8);
    let mut profiles = Vec::with_capacity(num_levels);
    for i in 0..num_levels {
        let off = 4 + 2 * i;
        let report_rate_hz = decode_uwb_polling(resp[off]).unwrap_or(1000);
        let polling_rate_hz = decode_uwb_polling(resp[off + 1]).unwrap_or(8000);
        profiles.push(UwbPollingProfile {
            report_rate_hz,
            polling_rate_hz,
        });
    }
    Some((active_index, profiles))
}

/// Builds UWB `0x2D` (`batch_polling_and_report_rate`) 12-byte payload.
pub fn build_uwb_polling_payload(active_index: u8, profiles: &[UwbPollingProfile]) -> Vec<u8> {
    let count = profiles.len().clamp(1, 5);
    let mut out = Vec::with_capacity(12);
    out.push(count as u8);
    out.push(active_index.min((count - 1) as u8));
    for i in 0..5 {
        let p = profiles.get(i).cloned().unwrap_or(UwbPollingProfile {
            report_rate_hz: 1000,
            polling_rate_hz: 8000,
        });
        out.push(encode_uwb_polling(p.report_rate_hz));
        out.push(encode_uwb_polling(p.polling_rate_hz));
    }
    out
}

// =============================================================================
// Family 2–6: Quantum 2.0 / Rival 3 WL / Prime / Sensei 310 / Classic codecs
// =============================================================================

/// Encodes Quantum 2.0 / Rival 3 WL polling rate code.
/// Wireless-capable Quantum 2.0 / Rival 3 WL uses `0=1000, 1=500, 2=250, 3=125`;
/// wired-only SteelSeries mice use `1=1000, 2=500, 3=250, 4=125`.
pub fn encode_legacy_polling(hz: u16, zero_based: bool) -> u8 {
    let base = match hz {
        1000..=u16::MAX => 0,
        500..=999 => 1,
        250..=499 => 2,
        _ => 3,
    };
    if zero_based {
        base
    } else {
        base + 1
    }
}

/// Decodes Quantum 2.0 Gen 1 battery reply (`0x92` / `0xD2`, 2 bytes: `[cmd, val]`).
/// Bit 7 indicates charging; bits 0..6 hold 0–20 (5% increments) or 0–100 depending on FW.
pub fn decode_quantum2_gen1_battery(resp: &[u8]) -> Option<(bool, u8)> {
    if resp.len() < 2 {
        return None;
    }
    let raw = resp[1];
    if raw == 0 || raw == 0xFF {
        return None;
    }
    let charging = (raw & 0x80) != 0;
    let level_bits = raw & 0x7F;
    let pct = if level_bits <= 20 {
        (level_bits.saturating_sub(1) * 5).clamp(5, 100)
    } else {
        level_bits.min(100)
    };
    Some((charging, pct))
}

/// Decodes Aerox 3 Wireless Gen 2 battery reply (`0x92` / `0xD2`, 4 bytes: `[cmd, charging, pct, ...]`).
pub fn decode_aerox3_gen2_battery(resp: &[u8]) -> Option<(bool, u8)> {
    if resp.len() < 3 || resp[2] == 0xFF {
        return None;
    }
    Some((resp[1] != 0, resp[2].min(100)))
}

/// Decodes Rival 3 Wireless / Rival 3 Wireless Gen 2 / Rival 650 Wireless battery reply (`0xAA 0x01`).
/// Reply bytes: `[level_pct, ..., charging_flag]` (3 bytes).
pub fn decode_rival3_wl_battery(resp: &[u8]) -> Option<(bool, u8)> {
    if resp.len() < 3 || resp[0] == 0 || resp[0] == 0xFF {
        return None;
    }
    Some((resp[2] != 0, resp[0].min(100)))
}

/// Encodes Quantum 2.0 TrueMove Air DPI (`100..=18000`, step 100) into 1-byte register value (`dpi / 100 - 1`).
pub fn encode_truemove_air_dpi_byte(dpi: u16) -> u8 {
    let clamped = dpi.clamp(100, 18_000);
    let step = ((clamped + 50) / 100).saturating_sub(1);
    step.min(0xB3) as u8
}

/// Encodes Prime / Sensei Ten DPI (`50..=18000`, step 50) into 2-byte LE count (`dpi / 50`).
pub fn encode_prime_dpi_le(dpi: u16) -> [u8; 2] {
    let clamped = dpi.clamp(50, 18_000);
    let val = ((clamped + 25) / 50).clamp(1, 0x0168);
    val.to_le_bytes()
}

/// Builds a Quantum 2.0 `0x2D` / `0x6D` multi-DPI payload: `[count, active_idx, stage0..stageN]`.
pub fn build_quantum2_dpi_payload(stages: &[u16], active_index: usize) -> Vec<u8> {
    let count = stages.len().clamp(1, 5);
    let active = active_index.min(count - 1) as u8;
    let mut out = Vec::with_capacity(2 + count);
    out.push(count as u8);
    out.push(active);
    for &dpi in stages.iter().take(count) {
        out.push(encode_truemove_air_dpi_byte(dpi));
    }
    out
}

/// Encodes a 3-byte LE millisecond timer for Quantum 2.0 `sleep_timer` (`0x29`/`0x69`).
pub fn encode_q2_sleep_ms(ms: u32) -> [u8; 3] {
    let clamped = ms.min(1_200_000); // max 20 min
    [
        (clamped & 0xFF) as u8,
        ((clamped >> 8) & 0xFF) as u8,
        ((clamped >> 16) & 0xFF) as u8,
    ]
}

// =============================================================================
// HidDevice client
// =============================================================================

impl SteelSeriesHidClient {
    /// Connects to a SteelSeries mouse over USB wired, 2.4 GHz / UWB dongle, or BLE (`0x0111`).
    pub fn connect_for_kind(
        device_kind: &str,
        preferred_mode: Option<ConnectionMode>,
    ) -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("HidApi::new failed: {e}"))?;
        let spec = crate::mouse_specs::get_spec_for_device(device_kind);
        let wired_pids = spec.wired_pids_u16();
        let wireless_pids = spec.wireless_pids_u16();

        let try_modes: [ConnectionMode; 3] = match preferred_mode {
            Some(ConnectionMode::Wired) => [
                ConnectionMode::Wired,
                ConnectionMode::Wireless24G,
                ConnectionMode::Bluetooth,
            ],
            Some(ConnectionMode::Wireless24G) => [
                ConnectionMode::Wireless24G,
                ConnectionMode::Wired,
                ConnectionMode::Bluetooth,
            ],
            Some(ConnectionMode::Bluetooth) => [
                ConnectionMode::Bluetooth,
                ConnectionMode::Wireless24G,
                ConnectionMode::Wired,
            ],
            None => [
                ConnectionMode::Wireless24G,
                ConnectionMode::Wired,
                ConnectionMode::Bluetooth,
            ],
        };

        for mode in try_modes {
            let (target_vid, candidate_pids): (u16, &[u16]) = match mode {
                ConnectionMode::Wired => (STEELSERIES_VID, &wired_pids),
                ConnectionMode::Wireless24G => (STEELSERIES_VID, &wireless_pids),
                ConnectionMode::Bluetooth => (
                    STEELSERIES_BT_VID,
                    if !wired_pids.is_empty() {
                        &wired_pids
                    } else {
                        &wireless_pids
                    },
                ),
            };
            if candidate_pids.is_empty() {
                continue;
            }

            for dev_info in api.device_list() {
                if dev_info.vendor_id() != target_vid
                    || !candidate_pids.contains(&dev_info.product_id())
                {
                    continue;
                }
                let entry = match lookup_steelseries_pid(target_vid, dev_info.product_id()) {
                    Some(e) => e,
                    None => continue,
                };

                let is_ble = target_vid == STEELSERIES_BT_VID;
                let iface_ok = if is_ble || entry.family == SteelSeriesFamily::SenseiRivalProUwb {
                    dev_info.usage_page() == SS_USAGE_PAGE_MAIN
                        && (dev_info.usage() == SS_USAGE_MAIN || dev_info.usage() == 0)
                } else {
                    dev_info.interface_number() == entry.interface_number
                        || (dev_info.usage_page() >= 0xFF00 && dev_info.interface_number() >= 0)
                };
                if !iface_ok {
                    continue;
                }

                if let Ok(device) = dev_info.open_device(&api) {
                    let product_name = dev_info
                        .product_string()
                        .unwrap_or("SteelSeries Mouse")
                        .to_string();
                    let client = Self {
                        device,
                        info: SteelSeriesDeviceInfo {
                            vid: target_vid,
                            pid: dev_info.product_id(),
                            family: entry.family,
                            connection_mode: mode,
                            is_ble,
                            has_battery: entry.has_battery,
                            is_gen2_battery: entry.is_gen2_battery,
                            device_kind: device_kind.to_string(),
                            product_name,
                        },
                    };
                    // Disambiguate shared UWB Base Station / Travel Dongle PIDs via 0xC4
                    if entry.family == SteelSeriesFamily::SenseiRivalProUwb {
                        if let Some((actual_kind, _)) = client.detect_uwb_model() {
                            if actual_kind != device_kind {
                                continue;
                            }
                        }
                    }
                    return Ok(client);
                }
            }
        }

        Err(format!(
            "SteelSeries HID interface not found for {device_kind}"
        ))
    }

    fn report_id(&self) -> u8 {
        if self.info.is_ble {
            SS_BLE_REPORT_ID
        } else {
            0x00
        }
    }

    fn write_cmd(&self, cmd: u8, payload: &[u8]) -> Result<(), String> {
        let report = build_ss_report(self.report_id(), cmd, payload);
        self.device
            .write(&report)
            .map(|_| ())
            .map_err(|e| format!("SteelSeries HID write failed (0x{cmd:02X}): {e}"))
    }

    fn exchange_cmd(&self, cmd: u8, payload: &[u8], expect_echo: bool) -> Option<[u8; 64]> {
        self.write_cmd(cmd, payload).ok()?;
        thread::sleep(Duration::from_millis(20));
        let mut buf = [0u8; 65];
        for _ in 0..8 {
            let n = self.device.read_timeout(&mut buf, 120).ok()?;
            if n == 0 {
                return None;
            }
            let slice = if self.info.is_ble && buf[0] == SS_BLE_REPORT_ID && n > 1 {
                &buf[1..n]
            } else if n == 65 && buf[0] == 0x00 {
                &buf[1..65]
            } else {
                &buf[..n]
            };
            if slice.is_empty() {
                continue;
            }
            if expect_echo && slice[0] != cmd {
                continue;
            }
            let mut out = [0u8; 64];
            let copy_len = slice.len().min(64);
            out[..copy_len].copy_from_slice(&slice[..copy_len]);
            return Some(out);
        }
        None
    }

    /// Queries 2026 UWB Sensei/Rival Pro model (`0xC4`) and color (`0xC3`).
    pub fn detect_uwb_model(&self) -> Option<(&'static str, &'static str)> {
        if self.info.family != SteelSeriesFamily::SenseiRivalProUwb {
            return None;
        }
        let model_resp = self.exchange_cmd(UWB_CMD_GET_DEVICE_MODEL, &[], true)?;
        let model_kind = parse_uwb_device_model(&model_resp)?;
        let color = self
            .exchange_cmd(UWB_CMD_GET_COLOR_SPIN, &[], true)
            .and_then(|r| parse_uwb_color_spin(&r))
            .unwrap_or("black");
        Some((model_kind, color))
    }

    /// Reads `(is_charging, battery_percent)` across all wireless SteelSeries families.
    pub fn get_battery(&self) -> Option<(bool, u8)> {
        if !self.info.has_battery {
            return None;
        }
        match self.info.family {
            SteelSeriesFamily::SenseiRivalProUwb => {
                let is_dongle = self.info.pid == SS_UWB_DONGLE_PID;
                let resp = self.exchange_cmd(UWB_CMD_GET_BATTERY, &[], true)?;
                let status = parse_uwb_battery(&resp, is_dongle)?;
                let pct = status.mouse_battery_level?;
                Some((status.is_charging, pct))
            }
            SteelSeriesFamily::Quantum2Ep3 => {
                let cmd = patch_wireless_cmd(
                    Q2_CMD_BATTERY,
                    self.info.connection_mode,
                    self.info.is_ble,
                );
                let resp = self.exchange_cmd(cmd, &[], true)?;
                if self.info.is_gen2_battery {
                    decode_aerox3_gen2_battery(&resp)
                } else {
                    decode_quantum2_gen1_battery(&resp)
                }
            }
            SteelSeriesFamily::Rival3Wireless | SteelSeriesFamily::ClassicRival => {
                let resp = self.exchange_cmd(R3WL_CMD_BATTERY, &[0x01], false)?;
                decode_rival3_wl_battery(&resp)
            }
            SteelSeriesFamily::PrimeWiredEp0 | SteelSeriesFamily::Sensei310Ten => None,
        }
    }

    /// Reads complete settings snapshot from a 2026 UWB Sensei Pro / Rival Pro mouse.
    pub fn read_uwb_settings(&self) -> Option<SteelSeriesUwbSettings> {
        if self.info.family != SteelSeriesFamily::SenseiRivalProUwb {
            return None;
        }
        let is_dongle = self.info.pid == SS_UWB_DONGLE_PID;
        let fw_resp = self.exchange_cmd(UWB_CMD_GET_FW_VERSIONS, &[], true)?;
        let (endpoint_fw, mouse_fw) = parse_uwb_fw_versions(&fw_resp);
        let model_kind = self
            .exchange_cmd(UWB_CMD_GET_DEVICE_MODEL, &[], true)
            .and_then(|r| parse_uwb_device_model(&r));
        let color_id = self
            .exchange_cmd(UWB_CMD_GET_COLOR_SPIN, &[], true)
            .and_then(|r| parse_uwb_color_spin(&r));
        let poll_resp = self.exchange_cmd(UWB_CMD_GET_POLLING_PROFILES, &[], true)?;
        let (polling_active_index, polling_profiles) = parse_uwb_polling_profiles(&poll_resp)?;
        let dpi_resp = self.exchange_cmd(UWB_CMD_GET_DPI_LEVELS, &[], true)?;
        let (dpi_num_levels, dpi_active_index, dpi_levels) = parse_uwb_dpi_levels(&dpi_resp)?;
        let bat_resp = self.exchange_cmd(UWB_CMD_GET_BATTERY, &[], true)?;
        let battery = parse_uwb_battery(&bat_resp, is_dongle)?;
        let is_connected = self
            .exchange_cmd(UWB_CMD_GET_CONNECTION_STATUS, &[], true)
            .map(|r| r[2] == 1)
            .unwrap_or(true);
        let motion_sync = self
            .exchange_cmd(UWB_CMD_GET_MOTION_SYNC, &[], true)
            .map(|r| r[2] == 1)
            .unwrap_or(false);
        let lan_mode = self
            .exchange_cmd(UWB_CMD_GET_LAN_MODE, &[], true)
            .map(|r| r[2] == 1)
            .unwrap_or(false);
        let max_performance = self
            .exchange_cmd(UWB_CMD_GET_MAX_PERF, &[], true)
            .map(|r| r[2] == 1)
            .unwrap_or(false);
        let sleep_timer_ms = self
            .exchange_cmd(UWB_CMD_GET_SLEEP_TIMER, &[], true)
            .map(|r| u32::from_le_bytes([r[2], r[3], r[4], r[5]]))
            .unwrap_or(300_000);
        let click_response_ms = self
            .exchange_cmd(UWB_CMD_GET_CLICK_RESPONSE, &[], true)
            .map(|r| u32::from_le_bytes([r[2], r[3], r[4], r[5]]))
            .unwrap_or(8);

        Some(SteelSeriesUwbSettings {
            model_kind,
            color_id,
            endpoint_fw,
            mouse_fw,
            is_connected,
            battery,
            dpi_num_levels,
            dpi_active_index,
            dpi_levels,
            polling_active_index,
            polling_profiles,
            motion_sync,
            lan_mode,
            max_performance,
            click_response_ms,
            sleep_timer_ms,
        })
    }

    pub fn set_dpi(&self, stages: &[u16], active_index: usize) -> Result<(), String> {
        if stages.is_empty() {
            return Err("DPI stages cannot be empty".to_string());
        }
        match self.info.family {
            SteelSeriesFamily::SenseiRivalProUwb => {
                let levels: Vec<UwbDpiLevel> = stages
                    .iter()
                    .take(5)
                    .map(|&d| UwbDpiLevel {
                        x_dpi: d,
                        y_dpi: d,
                        lift_off_distance: 1,
                        landing_distance: 1,
                    })
                    .collect();
                let payload = build_uwb_dpi_payload(levels.len() as u8, active_index as u8, &levels);
                self.exchange_cmd(UWB_CMD_SET_DPI_LEVELS, &payload, true)
                    .ok_or_else(|| "SteelSeries UWB set_dpi no response".to_string())?;
                Ok(())
            }
            SteelSeriesFamily::Quantum2Ep3 => {
                let cmd = patch_wireless_cmd(
                    Q2_CMD_DPI,
                    self.info.connection_mode,
                    self.info.is_ble,
                );
                let payload = build_quantum2_dpi_payload(stages, active_index);
                self.write_cmd(cmd, &payload)
            }
            SteelSeriesFamily::Rival3Wireless => {
                let is_gen2 = self.info.pid == 0x1872;
                let cmd = if is_gen2 {
                    R3WL_CMD_DPI_GEN2
                } else {
                    R3WL_CMD_DPI_GEN1
                };
                let payload = build_quantum2_dpi_payload(stages, active_index);
                self.write_cmd(cmd, &payload)
            }
            SteelSeriesFamily::PrimeWiredEp0 => {
                let count = stages.len().clamp(1, 5);
                let mut payload = Vec::with_capacity(2 + count * 2);
                payload.push(count as u8);
                payload.push(active_index.min(count - 1) as u8);
                for &d in stages.iter().take(count) {
                    payload.extend_from_slice(&encode_prime_dpi_le(d));
                }
                self.write_cmd(PRIME_CMD_DPI, &payload)
            }
            SteelSeriesFamily::Sensei310Ten => {
                if self.info.pid == 0x1832 || self.info.pid == 0x1834 {
                    let count = stages.len().clamp(1, 5);
                    let mut payload = Vec::with_capacity(3 + count * 2);
                    payload.push(0x00);
                    payload.push(count as u8);
                    payload.push(active_index.min(count - 1) as u8);
                    for &d in stages.iter().take(count) {
                        payload.extend_from_slice(&encode_prime_dpi_le(d));
                    }
                    self.write_cmd(S310_CMD_DPI_TEN, &payload)
                } else {
                    let dpi = stages[active_index.min(stages.len() - 1)];
                    let code = ((dpi.clamp(100, 12_000) / 100).saturating_sub(1)) as u8;
                    let slot = (active_index.min(1) + 1) as u8;
                    self.write_cmd(S310_CMD_DPI_310, &[0x00, slot, code])
                }
            }
            SteelSeriesFamily::ClassicRival => {
                let dpi = stages[active_index.min(stages.len() - 1)];
                if self.info.pid == 0x1824 || self.info.pid == 0x184C {
                    let mut payload = vec![0x00];
                    payload.extend_from_slice(&build_quantum2_dpi_payload(stages, active_index));
                    self.write_cmd(CLASSIC_CMD_DPI_RIVAL3, &payload)
                } else if self.info.pid == 0x1726 || self.info.pid == 0x172B {
                    let code = ((dpi.clamp(100, 12_000) / 100).saturating_sub(1)) as u8;
                    let slot = (active_index.min(1) + 1) as u8;
                    self.write_cmd(CLASSIC_CMD_DPI_RIVAL650, &[slot, code])
                } else {
                    let code = ((dpi.clamp(100, 12_000) / 100).saturating_sub(1)) as u8;
                    let slot = (active_index.min(1) + 1) as u8;
                    self.write_cmd(CLASSIC_CMD_DPI, &[slot, code])
                }
            }
        }
    }

    pub fn set_polling_rate(&self, hz: u16) -> Result<(), String> {
        match self.info.family {
            SteelSeriesFamily::SenseiRivalProUwb => {
                let payload = build_uwb_polling_payload(
                    0,
                    &[UwbPollingProfile {
                        report_rate_hz: hz.min(8000),
                        polling_rate_hz: hz.min(8000),
                    }],
                );
                self.exchange_cmd(UWB_CMD_SET_POLLING_PROFILES, &payload, true)
                    .ok_or_else(|| "SteelSeries UWB set_polling_rate no response".to_string())?;
                Ok(())
            }
            SteelSeriesFamily::Quantum2Ep3 => {
                let cmd = patch_wireless_cmd(
                    Q2_CMD_POLLING_RATE,
                    self.info.connection_mode,
                    self.info.is_ble,
                );
                let code = encode_legacy_polling(hz, self.info.has_battery);
                self.write_cmd(cmd, &[code])
            }
            SteelSeriesFamily::Rival3Wireless => {
                let code = encode_legacy_polling(hz, true);
                self.write_cmd(R3WL_CMD_POLLING_RATE, &[code])
            }
            SteelSeriesFamily::PrimeWiredEp0 => {
                let code = encode_legacy_polling(hz, false);
                self.write_cmd(PRIME_CMD_POLLING_RATE, &[code])
            }
            SteelSeriesFamily::Sensei310Ten => {
                let code = encode_legacy_polling(hz, false);
                self.write_cmd(S310_CMD_POLLING_RATE, &[0x00, code])
            }
            SteelSeriesFamily::ClassicRival => {
                let code = encode_legacy_polling(hz, false);
                if self.info.pid == 0x1726 || self.info.pid == 0x172B {
                    self.write_cmd(R3WL_CMD_POLLING_RATE, &[code])
                } else {
                    self.write_cmd(CLASSIC_CMD_POLLING_RATE, &[0x00, code])
                }
            }
        }
    }

    pub fn set_motion_sync(&self, enabled: bool) -> Result<(), String> {
        if self.info.family != SteelSeriesFamily::SenseiRivalProUwb {
            return Ok(());
        }
        self.exchange_cmd(UWB_CMD_SET_MOTION_SYNC, &[u8::from(enabled)], true)
            .ok_or_else(|| "SteelSeries UWB set_motion_sync no response".to_string())?;
        Ok(())
    }

    pub fn set_click_response_ms(&self, ms: u32) -> Result<(), String> {
        if self.info.family != SteelSeriesFamily::SenseiRivalProUwb {
            return Ok(());
        }
        let payload = ms.min(20).to_le_bytes();
        self.exchange_cmd(UWB_CMD_SET_CLICK_RESPONSE, &payload, true)
            .ok_or_else(|| "SteelSeries UWB set_click_response no response".to_string())?;
        Ok(())
    }

    pub fn set_sleep_timer_ms(&self, ms: u32) -> Result<(), String> {
        match self.info.family {
            SteelSeriesFamily::SenseiRivalProUwb => {
                let payload = ms.clamp(60_000, 1_200_000).to_le_bytes();
                self.exchange_cmd(UWB_CMD_SET_SLEEP_TIMER, &payload, true)
                    .ok_or_else(|| "SteelSeries UWB set_sleep_timer no response".to_string())?;
                Ok(())
            }
            SteelSeriesFamily::Quantum2Ep3 if self.info.has_battery => {
                let cmd = patch_wireless_cmd(
                    Q2_CMD_SLEEP_TIMER,
                    self.info.connection_mode,
                    self.info.is_ble,
                );
                let payload = encode_q2_sleep_ms(ms);
                self.write_cmd(cmd, &payload)
            }
            _ => Ok(()),
        }
    }

    pub fn save_to_flash(&self) -> Result<(), String> {
        match self.info.family {
            SteelSeriesFamily::SenseiRivalProUwb => {
                self.exchange_cmd(UWB_CMD_SAVE, &[], true)
                    .ok_or_else(|| "SteelSeries UWB save_to_flash no response".to_string())?;
                Ok(())
            }
            SteelSeriesFamily::Quantum2Ep3 => {
                let cmd = patch_wireless_cmd(
                    Q2_CMD_SAVE,
                    self.info.connection_mode,
                    self.info.is_ble,
                );
                self.write_cmd(cmd, &[0x00])
            }
            SteelSeriesFamily::Rival3Wireless => self.write_cmd(R3WL_CMD_SAVE, &[]),
            SteelSeriesFamily::PrimeWiredEp0 => self.write_cmd(PRIME_CMD_SAVE, &[]),
            SteelSeriesFamily::Sensei310Ten => self.write_cmd(S310_CMD_SAVE, &[0x00]),
            SteelSeriesFamily::ClassicRival => self.write_cmd(CLASSIC_CMD_SAVE, &[0x00]),
        }
    }

    pub fn probe_battery_for_kind(
        device_kind: &str,
    ) -> Option<(bool, u8, ConnectionMode, Option<u16>)> {
        let client = Self::connect_for_kind(device_kind, None).ok()?;
        let mode = client.info.connection_mode;
        let (chg, pct) = client.get_battery()?;
        Some((chg, pct, mode, None))
    }

    /// Dynamically enumerates connected SteelSeries UWB shared receivers (`0x1038:0x1880` / `0x1882`)
    /// using `UWB_CMD_GET_DEVICE_MODEL` (`0xC4`) so all 4 UWB models are reachable.
    pub fn enumerate_uwb_devices(api: &HidApi) -> Vec<(&'static str, u16, u16, ConnectionMode)> {
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for dev_info in api.device_list() {
            let vid = dev_info.vendor_id();
            let pid = dev_info.product_id();
            if vid != STEELSERIES_VID || !is_uwb_shared_pid(pid) {
                continue;
            }
            if !(dev_info.usage_page() == SS_USAGE_PAGE_MAIN
                && (dev_info.usage() == SS_USAGE_MAIN || dev_info.usage() == 0))
            {
                continue;
            }
            let Some(entry) = lookup_steelseries_pid(vid, pid) else {
                continue;
            };
            if let Ok(device) = dev_info.open_device(api) {
                let product_name = dev_info
                    .product_string()
                    .unwrap_or("SteelSeries UWB Mouse")
                    .to_string();
                let client = Self {
                    device,
                    info: SteelSeriesDeviceInfo {
                        vid,
                        pid,
                        family: SteelSeriesFamily::SenseiRivalProUwb,
                        connection_mode: entry.mode,
                        is_ble: false,
                        has_battery: true,
                        is_gen2_battery: true,
                        device_kind: entry.device_kind.to_string(),
                        product_name,
                    },
                };
                let resolved_kind = client
                    .detect_uwb_model()
                    .map(|(k, _)| k)
                    .unwrap_or(entry.device_kind);
                if seen.insert((resolved_kind, pid)) {
                    out.push((resolved_kind, vid, pid, entry.mode));
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steelseries_pid_whitelist_classifies_all_6_families_and_excludes_non_mice() {
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x1880),
            Some(SteelSeriesFamily::SenseiRivalProUwb)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x1882),
            Some(SteelSeriesFamily::SenseiRivalProUwb)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x1892),
            Some(SteelSeriesFamily::Quantum2Ep3)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_BT_VID, 0x1892),
            Some(SteelSeriesFamily::Quantum2Ep3)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x1872),
            Some(SteelSeriesFamily::Rival3Wireless)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x182E),
            Some(SteelSeriesFamily::PrimeWiredEp0)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x1832),
            Some(SteelSeriesFamily::Sensei310Ten)
        );
        assert_eq!(
            classify_steelseries_family(STEELSERIES_VID, 0x1726),
            Some(SteelSeriesFamily::ClassicRival)
        );

        // Must exclude non-mouse SteelSeries devices, Acer Predator OEM (0x1714), and bootloaders
        for excluded_pid in [0x1412, 0x1418, 0x1714, 0x1881, 0x1883, 0x2206, 0xB007] {
            assert_eq!(
                classify_steelseries_family(STEELSERIES_VID, excluded_pid),
                None,
                "PID 0x{excluded_pid:04X} must not be classified as a SteelSeries mouse"
            );
        }
        assert_eq!(classify_steelseries_family(0x046D, 0x1880), None);
    }

    #[test]
    fn uwb_model_and_color_disambiguation_matches_gg_web() {
        for (byte, expected) in [
            (0u8, "steelseries-sensei-pro"),
            (1, "steelseries-sensei-pro-mini"),
            (2, "steelseries-rival-pro"),
            (3, "steelseries-rival-pro-mini"),
        ] {
            let resp = [UWB_CMD_GET_DEVICE_MODEL, 0x00, byte];
            assert_eq!(parse_uwb_device_model(&resp), Some(expected));
        }
        assert_eq!(
            parse_uwb_device_model(&[UWB_CMD_GET_DEVICE_MODEL, 0x00, 4]),
            None
        );

        assert_eq!(
            parse_uwb_color_spin(&[UWB_CMD_GET_COLOR_SPIN, 0x00, 0]),
            Some("black")
        );
        assert_eq!(
            parse_uwb_color_spin(&[UWB_CMD_GET_COLOR_SPIN, 0x00, 1]),
            Some("white")
        );
        assert_eq!(
            parse_uwb_color_spin(&[UWB_CMD_GET_COLOR_SPIN, 0x00, 2]),
            None
        );
    }

    #[test]
    fn uwb_dpi_polling_battery_and_fw_codecs_roundtrip() {
        // Polling rate 125..8000 Hz
        for (hz, code) in [
            (8000, 0),
            (4000, 1),
            (2000, 2),
            (1000, 3),
            (500, 4),
            (250, 5),
            (125, 6),
        ] {
            assert_eq!(encode_uwb_polling(hz), code);
            assert_eq!(decode_uwb_polling(code), Some(hz));
        }
        assert_eq!(decode_uwb_polling(7), None);

        // Batch XY DPI + LOD roundtrip
        let levels = vec![
            UwbDpiLevel { x_dpi: 400, y_dpi: 400, lift_off_distance: 1, landing_distance: 1 },
            UwbDpiLevel { x_dpi: 1600, y_dpi: 1600, lift_off_distance: 2, landing_distance: 1 },
            UwbDpiLevel { x_dpi: 42000, y_dpi: 42000, lift_off_distance: 3, landing_distance: 2 },
        ];
        let payload = build_uwb_dpi_payload(3, 1, &levels);
        assert_eq!(payload.len(), 32);
        let mut resp = [0u8; 64];
        resp[0] = UWB_CMD_GET_DPI_LEVELS;
        resp[2..34].copy_from_slice(&payload);
        let (num, active, parsed) = parse_uwb_dpi_levels(&resp).expect("valid UWB DPI");
        assert_eq!(num, 3);
        assert_eq!(active, 1);
        assert_eq!(parsed[0], levels[0]);
        assert_eq!(parsed[1], levels[1]);
        assert_eq!(parsed[2], levels[2]);

        // Polling profiles roundtrip
        let profs = vec![
            UwbPollingProfile { report_rate_hz: 1000, polling_rate_hz: 8000 },
            UwbPollingProfile { report_rate_hz: 4000, polling_rate_hz: 4000 },
        ];
        let p_payload = build_uwb_polling_payload(1, &profs);
        let mut p_resp = [0u8; 64];
        p_resp[0] = UWB_CMD_GET_POLLING_PROFILES;
        p_resp[2..14].copy_from_slice(&p_payload);
        let (p_active, p_parsed) = parse_uwb_polling_profiles(&p_resp).expect("valid UWB polling");
        assert_eq!(p_active, 1);
        assert_eq!(p_parsed, profs);

        // Battery parsing (Base Station vs Travel Dongle)
        let bat_resp = [UWB_CMD_GET_BATTERY, 0x00, 82, 1, 95];
        let bs_bat = parse_uwb_battery(&bat_resp, false).expect("base station battery");
        assert_eq!(bs_bat.mouse_battery_level, Some(82));
        assert!(bs_bat.is_charging);
        assert_eq!(bs_bat.charger_battery_level, Some(95));

        let td_bat = parse_uwb_battery(&bat_resp, true).expect("travel dongle battery");
        assert_eq!(td_bat.mouse_battery_level, Some(82));
        assert!(!td_bat.is_charging);
        assert_eq!(td_bat.charger_battery_level, None);

        // FW version parsing
        let mut fw_resp = [0u8; 64];
        fw_resp[0] = UWB_CMD_GET_FW_VERSIONS;
        fw_resp[2..8].copy_from_slice(b"2.15.1");
        fw_resp[32..38].copy_from_slice(b"2.15.1");
        assert_eq!(
            parse_uwb_fw_versions(&fw_resp),
            (Some("2.15.1".to_string()), Some("2.15.1".to_string()))
        );
    }

    #[test]
    fn quantum2_wireless_flag_ble_framing_and_battery_decoders() {
        // 2.4 GHz dongle patches opcode with 0x40; wired & BLE keep wired opcode
        assert_eq!(
            patch_wireless_cmd(Q2_CMD_BATTERY, ConnectionMode::Wireless24G, false),
            0xD2
        );
        assert_eq!(
            patch_wireless_cmd(Q2_CMD_BATTERY, ConnectionMode::Wired, false),
            0x92
        );
        assert_eq!(
            patch_wireless_cmd(Q2_CMD_BATTERY, ConnectionMode::Bluetooth, true),
            0x92
        );

        let ble_rep = build_ss_report(SS_BLE_REPORT_ID, Q2_CMD_BATTERY, &[]);
        assert_eq!(ble_rep[0], 0x04);
        assert_eq!(ble_rep[1], 0x92);

        // Quantum 2.0 Gen 1 battery
        assert_eq!(decode_quantum2_gen1_battery(&[0x92, 0x80 | 17]), Some((true, 80)));
        assert_eq!(decode_quantum2_gen1_battery(&[0xD2, 0x00]), None);

        // Aerox 3 WL Gen 2 battery (4B)
        assert_eq!(decode_aerox3_gen2_battery(&[0x92, 1, 74, 0]), Some((true, 74)));
        assert_eq!(decode_aerox3_gen2_battery(&[0xD2, 0, 0xFF, 0]), None);

        // Rival 3 WL / Gen 2 / Rival 650 battery
        assert_eq!(decode_rival3_wl_battery(&[65, 0, 0]), Some((false, 65)));
        assert_eq!(decode_rival3_wl_battery(&[90, 0, 1]), Some((true, 90)));
        assert_eq!(decode_rival3_wl_battery(&[0, 0, 0]), None);

        // DPI & sleep codecs
        assert_eq!(encode_truemove_air_dpi_byte(800), 7);
        assert_eq!(encode_prime_dpi_le(1600), [32, 0]);
        assert_eq!(encode_q2_sleep_ms(300_000), [0xE0, 0x93, 0x04]);
    }
}
