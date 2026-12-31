using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Project.Infrastructure.Data;
using SchoolWebApp.API.Licensing;
using SchoolWebApp.API.Security;
using SchoolWebApp.Core.DTOs.Payroll;
using SchoolWebApp.Core.Entities.Elections;
using SchoolWebApp.Core.Entities.Payroll;
using SchoolWebApp.Core.Interfaces.IRepositories;

namespace SchoolWebApp.API.Controllers
{
    /// <summary>
    /// The extra tabs on a student's and a staff member's page, drawn from the
    /// modules the school has: exam results, leadership and activities (with
    /// elections), duties, and payslips.
    /// </summary>
    [Authorize]
    [ApiController]
    [Route("api/profiles")]
    public class ProfilesController : ControllerBase
    {
        // Payroll officers (who may open anyone's payslips) hold this menu.
        private const string PayrollMenu = "/payroll/periods";

        private readonly ApplicationDbContext _db;
        private readonly LicenceService _licence;
        private readonly IUnitOfWork _unitOfWork;
        private readonly IMapper _mapper;

        private readonly SchoolWebApp.API.Services.P9Service _p9;

        public ProfilesController(ApplicationDbContext db, LicenceService licence, IUnitOfWork unitOfWork, IMapper mapper,
            SchoolWebApp.API.Services.P9Service p9)
        {
            _p9 = p9;
            _db = db;
            _licence = licence;
            _unitOfWork = unitOfWork;
            _mapper = mapper;
        }

        private Task<bool> Has(string module) => _licence.HasModuleAsync(module, Request.Host.Host);

        // GET api/profiles/students/12/academics - every exam the student sat, newest term first and within a
        // term in exam-type order, with each subject's mark (the page filters by year and term)
        [HttpGet("students/{id:int}/academics")]
        [RequiresModule(AppModules.Academics)]
        public async Task<IActionResult> StudentAcademics(int id) =>
            Ok((await AcademicsForAsync(new List<int> { id }, null)).GetValueOrDefault(id) ?? new List<object>());

        // GET api/profiles/classes/7/academics - the same for every learner in a class, for the
        // class's year (Exam Results > Year Progress: one learner on screen, or all printed)
        [HttpGet("classes/{classId:int}/academics")]
        [RequiresModule(AppModules.Academics)]
        [RequiresMenu(MenuGroup.Academics)]
        public async Task<IActionResult> ClassAcademics(int classId)
        {
            var cls = await _db.SchoolClasses.AsNoTracking().FirstOrDefaultAsync(c => c.Id == classId);
            if (cls == null) return NotFound();
            var learners = (await _db.StudentClasses.AsNoTracking()
                    .Where(sc => sc.SchoolClassId == classId && sc.Student!.Status == SchoolWebApp.Core.Entities.Enums.Status.Active)
                    .Select(sc => new { sc.StudentId, sc.Student!.FullName, sc.Student.UPI })
                    .ToListAsync())
                .GroupBy(x => x.StudentId).Select(g => g.First())
                .OrderBy(x => x.FullName).ToList();
            var byStudent = await AcademicsForAsync(learners.Select(l => l.StudentId).ToList(), cls.AcademicYearId);
            return Ok(learners.Select(l => new
            {
                l.StudentId,
                Name = l.FullName,
                Upi = l.UPI,
                Exams = byStudent.GetValueOrDefault(l.StudentId) ?? new List<object>()
            }));
        }

        // Every exam each student sat (in one year, or all), newest term first and within a term in
        // exam-type order, each subject's mark and grade, the mean and its grade, and the class mean.
        private async Task<Dictionary<int, List<object>>> AcademicsForAsync(List<int> studentIds, int? academicYearId)
        {
            var rows = await _db.ExamResults.AsNoTracking()
                .Where(r => studentIds.Contains(r.StudentId))
                .Where(r => academicYearId == null || r.Exam!.SchoolExam!.Session!.AcademicYearId == academicYearId)
                .Select(r => new
                {
                    r.StudentId,
                    r.Exam!.SchoolExamId,
                    ExamName = r.Exam.SchoolExam!.ExamType!.Name,
                    ExamTypeRank = r.Exam.SchoolExam.ExamType.Rank,
                    r.Exam.SchoolExam.SessionId,
                    SessionStart = r.Exam.SchoolExam.Session!.StartDate,
                    r.Exam.SchoolExam.Session.AcademicYearId,
                    r.Exam.SchoolExam.Session.CurriculumId,
                    r.Exam.SchoolExam.Description,
                    Session = r.Exam.SchoolExam.Session.SessionName,
                    Year = r.Exam.SchoolExam.Session.AcademicYear!.Name,
                    r.Exam.SchoolExam.ExamStartDate,
                    r.Exam.SchoolExam.IsReleased,
                    r.Exam.SchoolClassId,
                    ClassName = r.Exam.SchoolClass!.Name,
                    r.Exam.SchoolClass.LearningLevel!.EducationLevelId,
                    Subject = r.Exam.Subject!.Name,
                    SubjectRank = r.Exam.Subject.Rank,
                    r.Exam.ExamMark,
                    r.Score
                })
                .ToListAsync();

            // Each exam's class mean (the mean of every classmate's subject average), to compare against.
            var examClass = rows.Select(r => new { r.SchoolExamId, r.SchoolClassId }).Distinct().ToList();
            var schoolExamIds = examClass.Select(e => e.SchoolExamId).ToList();
            var classIds = examClass.Select(e => e.SchoolClassId).Distinct().ToList();
            var classRows = await _db.ExamResults.AsNoTracking()
                .Where(r => schoolExamIds.Contains(r.Exam!.SchoolExamId) && classIds.Contains(r.Exam.SchoolClassId))
                .Select(r => new { r.Exam!.SchoolExamId, r.Exam.SchoolClassId, r.StudentId, r.Score, r.Exam.ExamMark })
                .ToListAsync();
            var classMeans = classRows
                .Where(r => examClass.Any(e => e.SchoolExamId == r.SchoolExamId && e.SchoolClassId == r.SchoolClassId))
                .GroupBy(r => r.SchoolExamId)
                .ToDictionary(g => g.Key, g => Math.Round(g.GroupBy(r => r.StudentId)
                    .Average(st => st.Average(r => r.Score / (r.ExamMark > 0 ? r.ExamMark : 100) * 100.0)), 1));

            // Grades as on the report form: the education level's exam grading (Grading settings
            // ExamResults:{level}, else ExamResults, else 4-Point), a percentage falling in a grade's band.
            var gradingSettings = await _db.GlobalSettings.AsNoTracking().Where(x => x.Module == "Grading")
                .ToDictionaryAsync(x => x.SettingKey, x => x.SettingValue);
            var grades = await _db.Grades.AsNoTracking().OrderBy(gr => gr.Rank).ToListAsync();
            string CategoryFor(int levelId) =>
                gradingSettings.GetValueOrDefault($"ExamResults:{levelId}") is { Length: > 0 } own ? own
                : gradingSettings.GetValueOrDefault("ExamResults") is { Length: > 0 } all ? all : "4-Point";
            (string? Abbr, string? Name) GradeFor(double percent, int levelId)
            {
                var category = CategoryFor(levelId);
                // The highest band the mark reaches, so a mark between two whole-number bands (62.6 between
                // 50-62 and 63-74) takes the lower one rather than none.
                var g = grades.Where(gr => gr.Category == category && percent >= gr.MinScore)
                    .OrderByDescending(gr => gr.MinScore).FirstOrDefault();
                return (g?.Abbr, g?.Name);
            }

            return rows.GroupBy(r => r.StudentId).ToDictionary(st => st.Key, st => st.GroupBy(r => r.SchoolExamId).Select(g =>
            {
                var f = g.First();
                var subjects = g.Select(r =>
                {
                    var outOf = r.ExamMark > 0 ? r.ExamMark : 100;
                    var percent = Math.Round(r.Score / outOf * 100.0, 1);
                    var grade = GradeFor(percent, r.EducationLevelId);
                    return new { r.Subject, r.SubjectRank, Score = r.Score, OutOf = outOf, Percent = percent, Grade = grade.Abbr, GradeName = grade.Name };
                }).OrderBy(s => s.SubjectRank).ThenBy(s => s.Subject).ToList();
                return new
                {
                    SchoolExamId = g.Key,
                    Name = string.IsNullOrWhiteSpace(f.Description) ? f.ExamName : $"{f.ExamName} - {f.Description}",
                    f.SessionId,
                    f.Session,
                    f.AcademicYearId,
                    f.Year,
                    f.SessionStart,
                    f.ExamTypeRank,
                    StartDate = f.ExamStartDate,
                    Released = f.IsReleased,
                    f.SchoolClassId,
                    f.CurriculumId,
                    f.ClassName,
                    Mean = subjects.Count == 0 ? 0 : Math.Round(subjects.Average(s => s.Percent), 1),
                    MeanGrade = subjects.Count == 0 ? null : GradeFor(Math.Round(subjects.Average(s => s.Percent), 1), f.EducationLevelId).Abbr,
                    MeanGradeName = subjects.Count == 0 ? null : GradeFor(Math.Round(subjects.Average(s => s.Percent), 1), f.EducationLevelId).Name,
                    ClassMean = classMeans.TryGetValue(g.Key, out var cm) ? cm : (double?)null,
                    Subjects = subjects
                };
            }).OrderByDescending(e => e.SessionStart).ThenBy(e => e.ExamTypeRank).ThenBy(e => e.StartDate).Cast<object>().ToList());
        }

        // GET api/profiles/students/12/fees - what the student's fee printouts need: their class,
        // invoices with items, receipts, and the fee structures for their grade this year
        [HttpGet("students/{id:int}/fees")]
        [RequiresModule(AppModules.Finance)]
        [RequiresMenu(MenuGroup.Finance)]
        public async Task<IActionResult> StudentFees(int id)
        {
            var student = await _db.Students.AsNoTracking().Where(st => st.Id == id)
                .Select(st => new { st.Id, st.FullName, st.UPI }).FirstOrDefaultAsync();
            if (student == null) return NotFound();
            // The student's latest class (its year and grade pick the fee structures).
            var place = await _db.StudentClasses.AsNoTracking().Where(sc => sc.StudentId == id)
                .OrderByDescending(sc => sc.SchoolClass!.AcademicYear!.StartDate).ThenByDescending(sc => sc.Id)
                .Select(sc => new
                {
                    ClassName = sc.SchoolClass!.Name,
                    sc.SchoolClass.LearningLevelId,
                    sc.SchoolClass.AcademicYearId,
                    Year = sc.SchoolClass.AcademicYear!.Name
                })
                .FirstOrDefaultAsync();

            var invoices = (await _db.StudentInvoices.AsNoTracking()
                    .Where(i => i.StudentId == id && i.Status != SchoolWebApp.Core.Entities.Finance.InvoiceStatus.Cancelled)
                    .Select(i => new
                    {
                        i.Id,
                        Number = i.InvoiceNumber,
                        Date = i.InvoiceDate,
                        i.DueDate,
                        Year = i.AcademicYear!.Name,
                        Session = i.Session != null ? i.Session.SessionName : null,
                        i.Description,
                        Status = i.Status.ToString(),
                        Total = i.TotalAmount,
                        Discount = i.DiscountAmount,
                        Paid = i.PaidAmount,
                        Items = i.Items.Select(it => new
                        {
                            Category = it.FeeCategory!.Name,
                            it.Description,
                            it.Amount,
                            it.Discount,
                            Paid = it.PaidAmount
                        }).ToList()
                    })
                    .ToListAsync())
                .OrderByDescending(i => i.Date)
                .Select(i => new { i.Id, i.Number, i.Date, i.DueDate, i.Year, i.Session, i.Description, i.Status, i.Total, i.Discount, i.Paid,
                    Balance = i.Total - i.Discount - i.Paid, i.Items })
                .ToList();

            var receipts = (await _db.Payments.AsNoTracking()
                .Where(p => p.StudentId == id && p.PaymentType == SchoolWebApp.Core.Entities.Finance.PaymentType.Receipt
                    && p.ApprovalStatus == SchoolWebApp.Core.Entities.Finance.PaymentApprovalStatus.Approved)
                .OrderByDescending(p => p.PaymentDate)
                .Select(p => new
                {
                    p.Id,
                    Number = p.ReceiptNumber,
                    Date = p.PaymentDate,
                    p.Amount,
                    Method = p.PaymentMethod.ToString(),
                    Reference = p.TransactionReference,
                    p.Description,
                    p.PaidBy,
                    p.ReceiptGroup,
                    InvoiceNumber = p.StudentInvoice != null ? p.StudentInvoice.InvoiceNumber : null
                })
                .ToListAsync())
                // One payment put on several invoices is one receipt, with a line for each.
                .GroupBy(p => p.ReceiptGroup ?? $"#{p.Id}")
                .Select(g =>
                {
                    var lines = g.OrderBy(p => p.Id).ToList();
                    var p = lines[0];
                    return new
                    {
                        p.Id,
                        Number = p.ReceiptGroup ?? p.Number,
                        p.Date,
                        Amount = lines.Sum(l => l.Amount),
                        p.Method,
                        p.Reference,
                        p.Description,
                        p.PaidBy,
                        InvoiceNumber = string.Join(", ", lines.Select(l => l.InvoiceNumber).Where(n => n != null)),
                        Lines = lines.Select(l => new { l.InvoiceNumber, l.Amount }).ToList()
                    };
                })
                .ToList();

            var structures = place == null ? new List<object>() : (await _db.FeeStructures.AsNoTracking()
                    .Where(fs => fs.IsActive && fs.AcademicYearId == place.AcademicYearId
                        && (fs.LearningLevelId == null || fs.LearningLevelId == place.LearningLevelId))
                    .Select(fs => new
                    {
                        fs.Id,
                        fs.Name,
                        Year = fs.AcademicYear!.Name,
                        Session = fs.Session != null ? fs.Session.SessionName : null,
                        SessionStart = fs.Session != null ? fs.Session.StartDate : (DateTime?)null,
                        fs.Description,
                        Items = fs.Items.Select(it => new { Category = it.FeeCategory!.Name, it.Amount, Mandatory = it.IsMandatory }).ToList()
                    })
                    .ToListAsync())
                .OrderBy(fs => fs.SessionStart ?? DateTime.MinValue)
                .Select(fs => (object)new { fs.Id, fs.Name, fs.Year, fs.Session, fs.Description, fs.Items, Total = fs.Items.Sum(it => it.Amount) })
                .ToList();

            return Ok(new
            {
                Student = new { student.Id, Name = student.FullName, Upi = student.UPI, place?.ClassName, place?.Year },
                Invoices = invoices,
                Receipts = receipts,
                FeeStructures = structures
            });
        }

        // GET api/profiles/students/12/activities - class roles, responsibilities, co-curricular and elections
        [HttpGet("students/{id:int}/activities")]
        public async Task<IActionResult> StudentActivities(int id)
        {
            var classRoles = await ClassRolesAsync(id);
            var academics = await Has(AppModules.Academics);

            var responsibilities = !academics ? new List<object>() : (await _db.StudentResponsibilities.AsNoTracking()
                .Where(r => r.StudentId == id)
                .Select(r => new
                {
                    Year = r.AcademicYear!.Name,
                    Name = r.ResponsibilitySocialSkill!.Name,
                    r.ResponsibilitySocialSkill.Category,
                    r.Description
                })
                .ToListAsync()).OrderByDescending(r => r.Year).Cast<object>().ToList();

            var coCurricular = !academics ? new List<object>() : (await _db.StudentCoCurriculumActivities.AsNoTracking()
                .Where(a => a.StudentId == id)
                .Select(a => new { Name = a.CoCurriculumActivity!.Name, a.Description })
                .ToListAsync()).Cast<object>().ToList();

            var elections = new List<object>();
            if (await Has(AppModules.Elections))
            {
                var stood = await _db.ElectionCandidates.AsNoTracking()
                    .Where(c => c.StudentId == id || c.RunningMateStudentId == id)
                    .Select(c => new
                    {
                        Election = c.ElectionContest!.ElectionPosition!.Election!.Name,
                        Stage = c.ElectionContest.ElectionPosition.Election.Stage,
                        Year = c.ElectionContest.ElectionPosition.Election.AcademicYear!.Name,
                        Position = c.ElectionContest.ElectionPosition.Name,
                        Race = c.ElectionContest.Name,
                        RunningMateTitle = c.ElectionContest.ElectionPosition.RunningMateTitle,
                        AsRunningMate = c.RunningMateStudentId == id,
                        Partner = c.RunningMateStudentId == id ? c.Student!.FullName : c.RunningMateStudent!.FullName,
                        c.Status,
                        c.IsElected,
                        c.Votes
                    })
                    .ToListAsync();
                elections = stood.Select(c =>
                {
                    var declared = c.Stage == ElectionStage.Declared;
                    return (object)new
                    {
                        c.Election,
                        c.Year,
                        Position = c.AsRunningMate ? c.RunningMateTitle ?? c.Position : c.Position,
                        c.Race,
                        c.AsRunningMate,
                        c.Partner,
                        Outcome = c.Status == CandidateStatus.Rejected ? "Nomination rejected"
                            : c.Status == CandidateStatus.Withdrawn ? "Withdrew"
                            : c.Status == CandidateStatus.Nominated ? "Nominated"
                            : !declared ? "Candidate"
                            : c.IsElected ? "Elected" : "Not elected",
                        Elected = declared && c.IsElected,
                        Votes = declared ? c.Votes : (int?)null
                    };
                }).ToList();
            }

            return Ok(new { ClassRoles = classRoles, Responsibilities = responsibilities, CoCurricular = coCurricular, Elections = elections });
        }

        // GET api/profiles/staff/5/duties - class roles, and polling stations run as returning officer
        [HttpGet("staff/{id:int}/duties")]
        public async Task<IActionResult> StaffDuties(int id)
        {
            var classRoles = await ClassRolesAsync(id);
            var stations = new List<object>();
            if (await Has(AppModules.Elections))
            {
                stations = (await _db.ElectionStations.AsNoTracking()
                    .Where(s => s.OfficerUser != null && s.OfficerUser.PersonId == id)
                    .Select(s => new { Election = s.Election!.Name, Year = s.Election.AcademicYear!.Name, Station = s.Name, s.Election.Stage })
                    .ToListAsync())
                    .OrderByDescending(s => s.Year)
                    .Select(s => (object)new { s.Election, s.Year, s.Station, Stage = s.Stage.ToString() })
                    .ToList();
            }
            return Ok(new { ClassRoles = classRoles, Stations = stations });
        }

        // GET api/profiles/staff/5/payslips - the staff member's payslips, newest first.
        // They see their own once the payroll is approved; payroll officers see all.
        [HttpGet("staff/{id:int}/payslips")]
        [RequiresModule(AppModules.Payroll)]
        public async Task<IActionResult> StaffPayslips(int id)
        {
            var (self, officer) = await PayAccessAsync(id);
            if (!self && !officer) return Forbid();
            var list = await _db.Payslips.AsNoTracking()
                .Where(p => p.StaffDetailsId == id)
                .Where(p => officer || p.PayrollPeriod!.Status == PayrollPeriodStatus.Approved || p.PayrollPeriod.Status == PayrollPeriodStatus.Posted)
                .OrderByDescending(p => p.PayrollPeriod!.Year).ThenByDescending(p => p.PayrollPeriod!.Month)
                .Select(p => new
                {
                    p.Id,
                    p.PayrollPeriodId,
                    Period = p.PayrollPeriod!.Name,
                    p.PayrollPeriod.Month,
                    p.PayrollPeriod.Year,
                    Status = p.PayrollPeriod.Status.ToString(),
                    p.GrossPay,
                    p.TotalDeductions,
                    p.NetPay
                })
                .ToListAsync();
            return Ok(list);
        }

        // GET api/profiles/staff/5/payslips/31 - one payslip in full, for printing
        [HttpGet("staff/{id:int}/payslips/{payslipId:int}")]
        [RequiresModule(AppModules.Payroll)]
        public async Task<IActionResult> StaffPayslip(int id, int payslipId)
        {
            var (self, officer) = await PayAccessAsync(id);
            if (!self && !officer) return Forbid();
            var payslip = await _unitOfWork.Payslips.GetByIdFull(payslipId);
            if (payslip == null || payslip.StaffDetailsId != id) return NotFound();
            var released = payslip.PayrollPeriod!.Status is PayrollPeriodStatus.Approved or PayrollPeriodStatus.Posted;
            if (!officer && !released) return NotFound();
            return Ok(_mapper.Map<PayslipDto>(payslip));
        }

        // GET api/profiles/staff/5/p9 - the years whose P9 tax card the staff member can take: years that
        // have ended with every payroll in them approved. The current year's is not final until then.
        [HttpGet("staff/{id:int}/p9")]
        [RequiresModule(AppModules.Payroll)]
        public async Task<IActionResult> StaffP9Years(int id)
        {
            var (self, officer) = await PayAccessAsync(id);
            if (!self && !officer) return Forbid();
            return Ok(await _p9.ClosedYearsAsync(id));
        }

        // GET api/profiles/staff/5/p9/2025 - the P9 tax card for one closed year
        [HttpGet("staff/{id:int}/p9/{year:int}")]
        [RequiresModule(AppModules.Payroll)]
        public async Task<IActionResult> StaffP9(int id, int year)
        {
            var (self, officer) = await PayAccessAsync(id);
            if (!self && !officer) return Forbid();
            if (!(await _p9.ClosedYearsAsync(id)).Contains(year)) return NotFound();
            var card = (await _p9.BuildAsync(year, id)).FirstOrDefault();
            return card == null ? NotFound() : Ok(card);
        }

        // Class leadership roles a student or staff member has held, newest year first.
        private async Task<List<object>> ClassRolesAsync(int personId) =>
            (await _db.SchoolClassLeaders.AsNoTracking()
                .Where(l => l.PersonId == personId)
                .Select(l => new
                {
                    Year = l.SchoolClass!.AcademicYear!.Name,
                    ClassName = l.SchoolClass.Name,
                    Role = l.ClassLeadershipRole!.Name,
                    l.Description
                })
                .ToListAsync())
                .OrderByDescending(l => l.Year)
                .Cast<object>()
                .ToList();

        // Self: the signed-in user is this staff member. Officer: a super administrator
        // or a role holding the payroll menu.
        private async Task<(bool Self, bool Officer)> PayAccessAsync(int staffId)
        {
            var userIdClaim = User.FindFirst("userid")?.Value;
            if (!int.TryParse(userIdClaim, out var userId)) return (false, false);
            var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
            var self = user?.PersonId == staffId;
            var roles = User.FindAll(System.Security.Claims.ClaimTypes.Role).Select(c => c.Value).ToList();
            // Not administrators as such: only super administrators and roles given Payroll.
            var officer = roles.Contains("SuperAdministrator")
                || await _db.MenuPermissions.AnyAsync(p => p.MenuPath == PayrollMenu && roles.Contains(p.RoleId));
            return (self, officer);
        }
    }
}
