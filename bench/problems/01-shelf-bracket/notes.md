# Shelf bracket in PLA: notes

- **Level:** Easy
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Load 49.03 N | 5 kg in the request × 9.80665 m/s² (standard gravity, defined by the 3rd CGPM, 1901) |
| Safety factor 2, mass 40 g, size 60 × 30 × 60 mm | The request |
| Minimum wall 1.2 mm, overhang 45° | The user's printer, from the request |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 1.24 g/cm³ | Prusament PLA technical data sheet, version 1.0, 20-09-2018 |
| Young's modulus | 2.2 GPa | Prusament PLA technical data sheet, version 1.0, 20-09-2018 |
| Yield strength | 37.6 MPa | Prusament PLA technical data sheet, version 1.0, 20-09-2018 |

Copied from `pla-fdm` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

Treat the top arm as a cantilever 60 mm long, with the whole load at its tip, which is the worst place. Take a solid rectangular arm 20 mm wide and 8 mm deep, and a back plate the same size.

- Bending moment at the root: M = F L = 49.03 × 60 = 2942 N·mm
- Section modulus: Z = b h² / 6 = 20 × 8² / 6 = 213.3 mm³
- Stress: σ = M / Z = 13.8 MPa, so the safety factor is 37.6 / 13.8 = 2.7, above 2
- Volume: 2 × 60 × 20 × 8 = 19,200 mm³, so the mass is 19.2 cm³ × 1.24 g/cm³ = 23.8 g, under 40 g

A simple L-bracket meets every limit with room to spare. This uses beam theory and ignores the corner, where a fillet will be needed.
