using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.FileProviders;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class EmployeeSelfServiceTests
{
    [Fact]
    public async Task ReviewQueue_ReturnsHistoryAndExpiryRemindersAreDeduplicated()
    {
        using var db = TestDbFactory.CreateInMemoryContext();
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var expiring = new EmployeeDocument
        {
            EmployeeId = 3,
            DocumentType = "Identity",
            FileName = "cccd.png",
            StoredFileName = "cccd.png",
            ContentType = "image/png",
            FileSize = 1024,
            ExpiryDate = today.AddDays(10),
            Status = "Approved",
            UploadedByUserId = 1,
            ReviewedByUserId = 1,
            ReviewedAt = DateTime.UtcNow
        };
        db.EmployeeDocuments.AddRange(
            expiring,
            new EmployeeDocument
            {
                EmployeeId = 3, DocumentType = "Degree", FileName = "degree.pdf", StoredFileName = "degree.pdf",
                ContentType = "application/pdf", FileSize = 2048, Status = "Pending", UploadedByUserId = 3,
                UploadedAt = DateTime.UtcNow
            },
            new EmployeeDocument
            {
                EmployeeId = 3, DocumentType = "Other", FileName = "old.png", StoredFileName = "old.png",
                ContentType = "image/png", FileSize = 512, Status = "Rejected", UploadedByUserId = 3,
                ReviewNote = "Ảnh mờ", ReviewedByUserId = 1, ReviewedAt = DateTime.UtcNow
            });
        await db.SaveChangesAsync();

        var hr = new FakeCurrentUserProvider
        {
            UserId = 1,
            EmployeeId = 1,
            Role = "HR",
            DataScope = "All",
            Permissions = [Permissions.EmployeesManage, Permissions.EmployeesView]
        };
        var service = new EmployeeSelfService(db, hr, new FakeWebHostEnvironment());

        var queue = await service.GetReviewQueueAsync();
        Assert.Equal(3, queue.Count);
        Assert.All(queue, d => Assert.Equal("Dev Employee", d.EmployeeName));
        Assert.Equal("HR Lead", queue.Single(d => d.Id == expiring.Id).ReviewedByName);
        Assert.Null(queue.Single(d => d.Status == "Pending").ReviewedByName);
        Assert.Contains(queue, d => d.Status == "Rejected" && d.ReviewNote == "Ảnh mờ");

        var first = await service.RemindExpiringDocumentsAsync();
        var second = await service.RemindExpiringDocumentsAsync();
        Assert.Equal(1, first);
        Assert.Equal(0, second);
        var reminder = Assert.Single(db.Notifications.Where(n => n.Type == "DocumentExpiry"));
        Assert.Equal(3, reminder.UserId);
        Assert.Equal(expiring.Id, reminder.ReferenceId);
    }

    private sealed class FakeWebHostEnvironment : IWebHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Development";
        public string ApplicationName { get; set; } = "Tests";
        public string WebRootPath { get; set; } = Path.GetTempPath();
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string ContentRootPath { get; set; } = Path.GetTempPath();
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
