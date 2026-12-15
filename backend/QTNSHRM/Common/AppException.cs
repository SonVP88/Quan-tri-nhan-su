namespace QTNSHRM.Common;

public class AppException : Exception
{
    public int StatusCode { get; }
    public object? Errors { get; }

    public AppException(string message, int statusCode = 400, object? errors = null) : base(message)
    {
        StatusCode = statusCode;
        Errors = errors;
    }
}

public class NotFoundException : AppException
{
    public NotFoundException(string message) : base(message, 404) { }
}

public class UnauthorizedException : AppException
{
    public UnauthorizedException(string message = "Chưa xác thực hoặc phiên đăng nhập đã hết hạn.") : base(message, 401) { }
}

public class ForbiddenException : AppException
{
    public ForbiddenException(string message = "Bạn không có quyền thực hiện thao tác này.") : base(message, 403) { }
}

