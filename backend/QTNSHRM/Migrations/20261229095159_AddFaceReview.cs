using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace QTNSHRM.Migrations
{
    /// <inheritdoc />
    public partial class AddFaceReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "FacePendingDescriptorJson",
                table: "Employees",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FacePendingPhotoUrl",
                table: "Employees",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FaceReviewNote",
                table: "Employees",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FacePendingDescriptorJson",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "FacePendingPhotoUrl",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "FaceReviewNote",
                table: "Employees");
        }
    }
}
