using System.Reflection;
using Patina.Checks.Formulas;
using Patina.Protocol;

namespace Patina.Worker;

/// <summary>
/// Runs a formula from <see cref="StructuralFormulas"/> by name. Only the formulas whose inputs are all numbers are
/// offered, so that an agent can give them as plain values. The answer is an estimate, never a pass.
/// </summary>
internal static class Estimator
{
    private sealed record Known(string Id, MethodInfo Method, Formula Formula, string[] Inputs);

    private static readonly IReadOnlyList<Known> Formulas = [.. Find()];

    private static IEnumerable<Known> Find()
    {
        foreach (var method in typeof(StructuralFormulas).GetMethods(BindingFlags.Public | BindingFlags.Static))
        {
            if (method.ReturnType != typeof(Estimate))
                continue;
            var parameters = method.GetParameters();
            if (parameters.Any(it => it.ParameterType != typeof(double)))
                continue; // LatticeStiffness needs a calibration, which isn't a number.
            var field = typeof(StructuralFormulas).GetField($"{method.Name}Formula", BindingFlags.Public | BindingFlags.Static);
            if (field?.GetValue(null) is not Formula formula)
                continue;
            yield return new Known(method.Name, method, formula, [.. parameters.Select(it => it.Name!)]);
        }
    }

    public static EstimateResult Estimate(EstimateParams parameters)
    {
        if (string.IsNullOrWhiteSpace(parameters.Formula))
            return new EstimateResult { Formulas = [.. Formulas.Select(Info)] };

        var names = string.Join(", ", Formulas.Select(it => it.Id));
        var known = Formulas.FirstOrDefault(it => string.Equals(it.Id, parameters.Formula, StringComparison.OrdinalIgnoreCase))
            ?? throw Invalid($"There is no formula called \"{parameters.Formula}\". Use one of {names}.");
        var takes = $"{known.Id} takes {string.Join(", ", known.Inputs)}.";
        var missing = known.Inputs.Where(name => !parameters.Inputs.ContainsKey(name)).ToList();
        if (missing.Count > 0)
            throw Invalid($"{known.Id} needs {string.Join(", ", missing)}. {takes}");
        var extra = parameters.Inputs.Keys.Where(name => !known.Inputs.Contains(name)).ToList();
        if (extra.Count > 0)
            throw Invalid($"{known.Id} has no input called {string.Join(", ", extra)}. {takes}");

        var estimate = (Estimate)known.Method.Invoke(null, [.. known.Inputs.Select(name => (object)parameters.Inputs[name])])!;
        return new EstimateResult
        {
            Formulas = [],
            Formula = Info(known),
            Value = estimate.Value,
            InconclusiveReason = estimate.InconclusiveReason,
        };
    }

    private static FormulaInfo Info(Known known) => new()
    {
        Id = known.Id,
        Name = known.Formula.Name,
        Expression = known.Formula.Expression,
        Unit = known.Formula.Unit,
        ValidRange = known.Formula.ValidRange,
        Assumptions = known.Formula.Assumptions,
        Source = known.Formula.Source,
        Inputs = known.Inputs,
    };

    private static BuildException Invalid(string message) => new(FailureKind.InvalidParameter, message);
}
