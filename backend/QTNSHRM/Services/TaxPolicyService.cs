using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record CreateTaxPolicyRequest(
    string VersionName,
    DateOnly EffectiveFrom,
    decimal PersonalDeduction,
    decimal DependentDeduction,
    string TaxBracketsJson,
    decimal FlatTaxThreshold,
    decimal FlatTaxRate,
    decimal LunchAllowanceTaxFreeCap,
    decimal PhoneAllowanceTaxFreeCap,
    decimal SocialInsuranceCap,
    decimal UnemploymentInsuranceCap,
    string EmployeeRatesJson,
    string EmployerRatesJson,
    bool OvertimeFullyExempt = false
);

public record UpsertTaxProfileRequest(string? TaxCode, bool HasCommitment08, int? Commitment08Year, string? Commitment08DocUrl);
public record UpsertDependentRequest(string FullName, string Relationship, string? IdentityNumber, string? TaxCode, DateOnly EffectiveFrom, DateOnly? EffectiveTo, string? ProofDocUrl);
public record VerifyTaxRecordRequest(string Status); // Verified | Rejected
public record CreatePayrollAdjustmentRequest(int EmployeeId, string AdjustmentType, string Title, decimal Amount, bool IsTaxable, string Reason);
public record EmergencyUnlockRequest(string Reason);
public record MarkTaxFiledRequest(string? PaymentReference);

public record PreFlightCheckResult(List<string> BlockingErrors, List<string> Warnings, bool CanSubmit);

public interface ITaxPolicyService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<List<TaxInsurancePolicy>> GetPoliciesAsync(CancellationToken ct = default);
    Task<TaxInsurancePolicy> CreatePolicyAsync(CreateTaxPolicyRequest req, CancellationToken ct = default);
    Task<TaxInsurancePolicy> UpdatePolicyAsync(int id, CreateTaxPolicyRequest req, CancellationToken ct = default);
    Task DeletePolicyAsync(int id, CancellationToken ct = default);

    Task<EmployeeTaxProfile> GetTaxProfileAsync(int employeeId, CancellationToken ct = default);
    Task<EmployeeTaxProfile> UpsertTaxProfileAsync(int employeeId, UpsertTaxProfileRequest req, CancellationToken ct = default);
    Task<EmployeeTaxProfile> VerifyTaxProfileAsync(int employeeId, string status, CancellationToken ct = default);

    Task<List<EmployeeDependent>> GetDependentsAsync(int employeeId, CancellationToken ct = default);
    Task<EmployeeDependent> CreateDependentAsync(int employeeId, UpsertDependentRequest req, CancellationToken ct = default);
    Task<EmployeeDependent> UpdateDependentAsync(int id, UpsertDependentRequest req, CancellationToken ct = default);
    Task<EmployeeDependent> VerifyDependentAsync(int id, string status, CancellationToken ct = default);

    Task<List<PayrollAdjustment>> GetAdjustmentsAsync(int periodId, CancellationToken ct = default);
    Task<PayrollAdjustment> AddAdjustmentAsync(int periodId, CreatePayrollAdjustmentRequest req, CancellationToken ct = default);
    Task DeleteAdjustmentAsync(int id, CancellationToken ct = default);

    Task<PreFlightCheckResult> PreFlightCheckAsync(int periodId, CancellationToken ct = default);
    Task<PayrollPeriod> EmergencyUnlockAsync(int periodId, string reason, CancellationToken ct = default);
    Task<PayrollPeriod> MarkTaxFiledAsync(int periodId, string? paymentReference, CancellationToken ct = default);

    Task<byte[]> ExportTaxDeclarationExcelAsync(int periodId, CancellationToken ct = default);
    Task<byte[]> ExportInsuranceSummaryExcelAsync(int periodId, CancellationToken ct = default);
    Task<byte[]> ExportBankTransferExcelAsync(int periodId, CancellationToken ct = default);
}

public class TaxPolicyService : ITaxPolicyService
{
    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IMessageLocalizer? _localizer;
    private readonly ISystemSettingService? _settingService;

    public TaxPolicyService(QTNSHRMDbContext db, ICurrentUserProvider currentUser, IMessageLocalizer? localizer = null, ISystemSettingService? settingService = null)
    {
        _db = db;
        _currentUser = currentUser;
        _localizer = localizer;
        _settingService = settingService;
    }

    private bool IsAccountingTeam => _currentUser.Has(Permissions.PayrollManage) || _currentUser.Has(Permissions.PayrollPay);
    private bool IsHr => _currentUser.IsHr();

    private void RequireAccounting()
    {
        if (!IsAccountingTeam)
            throw new ForbiddenException(_localizer?.Get("Auth.Forbidden") ?? "Bạn không có quyền truy cập nghiệp vụ bảng lương/thuế.");
    }

    private void RequirePayrollManager()
    {
        if (!_currentUser.Has(Permissions.PayrollManage))
            throw new ForbiddenException(_localizer?.Get("Auth.Forbidden") ?? "Chỉ người phụ trách tính lương mới có quyền thực hiện thao tác này.");
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        await _db.Database.ExecuteSqlRawAsync(@"
IF COL_LENGTH('dbo.AuditLogs', 'IsAdminOverride') IS NULL
    ALTER TABLE dbo.AuditLogs ADD IsAdminOverride BIT NOT NULL DEFAULT 0;

IF COL_LENGTH('dbo.PayrollPeriods', 'PolicyId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD PolicyId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'PolicySnapshotJson') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD PolicySnapshotJson NVARCHAR(MAX) NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'CalculatedByUserId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD CalculatedByUserId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'CalculatedAt') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD CalculatedAt DATETIME2 NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'ApprovedByUserId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD ApprovedByUserId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'IsTaxFiled') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD IsTaxFiled BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.PayrollPeriods', 'TaxFiledAt') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD TaxFiledAt DATETIME2 NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'TaxFiledByUserId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD TaxFiledByUserId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'PaymentReference') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD PaymentReference NVARCHAR(200) NULL;

IF COL_LENGTH('dbo.Payslips', 'TaxMethod') IS NULL
    ALTER TABLE dbo.Payslips ADD TaxMethod NVARCHAR(30) NULL;
IF COL_LENGTH('dbo.Payslips', 'NetSalaryOverride') IS NULL
    ALTER TABLE dbo.Payslips ADD NetSalaryOverride DECIMAL(18,2) NULL;
IF COL_LENGTH('dbo.Payslips', 'NetSalaryOverrideReason') IS NULL
    ALTER TABLE dbo.Payslips ADD NetSalaryOverrideReason NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.Payslips', 'NetSalaryOverrideByUserId') IS NULL
    ALTER TABLE dbo.Payslips ADD NetSalaryOverrideByUserId INT NULL;
IF COL_LENGTH('dbo.Payslips', 'NetSalaryOverrideAt') IS NULL
    ALTER TABLE dbo.Payslips ADD NetSalaryOverrideAt DATETIME2 NULL;
IF COL_LENGTH('dbo.Payslips', 'TaxExemptIncome') IS NULL
    ALTER TABLE dbo.Payslips ADD TaxExemptIncome DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'OtTaxExemptAmount') IS NULL
    ALTER TABLE dbo.Payslips ADD OtTaxExemptAmount DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'DependentsAppliedCount') IS NULL
    ALTER TABLE dbo.Payslips ADD DependentsAppliedCount INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'TotalDeductionsForTax') IS NULL
    ALTER TABLE dbo.Payslips ADD TotalDeductionsForTax DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'AssessableIncome') IS NULL
    ALTER TABLE dbo.Payslips ADD AssessableIncome DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerBhxh') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerBhxh DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerBhyt') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerBhyt DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerBhtn') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerBhtn DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerUnionFee') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerUnionFee DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'TotalEmployerCost') IS NULL
    ALTER TABLE dbo.Payslips ADD TotalEmployerCost DECIMAL(18,2) NOT NULL DEFAULT 0;

IF OBJECT_ID('dbo.TaxInsurancePolicies', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaxInsurancePolicies (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        VersionName NVARCHAR(100) NOT NULL,
        EffectiveFrom DATE NOT NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        PersonalDeduction DECIMAL(18,2) NOT NULL,
        DependentDeduction DECIMAL(18,2) NOT NULL,
        TaxBracketsJson NVARCHAR(MAX) NOT NULL,
        FlatTaxThreshold DECIMAL(18,2) NOT NULL DEFAULT 2000000,
        FlatTaxRate DECIMAL(5,2) NOT NULL DEFAULT 10.00,
        LunchAllowanceTaxFreeCap DECIMAL(18,2) NOT NULL DEFAULT 730000,
        PhoneAllowanceTaxFreeCap DECIMAL(18,2) NOT NULL DEFAULT 500000,
        SocialInsuranceCap DECIMAL(18,2) NOT NULL DEFAULT 46800000,
        UnemploymentInsuranceCap DECIMAL(18,2) NOT NULL DEFAULT 99200000,
        EmployeeRatesJson NVARCHAR(MAX) NOT NULL,
        EmployerRatesJson NVARCHAR(MAX) NOT NULL,
        CreatedByUserId INT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END

IF COL_LENGTH('dbo.TaxInsurancePolicies', 'OvertimeFullyExempt') IS NULL
    ALTER TABLE dbo.TaxInsurancePolicies ADD OvertimeFullyExempt BIT NOT NULL DEFAULT 0;

IF OBJECT_ID('dbo.EmployeeTaxProfiles', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeTaxProfiles (
        EmployeeId INT PRIMARY KEY,
        TaxCode NVARCHAR(30) NULL,
        HasCommitment08 BIT NOT NULL DEFAULT 0,
        Commitment08Year INT NULL,
        Commitment08DocUrl NVARCHAR(500) NULL,
        VerificationStatus NVARCHAR(20) NOT NULL DEFAULT 'Pending',
        VerifiedByUserId INT NULL,
        VerifiedAt DATETIME2 NULL
    );
END

IF OBJECT_ID('dbo.EmployeeDependents', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeDependents (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        EmployeeId INT NOT NULL,
        FullName NVARCHAR(150) NOT NULL,
        Relationship NVARCHAR(50) NOT NULL,
        IdentityNumber NVARCHAR(30) NULL,
        TaxCode NVARCHAR(30) NULL,
        EffectiveFrom DATE NOT NULL,
        EffectiveTo DATE NULL,
        ProofDocUrl NVARCHAR(500) NULL,
        VerificationStatus NVARCHAR(20) NOT NULL DEFAULT 'Pending',
        VerifiedByUserId INT NULL,
        VerifiedAt DATETIME2 NULL
    );
END

IF OBJECT_ID('dbo.PayrollAdjustments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PayrollAdjustments (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        PayrollPeriodId INT NOT NULL,
        EmployeeId INT NOT NULL,
        AdjustmentType NVARCHAR(20) NOT NULL,
        Title NVARCHAR(200) NOT NULL,
        Amount DECIMAL(18,2) NOT NULL,
        IsTaxable BIT NOT NULL DEFAULT 1,
        Reason NVARCHAR(500) NOT NULL,
        CreatedByUserId INT NOT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END

IF COL_LENGTH('dbo.PayrollAdjustments', 'SourcePayslipId') IS NULL
    ALTER TABLE dbo.PayrollAdjustments ADD SourcePayslipId INT NULL;
IF COL_LENGTH('dbo.PayrollAdjustments', 'AppliedPeriodId') IS NULL
    ALTER TABLE dbo.PayrollAdjustments ADD AppliedPeriodId INT NULL;
", ct);

        await SeedHistory.RunOnceAsync(_db, "TaxPolicies", () => SeedDefaultPoliciesAsync(ct), ct);
    }

    private async Task SeedDefaultPoliciesAsync(CancellationToken ct)
    {
        if (!await _db.TaxInsurancePolicies.AnyAsync(ct))
        {
            _db.TaxInsurancePolicies.Add(new TaxInsurancePolicy
            {
                VersionName = "TT111-2026-Standard",
                EffectiveFrom = new DateOnly(2025, 1, 1),
                IsActive = true,
                PersonalDeduction = 11_000_000m,
                DependentDeduction = 4_400_000m,
                TaxBracketsJson = JsonSerializer.Serialize(TaxCalculationEngine.DefaultBrackets()),
                FlatTaxThreshold = 2_000_000m,
                FlatTaxRate = 10.00m,
                LunchAllowanceTaxFreeCap = 730_000m,
                PhoneAllowanceTaxFreeCap = 500_000m,
                SocialInsuranceCap = 46_800_000m,
                UnemploymentInsuranceCap = 99_200_000m,
                EmployeeRatesJson = JsonSerializer.Serialize(new EmployeeInsuranceRates(0.08m, 0.015m, 0.01m)),
                EmployerRatesJson = JsonSerializer.Serialize(new EmployerInsuranceRates(0.175m, 0.03m, 0.01m, 0.02m)),
                CreatedAt = DateTime.UtcNow
            });
            await _db.SaveChangesAsync(ct);
        }

        await EnsurePolicies2026Async(ct);
    }

    /// <summary>
    /// Bổ sung chính sách năm 2026 khi hệ thống chưa có phiên bản nào hiệu lực từ 01/01/2026.
    /// Không sửa các phiên bản đã có hoặc do quản trị viên tự tạo.
    /// </summary>
    public async Task EnsurePolicies2026Async(CancellationToken ct = default)
    {
        var taxYearStart = new DateOnly(2026, 1, 1);
        if (await _db.TaxInsurancePolicies.AnyAsync(p => p.EffectiveFrom >= taxYearStart, ct)) return;

        TaxInsurancePolicy Create(string name, DateOnly from, decimal flatThreshold, decimal lunchCap, decimal socialCap) => new()
        {
            VersionName = name,
            EffectiveFrom = from,
            IsActive = true,
            PersonalDeduction = 15_500_000m,
            DependentDeduction = 6_200_000m,
            TaxBracketsJson = JsonSerializer.Serialize(TaxCalculationEngine.Brackets2026()),
            FlatTaxThreshold = flatThreshold,
            FlatTaxRate = 10.00m,
            LunchAllowanceTaxFreeCap = lunchCap,
            PhoneAllowanceTaxFreeCap = 500_000m,
            OvertimeFullyExempt = true,
            SocialInsuranceCap = socialCap,
            UnemploymentInsuranceCap = 106_200_000m, // 20 x lương tối thiểu vùng I (5.310.000)
            EmployeeRatesJson = JsonSerializer.Serialize(new EmployeeInsuranceRates(0.08m, 0.015m, 0.01m)),
            EmployerRatesJson = JsonSerializer.Serialize(new EmployerInsuranceRates(0.175m, 0.03m, 0.01m, 0.02m)),
            CreatedAt = DateTime.UtcNow
        };

        _db.TaxInsurancePolicies.AddRange(
            Create("Luat109-2026-H1", taxYearStart, 2_000_000m, 730_000m, 46_800_000m),
            // Từ 01/07/2026: ngưỡng khấu trừ 10% là 5 triệu, tiền ăn 1,2 triệu, trần BHXH 20 x 2.530.000
            Create("Luat109-2026-H2", new DateOnly(2026, 7, 1), 5_000_000m, 1_200_000m, 50_600_000m));
        await _db.SaveChangesAsync(ct);
    }

    public async Task<List<TaxInsurancePolicy>> GetPoliciesAsync(CancellationToken ct = default)
    {
        RequireAccounting();
        return await _db.TaxInsurancePolicies.AsNoTracking()
            .OrderByDescending(p => p.EffectiveFrom).ThenByDescending(p => p.Id)
            .ToListAsync(ct);
    }

    public async Task<TaxInsurancePolicy> CreatePolicyAsync(CreateTaxPolicyRequest req, CancellationToken ct = default)
    {
        RequirePayrollManager();
        if (string.IsNullOrWhiteSpace(req.VersionName))
            throw new BusinessValidationException("versionName", "Tên phiên bản chính sách không được để trống.");

        var policy = new TaxInsurancePolicy
        {
            VersionName = req.VersionName.Trim(),
            EffectiveFrom = req.EffectiveFrom,
            IsActive = true,
            PersonalDeduction = req.PersonalDeduction,
            DependentDeduction = req.DependentDeduction,
            TaxBracketsJson = req.TaxBracketsJson,
            FlatTaxThreshold = req.FlatTaxThreshold,
            FlatTaxRate = req.FlatTaxRate,
            LunchAllowanceTaxFreeCap = req.LunchAllowanceTaxFreeCap,
            PhoneAllowanceTaxFreeCap = req.PhoneAllowanceTaxFreeCap,
            OvertimeFullyExempt = req.OvertimeFullyExempt,
            SocialInsuranceCap = req.SocialInsuranceCap,
            UnemploymentInsuranceCap = req.UnemploymentInsuranceCap,
            EmployeeRatesJson = req.EmployeeRatesJson,
            EmployerRatesJson = req.EmployerRatesJson,
            CreatedByUserId = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        };
        _db.TaxInsurancePolicies.Add(policy);
        await _db.SaveChangesAsync(ct);
        return policy;
    }

    public async Task<TaxInsurancePolicy> UpdatePolicyAsync(int id, CreateTaxPolicyRequest req, CancellationToken ct = default)
    {
        RequirePayrollManager();
        var policy = await _db.TaxInsurancePolicies.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy chính sách thuế/BHXH.");

        if (await _db.PayrollPeriods.AnyAsync(pp => pp.PolicyId == id, ct))
            throw new BusinessValidationException("policyId", "Không thể sửa đè chính sách đã được sử dụng cho kỳ lương.");

        policy.VersionName = req.VersionName.Trim();
        policy.EffectiveFrom = req.EffectiveFrom;
        policy.PersonalDeduction = req.PersonalDeduction;
        policy.DependentDeduction = req.DependentDeduction;
        policy.TaxBracketsJson = req.TaxBracketsJson;
        policy.FlatTaxThreshold = req.FlatTaxThreshold;
        policy.FlatTaxRate = req.FlatTaxRate;
        policy.LunchAllowanceTaxFreeCap = req.LunchAllowanceTaxFreeCap;
        policy.PhoneAllowanceTaxFreeCap = req.PhoneAllowanceTaxFreeCap;
        policy.OvertimeFullyExempt = req.OvertimeFullyExempt;
        policy.SocialInsuranceCap = req.SocialInsuranceCap;
        policy.UnemploymentInsuranceCap = req.UnemploymentInsuranceCap;
        policy.EmployeeRatesJson = req.EmployeeRatesJson;
        policy.EmployerRatesJson = req.EmployerRatesJson;
        await _db.SaveChangesAsync(ct);
        return policy;
    }

    public async Task DeletePolicyAsync(int id, CancellationToken ct = default)
    {
        RequirePayrollManager();
        var policy = await _db.TaxInsurancePolicies.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy chính sách thuế/BHXH.");

        if (await _db.PayrollPeriods.AnyAsync(pp => pp.PolicyId == id, ct))
            throw new BusinessValidationException("policyId", "Không thể xóa chính sách đã được sử dụng cho kỳ lương.");

        _db.TaxInsurancePolicies.Remove(policy);
        await _db.SaveChangesAsync(ct);
    }

    private void EnsureCanAccessEmployeeTax(int employeeId)
    {
        if (IsAccountingTeam || IsHr) return;
        if (_currentUser.EmployeeId != employeeId)
            throw new ForbiddenException("Bạn chỉ được phép xem/cập nhật hồ sơ thuế của chính mình.");
    }

    public async Task<EmployeeTaxProfile> GetTaxProfileAsync(int employeeId, CancellationToken ct = default)
    {
        EnsureCanAccessEmployeeTax(employeeId);
        var profile = await _db.EmployeeTaxProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.EmployeeId == employeeId, ct);
        return profile ?? new EmployeeTaxProfile { EmployeeId = employeeId, VerificationStatus = "Pending" };
    }

    public async Task<EmployeeTaxProfile> UpsertTaxProfileAsync(int employeeId, UpsertTaxProfileRequest req, CancellationToken ct = default)
    {
        EnsureCanAccessEmployeeTax(employeeId);
        var empExists = await _db.Employees.AnyAsync(e => e.Id == employeeId, ct);
        if (!empExists) throw new NotFoundException("Không tìm thấy nhân viên.");

        var profile = await _db.EmployeeTaxProfiles.FirstOrDefaultAsync(p => p.EmployeeId == employeeId, ct);
        if (profile is null)
        {
            profile = new EmployeeTaxProfile { EmployeeId = employeeId };
            _db.EmployeeTaxProfiles.Add(profile);
        }

        profile.TaxCode = req.TaxCode?.Trim();
        profile.HasCommitment08 = req.HasCommitment08;
        profile.Commitment08Year = req.Commitment08Year;
        profile.Commitment08DocUrl = req.Commitment08DocUrl?.Trim();
        // Reset verification whenever updated by employee/HR
        profile.VerificationStatus = "Pending";
        profile.VerifiedByUserId = null;
        profile.VerifiedAt = null;

        await _db.SaveChangesAsync(ct);
        return profile;
    }

    public async Task<EmployeeTaxProfile> VerifyTaxProfileAsync(int employeeId, string status, CancellationToken ct = default)
    {
        RequireAccounting();
        if (status is not ("Verified" or "Rejected"))
            throw new BusinessValidationException("status", "Trạng thái xác minh phải là Đã xác minh hoặc Từ chối.");

        var profile = await _db.EmployeeTaxProfiles.FirstOrDefaultAsync(p => p.EmployeeId == employeeId, ct)
            ?? throw new NotFoundException("Nhân viên chưa có hồ sơ thuế.");

        profile.VerificationStatus = status;
        profile.VerifiedByUserId = _currentUser.UserId;
        profile.VerifiedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return profile;
    }

    public async Task<List<EmployeeDependent>> GetDependentsAsync(int employeeId, CancellationToken ct = default)
    {
        EnsureCanAccessEmployeeTax(employeeId);
        return await _db.EmployeeDependents.AsNoTracking()
            .Where(d => d.EmployeeId == employeeId)
            .OrderByDescending(d => d.Id)
            .ToListAsync(ct);
    }

    public async Task<EmployeeDependent> CreateDependentAsync(int employeeId, UpsertDependentRequest req, CancellationToken ct = default)
    {
        EnsureCanAccessEmployeeTax(employeeId);
        if (string.IsNullOrWhiteSpace(req.FullName))
            throw new BusinessValidationException("fullName", "Họ tên người phụ thuộc không được để trống.");

        var dep = new EmployeeDependent
        {
            EmployeeId = employeeId,
            FullName = req.FullName.Trim(),
            Relationship = req.Relationship.Trim(),
            IdentityNumber = req.IdentityNumber?.Trim(),
            TaxCode = req.TaxCode?.Trim(),
            EffectiveFrom = req.EffectiveFrom,
            EffectiveTo = req.EffectiveTo,
            ProofDocUrl = req.ProofDocUrl?.Trim(),
            VerificationStatus = "Pending"
        };
        _db.EmployeeDependents.Add(dep);
        await _db.SaveChangesAsync(ct);
        return dep;
    }

    public async Task<EmployeeDependent> UpdateDependentAsync(int id, UpsertDependentRequest req, CancellationToken ct = default)
    {
        var dep = await _db.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy người phụ thuộc.");
        EnsureCanAccessEmployeeTax(dep.EmployeeId);

        dep.FullName = req.FullName.Trim();
        dep.Relationship = req.Relationship.Trim();
        dep.IdentityNumber = req.IdentityNumber?.Trim();
        dep.TaxCode = req.TaxCode?.Trim();
        dep.EffectiveFrom = req.EffectiveFrom;
        dep.EffectiveTo = req.EffectiveTo;
        dep.ProofDocUrl = req.ProofDocUrl?.Trim();
        dep.VerificationStatus = "Pending";
        dep.VerifiedByUserId = null;
        dep.VerifiedAt = null;
        await _db.SaveChangesAsync(ct);
        return dep;
    }

    public async Task<EmployeeDependent> VerifyDependentAsync(int id, string status, CancellationToken ct = default)
    {
        RequireAccounting();
        if (status is not ("Verified" or "Rejected"))
            throw new BusinessValidationException("status", "Trạng thái xác minh phải là Đã xác minh hoặc Từ chối.");

        var dep = await _db.EmployeeDependents.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy người phụ thuộc.");

        dep.VerificationStatus = status;
        dep.VerifiedByUserId = _currentUser.UserId;
        dep.VerifiedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return dep;
    }

    public async Task<List<PayrollAdjustment>> GetAdjustmentsAsync(int periodId, CancellationToken ct = default)
    {
        RequireAccounting();
        return await _db.PayrollAdjustments.AsNoTracking()
            .Where(a => a.PayrollPeriodId == periodId)
            .OrderByDescending(a => a.Id)
            .ToListAsync(ct);
    }

    public async Task<PayrollAdjustment> AddAdjustmentAsync(int periodId, CreatePayrollAdjustmentRequest req, CancellationToken ct = default)
    {
        RequirePayrollManager();
        var period = await _db.PayrollPeriods.FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw new NotFoundException("Không tìm thấy kỳ lương.");
        if (period.Status is "PendingApproval" or "Approved" or "Paid" or "TaxFiled" or "Locked" or "Closed")
            throw new BusinessValidationException("periodId", "Kỳ lương đã trình duyệt/chốt, không thể thêm điều chỉnh.");
        if (string.IsNullOrWhiteSpace(req.Reason))
            throw new BusinessValidationException("reason", "Vui lòng nhập lý do điều chỉnh lương.");
        if (req.Amount <= 0)
            throw new BusinessValidationException("amount", "Số tiền điều chỉnh phải lớn hơn 0.");

        var adj = new PayrollAdjustment
        {
            PayrollPeriodId = periodId,
            EmployeeId = req.EmployeeId,
            AdjustmentType = req.AdjustmentType,
            Title = req.Title.Trim(),
            Amount = req.Amount,
            IsTaxable = req.IsTaxable,
            Reason = req.Reason.Trim(),
            CreatedByUserId = _currentUser.UserId ?? 0,
            CreatedAt = DateTime.UtcNow
        };
        _db.PayrollAdjustments.Add(adj);
        await _db.SaveChangesAsync(ct);
        return adj;
    }

    public async Task DeleteAdjustmentAsync(int id, CancellationToken ct = default)
    {
        RequirePayrollManager();
        var adj = await _db.PayrollAdjustments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy điều chỉnh.");
        var period = await _db.PayrollPeriods.FirstAsync(p => p.Id == adj.PayrollPeriodId, ct);
        if (period.Status is "PendingApproval" or "Approved" or "Paid" or "TaxFiled" or "Locked" or "Closed")
            throw new BusinessValidationException("periodId", "Kỳ lương đã trình duyệt/chốt, không thể xóa điều chỉnh.");

        _db.PayrollAdjustments.Remove(adj);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<PreFlightCheckResult> PreFlightCheckAsync(int periodId, CancellationToken ct = default)
    {
        RequireAccounting();
        var period = await _db.PayrollPeriods.AsNoTracking().FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw new NotFoundException("Không tìm thấy kỳ lương.");

        var blocking = new List<string>();
        var warnings = new List<string>();

        var isAttLocked = await _db.AttendancePeriods.AsNoTracking()
            .AnyAsync(ap => ap.Year == period.Year && ap.Month == period.Month && ap.Status == "Locked", ct);
        if (!isAttLocked)
            blocking.Add($"Bảng công tháng {period.Month:00}/{period.Year} chưa được chốt.");

        var slips = await _db.Payslips.AsNoTracking()
            .Include(p => p.Employee)
            .Where(p => p.PayrollPeriodId == periodId)
            .ToListAsync(ct);

        if (slips.Count == 0)
            blocking.Add("Kỳ lương chưa có phiếu lương nào được tính.");

        var empIds = slips.Select(s => s.EmployeeId).ToList();
        var taxProfiles = await _db.EmployeeTaxProfiles.AsNoTracking()
            .Where(t => empIds.Contains(t.EmployeeId))
            .ToDictionaryAsync(t => t.EmployeeId, ct);

        var prevMonth = period.Month == 1 ? 12 : period.Month - 1;
        var prevYear = period.Month == 1 ? period.Year - 1 : period.Year;
        var prevSlips = (await _db.Payslips.AsNoTracking()
                .Where(p => p.PayrollPeriod.Year == prevYear && p.PayrollPeriod.Month == prevMonth)
                .Select(p => new { p.EmployeeId, p.NetSalary })
                .ToListAsync(ct))
            .GroupBy(p => p.EmployeeId)
            .ToDictionary(g => g.Key, g => g.First().NetSalary);

        var varianceLimit = _settingService is null
            ? new PayrollRulesSettings().NetVarianceWarningPercent
            : (await _settingService.GetAsync<PayrollRulesSettings>(SettingKeys.PayrollRules, ct)).NetVarianceWarningPercent;

        var loggedEmployeeIds = (await _db.AttendanceLogs.AsNoTracking()
            .Where(a => empIds.Contains(a.EmployeeId) && a.WorkDate >= period.StartDate && a.WorkDate <= period.EndDate)
            .Select(a => a.EmployeeId)
            .Distinct()
            .ToListAsync(ct)).ToHashSet();

        foreach (var s in slips)
        {
            if (s.ActualWorkDays > 0 && !loggedEmployeeIds.Contains(s.EmployeeId))
                warnings.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Không có bản ghi chấm công nào trong kỳ nhưng đang được tính {s.ActualWorkDays:0.##} công.");
            if (s.NetSalary < 0)
                blocking.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Thực lĩnh bị âm ({s.NetSalary:N0} ₫).");
            if (s.NetSalaryOverride.HasValue && s.NetSalaryOverride.Value > s.GrossSalary)
                blocking.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Thực nhận điều chỉnh lớn hơn tổng thu nhập.");

            if (string.IsNullOrWhiteSpace(s.Employee.BankAccountNo))
                blocking.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Thiếu số tài khoản ngân hàng.");

            taxProfiles.TryGetValue(s.EmployeeId, out var tp);
            var taxCode = tp?.TaxCode ?? s.Employee.TaxCode;
            if ((s.PIT_Tax > 0 || (tp?.HasCommitment08 ?? false)) && string.IsNullOrWhiteSpace(taxCode))
                warnings.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Thiếu mã số thuế cá nhân.");

            if ((tp?.HasCommitment08 ?? false) && string.IsNullOrWhiteSpace(tp?.Commitment08DocUrl))
                warnings.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Đã đăng ký Cam kết 08 nhưng thiếu tệp chứng từ.");

            if (prevSlips.TryGetValue(s.EmployeeId, out var prevNet) && prevNet > 0)
            {
                var diffRatio = Math.Abs(s.NetSalary - prevNet) / prevNet;
                if (diffRatio * 100m > varianceLimit)
                    warnings.Add($"{s.Employee.EmployeeCode} ({s.Employee.FullName}): Thực lĩnh biến động {diffRatio * 100:0.#}% so với tháng trước.");
            }
        }

        return new PreFlightCheckResult(blocking, warnings, blocking.Count == 0);
    }

    public async Task<PayrollPeriod> EmergencyUnlockAsync(int periodId, string reason, CancellationToken ct = default)
    {
        if (!_currentUser.Has(Permissions.PayrollApprove))
            throw new ForbiddenException(_localizer?.Get("Auth.Forbidden") ?? "Chỉ người duyệt lương mới được mở khóa kỳ lương.");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length < 10)
            throw new BusinessValidationException("reason", "Mở khóa khẩn cấp kỳ lương bắt buộc phải nhập lý do tối thiểu 10 ký tự.");

        var period = await _db.PayrollPeriods.FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw new NotFoundException("Không tìm thấy kỳ lương.");

        var oldStatus = period.Status;
        period.Status = "Calculated";
        period.IsTaxFiled = false;
        period.TaxFiledAt = null;
        period.TaxFiledByUserId = null;
        period.UpdatedAt = DateTime.UtcNow;

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = _currentUser.UserId,
            Action = "PayrollEmergencyUnlock",
            EntityName = "PayrollPeriods",
            EntityId = period.Id.ToString(),
            OldValues = JsonSerializer.Serialize(new { Status = oldStatus, IsTaxFiled = true }),
            NewValues = JsonSerializer.Serialize(new { period.Status, Reason = reason.Trim() }),
            IsAdminOverride = true,
            IpAddress = _currentUser.IpAddress,
            UserAgent = _currentUser.UserAgent,
            CreatedAt = DateTime.UtcNow
        });

        var accountingUids = await _db.Users.AsNoTracking()
            .Where(u => u.IsActive).InRole("Accountant", "CB")
            .Select(u => u.Id)
            .ToListAsync(ct);

        foreach (var uid in accountingUids)
        {
            _db.Notifications.Add(new Notification
            {
                UserId = uid,
                Title = $"Cảnh báo mở khóa khẩn cấp kỳ lương {period.Month:00}/{period.Year}",
                Message = $"Quản trị viên cao nhất đã mở khóa kỳ lương {period.PeriodCode} từ trạng thái {oldStatus}. Lý do: {reason.Trim()}",
                Type = "PayrollAlert",
                ReferenceId = period.Id,
                ActionUrl = $"/payroll/periods/{period.Id}",
                CreatedAt = DateTime.UtcNow
            });
        }

        await _db.SaveChangesAsync(ct);
        return period;
    }

    public async Task<PayrollPeriod> MarkTaxFiledAsync(int periodId, string? paymentReference, CancellationToken ct = default)
    {
        RequireAccounting();
        var period = await _db.PayrollPeriods.FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw new NotFoundException("Không tìm thấy kỳ lương.");

        if (!period.Status.Equals("Paid", StringComparison.OrdinalIgnoreCase) && !period.Status.Equals("Approved", StringComparison.OrdinalIgnoreCase))
            throw new BusinessValidationException("status", "Chỉ có thể chốt kê khai thuế khi kỳ lương đã duyệt hoặc đã chi trả.");

        period.Status = "TaxFiled";
        period.IsTaxFiled = true;
        period.TaxFiledAt = DateTime.UtcNow;
        period.TaxFiledByUserId = _currentUser.UserId;
        if (!string.IsNullOrWhiteSpace(paymentReference))
            period.PaymentReference = paymentReference.Trim();
        period.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return period;
    }

    public async Task<byte[]> ExportTaxDeclarationExcelAsync(int periodId, CancellationToken ct = default)
    {
        RequireAccounting();
        var period = await _db.PayrollPeriods.AsNoTracking().FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw new NotFoundException("Không tìm thấy kỳ lương.");
        var slips = await _db.Payslips.AsNoTracking().Include(p => p.Employee).Where(p => p.PayrollPeriodId == periodId).ToListAsync(ct);

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("ToKhaiTNCN");
        var headers = new[] { "Mã NV", "Họ tên", "MST", "Phương pháp thuế", "Tổng thu nhập", "Miễn thuế", "Thu nhập chịu thuế", "Giảm trừ bản thân", "Giảm trừ người phụ thuộc", "Thu nhập tính thuế", "Thuế TNCN" };
        for (int i = 0; i < headers.Length; i++) ws.Cell(1, i + 1).Value = headers[i];

        int row = 2;
        foreach (var s in slips)
        {
            ws.Cell(row, 1).Value = s.Employee.EmployeeCode;
            ws.Cell(row, 2).Value = s.Employee.FullName;
            ws.Cell(row, 3).Value = s.Employee.TaxCode ?? "";
            ws.Cell(row, 4).Value = s.TaxMethod ?? s.TaxCalculationMethod ?? "";
            ws.Cell(row, 5).Value = s.GrossSalary;
            ws.Cell(row, 6).Value = s.TaxExemptIncome;
            ws.Cell(row, 7).Value = s.TaxableIncome;
            ws.Cell(row, 8).Value = s.PersonalDeduction;
            ws.Cell(row, 9).Value = s.DependentDeduction;
            ws.Cell(row, 10).Value = s.AssessableIncome;
            ws.Cell(row, 11).Value = s.PIT_Tax;
            row++;
        }

        await LogExportAuditAsync("ExportTaxDeclaration", periodId, ct);
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportInsuranceSummaryExcelAsync(int periodId, CancellationToken ct = default)
    {
        RequireAccounting();
        var slips = await _db.Payslips.AsNoTracking().Include(p => p.Employee).Where(p => p.PayrollPeriodId == periodId).ToListAsync(ct);

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("TongHopBHXH");
        var headers = new[] { "Mã NV", "Họ tên", "Lương đóng bảo hiểm", "NV BHXH", "NV BHYT", "NV BHTN", "DN BHXH", "DN BHYT", "DN BHTN", "KPCĐ", "Tổng chi phí doanh nghiệp" };
        for (int i = 0; i < headers.Length; i++) ws.Cell(1, i + 1).Value = headers[i];

        int row = 2;
        foreach (var s in slips)
        {
            ws.Cell(row, 1).Value = s.Employee.EmployeeCode;
            ws.Cell(row, 2).Value = s.Employee.FullName;
            ws.Cell(row, 3).Value = s.InsuranceSalaryBase;
            ws.Cell(row, 4).Value = s.BHXH_Employee;
            ws.Cell(row, 5).Value = s.BHYT_Employee;
            ws.Cell(row, 6).Value = s.BHTN_Employee;
            ws.Cell(row, 7).Value = s.EmployerBhxh;
            ws.Cell(row, 8).Value = s.EmployerBhyt;
            ws.Cell(row, 9).Value = s.EmployerBhtn;
            ws.Cell(row, 10).Value = s.EmployerUnionFee;
            ws.Cell(row, 11).Value = s.TotalEmployerCost;
            row++;
        }

        await LogExportAuditAsync("ExportInsuranceSummary", periodId, ct);
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportBankTransferExcelAsync(int periodId, CancellationToken ct = default)
    {
        RequireAccounting();
        var period = await _db.PayrollPeriods.AsNoTracking().FirstOrDefaultAsync(p => p.Id == periodId, ct)
            ?? throw new NotFoundException("Không tìm thấy kỳ lương.");

        if (period.Status is not ("Approved" or "Paid" or "TaxFiled"))
            throw new BusinessValidationException("status", "Chỉ được xuất tệp chuyển khoản ngân hàng khi kỳ lương đã duyệt, đã chi trả hoặc đã chốt thuế.");

        var slips = await _db.Payslips.AsNoTracking().Include(p => p.Employee).Where(p => p.PayrollPeriodId == periodId).ToListAsync(ct);

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("ChuyenKhoanLuong");
        var headers = new[] { "Mã NV", "Người thụ hưởng", "Số tài khoản", "Ngân hàng", "Số tiền chuyển (VNĐ)", "Nội dung" };
        for (int i = 0; i < headers.Length; i++) ws.Cell(1, i + 1).Value = headers[i];

        int row = 2;
        foreach (var s in slips)
        {
            ws.Cell(row, 1).Value = s.Employee.EmployeeCode;
            ws.Cell(row, 2).Value = s.Employee.FullName;
            ws.Cell(row, 3).Value = s.Employee.BankAccountNo ?? "";
            ws.Cell(row, 4).Value = s.Employee.BankName ?? "";
            ws.Cell(row, 5).Value = s.NetSalary;
            ws.Cell(row, 6).Value = $"Thanh toan luong T{period.Month:00}/{period.Year} - {s.Employee.EmployeeCode}";
            row++;
        }

        await LogExportAuditAsync("ExportBankTransfer", periodId, ct);
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    private async Task LogExportAuditAsync(string action, int periodId, CancellationToken ct)
    {
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = _currentUser.UserId,
            Action = action,
            EntityName = "PayrollPeriods",
            EntityId = periodId.ToString(),
            IpAddress = _currentUser.IpAddress,
            UserAgent = _currentUser.UserAgent,
            CreatedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync(ct);
    }
}
