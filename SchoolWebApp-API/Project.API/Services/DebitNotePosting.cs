using Microsoft.EntityFrameworkCore;
using Project.Infrastructure.Data;
using SchoolWebApp.Core.Entities.Finance;

namespace SchoolWebApp.API.Services
{
    /// <summary>
    /// The journal of an approved debit note: an extra charge on an invoice, so student
    /// debtors go up and Other Fee Income (the Debit Note Income Account on the Finance
    /// settings page) with them. Taken back out when the approval is reversed. Follows
    /// the Auto-Post Invoice Journal switch, as the invoice it is added to does.
    /// </summary>
    public class DebitNotePosting
    {
        public const string Prefix = "DN-JNL-";
        private readonly ApplicationDbContext _db;

        public DebitNotePosting(ApplicationDbContext db) => _db = db;

        public async Task PostAsync(Payment note)
        {
            if (string.Equals((await SettingAsync("AutoPostInvoiceJournal"))?.Trim(), "false", StringComparison.OrdinalIgnoreCase)) return;
            if (!int.TryParse(await SettingAsync("DebtorsAccountId"), out var debtors)) return;
            if (!int.TryParse(await SettingAsync("DebitNoteIncomeAccountId"), out var income)) return;
            var reference = Prefix + note.ReceiptNumber;
            if (await _db.JournalEntries.AnyAsync(j => j.ReferenceNumber == reference)) return;

            _db.JournalEntries.Add(new JournalEntry
            {
                ReferenceNumber = reference,
                EntryDate = note.PaymentDate,
                Description = $"Auto-posted: Debit Note {note.ReceiptNumber}",
                IsPosted = true,
                Status = JournalEntryStatus.Approved,
                Lines = new List<JournalLine>
                {
                    new() { AccountId = debtors, Debit = note.Amount, Credit = 0, Description = $"Student debtors - {note.ReceiptNumber}" },
                    new() { AccountId = income, Debit = 0, Credit = note.Amount, Description = $"Extra charge - {note.ReceiptNumber}" }
                }
            });
            await _db.SaveChangesAsync();
        }

        /// <summary>Marks the note's journal for removal; the caller saves.</summary>
        public async Task RemoveAsync(Payment note)
        {
            var reference = Prefix + note.ReceiptNumber;
            var journal = await _db.JournalEntries.Include(j => j.Lines).FirstOrDefaultAsync(j => j.ReferenceNumber == reference);
            if (journal == null) return;
            _db.JournalLines.RemoveRange(journal.Lines);
            _db.JournalEntries.Remove(journal);
        }

        private Task<string?> SettingAsync(string key) => _db.GlobalSettings
            .Where(s => s.Module == "Finance" && s.SettingKey == key).Select(s => s.SettingValue).FirstOrDefaultAsync();
    }
}
