using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Project.Infrastructure.Data;

#nullable disable

namespace SchoolWebApp.Infrastructure.Migrations
{
    // Approved debit notes raised what a student owes but posted nothing to the
    // ledger. They now credit an income account of their own: 4060 Other Fee Income,
    // chosen by the DebitNoteIncomeAccountId setting (Finance settings page). A
    // school already using code 4060 keeps its account and picks one on that page.
    //
    // Data only, so the model snapshot is unchanged. Hand-written rather than
    // scaffolded - see the note on UniquePayrollTypeCodes.
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261231100000_OtherFeeIncomeAccount")]
    public partial class OtherFeeIncomeAccount : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
                INSERT INTO Accounts (Code, Name, AccountType, IsActive, Description, Created, CreatedBy)
                SELECT '4060', 'Other Fee Income', 4, 1,
                       'Extra charges to students raised as debit notes, e.g. lost books or damage.', NOW(), 'migration'
                FROM DUAL
                WHERE NOT EXISTS (SELECT 1 FROM Accounts WHERE Code = '4060' OR (Name = 'Other Fee Income' AND AccountType = 4));");

            migrationBuilder.Sql(@"
                INSERT INTO GlobalSettings (Module, SettingKey, SettingValue, Description, Created, CreatedBy)
                SELECT 'Finance', 'DebitNoteIncomeAccountId', CAST(MIN(a.Id) AS CHAR),
                       'Income account credited when a debit note (an extra charge on an invoice) is approved.', NOW(), 'migration'
                FROM Accounts a
                WHERE a.Name = 'Other Fee Income' AND a.AccountType = 4
                  AND NOT EXISTS (SELECT 1 FROM GlobalSettings WHERE Module = 'Finance' AND SettingKey = 'DebitNoteIncomeAccountId')
                HAVING MIN(a.Id) IS NOT NULL;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM GlobalSettings WHERE Module = 'Finance' AND SettingKey = 'DebitNoteIncomeAccountId';");
            migrationBuilder.Sql(@"
                DELETE a FROM Accounts a LEFT JOIN JournalLines l ON l.AccountId = a.Id
                WHERE a.Code = '4060' AND a.Name = 'Other Fee Income' AND a.CreatedBy = 'migration' AND l.Id IS NULL;");
        }
    }
}
