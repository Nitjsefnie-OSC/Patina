using System.Numerics;
using PicoGK;
using Xunit;

namespace Patina.Worker.Tests;

public class PicoGKTests
{
    [Fact]
    public void Reports_the_versions_that_affect_results()
    {
        Assert.Contains("PicoGK 2.4.1", Versions.Describe());
    }

    // Exact volume is 4/3 π r³. One percent allows for 0.5 mm voxels on a 10 mm radius.
    [Fact]
    public void Measures_a_sphere_without_opening_a_window()
    {
        using var library = new Library(0.5f);
        var lattice = new Lattice(library);
        lattice.AddSphere(Vector3.Zero, 10f);

        new Voxels(lattice).CalculateProperties(out var volume, out _);

        var exact = 4f / 3f * MathF.PI * 1000f;
        Assert.InRange(volume, exact * 0.99f, exact * 1.01f);
    }
}
