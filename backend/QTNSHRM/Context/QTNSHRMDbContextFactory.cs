using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;

namespace QTNSHRM.Context;

/// <summary>
/// Design-time factory cho EF Core CLI (dotnet ef migrations add / update / script)
/// mà không cần khởi chạy toàn bộ WebApplication host.
/// </summary>
public sealed class QTNSHRMDbContextFactory : IDesignTimeDbContextFactory<QTNSHRMDbContext>
{
    public QTNSHRMDbContext CreateDbContext(string[] args)
    {
        var basePath = Directory.GetCurrentDirectory();
        var config = new ConfigurationBuilder()
            .SetBasePath(basePath)
            .AddJsonFile("appsettings.json", optional: true)
            .AddJsonFile("appsettings.Development.json", optional: true)
            .AddEnvironmentVariables()
            .Build();

        var connectionString = config.GetConnectionString("DefaultConnection")
            ?? "Server=(localdb)\\mssqllocaldb;Database=QTNSHRM;Trusted_Connection=True;TrustServerCertificate=True;";

        var optionsBuilder = new DbContextOptionsBuilder<QTNSHRMDbContext>();
        optionsBuilder.UseSqlServer(connectionString, sql => sql.MigrationsAssembly(typeof(QTNSHRMDbContext).Assembly.FullName));
        return new QTNSHRMDbContext(optionsBuilder.Options);
    }
}
