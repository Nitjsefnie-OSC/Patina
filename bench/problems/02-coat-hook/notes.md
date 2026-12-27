# Coat hook in PETG: notes

- **Level:** Easy
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Load 78.45 N | 8 kg in the request × 9.80665 m/s² (standard gravity, defined by the 3rd CGPM, 1901) |
| Safety factor, mass, size, wall, overhang | The request |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 1.27 g/cm³ | Prusament PETG technical data sheet, page 2 |
| Young's modulus | 1.4 GPa | Prusament PETG technical data sheet, page 2 |
| Yield strength | 30 MPa | Prusament PETG technical data sheet, page 2 |

Copied from `petg-fdm` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

A cantilever arm 40 mm long, 15 mm wide and 12 mm deep, on a back plate 50 × 20 × 5 mm.

- M = 78.45 × 40 = 3138 N·mm, Z = 15 × 12² / 6 = 360 mm³, σ = 8.7 MPa, safety factor 30 / 8.7 = 3.4
- Volume: 50 × 20 × 5 + 40 × 15 × 12 = 12,200 mm³, mass 15.5 g, under 35 g

A plain hook passes easily. The tip needs a lip so the bag doesn't slide off, which doesn't change the result.
