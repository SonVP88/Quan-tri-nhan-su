using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class EmployeeServiceTests
{
    [Fact]
    public async Task GetMyFaceStatus_ReturnsRegistrationStateAndPhoto()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var employee = await ctx.Employees.FindAsync(3);
        Assert.NotNull(employee);
        employee!.FaceDescriptorJson = "[0.1,0.2]";
        employee.FacePhotoUrl = "/uploads/faces/face_3.jpg";
        await ctx.SaveChangesAsync();

        var user = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var service = new EmployeeService(ctx, user);

        var status = await service.GetMyFaceStatusAsync();

        Assert.True(status.HasRegisteredFace);
        Assert.Equal("/uploads/faces/face_3.jpg", status.FacePhotoUrl);
    }
}
