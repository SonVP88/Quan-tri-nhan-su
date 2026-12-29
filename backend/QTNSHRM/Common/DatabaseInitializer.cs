using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using QTNSHRM.Context;

namespace QTNSHRM.Common;

/// <summary>
/// Chuẩn bị để chạy được ngay trên máy mới: tạo file cấu hình, tạo database, tạo bảng và nạp dữ liệu mẫu lần đầu.
/// </summary>
public static class DatabaseInitializer
{
    private const string BaseSeedKey = "BaseData";
    private const string BaselineMigrationId = "20261229012510_InitialCreate";
    private const string EfProductVersion = "8.0.11";
    private const int CannotOpenDatabase = 4060;

    /// <summary>
    /// appsettings.json không nằm trong git. Khi chạy ở máy lập trình mà chưa có thì tạo từ file mẫu,
    /// kèm khóa JWT ngẫu nhiên riêng cho máy đó.
    /// </summary>
    public static void EnsureLocalSettings()
    {
        if (Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") != "Development") return;
        var folder = Directory.GetCurrentDirectory();
        var target = Path.Combine(folder, "appsettings.json");
        var example = Path.Combine(folder, "appsettings.Example.json");
        if (File.Exists(target) || !File.Exists(example)) return;

        var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(48));
        File.WriteAllText(target, File.ReadAllText(example).Replace("__JWT_SECRET__", secret));
        Console.WriteLine($"Đã tạo {target} từ appsettings.Example.json. Sửa ConnectionStrings:DefaultConnection nếu SQL Server của máy này khác mặc định.");
    }

    /// <summary>Tạo database nếu chưa có. Database trống thì tạo bảng và nạp dữ liệu mẫu (trừ khi bật UseMigrationsOnly); đã có dữ liệu thì giữ nguyên.</summary>
    public static async Task InitializeAsync(QTNSHRMDbContext db, ILogger logger, bool useMigrationsOnly = false, CancellationToken ct = default)
    {
        if (!db.Database.IsRelational()) return;
        var connectionString = db.Database.GetConnectionString();
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("Chưa cấu hình ConnectionStrings:DefaultConnection trong appsettings.json.");

        await using var conn = await OpenOrCreateDatabaseAsync(connectionString, logger, ct);

        var hasUsers = await ScalarAsync(conn, "SELECT CASE WHEN OBJECT_ID('dbo.Users', 'U') IS NULL THEN 0 ELSE 1 END", ct) == 1;
        if (!hasUsers)
        {
            if (useMigrationsOnly)
            {
                logger.LogInformation("Database {Database} đang trống, sẽ khởi tạo schema bằng EF Core Migrations.", conn.Database);
                await db.Database.MigrateAsync(ct);
                await ExecuteAsync(conn, null, SeedHistory.CreateTableSql, ct);
                return;
            }

            // File khởi tạo có lệnh xóa bảng, nên chỉ được chạy trên database hoàn toàn trống
            if (await ScalarAsync(conn, "SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0", ct) > 0)
                throw new InvalidOperationException($"Database {conn.Database} đã có bảng nhưng không phải của QTNSHRM. Hãy đổi tên database trong ConnectionStrings:DefaultConnection.");

            logger.LogInformation("Database {Database} đang trống, bắt đầu tạo bảng và nạp dữ liệu mẫu.", conn.Database);
            await RunBaseScriptAsync(conn, ct);
            logger.LogWarning("Đã nạp dữ liệu mẫu. Các tài khoản mẫu dùng chung mật khẩu mặc định, hãy đổi trước khi dùng thật.");
        }
        await ExecuteAsync(conn, null, SeedHistory.CreateTableSql, ct);
    }

    /// <summary>
    /// Đồng bộ lịch sử EF Core Migrations cho database sẵn có (baseline InitialCreate nếu bảng đã tồn tại)
    /// và tự động áp dụng mọi migration mới phát sinh.
    /// </summary>
    public static async Task ApplyMigrationsAsync(QTNSHRMDbContext db, ILogger logger, CancellationToken ct = default)
    {
        if (!db.Database.IsRelational()) return;
        var connectionString = db.Database.GetConnectionString();
        if (string.IsNullOrWhiteSpace(connectionString)) return;

        await using (var conn = await OpenAsync(connectionString, ct))
        {
            var hasUsers = await ScalarAsync(conn, "SELECT CASE WHEN OBJECT_ID('dbo.Users', 'U') IS NULL THEN 0 ELSE 1 END", ct) == 1;
            var hasHistory = await ScalarAsync(conn, "SELECT CASE WHEN OBJECT_ID('dbo.__EFMigrationsHistory', 'U') IS NULL THEN 0 ELSE 1 END", ct) == 1;

            if (hasUsers && !hasHistory)
            {
                await ExecuteAsync(conn, null, """
                    CREATE TABLE [dbo].[__EFMigrationsHistory] (
                        [MigrationId] NVARCHAR(150) NOT NULL,
                        [ProductVersion] NVARCHAR(32) NOT NULL,
                        CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
                    );
                    """, ct);
                await ExecuteAsync(conn, null, $"""
                    INSERT INTO [dbo].[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
                    VALUES (N'{BaselineMigrationId}', N'{EfProductVersion}');
                    """, ct);
                logger.LogInformation("Đã gắn mốc baseline EF Core Migration ({MigrationId}) cho database hiện tại.", BaselineMigrationId);
            }
            else if (hasUsers && hasHistory)
            {
                var historyCount = await ScalarAsync(conn, "SELECT COUNT(*) FROM [dbo].[__EFMigrationsHistory]", ct);
                if (historyCount == 0)
                {
                    await ExecuteAsync(conn, null, $"""
                        INSERT INTO [dbo].[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
                        VALUES (N'{BaselineMigrationId}', N'{EfProductVersion}');
                        """, ct);
                    logger.LogInformation("Đã gắn mốc baseline EF Core Migration ({MigrationId}) cho bảng lịch sử trống.", BaselineMigrationId);
                }
            }
        }

        var pending = (await db.Database.GetPendingMigrationsAsync(ct)).ToList();
        if (pending.Count > 0)
        {
            logger.LogInformation("Đang áp dụng {Count} EF Core Migration: {Migrations}", pending.Count, string.Join(", ", pending));
            await db.Database.MigrateAsync(ct);
            logger.LogInformation("Đã áp dụng xong EF Core Migrations.");
        }
    }

    /// <summary>Đối chiếu mọi bảng và cột mà mã nguồn dùng với database, thiếu thì báo rõ tên thay vì lỗi lúc đang dùng.</summary>
    public static async Task VerifySchemaAsync(QTNSHRMDbContext db, CancellationToken ct = default)
    {
        if (!db.Database.IsRelational()) return;
        var actual = (await db.Database
                .SqlQuery<string>($"SELECT TABLE_NAME + '.' + COLUMN_NAME AS Value FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = 'dbo'")
                .ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var missing = new SortedSet<string>();
        foreach (var entity in db.Model.GetEntityTypes())
        {
            if (entity.GetTableName() is not { } table) continue;
            var store = StoreObjectIdentifier.Table(table, entity.GetSchema());
            foreach (var property in entity.GetProperties())
            {
                if (property.GetColumnName(store) is { } column && !actual.Contains($"{table}.{column}"))
                    missing.Add($"{table}.{column}");
            }
        }
        if (missing.Count > 0)
            throw new InvalidOperationException($"Database còn thiếu cột: {string.Join(", ", missing)}.");
    }

    private static async Task<SqlConnection> OpenOrCreateDatabaseAsync(string connectionString, ILogger logger, CancellationToken ct)
    {
        try
        {
            return await OpenAsync(connectionString, ct);
        }
        catch (SqlException ex) when (ex.Number == CannotOpenDatabase)
        {
            var builder = new SqlConnectionStringBuilder(connectionString);
            var name = builder.InitialCatalog;
            builder.InitialCatalog = "master";
            await using (var master = await OpenAsync(builder.ConnectionString, ct))
            {
                await using var exists = master.CreateCommand();
                exists.CommandText = "SELECT CASE WHEN DB_ID(@name) IS NULL THEN 0 ELSE 1 END";
                exists.Parameters.AddWithValue("@name", name);
                // Database có sẵn nhưng không mở được là do thiếu quyền hoặc đang ngoại tuyến
                if (Convert.ToInt32(await exists.ExecuteScalarAsync(ct)) == 1) throw;

                logger.LogInformation("Chưa có database {Database}, đang tạo mới.", name);
                await ExecuteAsync(master, null, $"CREATE DATABASE [{name.Replace("]", "]]")}] COLLATE Vietnamese_CI_AS", ct);
            }

            for (var attempt = 1; ; attempt++)
            {
                SqlConnection.ClearAllPools();
                try
                {
                    return await OpenAsync(connectionString, ct);
                }
                catch (SqlException retry) when (retry.Number == CannotOpenDatabase && attempt < 10)
                {
                    await Task.Delay(500, ct);
                }
            }
        }
    }

    private static async Task<SqlConnection> OpenAsync(string connectionString, CancellationToken ct)
    {
        var conn = new SqlConnection(connectionString);
        try
        {
            await conn.OpenAsync(ct);
            return conn;
        }
        catch
        {
            await conn.DisposeAsync();
            throw;
        }
    }

    /// <summary>Chạy trọn trong một giao dịch: lỗi giữa chừng thì database trở lại trống và lần chạy sau làm lại từ đầu.</summary>
    private static async Task RunBaseScriptAsync(SqlConnection conn, CancellationToken ct)
    {
        var path = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "database", "init_lark_hrm.sql"),
                Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "..", "..", "database", "init_lark_hrm.sql"))
            }.FirstOrDefault(File.Exists)
            ?? throw new FileNotFoundException("Không tìm thấy file database/init_lark_hrm.sql để khởi tạo database.");
        var sql = await File.ReadAllTextAsync(path, ct);

        // Bỏ phần đầu file (CREATE DATABASE / USE LarkHRM) để chạy đúng vào database đã cấu hình
        var start = sql.IndexOf("SET NOCOUNT ON;", StringComparison.OrdinalIgnoreCase);
        if (start < 0) throw new InvalidOperationException("File init_lark_hrm.sql không đúng định dạng.");

        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync(ct);
        foreach (var batch in Regex.Split(sql[start..], @"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase))
        {
            if (!string.IsNullOrWhiteSpace(batch)) await ExecuteAsync(conn, tx, batch, ct);
        }
        await ExecuteAsync(conn, tx, SeedHistory.CreateTableSql, ct);
        await ExecuteAsync(conn, tx, $"INSERT INTO dbo.AppSeedHistory (SeedKey) VALUES (N'{BaseSeedKey}')", ct);
        await tx.CommitAsync(ct);
    }

    private static async Task ExecuteAsync(SqlConnection conn, SqlTransaction? tx, string sql, CancellationToken ct)
    {
        await using var cmd = new SqlCommand(sql, conn, tx) { CommandTimeout = 120 };
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task<int> ScalarAsync(SqlConnection conn, string sql, CancellationToken ct)
    {
        await using var cmd = new SqlCommand(sql, conn);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct));
    }
}
