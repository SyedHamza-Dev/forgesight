import type { Part } from "./machine-picture";

/** The parts of the picture: their names, what each does, and where it is (in percent of the picture). */
export const PARTS: Record<Part, { name: string; text: string; box: [left: number, top: number, width: number, height: number] }> = {
  motor: { name: "Motor", text: "Motor: turns the compressor.", box: [3, 34, 18, 54] },
  compressor: { name: "Compressor", text: "Compressor: squeezes air from outside. Oil keeps it from overheating.", box: [21, 5, 14.5, 83] },
  separator: { name: "Separator", text: "Separator: spins water and oil out of the air.", box: [38.3, 24, 6, 64] },
  dryer: { name: "Dryer", text: "Dryer: two towers take turns drying the air.", box: [48, 23, 13, 56] },
  panel: { name: "Panel", text: "Panel: measures the pressure on the way to the tank.", box: [63.5, 33, 6, 26] },
  tank: { name: "Air tank", text: "Air tank: stores the compressed air for the train.", box: [70.5, 32, 24.5, 60] },
};
