using System.Reflection;
using PicoGK;

namespace Patina.Worker;

public static class Versions
{
    /// <summary>Lists the versions that affect results. Loads PicoGK's native library, so it also proves that works.</summary>
    public static string Describe() =>
        $"patina-worker {Of(typeof(Versions))} " +
        $"(.NET {Environment.Version}, PicoGK {Of(typeof(Library))}, runtime {Library.strVersion()})";

    // Drops the commit hash that follows "+".
    private static string Of(Type type) =>
        type.Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion.Split('+')[0];
}
