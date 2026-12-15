// "Work it out for me" helpers: turn everyday facts into sizing targets. Client-safe.

/** Data after `years` of growth at `pctPerYear` percent a year, e.g. 300 TB at 30% for 3 years → 659.1 TB. */
export function grownCapacity(today: number, pctPerYear: number, years: number): number {
  if (!(today > 0)) return 0;
  const g = Math.max(0, pctPerYear) / 100;
  const y = Math.max(0, years);
  return today * (1 + g) ** y;
}

/** Rounds a capacity target up to a tidy figure: 3 significant digits, e.g. 659.1 → 660, 1234 → 1240. */
export function tidyUp(v: number): number {
  if (!(v > 0)) return 0;
  const step = 10 ** (Math.floor(Math.log10(v)) - 2);
  return Math.round(Math.ceil(v / step - 1e-9) * step * 1e6) / 1e6;
}

const UNIT_BYTES = { TB: 1e12, PB: 1e15, TiB: 1024 ** 4, PiB: 1024 ** 5 } as const;
export type AmountUnit = keyof typeof UNIT_BYTES;

/** GB/s needed to move `amount` in `hours`, e.g. 200 TB in 8 h → 6.94 GB/s. */
export function rateForWindow(amount: number, unit: AmountUnit, hours: number): number {
  if (!(amount > 0) || !(hours > 0)) return 0;
  return (amount * UNIT_BYTES[unit]) / 1e9 / (hours * 3600);
}

/** Rounds a GB/s target up to one decimal, so the helper never asks for less than needed. */
export function roundRateUp(v: number): number {
  return v > 0 ? Math.ceil(v * 10 - 1e-9) / 10 : 0;
}
