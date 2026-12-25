using FluentValidation;

namespace QTNSHRM.Models;

public record LoginRequest(string Email, string Password);

public record RefreshTokenRequest(string RefreshToken);

public record ChangePasswordRequest(string CurrentPassword, string NewPassword, string ConfirmPassword);

public record AuthResponse(
    string AccessToken,
    string RefreshToken,
    DateTime ExpiresAt,
    UserProfileDto User
);

public record UserProfileDto(
    int UserId,
    int? EmployeeId,
    string Email,
    string FullName,
    string? EmployeeCode,
    string? AvatarUrl,
    string Role,
    string RoleName,
    string? DepartmentName,
    string? PositionName,
    bool MustChangePassword,
    IReadOnlyList<string> Permissions,
    string PreferredLanguage = "vi",
    IReadOnlyList<string>? Roles = null,
    string? DataScope = null,
    bool IsManager = false
);

public record UpdateLanguageRequest(string Language);

public record AdminResetPasswordResponse(
    int UserId,
    string Email,
    string TemporaryPassword,
    bool MustChangePassword
);

public class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email)
            .NotEmpty().WithMessage("Email không được để trống.")
            .EmailAddress().WithMessage("Email không đúng định dạng.");

        RuleFor(x => x.Password)
            .NotEmpty().WithMessage("Mật khẩu không được để trống.");
    }
}

public class ChangePasswordRequestValidator : AbstractValidator<ChangePasswordRequest>
{
    public ChangePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword)
            .NotEmpty().WithMessage("Vui lòng nhập mật khẩu hiện tại.");

        RuleFor(x => x.NewPassword)
            .NotEmpty().WithMessage("Vui lòng nhập mật khẩu mới.")
            .MinimumLength(6).WithMessage("Mật khẩu mới phải có ít nhất 6 ký tự.");

        RuleFor(x => x.ConfirmPassword)
            .Equal(x => x.NewPassword).WithMessage("Xác nhận mật khẩu không khớp.");
    }
}

