# Motor mount in AlSi10Mg: notes

- **Level:** Medium
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Load 58.84 N | 1.2 kg × 5 in the request × 9.80665 m/s² (standard gravity, defined by the 3rd CGPM, 1901) |
| Deflection 0.2 mm, safety factor 3, mass, size, wall, overhang | The request |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 2.67 g/cm³ | density: EOS AlSi10Mg data sheet; stiffness and yield: Renishaw AlSi10Mg-0403 data sheet |
| Young's modulus | 66 GPa | density: EOS AlSi10Mg data sheet; stiffness and yield: Renishaw AlSi10Mg-0403 data sheet |
| Yield strength | 174 MPa | density: EOS AlSi10Mg data sheet; stiffness and yield: Renishaw AlSi10Mg-0403 data sheet |

Copied from `alsi10mg-lpbf-stress-relieved` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

A cantilever 80 mm long, 20 mm wide and 10 mm deep, on a 50 × 30 × 4 mm plate.

- M = 58.84 × 80 = 4707 N·mm, Z = 333.3 mm³, σ = 14.1 MPa, safety factor 174 / 14.1 = 12
- δ = 58.84 × 80³ / (3 × 66,000 × 1667) = 0.091 mm, under 0.2 mm
- Volume: 50 × 30 × 4 + 80 × 20 × 10 = 22,000 mm³, mass 58.7 g, under 80 g

A solid bar works but is heavy. A ribbed or lattice-filled arm should reach the same stiffness with less mass, which is what the benchmark is for.
