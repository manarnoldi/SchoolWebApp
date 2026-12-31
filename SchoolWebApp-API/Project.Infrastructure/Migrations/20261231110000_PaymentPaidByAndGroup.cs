using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Project.Infrastructure.Data;

#nullable disable

namespace SchoolWebApp.Infrastructure.Migrations
{
    // Fee payments: who paid (PaidBy), and ReceiptGroup, which ties together the
    // receipts of one payment put on several invoices. Both empty on every payment
    // so far.
    //
    // Hand-written rather than scaffolded - see the note on UniquePayrollTypeCodes;
    // the two properties are added to the model snapshot by hand.
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261231110000_PaymentPaidByAndGroup")]
    public partial class PaymentPaidByAndGroup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "PaidBy", table: "Payments", type: "varchar(150)", maxLength: 150, nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");
            migrationBuilder.AddColumn<string>(name: "ReceiptGroup", table: "Payments", type: "varchar(50)", maxLength: 50, nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "PaidBy", table: "Payments");
            migrationBuilder.DropColumn(name: "ReceiptGroup", table: "Payments");
        }
    }
}
