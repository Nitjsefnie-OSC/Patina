# Drone arm in PA12: notes

- **Level:** Hard
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Load 14.71 N | 1.5 kgf in the request. 1 kgf = 9.80665 N by definition |
| Deflection 2 mm, safety factor, mass, size, wall | The request |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 0.93 g/cm³ | density: EOS PA 2200 data sheet; stiffness and yield: Polymers 16 (2024) 2241 |
| Young's modulus | 1411.1 MPa | density: EOS PA 2200 data sheet; stiffness and yield: Polymers 16 (2024) 2241 |
| Yield strength | 21.4 MPa | density: EOS PA 2200 data sheet; stiffness and yield: Polymers 16 (2024) 2241 |

Copied from `pa12-sls` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

Mass and stiffness pull against each other, so a solid bar won't do. Try a round tube 22 mm across with a 2 mm wall, 150 mm long.

- I = π (22⁴ − 18⁴) / 64 = 6,346 mm⁴
- δ = 14.71 × 150³ / (3 × 1411.1 × 6,346) = 1.85 mm, under 2 mm
- M = 14.71 × 150 = 2,207 N·mm, Z = I / 11 = 577 mm³, σ = 3.8 MPa, safety factor 5.6
- Volume: π (22² − 18²) / 4 × 150 = 18,850 mm³, mass 17.5 g, under 25 g

A tube works, with an 8% margin on deflection. It needs openings at its ends, or the powder inside is trapped. The mounting ends add mass the calculation leaves out.
