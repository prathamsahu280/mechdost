/**
 * Products for the vehicle the customer named (founder 2026-12-16: "Exide battery for Activa" showed a tractor, a generator and
 * car batteries). When the vehicle type (2W, 3W, 4W) is known from the message or the thread, only products recorded for that
 * type are shown, as cards and to the model alike, so the words and the cards agree. A product with no type recorded is a
 * tractor, generator or commercial battery as often as anything else, so it is not shown beside typed products; when NOTHING in
 * the list has a type there is nothing to filter by and all stay. Nothing matching: no cards, rather than wrong ones.
 * No vehicle known: the list as it is.
 */
export function forVehicleType<T extends { fitsVehicleTypes: readonly string[] }>(
  hits: readonly T[],
  vehicleType: string | null | undefined,
): T[] {
  if (!vehicleType) return [...hits];
  if (hits.every((h) => h.fitsVehicleTypes.length === 0)) return [...hits];
  return hits.filter((h) => h.fitsVehicleTypes.includes(vehicleType));
}
