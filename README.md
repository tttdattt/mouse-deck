# LAMZU MAYA HUB (MAYA DECK)

Industrial-minimalist configuration utility for LAMZU Maya / Maya 8K gaming mice.

## Virtual BMS v2.26-rev17 Calibration Status (Internal Note)

- **Model / Schema**: `BMS_MODEL_REV = 228`, `STATE_SCHEMA_VERSION = 5`.
- **1K (`0..=1499 Hz`)**: `link_ua = 0 µA` (`Baseline`), `q_rf = 1,000 nC/pkt` (non-regressive with v2.25).
- **4K (`3000..=5999 Hz`)**: `link_ua = 15,500 µA` (`EmpiricalCalibrated` on 11-21/22 logs; pending independent re-validation on a separate-day `Δz_true >= 15%` discharge log).
- **2K (`1500..=2999 Hz`) & 8K (`>= 6000 Hz`)**: `link_ua = 5,500 µA` / `22,000 µA` and `q_rf = 1,000 nC/pkt` (`>= 2K`) are **provisional** (`ProvisionalExtrapolated`) until dedicated 2K / 8K and high-load (`rho >= 0.5`) discharge logs are collected and validated.
