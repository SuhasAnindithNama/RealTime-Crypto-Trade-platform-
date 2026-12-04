export type AlertDirection = "ABOVE" | "BELOW";

/** An alert fires once the price reaches the target: at/above for ABOVE, at/below for BELOW. */
export function isTriggered(direction: AlertDirection, target: number, price: number): boolean {
  if (!(price > 0)) return false;
  return direction === "ABOVE" ? price >= target : price <= target;
}
