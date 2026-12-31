using SchoolWebApp.Core.Entities.Finance;

namespace SchoolWebApp.API.Services
{
    /// <summary>
    /// What a student's balance is made of: how much is still owed for each term
    /// (or year) on a given day. An invoice counts towards its own term. An opening
    /// balance invoice belongs to no term - its lines say which one they are from
    /// ("Balance b/f: Term 1 2026"). The lines always add up to the balance given:
    /// money not matched to an invoice line shows on a line of its own.
    /// </summary>
    public static class FeesOwedBreakdown
    {
        public const string OpeningPrefix = "Balance b/f: ";
        public const string PaidAhead = "Paid in advance";
        public const string Other = "Other charges and adjustments";

        public sealed record Line(string Label, decimal Amount);

        /// <param name="invoices">The student's invoices (not cancelled), with items, their fee categories, year and term.</param>
        /// <param name="payments">The student's approved payments and notes, with their allocations.</param>
        /// <param name="before">Only what happened before this day; null for everything.</param>
        /// <param name="balance">The balance the lines must add up to.</param>
        public static List<Line> Of(IEnumerable<StudentInvoice> invoices, IEnumerable<Payment> payments, DateTime? before, decimal balance)
        {
            bool Counts(DateTime d) => before == null || d.Date < before.Value.Date;
            var counted = payments.Where(p => Counts(p.PaymentDate)).ToList();
            var paid = counted.Where(p => p.PaymentType == PaymentType.Receipt).SelectMany(p => p.Allocations)
                .GroupBy(a => a.StudentInvoiceItemId).ToDictionary(g => g.Key, g => g.Sum(a => a.Amount));

            var rows = new List<(string Label, DateTime Date, int Rank, decimal Owed)>();
            foreach (var inv in invoices.Where(i => Counts(i.InvoiceDate)))
            {
                var invoicePaid = inv.Items.Sum(it => paid.GetValueOrDefault(it.Id));
                // A credit note takes payment back off the lines it had paid, in proportion - as approving one does.
                var returned = Math.Min(invoicePaid, counted
                    .Where(p => p.PaymentType == PaymentType.CreditNote && p.StudentInvoiceId == inv.Id).Sum(p => p.Amount));
                foreach (var it in inv.Items)
                {
                    var itemPaid = paid.GetValueOrDefault(it.Id);
                    if (invoicePaid > 0) itemPaid -= returned * itemPaid / invoicePaid;
                    rows.Add((LabelOf(inv, it), inv.InvoiceDate, it.FeeCategory?.Rank ?? 0, it.Amount - it.Discount - itemPaid));
                }
            }

            var lines = rows.GroupBy(r => r.Label)
                .Select(g => (Line: new Line(g.Key, Math.Round(g.Sum(r => r.Owed), 2)), Date: g.Min(r => r.Date), Rank: g.Min(r => r.Rank)))
                .OrderBy(g => g.Date).ThenBy(g => g.Rank)
                .Select(g => g.Line).ToList();
            var rest = Math.Round(balance - lines.Sum(l => l.Amount), 2);
            if (rest != 0) lines.Add(new Line(rest < 0 ? PaidAhead : Other, rest));
            return lines;
        }

        private static string LabelOf(StudentInvoice inv, StudentInvoiceItem item)
        {
            var category = item.FeeCategory?.Name ?? "";
            if (category.StartsWith(OpeningPrefix)) return category[OpeningPrefix.Length..];
            var year = inv.AcademicYear?.Name;
            var label = string.Join(" ", new[] { inv.Session?.SessionName, year }.Where(s => !string.IsNullOrEmpty(s)));
            return label.Length > 0 ? label : inv.InvoiceNumber;
        }
    }
}
