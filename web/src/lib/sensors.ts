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
    description: "Downstream pressure of the reservoirs; close to the panel's (TP3)",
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

/** Text for a value. -0.004 bar is a sensor's zero: it should not read "-0.00". */
export function fixed(value: number, digits: number): string {
  return (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits);
}

export type Signal = {
  key: string;
  /** The words for active and inactive. */
  states: [active: string, inactive: string];
  description: string;
};

/** A sensor with the name an outsider understands; `code` is what the dataset calls it. */
export type Sensor = { name: string; code?: string } & (
  | { kind: "value"; measurement: Measurement }
  | { kind: "signal"; signal: Signal }
);

const value = (name: string, measurement: Measurement, code?: string): Sensor => ({
  kind: "value",
  name,
  code,
  measurement,
});

const signal = (
  name: string,
  code: string,
  key: string,
  description: string,
  states: Signal["states"] = ["On", "Off"],
): Sensor => ({ kind: "signal", name, code, signal: { key, states, description } });

const [TP2, TP3, H1, DV_PRESSURE, RESERVOIRS] = PRESSURES;

/** All fifteen sensors, under the part of the machine they are on or tell about. */
export const SENSORS: Record<"motor" | "compressor" | "separator" | "dryer" | "panel" | "tank", Sensor[]> = {
  motor: [value("Current", MOTOR_CURRENT)],
  compressor: [
    value("Oil temperature", OIL_TEMPERATURE),
    value("Air pressure", TP2, "TP2"),
    signal("Pumping air", "DV electric", "dv_electric", "Outlet valve. Active when the compressor runs under load."),
    signal(
      "Air intake",
      "COMP",
      "comp",
      "Air intake valve. Active when there is no air intake: compressor off or offloaded.",
      ["Closed", "Open"],
    ),
    signal("Start under load", "MPG", "mpg", "Starts the compressor under load when unit pressure falls below 8.2 bar."),
    signal(
      "Oil level switch",
      "Oil level",
      "oil_level",
      // The description says active means low oil, yet it is active in 99.8% of February and
      // March rows (docs/data/exploration-report.md), so the UI does not claim low oil.
      "Documented as active when oil is low, but active in almost every reading, so its meaning is unconfirmed.",
    ),
  ],
  separator: [value("Air pressure", H1, "H1")],
  dryer: [
    value("Discharge pressure", DV_PRESSURE, "DV"),
    signal("Tower in use", "Towers", "towers", "Drying tower in use. Inactive: tower one; active: tower two.", [
      "Second",
      "First",
    ]),
    signal("Tower discharge", "Pressure switch", "pressure_switch", "Detects discharge in the air-drying towers."),
  ],
  panel: [value("Air pressure", TP3, "TP3")],
  tank: [
    value("Air pressure", RESERVOIRS, "Reservoirs"),
    signal("Below 7 bar", "LPS", "lps", "Active when pressure drops below 7 bar.", ["Yes", "No"]),
    signal("Air flow pulses", "Caudal impulses", "caudal_impulses", "Pulses counting the air flowing to the reservoirs."),
  ],
};

/**
 * The operator's failure reports, all "Air leak", from the dataset's page (times as given
 * there, shown as UTC). They belong to the dataset's one compressor.
 */
export const REPORTED_LEAKS = {
  machineId: "compressor-001",
  periods: [
    { from: "2020-04-18T00:00:00Z", to: "2020-04-18T23:59:00Z" },
    { from: "2020-05-29T23:30:00Z", to: "2020-05-30T06:00:00Z" },
    { from: "2020-06-05T10:00:00Z", to: "2020-06-07T14:30:00Z" },
    { from: "2020-07-15T14:30:00Z", to: "2020-07-15T19:00:00Z" },
  ],
};

export const DATASET_CITATION =
  "MetroPT-3 dataset (Davari, Veloso, Ribeiro, Gama), UCI Machine Learning Repository, CC BY 4.0";
export const DATASET_URL = "https://archive.ics.uci.edu/dataset/791/metropt+3+dataset";
