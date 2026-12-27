# Pipe hanger in 316L: notes

- **Level:** Medium
- **Expected:** Solvable

## Where the numbers come from

| Value | Where it comes from |
| --- | --- |
| Load 245.17 N | 25 kg in the request × 9.80665 m/s² (standard gravity, defined by the 3rd CGPM, 1901) |
| Safety factor 3, mass, size, wall, overhang | The request |

### Material

| Property | Value | Source |
| --- | --- | --- |
| Density | 7.97 g/cm³ | EOS StainlessSteel 316L data sheets |
| Young's modulus | 180 GPa | EOS StainlessSteel 316L data sheets |
| Yield strength | 480 MPa | EOS StainlessSteel 316L data sheets |

Copied from `316l-lpbf-as-built` in the [material list](../../../worker/src/Patina.Checks/Materials/materials.yaml), which gives each value's condition and full reference. Printed parts vary; the list uses the weakest published direction.

## Hand check

The load hangs straight down, so the hanger is mostly in tension.

- Area needed: A = F × safety factor / yield = 245.17 × 3 / 480 = 1.53 mm²
- A solid rod 8 mm across has 50.3 mm², a stress of 4.9 MPa and a safety factor of 98
- Volume: the rod, 50.3 × 120 = 6,032 mm³, plus two rings 20 mm across, 8 mm bore and 6 mm thick, 2 × 1,583 mm³, gives 9,199 mm³ and a mass of 73.3 g, under 150 g

Strength is easy. The hard parts are printing the saddle without supports and keeping the mass down in a dense metal.
