# Shelf bracket in titanium: notes

- **Level:** Medium
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Load 500 N, mass 120 g, safety factor 2, wall 1.5 mm, overhang 45° | The request, which matches the example in [architecture](../../../docs/architecture.md#projects-on-disk) |
| Size 60 × 40 × 60 mm | The request, which matches the example model in [architecture](../../../docs/architecture.md#a-patina-model) |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 4.41 g/cm³ | EOS Titanium Ti64 400W material data sheet, 07.2022 |
| Young's modulus | 110 GPa | EOS Titanium Ti64 400W material data sheet, 07.2022 |
| Yield strength | 860 MPa (stated minimum) | EOS Titanium Ti64 400W material data sheet, 07.2022 |

Copied from `ti-6al-4v-lpbf-heat-treated` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

An L-bracket with a top arm and back plate, each 60 × 40 × 4 mm, and the load at the arm's tip.

- M = 500 × 60 = 30,000 N·mm, Z = 40 × 4² / 6 = 106.7 mm³, σ = 281 MPa, safety factor 860 / 281 = 3.1
- Volume: 2 × 60 × 40 × 4 = 19,200 mm³, mass 84.7 g, under 120 g

The yield strength is the data sheet's stated minimum, not the typical value, so this is on the safe side.
