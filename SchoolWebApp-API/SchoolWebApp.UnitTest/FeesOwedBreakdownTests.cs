using SchoolWebApp.API.Services;
using SchoolWebApp.Core.Entities.Academics;
using SchoolWebApp.Core.Entities.Class;
using SchoolWebApp.Core.Entities.Finance;
using Xunit;

namespace SchoolWebApp.UnitTest
{
    public class FeesOwedBreakdownTests
    {
        private static readonly DateTime Year2027 = new(2027, 1, 1);

        private static StudentInvoiceItem Item(int id, string category, int rank, decimal amount) => new()
        {
            Id = id, Amount = amount, FeeCategory = new FeeCategory { Name = category, Rank = rank }
        };

        private static StudentInvoice Opening() => new()
        {
            Id = 1, InvoiceNumber = "OB-2026-939", InvoiceDate = new DateTime(2026, 12, 31), TotalAmount = 184850,
            AcademicYear = new AcademicYear { Name = "2026", Abbreviation = "2026" },
            Items =
            {
                Item(4, "Balance b/f: Term 3 2026", 904, 23900), Item(1, "Balance b/f: 2025", 901, 119150),
                Item(2, "Balance b/f: Term 1 2026", 902, 17900), Item(3, "Balance b/f: Term 2 2026", 903, 23900)
            }
        };

        private static StudentInvoice Term1() => new()
        {
            Id = 2, InvoiceNumber = "INV-2", InvoiceDate = new DateTime(2027, 1, 6), TotalAmount = 16500,
            AcademicYear = new AcademicYear { Name = "2027", Abbreviation = "2027" }, Session = new Session { SessionName = "Term 1", Abbreviation = "T1" },
            Items = { Item(5, "Tuition", 1, 10500), Item(6, "Meals", 3, 6000) }
        };

        private static Payment Pay(PaymentType type, DateTime date, decimal amount, int invoiceId, params (int Item, decimal Amount)[] to) => new()
        {
            ReceiptNumber = "R", PaymentType = type, PaymentDate = date, Amount = amount, StudentInvoiceId = invoiceId,
            Allocations = to.Select(t => new PaymentAllocation { StudentInvoiceItemId = t.Item, Amount = t.Amount }).ToList()
        };

        private static string Text(IEnumerable<FeesOwedBreakdown.Line> lines) =>
            string.Join("; ", lines.Select(l => $"{l.Label}={l.Amount:0.##}"));

        [Fact]
        public void Opening_balance_is_listed_by_period_oldest_first() =>
            Assert.Equal("2025=119150; Term 1 2026=17900; Term 2 2026=23900; Term 3 2026=23900",
                Text(FeesOwedBreakdown.Of(new[] { Opening() }, Array.Empty<Payment>(), Year2027, 184850)));

        [Fact]
        public void A_payment_in_the_term_changes_what_is_still_owed_not_what_was_brought_forward()
        {
            var pay = new[] { Pay(PaymentType.Receipt, new DateTime(2027, 1, 8), 125000, 1, (1, 119150), (2, 5850)) };
            Assert.Equal("2025=119150; Term 1 2026=17900; Term 2 2026=23900; Term 3 2026=23900",
                Text(FeesOwedBreakdown.Of(new[] { Opening() }, pay, Year2027, 184850)));
            Assert.Equal("2025=0; Term 1 2026=12050; Term 2 2026=23900; Term 3 2026=23900",
                Text(FeesOwedBreakdown.Of(new[] { Opening() }, pay, null, 59850)));
        }

        [Fact]
        public void A_later_term_brings_forward_the_unpaid_part_of_an_ordinary_invoice()
        {
            var pay = new[] { Pay(PaymentType.Receipt, new DateTime(2027, 2, 1), 12000, 2, (5, 10500), (6, 1500)) };
            Assert.Equal("Term 1 2027=4500; 2025=119150; Term 1 2026=17900; Term 2 2026=23900; Term 3 2026=23900".Split("; ").OrderBy(x => x),
                Text(FeesOwedBreakdown.Of(new[] { Opening(), Term1() }, pay, new DateTime(2027, 4, 26), 189350)).Split("; ").OrderBy(x => x));
            Assert.Equal("Term 1 2027", FeesOwedBreakdown.Of(new[] { Term1(), Opening() }, pay, null, 189350).Last().Label);
        }

        [Fact]
        public void Money_not_matched_to_a_line_shows_on_its_own_so_the_lines_add_up()
        {
            var pay = new[] { Pay(PaymentType.Receipt, new DateTime(2027, 1, 8), 20000, 2, (5, 10500), (6, 6000)) };
            Assert.Equal("Term 1 2027=0; Paid in advance=-3500", Text(FeesOwedBreakdown.Of(new[] { Term1() }, pay, null, -3500)));
        }

        [Fact]
        public void A_debit_note_is_owed_with_its_invoice_and_cleared_by_what_is_paid_beyond_the_lines()
        {
            var note = Pay(PaymentType.DebitNote, new DateTime(2027, 1, 9), 1000, 2);
            Assert.Equal("Term 1 2027=17500", Text(FeesOwedBreakdown.Of(new[] { Term1() }, new[] { note }, null, 17500)));
            Assert.Equal("Term 1 2027=16500", Text(FeesOwedBreakdown.Of(new[] { Term1() }, new[] { note }, new DateTime(2027, 1, 9), 16500)));
            var full = Pay(PaymentType.Receipt, new DateTime(2027, 1, 10), 17500, 2, (5, 10500), (6, 6000));
            Assert.Equal("Term 1 2027=0", Text(FeesOwedBreakdown.Of(new[] { Term1() }, new[] { note, full }, null, 0)));
        }

        [Fact]
        public void A_debit_note_on_an_opening_balance_shows_on_its_own() =>
            Assert.Equal("2025=119150; Term 1 2026=17900; Term 2 2026=23900; Term 3 2026=23900; Other charges and adjustments=1000",
                Text(FeesOwedBreakdown.Of(new[] { Opening() }, new[] { Pay(PaymentType.DebitNote, new DateTime(2027, 1, 9), 1000, 1) }, null, 185850)));

        [Fact]
        public void A_credit_note_puts_the_payment_back_on_the_lines_it_had_paid()
        {
            var pay = new[]
            {
                Pay(PaymentType.Receipt, new DateTime(2027, 1, 8), 16500, 2, (5, 10500), (6, 6000)),
                Pay(PaymentType.CreditNote, new DateTime(2027, 1, 9), 16500, 2)
            };
            Assert.Equal("Term 1 2027=16500", Text(FeesOwedBreakdown.Of(new[] { Term1() }, pay, null, 16500)));
        }
    }
}
