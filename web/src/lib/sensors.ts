/**
 * Labels, units and meanings of the MetroPT-3 signals, from the dataset's description
 * (Data Description_Metro.pdf, UCI). Keys match the API and docs/architecture/event-contract.md.
 */

export type Measurement = {
  key: string;
  label: string;
  unit: string;
  digits: number;
  description: string;
};

export const PRESSURES: Measurement[] = [
  { key: "tp2_bar", label: "TP2", unit: "bar", digits: 2, description: "Pressure on the compressor" },
  { key: "tp3_bar", label: "TP3", unit: "bar", digits: 2, description: "Pressure at the pneumatic panel" },
  {
    key: "h1_bar",
    label: "H1",
    unit: "bar",
    digits: 2,
    description: "Pressure from the discharge of the cyclonic separator filter",
  },
  {
    key: "dv_pressure_bar",
    label: "DV pressure",
    unit: "bar",
    digits: 2,
    description: "Pressure drop when the towers discharge the air dryers; zero under load",
  },
  {
    key: "reservoirs_bar",
    label: "Reservoirs",
    unit: "bar",
    digits: 2,
    description: "Downstream pressure of the reservoirs; close to TP3",
  },
];

export const MOTOR_CURRENT: Measurement = {
  key: "motor_current_a",
  label: "Motor current",
  unit: "A",
  digits: 2,
  description: "Current of one phase of the three-phase motor",
};

export const OIL_TEMPERATURE: Measurement = {
  key: "oil_temperature_c",
  label: "Oil temperature",
  unit: "°C",
  digits: 1,
  description: "Oil temperature on the compressor",
};

export type DigitalSignal = { key: string; label: string; description: string };

export const SIGNALS: DigitalSignal[] = [
  {
    key: "comp",
    label: "COMP",
    description: "Air intake valve. Active when there is no air intake: compressor off or offloaded.",
  },
  {
    key: "dv_electric",
    label: "DV electric",
    description: "Outlet valve. Active when the compressor runs under load.",
  },
  {
    key: "towers",
    label: "Towers",
    description: "Drying tower in use. Inactive: tower one; active: tower two.",
  },
  {
    key: "mpg",
    label: "MPG",
    description: "Starts the compressor under load when unit pressure falls below 8.2 bar.",
  },
  { key: "lps", label: "LPS", description: "Active when pressure drops below 7 bar." },
  {
    key: "pressure_switch",
    label: "Pressure switch",
    description: "Detects discharge in the air-drying towers.",
  },
  {
    key: "oil_level",
    label: "Oil level",
    // The description says active means low oil, yet it is active in 99.8% of February and
    // March rows (docs/data/exploration-report.md), so the UI does not claim low oil.
    description:
      "Oil level switch. Documented as active when oil is low, but active in almost every reading, so its meaning is unconfirmed.",
  },
  {
    key: "caudal_impulses",
    label: "Caudal impulses",
    description: "Pulses counting the air flowing to the reservoirs.",
  },
];

export const DATASET_CITATION =
  "MetroPT-3 dataset (Davari, Veloso, Ribeiro, Gama), UCI Machine Learning Repository, CC BY 4.0";
export const DATASET_URL = "https://archive.ics.uci.edu/dataset/791/metropt+3+dataset";
