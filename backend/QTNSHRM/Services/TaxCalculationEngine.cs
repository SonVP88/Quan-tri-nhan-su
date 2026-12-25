using System.Text.Json;
using QTNSHRM.Data;

namespace QTNSHRM.Services;

public record TaxBracketItem(decimal MinIncome, decimal? MaxIncome, decimal Rate, decimal QuickSubtract);
public record EmployeeInsuranceRates(decimal Bhxh, decimal Bhyt, decimal Bhtn);
public record EmployerInsuranceRates(decimal Bhxh, decimal Bhyt, decimal Bhtn, decimal UnionFee);

public record TaxPolicySnapshot(
    int PolicyId,
    string VersionName,
    decimal PersonalDeduction,
    decimal DependentDeduction,
    List<TaxBracketItem> TaxBrackets,
    decimal FlatTaxThreshold,
    decimal FlatTaxRate,
    decimal LunchAllowanceTaxFreeCap,
    decimal PhoneAllowanceTaxFreeCap,
    decimal SocialInsuranceCap,
    decimal UnemploymentInsuranceCap,
    EmployeeInsuranceRates EmployeeRates,
    EmployerInsuranceRates EmployerRates,
    bool OvertimeFullyExempt = false
);

public record TaxEngineInput(
    string EmploymentType, // Official | Probation | PartTime | Intern | SplitMonth
    string SalaryType,     // Gross | Net
    decimal BaseSalaryOrTargetNet,
    decimal StandardWorkDays,
    decimal EffectiveWorkedDays,
    decimal OvertimePayTotal,
    decimal OvertimePay100Percent,
    decimal LunchAllowance,
    decimal PhoneAllowance,
    decimal OtherAllowances,
    decimal TaxableAdjustments,
    decimal NonTaxableAdjustments,
    decimal OtherDeductions,
    decimal InsuranceSalaryBase,
    bool IsInsuranceEligible,
    int VerifiedDependentsCount,
    bool HasVerifiedCommitment08,
    decimal ProbationRate = 85m
);

public record TaxEngineResult(
    decimal GrossSalary,
    decimal NetSalary,
    decimal BhxhEmployee,
    decimal BhytEmployee,
    decimal BhtnEmployee,
    decimal EmployerBhxh,
    decimal EmployerBhyt,
    decimal EmployerBhtn,
    decimal EmployerUnionFee,
    decimal TotalEmployerCost,
    decimal OtTaxExemptAmount,
    decimal TaxExemptIncome,
    decimal TaxableIncome,
    decimal PersonalDeduction,
    decimal DependentDeduction,
    decimal TotalDeductionsForTax,
    decimal AssessableIncome,
    decimal PitTax,
    string TaxMethod
);

public static class TaxCalculationEngine
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public static TaxPolicySnapshot ToSnapshot(TaxInsurancePolicy policy)
    {
        var brackets = JsonSerializer.Deserialize<List<TaxBracketItem>>(policy.TaxBracketsJson, JsonOpts);
        if (brackets is null || brackets.Count == 0)
            brackets = DefaultBrackets();
        var empRates = JsonSerializer.Deserialize<EmployeeInsuranceRates>(policy.EmployeeRatesJson, JsonOpts) ?? new(0.08m, 0.015m, 0.01m);
        var erRates = JsonSerializer.Deserialize<EmployerInsuranceRates>(policy.EmployerRatesJson, JsonOpts) ?? new(0.175m, 0.03m, 0.01m, 0.02m);

        return new TaxPolicySnapshot(
            policy.Id,
            policy.VersionName,
            policy.PersonalDeduction,
            policy.DependentDeduction,
            brackets.OrderBy(b => b.MinIncome).ToList(),
            policy.FlatTaxThreshold,
            policy.FlatTaxRate,
            policy.LunchAllowanceTaxFreeCap,
            policy.PhoneAllowanceTaxFreeCap,
            policy.SocialInsuranceCap,
            policy.UnemploymentInsuranceCap,
            empRates,
            erRates,
            policy.OvertimeFullyExempt
        );
    }

    /// <summary>Biểu thuế lũy tiến 5 bậc theo Luật Thuế TNCN 109/2025/QH15, áp dụng từ kỳ tính thuế 2026.</summary>
    public static List<TaxBracketItem> Brackets2026() =>
    [
        new(0m, 10_000_000m, 0.05m, 0m),
        new(10_000_000m, 30_000_000m, 0.10m, 500_000m),
        new(30_000_000m, 60_000_000m, 0.20m, 3_500_000m),
        new(60_000_000m, 100_000_000m, 0.30m, 9_500_000m),
        new(100_000_000m, null, 0.35m, 14_500_000m)
    ];

    public static List<TaxBracketItem> DefaultBrackets() =>
    [
        new(0m, 5_000_000m, 0.05m, 0m),
        new(5_000_000m, 10_000_000m, 0.10m, 250_000m),
        new(10_000_000m, 18_000_000m, 0.15m, 750_000m),
        new(18_000_000m, 32_000_000m, 0.20m, 1_650_000m),
        new(32_000_000m, 52_000_000m, 0.25m, 3_250_000m),
        new(52_000_000m, 80_000_000m, 0.30m, 5_850_000m),
        new(80_000_000m, null, 0.35m, 9_850_000m)
    ];

    public static TaxEngineResult Calculate(TaxEngineInput input, TaxPolicySnapshot policy)
    {
        if (string.Equals(input.SalaryType, "Net", StringComparison.OrdinalIgnoreCase))
        {
            return SolveNetToGross(input, policy);
        }

        return CalculateForward(input, input.BaseSalaryOrTargetNet, policy);
    }

    private static TaxEngineResult CalculateForward(TaxEngineInput input, decimal grossProratedBase, TaxPolicySnapshot policy)
    {
        decimal otExempt = policy.OvertimeFullyExempt
            ? Math.Max(0m, input.OvertimePayTotal)
            : Math.Max(0m, Math.Round(input.OvertimePayTotal - input.OvertimePay100Percent, 0));
        decimal lunchExempt = Math.Min(Math.Max(0m, input.LunchAllowance), policy.LunchAllowanceTaxFreeCap);
        decimal phoneExempt = Math.Min(Math.Max(0m, input.PhoneAllowance), policy.PhoneAllowanceTaxFreeCap);
        decimal totalTaxExempt = Math.Round(otExempt + lunchExempt + phoneExempt + Math.Max(0m, input.NonTaxableAdjustments), 0);

        decimal grossSalary = Math.Round(
            grossProratedBase +
            input.OvertimePayTotal +
            input.LunchAllowance +
            input.PhoneAllowance +
            input.OtherAllowances +
            input.TaxableAdjustments +
            input.NonTaxableAdjustments, 0);

        decimal bhxhEmp = 0m, bhytEmp = 0m, bhtnEmp = 0m;
        decimal bhxhEr = 0m, bhytEr = 0m, bhtnEr = 0m, unionEr = 0m;

        if (input.IsInsuranceEligible && input.InsuranceSalaryBase > 0)
        {
            decimal siBase = Math.Min(input.InsuranceSalaryBase, policy.SocialInsuranceCap);
            decimal uiBase = Math.Min(input.InsuranceSalaryBase, policy.UnemploymentInsuranceCap);

            bhxhEmp = Math.Round(siBase * policy.EmployeeRates.Bhxh, 0);
            bhytEmp = Math.Round(siBase * policy.EmployeeRates.Bhyt, 0);
            bhtnEmp = Math.Round(uiBase * policy.EmployeeRates.Bhtn, 0);

            bhxhEr = Math.Round(siBase * policy.EmployerRates.Bhxh, 0);
            bhytEr = Math.Round(siBase * policy.EmployerRates.Bhyt, 0);
            bhtnEr = Math.Round(uiBase * policy.EmployerRates.Bhtn, 0);
            unionEr = Math.Round(siBase * policy.EmployerRates.UnionFee, 0);
        }

        decimal totalEmpIns = bhxhEmp + bhytEmp + bhtnEmp;
        decimal taxableIncome = Math.Max(0m, grossSalary - totalTaxExempt);

        decimal personalDed = 0m;
        decimal dependentDed = 0m;
        decimal totalDeductionsForTax = totalEmpIns;
        decimal assessableIncome = 0m;
        decimal pitTax = 0m;
        string taxMethod;

        bool isOfficialOrSplit = input.EmploymentType.Equals("Official", StringComparison.OrdinalIgnoreCase)
            || input.EmploymentType.Equals("SplitMonth", StringComparison.OrdinalIgnoreCase);

        if (isOfficialOrSplit)
        {
            taxMethod = "Progressive";
            personalDed = policy.PersonalDeduction;
            dependentDed = input.VerifiedDependentsCount * policy.DependentDeduction;
            totalDeductionsForTax = totalEmpIns + personalDed + dependentDed;
            assessableIncome = Math.Max(0m, taxableIncome - totalDeductionsForTax);
            pitTax = ComputeProgressiveTax(assessableIncome, policy.TaxBrackets);
        }
        else
        {
            assessableIncome = taxableIncome;
            if (taxableIncome < policy.FlatTaxThreshold)
            {
                taxMethod = "Exempt";
                pitTax = 0m;
            }
            else if (input.HasVerifiedCommitment08)
            {
                taxMethod = "Commitment08Exempt";
                pitTax = 0m;
            }
            else
            {
                taxMethod = "Flat10Percent";
                pitTax = Math.Round(taxableIncome * (policy.FlatTaxRate / 100m), 0);
            }
        }

        decimal netSalary = Math.Round(grossSalary - totalEmpIns - pitTax - input.OtherDeductions, 0);
        decimal totalEmployerCost = Math.Round(grossSalary + bhxhEr + bhytEr + bhtnEr + unionEr, 0);

        return new TaxEngineResult(
            grossSalary, netSalary,
            bhxhEmp, bhytEmp, bhtnEmp,
            bhxhEr, bhytEr, bhtnEr, unionEr, totalEmployerCost,
            otExempt, totalTaxExempt, taxableIncome,
            personalDed, dependentDed, totalDeductionsForTax,
            assessableIncome, pitTax, taxMethod
        );
    }

    private static TaxEngineResult SolveNetToGross(TaxEngineInput input, TaxPolicySnapshot policy)
    {
        decimal targetNet = input.BaseSalaryOrTargetNet;
        if (targetNet <= 0)
            return CalculateForward(input, 0m, policy);

        decimal low = targetNet;
        decimal high = targetNet * 2.0m + 20_000_000m;
        TaxEngineResult best = CalculateForward(input, targetNet, policy);

        for (int i = 0; i < 60; i++)
        {
            decimal mid = Math.Round((low + high) / 2m, 0);
            var candidate = CalculateForward(input, mid, policy);
            best = candidate;
            decimal diff = candidate.NetSalary - targetNet;
            if (diff == 0m) break;
            if (diff < 0m) low = mid + 1m;
            else high = mid - 1m;
        }

        // Exact 1-VND fine search around converged point to guarantee 0 VND error
        decimal center = best.GrossSalary - (input.OvertimePayTotal + input.LunchAllowance + input.PhoneAllowance + input.OtherAllowances + input.TaxableAdjustments + input.NonTaxableAdjustments);
        for (decimal delta = -10m; delta <= 10m; delta += 1m)
        {
            var probe = CalculateForward(input, Math.Max(0m, center + delta), policy);
            if (probe.NetSalary == targetNet)
            {
                return probe;
            }
            if (Math.Abs(probe.NetSalary - targetNet) < Math.Abs(best.NetSalary - targetNet))
            {
                best = probe;
            }
        }

        return best;
    }

    public static decimal ComputeProgressiveTax(decimal assessableIncome, IReadOnlyList<TaxBracketItem> brackets)
    {
        if (assessableIncome <= 0) return 0m;
        var matched = brackets
            .OrderBy(b => b.MinIncome)
            .FirstOrDefault(b => assessableIncome > b.MinIncome && (!b.MaxIncome.HasValue || assessableIncome <= b.MaxIncome.Value))
            ?? brackets.OrderByDescending(b => b.MinIncome).First();

        return Math.Max(0m, Math.Round(assessableIncome * matched.Rate - matched.QuickSubtract, 0));
    }
}
