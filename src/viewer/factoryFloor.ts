// The service headers bound the rear aisle. The yellow perimeter surrounds the pump skid.
export function inAisle(x: number, z: number) {
  return Math.abs(x) < 5.95 && z > -3.1 && z < 4.35 && (Math.abs(x) > 1.75 || Math.abs(z) > 0.8);
}
