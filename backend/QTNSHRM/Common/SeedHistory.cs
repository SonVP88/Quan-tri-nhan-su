using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;

namespace QTNSHRM.Common;

/// <summary>
/// Đánh dấu các bộ dữ liệu có sẵn đã nạp (bảng AppSeedHistory). Mỗi bộ chỉ nạp một lần cho mỗi database,
/// nên dữ liệu người dùng đã sửa hoặc đã xóa không bị chèn lại ở lần chạy sau.
/// </summary>
public static class SeedHistory
{
    public const string CreateTableSql = """
        IF OBJECT_ID('dbo.AppSeedHistory', 'U') IS NULL
        CREATE TABLE dbo.AppSeedHistory (
            SeedKey   NVARCHAR(100) NOT NULL CONSTRAINT PK_AppSeedHistory PRIMARY KEY,
            AppliedAt DATETIME2     NOT NULL CONSTRAINT DF_AppSeedHistory_AppliedAt DEFAULT (SYSUTCDATETIME())
        );
        """;

    /// <summary>Bọc câu lệnh nạp dữ liệu để chỉ chạy một lần; lỗi giữa chừng thì hoàn tác cả dấu đã nạp.</summary>
    public static string OnceSql(string key, string sql) => $"""
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        IF NOT EXISTS (SELECT 1 FROM dbo.AppSeedHistory WITH (UPDLOCK, HOLDLOCK) WHERE SeedKey = N'{key}')
        BEGIN
            {sql}
            INSERT INTO dbo.AppSeedHistory (SeedKey) VALUES (N'{key}');
        END
        COMMIT TRANSACTION;
        """;

    public static async Task RunOnceAsync(QTNSHRMDbContext db, string key, Func<Task> seed, CancellationToken ct = default)
    {
        if (!db.Database.IsRelational())
        {
            await seed();
            return;
        }
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var applied = await db.Database
            .SqlQuery<int>($"SELECT COUNT(*) AS Value FROM dbo.AppSeedHistory WITH (UPDLOCK, HOLDLOCK) WHERE SeedKey = {key}")
            .SingleAsync(ct);
        if (applied == 0)
        {
            await seed();
            await db.Database.ExecuteSqlAsync($"INSERT INTO dbo.AppSeedHistory (SeedKey) VALUES ({key})", ct);
        }
        await tx.CommitAsync(ct);
    }
}
