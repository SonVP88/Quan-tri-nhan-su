using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QTNSHRM.Migrations
{
    /// <inheritdoc />
    public partial class AddApprovalFlowUpgrade : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Cơ sở dữ liệu tạo từ tệp init_lark_hrm.sql đặt tên chỉ mục khác và có ràng buộc trạng thái
            migrationBuilder.Sql("""
                DROP INDEX IF EXISTS IX_ApprovalSteps_ApprovalRequestId_StepOrder ON dbo.ApprovalSteps;
                DROP INDEX IF EXISTS IX_ApprovalSteps_Request_Order ON dbo.ApprovalSteps;
                IF OBJECT_ID('dbo.UQ_ApprovalSteps_Request_Order') IS NOT NULL ALTER TABLE dbo.ApprovalSteps DROP CONSTRAINT UQ_ApprovalSteps_Request_Order;
                IF OBJECT_ID('dbo.CK_ApprovalRequests_Status') IS NOT NULL ALTER TABLE dbo.ApprovalRequests DROP CONSTRAINT CK_ApprovalRequests_Status;
                ALTER TABLE dbo.ApprovalRequests ADD CONSTRAINT CK_ApprovalRequests_Status CHECK (Status IN (N'Pending', N'Returned', N'Approved', N'Rejected', N'Withdrawn', N'Cancelled', N'Revoked', N'Replaced'));
                """);

            migrationBuilder.AddColumn<int>(
                name: "AddedByEmployeeId",
                table: "ApprovalSteps",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Mode",
                table: "ApprovalSteps",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "All");

            migrationBuilder.AddColumn<string>(
                name: "OptionsJson",
                table: "ApprovalSteps",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RevokeAgreedAt",
                table: "ApprovalSteps",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SignatureUrl",
                table: "ApprovalSteps",
                type: "nvarchar(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ModifyOfRequestId",
                table: "ApprovalRequests",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ApprovalEvents",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ApprovalRequestId = table.Column<int>(type: "int", nullable: false),
                    EmployeeId = table.Column<int>(type: "int", nullable: true),
                    Kind = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Content = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ApprovalEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ApprovalEvents_ApprovalRequests_ApprovalRequestId",
                        column: x => x.ApprovalRequestId,
                        principalTable: "ApprovalRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ApprovalEvents_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalSteps_ApprovalRequestId_StepOrder",
                table: "ApprovalSteps",
                columns: new[] { "ApprovalRequestId", "StepOrder" });

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalEvents_ApprovalRequestId",
                table: "ApprovalEvents",
                column: "ApprovalRequestId");

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalEvents_EmployeeId",
                table: "ApprovalEvents",
                column: "EmployeeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ApprovalEvents");

            migrationBuilder.DropIndex(
                name: "IX_ApprovalSteps_ApprovalRequestId_StepOrder",
                table: "ApprovalSteps");

            migrationBuilder.DropColumn(
                name: "AddedByEmployeeId",
                table: "ApprovalSteps");

            migrationBuilder.DropColumn(
                name: "Mode",
                table: "ApprovalSteps");

            migrationBuilder.DropColumn(
                name: "OptionsJson",
                table: "ApprovalSteps");

            migrationBuilder.DropColumn(
                name: "RevokeAgreedAt",
                table: "ApprovalSteps");

            migrationBuilder.DropColumn(
                name: "SignatureUrl",
                table: "ApprovalSteps");

            migrationBuilder.DropColumn(
                name: "ModifyOfRequestId",
                table: "ApprovalRequests");

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalSteps_ApprovalRequestId_StepOrder",
                table: "ApprovalSteps",
                columns: new[] { "ApprovalRequestId", "StepOrder" },
                unique: true);
        }
    }
}
