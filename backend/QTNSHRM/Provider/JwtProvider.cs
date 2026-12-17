using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using QTNSHRM.Data;

namespace QTNSHRM.Provider;

public class JwtSettings
{
    public const string SectionName = "JwtSettings";
    public string SecretKey { get; set; } = string.Empty;
    public string Issuer { get; set; } = "QTNSHRM.API";
    public string Audience { get; set; } = "QTNSHRM.Client";
    public int AccessTokenExpirationMinutes { get; set; } = 120;
    public int RefreshTokenExpirationDays { get; set; } = 7;
}

public interface IJwtProvider
{
    (string AccessToken, DateTime ExpiresAt) GenerateAccessToken(User user, IReadOnlyList<string> permissions);
    string GenerateRefreshToken();
}

public class JwtProvider : IJwtProvider
{
    private readonly JwtSettings _settings;

    public JwtProvider(IOptions<JwtSettings> settings)
    {
        _settings = settings.Value;
    }

    public (string AccessToken, DateTime ExpiresAt) GenerateAccessToken(User user, IReadOnlyList<string> permissions)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_settings.SecretKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var expiresAt = DateTime.UtcNow.AddMinutes(_settings.AccessTokenExpirationMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new("UserId", user.Id.ToString()),
            new("EmployeeId", user.EmployeeId?.ToString() ?? string.Empty),
            new(ClaimTypes.Role, user.Role.RoleCode),
            new("Role", user.Role.RoleCode),
            new("DataScope", string.IsNullOrWhiteSpace(user.Role.DataScope) ? "Self" : user.Role.DataScope),
            new("TokenVersion", user.TokenVersion.ToString())
        };

        foreach (var permission in permissions)
        {
            claims.Add(new Claim("Permissions", permission));
        }

        var token = new JwtSecurityToken(
            issuer: _settings.Issuer,
            audience: _settings.Audience,
            claims: claims,
            expires: expiresAt,
            signingCredentials: credentials
        );

        return (new JwtSecurityTokenHandler().WriteToken(token), expiresAt);
    }

    public string GenerateRefreshToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
}
