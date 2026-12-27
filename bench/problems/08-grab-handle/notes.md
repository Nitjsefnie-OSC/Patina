# Grab handle with two load cases: notes

- **Level:** Hard
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Lean 980.67 N | 100 kg in the request × 9.80665 m/s² (standard gravity, defined by the 3rd CGPM, 1901) |
| Pull 294.2 N | 30 kgf in the request. 1 kgf = 9.80665 N by definition |
| Safety factor, deflection 0.2 mm, mass, size, wall, overhang | The request |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 2.67 g/cm³ | density: EOS AlSi10Mg data sheet; stiffness and yield: Renishaw AlSi10Mg-0403 data sheet |
| Young's modulus | 68 GPa | density: EOS AlSi10Mg data sheet; stiffness and yield: Renishaw AlSi10Mg-0403 data sheet |
| Yield strength | 206 MPa | density: EOS AlSi10Mg data sheet; stiffness and yield: Renishaw AlSi10Mg-0403 data sheet |

Copied from `alsi10mg-lpbf-as-built` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

Treat the grip as a beam 100 mm long, fixed at both ends, 25 mm wide and 12 mm deep, with each load at its middle. Its two mounts are blocks 30 × 40 × 6 mm.

- Lean: M = F L / 8 = 980.67 × 100 / 8 = 12,258 N·mm, Z = 25 × 12² / 6 = 600 mm³, σ = 20.4 MPa, safety factor 206 / 20.4 = 10
- Lean deflection: δ = F L³ / (192 E I), with I = 25 × 12³ / 12 = 3,600 mm⁴, gives 980.67 × 100³ / (192 × 68,000 × 3,600) = 0.021 mm, under 0.2 mm
- Pull: the beam bends the other way, with Z = 12 × 25² / 6 = 1,250 mm³, so σ = 294.2 × 100 / 8 / 1,250 = 2.9 MPa
- Volume: 100 × 25 × 12 + 2 × 30 × 40 × 6 = 44,400 mm³, mass 118.5 g, under 150 g

The handle passes both load cases. A design must pass every load case, so this tests that the agent checks both.
