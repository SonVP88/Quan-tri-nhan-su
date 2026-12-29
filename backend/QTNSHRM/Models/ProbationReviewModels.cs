namespace QTNSHRM.Models;

public record SelfReviewPayload(
    string Achievements,
    string Challenges,
    string Expectations
);

public record ManagerEvaluationPayload(
    int Technical,
    int Delivery,
    int Proactivity,
    int Teamwork,
    int Compliance,
    string Comment
);

public record ProbationReviewDto(
    int Id,
    int EmployeeId,
    string EmployeeCode,
    string EmployeeName,
    string EmployeeEmail,
    string? EmployeeAvatarUrl,
    string DepartmentName,
    string PositionName,
    decimal CurrentBaseSalary,
    decimal? CurrentInsuranceSalary,
    int ReviewerUserId,
    string ReviewerName,
    DateOnly ProbationStartDate,
    DateOnly ProbationEndDate,
    SelfReviewPayload? SelfReview,
    ManagerEvaluationPayload? ManagerEvaluation,
    decimal? OverallScore,
    string? Result,
    decimal? ProposedBaseSalary,
    decimal? ProposedInsuranceSalary,
    int? ExtendDays,
    string Status,
    int? ApprovedByUserId,
    string? ApprovedByName,
    DateTime? ApprovedAt,
    string? HrNote,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public record CreateProbationReviewRequest(
    int EmployeeId,
    int? ReviewerUserId = null,
    DateOnly? ProbationStartDate = null,
    DateOnly? ProbationEndDate = null
);

public record SubmitSelfReviewRequest(
    string Achievements,
    string Challenges,
    string Expectations
);

public record SubmitManagerEvaluationRequest(
    int Technical,
    int Delivery,
    int Proactivity,
    int Teamwork,
    int Compliance,
    string Comment,
    string Result, // Pass | Extend | Fail
    decimal? ProposedBaseSalary = null,
    decimal? ProposedInsuranceSalary = null,
    int? ExtendDays = null
);

public record HrFinalizeProbationRequest(
    bool Approved,
    decimal? FinalBaseSalary = null,
    decimal? FinalInsuranceSalary = null,
    string? HrNote = null,
    DateOnly? OfficialEffectiveDate = null,
    DateOnly? LastWorkingDate = null // chỉ dùng khi kết quả Không đạt
);

