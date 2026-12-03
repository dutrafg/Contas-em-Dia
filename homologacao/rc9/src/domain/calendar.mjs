import { cashDelta } from "./cash.mjs";

/** Distingue dias neutros, com um sentido de caixa ou com ambos os sentidos. */
export function movementKinds(items) {
  let income = false;
  let expense = false;
  for (const item of items) {
    if (cashDelta(item) > 0) income = true;
    else expense = true;
  }
  return { income, expense };
}
