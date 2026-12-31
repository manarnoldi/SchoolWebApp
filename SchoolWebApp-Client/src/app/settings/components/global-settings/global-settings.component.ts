import {Component, OnInit} from '@angular/core';
import {BreadCrumb} from '@/core/models/bread-crumb';
import {ToastrService} from 'ngx-toastr';
import {GlobalSettingService} from '../../services/global-setting.service';
import {ExamTypeService} from '@/cbe/exams/services/exam-type.service';
import {AccountService} from '@/finance/services/finance-services';
import {CurriculumService} from '@/academics/services/curriculum.service';
import {EducationLevelService} from '@/school/services/education-level.service';
import {forkJoin} from 'rxjs';
import Swal from 'sweetalert2';
import {AppModule, LicenceService} from '@/core/services/licence.service';

// The paid module each settings section belongs to; the rest are core.
const SECTION_MODULES: {[section: string]: AppModule} = {
    Finance: 'Finance',
    Payroll: 'Payroll',
    Communications: 'Communications',
    TeachingDocuments: 'Academics',
    Grading: 'Academics',
    ReportForm: 'Academics',
    Elections: 'Elections'
};

@Component({
    selector: 'app-global-settings',
    templateUrl: './global-settings.component.html',
    styleUrl: './global-settings.component.scss'
})
export class GlobalSettingsComponent implements OnInit {
    breadcrumbs: BreadCrumb[] = [
        {link: ['/'], title: 'Dashboard'},
        {link: ['/settings/global-settings'], title: 'Global Settings'}
    ];
    dashboardTitle = 'Global Settings';

    // One section open at a time; the first opens on arrival.
    openModule: string | null = 'General';

    isModuleExpanded = (m: any): boolean => this.openModule === m.name;

    toggleModule = (m: any) => {
        this.openModule = this.openModule === m.name ? null : m.name;
    };

    // Settings changed since the last save, in one section or in all of them.
    isChanged = (module: string, key: string): boolean => {
        let k = module + '.' + key;
        return (this.settingValues[k] || '') !== (this.originalValues[k] || '');
    };

    changedCount = (m?: any): number =>
        (m ? [m] : this.modules).reduce((n: number, mod: any) =>
            n + mod.settings.filter((s: any) => this.isChanged(mod.name, s.key)).length, 0);

    modules = [
        {
            name: 'General',
            title: 'General Dashboard Settings',
            color: 'primary',
            icon: 'fas fa-cog',
            settings: [
                {key: 'TodoListPageSize', label: 'Todo List Items on Dashboard', type: 'select', options: [
                    {value: '2', label: '2 items'},
                    {value: '3', label: '3 items'},
                    {value: '4', label: '4 items'},
                    {value: '5', label: '5 items'},
                    {value: '6', label: '6 items'},
                    {value: '8', label: '8 items'},
                    {value: '10', label: '10 items'}
                ], description: 'Number of todo list items displayed per page on the dashboard'},
                {key: 'UpcomingEventsCount', label: 'Upcoming Events on Dashboard', type: 'select', options: [
                    {value: '2', label: '2 events'},
                    {value: '3', label: '3 events'},
                    {value: '4', label: '4 events'},
                    {value: '5', label: '5 events'},
                    {value: '6', label: '6 events'},
                    {value: '8', label: '8 events'},
                    {value: '10', label: '10 events'}
                ], description: 'Number of upcoming events displayed on the dashboard'},
                {key: 'ShowTopStudent', label: 'Show Top Student on Dashboard', type: 'boolean', description: 'Show the name of the top student in the class exam performance summary on the dashboard'},
                {key: 'CurrentExamType', label: 'Current Exam Type for Dashboard', type: 'select', options: [], description: 'The exam type shown by default on the dashboard class exam performance summary'},
                {key: 'AverageCalculation', label: 'Average Calculation Method', type: 'select', options: [
                    {value: 'students_with_scores', label: 'Students who did the exam only'},
                    {value: 'all_allocated_students', label: 'All students allocated to the subject/class'}
                ], description: 'How class averages are computed: count only students with scores, or include all allocated students (absent students count as 0)'},
                {key: 'RequireAbsenceReason', label: 'Require Reason for Absence', type: 'boolean', description: 'When enabled, a remark/reason is required for every absent record in both student and staff attendance. When disabled, absences can be saved without a remark.'},
                {key: 'DepartmentCodePrefix', label: 'Department Code Prefix', type: 'text', description: 'Prefix used when auto-generating department codes (e.g. DEPT produces DEPT001, DEPT002). Default: DEPT.'},
                {key: 'BudgetMasterCodePrefix', label: 'Budget Plan Code Prefix', type: 'text', description: 'Prefix used when auto-generating budget plan codes (e.g. BUD produces BUD001). Default: BUD.'},
                {key: 'ApprovalEditLockPolicy', label: 'Approval Edit Lock Policy', type: 'select', options: [
                    {value: 'Strict', label: 'Strict - lock as soon as the request is submitted'},
                    {value: 'AfterFirstApproval', label: 'Lenient - allow edits until the first step is approved'}
                ], description: 'Strict locks the record as soon as it is submitted. Lenient keeps it editable until the first approval step is approved. Approved records are always locked.'}
            ]
        },
        {
            name: 'Finance',
            title: 'Finance Settings',
            color: 'info',
            icon: 'fas fa-coins',
            settings: [
                {key: 'AccountingPeriod', label: 'Accounting Period', type: 'select', options: [
                    {value: 'Termly', label: 'Termly - close the books at the end of each term'},
                    {value: 'Yearly', label: 'Yearly - close the books at the end of each academic year'}
                ], description: 'How often the books are closed (Finance > Expenses & Accounts > Accounting Periods). A term runs from its first day to the day before the next term, so the holiday after it belongs to it. Closing moves the period\'s surplus to Retained Earnings and locks it.'},
                {key: 'RetainedEarningsAccountId', label: 'Retained Earnings Account', type: 'account', description: 'Equity account each closed period\'s income less expenses is moved to (e.g. 3100 Retained Earnings).'},
                {key: 'PaymentApportionMode', label: 'Payment Apportioning Mode', type: 'select', options: [
                    {value: 'auto', label: 'Auto (by fee category priority/rank)'},
                    {value: 'manual', label: 'Manual (finance officer allocates)'}
                ], description: 'How payments are allocated to individual invoice items. Auto mode distributes by fee category rank (lowest rank = highest priority). Manual mode lets the finance officer enter amounts per item.'},
                {key: 'AutoPostInvoiceJournal', label: 'Auto-Post Invoice Journal', type: 'boolean', description: 'Automatically create a journal entry (Debit Debtors, Credit Income) when a student invoice is created.'},
                {key: 'AutoPostPaymentJournal', label: 'Auto-Post Payment Journal', type: 'boolean', description: 'Automatically create a journal entry (Debit Bank/Cash, Credit Debtors) when a payment is received.'},
                {key: 'PayrollJournalMode', label: 'Payroll Journal', type: 'select', options: [
                    {value: 'draft', label: 'Draft for review (recommended)'},
                    {value: 'auto', label: 'Post automatically on approval'},
                    {value: 'off', label: 'Off - post manually'}
                ], description: 'What approving a payroll does in the ledger. Draft for review creates the journal with every figure filled in, waiting under Journal Entries for finance to check, adjust (for example split salaries between teaching and non-teaching accounts) and approve. Post automatically puts it straight into the ledger. Off creates nothing.'},
                {key: 'DebtorsAccountId', label: 'Student Debtors Account', type: 'account', description: 'Asset account for student receivables (e.g. 1200 Student Debtors).'},
                {key: 'CashAccountId', label: 'Default Cash/Bank Account', type: 'account', description: 'Default asset account for receiving fee payments (e.g. 1100 Cash at Hand).'},
                {key: 'DebitNoteIncomeAccountId', label: 'Debit Note Income Account', type: 'account', description: 'Income account credited when a debit note (an extra charge on an invoice) is approved (e.g. 4060 Other Fee Income).'},
                {key: 'SponsorAdvancesAccountId', label: 'Sponsor Advances Account', type: 'account', description: 'Liability account holding sponsor money not yet applied to student invoices (e.g. 2300 Sponsor Advances). It goes onto the invoices as more of the sponsor pledges fall due.'},
                {key: 'SalaryExpenseAccountId', label: 'Default Salary Expense Account', type: 'account', description: 'Fallback only. Salaries are charged to the expense account set on each staff category (Settings > Dropdowns > Staff Categories), so teaching and non-teaching pay stay separate. This is used just for a category that has no account of its own - leave it blank to have payroll approval stop and say so instead.'},
                {key: 'PayeAccountId', label: 'PAYE Payable Account', type: 'account', description: 'Liability account for PAYE tax (e.g. 2200 PAYE Payable).'},
                {key: 'NssfAccountId', label: 'NSSF Payable Account', type: 'account', description: 'Liability account for NSSF (e.g. 2110 NSSF Payable).'},
                {key: 'ShifAccountId', label: 'SHIF Payable Account', type: 'account', description: 'Liability account for SHIF (e.g. 2120 SHIF Payable).'},
                {key: 'AhlAccountId', label: 'Housing Levy Account', type: 'account', description: 'Liability account for AHL (e.g. 2130 Housing Levy Payable).'},
                {key: 'PayrollDeductionsAccountId', label: 'Payroll Deductions Payable Account', type: 'account', description: 'Liability account for deductions owed onward (pension, SACCO, welfare) where the deduction type has no account of its own (e.g. 2140 Payroll Deductions Payable).'},
                {key: 'StaffLoansAccountId', label: 'Staff Loans & Advances Account', type: 'account', description: 'Asset account reduced as staff loan and advance instalments are recovered through payroll (e.g. 1310 Staff Loans & Advances).'}
            ]
        },
        {
            // School policy for payroll. Government rates and limits (tax bands,
            // NSSF, SHIF, Housing Levy, reliefs) are under Settings > Dropdowns >
            // Payroll Settings instead, as they change by law, not by choice.
            name: 'Payroll',
            title: 'Payroll Settings',
            color: 'secondary',
            icon: 'fas fa-money-check-alt',
            settings: [
                {key: 'EmployerKraPin', label: 'School KRA PIN', type: 'text', description: "The school's KRA PIN as employer, printed in the payslip header. Leave blank to leave it off the payslip."},
                // First option is the default shown when nothing is saved - it
                // matches the API's fallback (whole shillings, nearest).
                {key: 'NetPayRoundingUnit', label: 'Round Net Pay To', type: 'select', options: [
                    {value: '1', label: 'Whole shillings (1)'},
                    {value: '0', label: 'No rounding - keep cents'},
                    {value: '5', label: 'Nearest 5 shillings'},
                    {value: '10', label: 'Nearest 10 shillings'},
                    {value: '50', label: 'Nearest 50 shillings'},
                    {value: '100', label: 'Nearest 100 shillings'}
                ], description: 'The unit net pay is rounded to. The difference prints on the payslip as Rounding and is included in the payroll journal, so every slip still adds up. Takes effect the next time a period is processed.'},
                {key: 'NetPayRoundingMethod', label: 'Net Pay Rounding Method', type: 'select', options: [
                    {value: 'nearest', label: 'To the nearest unit'},
                    {value: 'down', label: 'Always down'},
                    {value: 'up', label: 'Always up'}
                ], description: 'Nearest rounds half-way amounts up (64,159.50 becomes 64,160). Always down never pays more than earned; always up never pays less. Ignored when net pay is not rounded.'}
            ]
        },
        {
            // The SMS gateway and SMTP account are under Settings > Communications > Gateway Settings
            // (SuperAdministrator only); this is the school's own choice.
            name: 'Communications',
            title: 'Communications Settings',
            color: 'info',
            icon: 'fas fa-comment-dots',
            settings: [
                {key: 'ParentContactSource', label: 'Parent Contact Source', type: 'select', options: [
                    {value: 'ParentThenStudent', label: 'Parent record, else student record'},
                    {value: 'ParentRecord', label: 'Parent record only'},
                    {value: 'StudentRecord', label: 'Student record only'}
                ], description: "Where the phone number and email for messages to parents come from. 'Parent record, else student record' uses the linked parents' contacts and falls back to the contact on the learner's own record when no linked parent has one."}
            ]
        },
        {
            // Due dates only drive the tracker's "overdue" marking; nothing is
            // blocked when a teacher submits late.
            name: 'TeachingDocuments',
            title: 'Teaching Settings',
            color: 'primary',
            icon: 'fas fa-chalkboard-teacher',
            settings: [
                {key: 'SchemeDueDays', label: 'Schemes of Work Due (days after term opens)', type: 'text', description: 'A scheme of work is overdue on the tracker if it has not been submitted by the end of this many days after the term starts. Default: 7.'},
                {key: 'LessonPlanDueDaysBefore', label: 'Lesson Plans Due', type: 'select', options: [
                    {value: '0', label: 'On the Monday of the week'},
                    {value: '3', label: 'The Friday before the week'},
                    {value: '4', label: 'The Thursday before the week'},
                    {value: '7', label: 'The Monday before the week'}
                ], description: "When a week's lesson plans fall due. Unsubmitted weeks past this point show as overdue on the tracker."},
                {key: 'LessonPlanDueTime', label: 'Lesson Plans Due Time (HH:mm)', type: 'text', description: 'Time of day, 24-hour, that lesson plans fall due on the day above. Default: 08:00.'}
            ]
        },
        {
            name: 'Grading',
            title: 'Grading System Settings',
            color: 'success',
            icon: 'fas fa-graduation-cap',
            settings: [
                {key: 'ExamResults', label: 'Exam Results', type: 'select', options: [
                    {value: '4-Point', label: '4-Point (EE, ME, AE, BE)'},
                    {value: '8-Point', label: '8-Point (EE1, EE2, ME1, ME2, AE1, AE2, BE1, BE2)'}
                ], description: 'Default grading for exam results entry, report form and broadsheet. Can be overridden per education level below.'},
                {key: 'StudentAssessment', label: 'Student Assessment', type: 'select', options: [
                    {value: '4-Point', label: '4-Point (EE, ME, AE, BE)'},
                    {value: '8-Point', label: '8-Point (EE1, EE2, ME1, ME2, AE1, AE2, BE1, BE2)'}
                ], description: 'Grading for student assessments and assessment report'},
                {key: 'ValueScores', label: 'Value Scores', type: 'select', options: [
                    {value: '4-Point', label: '4-Point (EE, ME, AE, BE)'},
                    {value: '8-Point', label: '8-Point (EE1, EE2, ME1, ME2, AE1, AE2, BE1, BE2)'}
                ], description: 'Grading for values assessment'},
                {key: 'CoCurricular', label: 'Co-Curricular Scores', type: 'select', options: [
                    {value: '4-Point', label: '4-Point (EE, ME, AE, BE)'},
                    {value: '8-Point', label: '8-Point (EE1, EE2, ME1, ME2, AE1, AE2, BE1, BE2)'}
                ], description: 'Grading for co-curricular student scores'},
                {key: 'RankingMethod', label: 'Ranking Method', type: 'select', options: [
                    {value: 'mean_marks', label: 'Mean Marks (Average %)'},
                    {value: 'mean_points', label: 'Mean Points (Score)'}
                ], description: 'How students are ranked on broadsheet and report form'},
                {key: 'ClassPerformanceRankingBasis', label: 'Class Performance Ranking Basis', type: 'select', options: [
                    {value: 'education_level_type', label: 'Per education level type (e.g. Pre-Primary, Primary)'},
                    {value: 'education_level', label: 'Per education level (e.g. each grade/level)'}
                ], description: 'On the Class Performance report and the dashboard Class Exam Performance widget, whether classes are ranked within each education level type or within each education level. Ranking restarts at 1 within each group.'},
                {key: 'MeanBasis', label: 'Totals & Means Basis', type: 'select', options: [
                    {value: 'subjects_done', label: 'Subjects with results recorded'},
                    {value: 'subjects_expected', label: 'All subjects allocated to the student'}
                ], description: "How a student's totals, means and grade are divided: by subjects with marks recorded, or by all subjects they are allocated to (missing ones count as zero). Affects broadsheet and report forms."},
                {key: 'BroadsheetCombinedColumns', label: 'Combined Broadsheet Columns', type: 'select', options: [
                    {value: 'MGP', label: 'Marks, Grade & Points (M/G/P)'},
                    {value: 'MG', label: 'Marks & Grade only (M/G)'}
                ], description: 'For the combined broadsheet print, show Marks + Grade + Points per subject, or omit Points and show only Marks + Grade.'},
                {key: 'SubjectTopStudentsCap', label: 'Top Students Shown (Subject Performance)', type: 'select', options: [
                    {value: '1', label: '1'},
                    {value: '2', label: '2'},
                    {value: '3', label: '3 (default)'},
                    {value: '5', label: '5'},
                    {value: '10', label: '10'},
                    {value: '0', label: 'All (no cap)'}
                ], description: 'On the Subject Performance report, the maximum number of tied top students listed per subject before showing +N more. Choose All to list every tied student.'},
                {key: 'ClassTopStudentsCap', label: 'Top Students Shown (Class Performance)', type: 'select', options: [
                    {value: '1', label: '1'},
                    {value: '2', label: '2'},
                    {value: '3', label: '3 (default)'},
                    {value: '5', label: '5'},
                    {value: '10', label: '10'},
                    {value: '0', label: 'All (no cap)'}
                ], description: 'On the Class Performance report, the maximum number of tied top students listed per class before showing +N more. Choose All to list every tied student.'}
            ]
        },
        {
            name: 'ReportForm',
            title: 'Report Form Settings',
            color: 'warning',
            icon: 'fas fa-file-alt',
            settings: [
                {key: 'DisplayMode', label: 'Report Display Mode', type: 'select', options: [
                    {value: 'marks', label: 'Marks Only'},
                    {value: 'grades', label: 'Grades Only'},
                    {value: 'points_grades', label: 'Points & Grades'},
                    {value: 'marks_grades', label: 'Marks & Grades'}
                ], description: 'Controls what is shown in the subject columns on the report form'},
                {key: 'ShowValues', label: 'Show Values Section', type: 'boolean', description: 'Show the values section on the report form'},
                {key: 'ShowCoCurricular', label: 'Show Co-Curricular Section', type: 'boolean', description: 'Show co-curricular activities on the report form'},
                {key: 'ShowResponsibilities', label: 'Show Responsibilities Section', type: 'boolean', description: 'Show responsibilities & social skills on the report form'},
                {key: 'ShowCommunityService', label: 'Show Community Service Section', type: 'boolean', description: 'Show community service activities on the report form'},
                {key: 'ShowPosition', label: 'Show Position/Rank', type: 'boolean', description: 'Show student position and out of on the report form'},
                {key: 'ReportTypeLabel', label: 'Report Title Wording', type: 'text', description: 'The word used in the report-form title - e.g. SUMMATIVE (end term) or PERFORMANCE (mid term). Title reads: TERM 2 2026 <this> REPORT FOR ...'},
                {key: 'ShowTermDates', label: 'Show Term Dates', type: 'boolean', description: 'Show the "This term ends on / Next term begins on" line at the bottom of the report form. Turn off for mid-term reports.'},
                {key: 'CbeSectionDisplay', label: 'CBE Sections Display', type: 'select', options: [
                    {value: 'ratings', label: 'Ratings / names only'},
                    {value: 'descriptions', label: 'Descriptions (remarks) only'},
                    {value: 'both', label: 'Both ratings and descriptions'}
                ], description: 'How the Values, Co-curricular, Responsibilities and Community Service sections print on the report form: the ratings/names only, the teacher remarks only, or both.'}
            ]
        },
        {
            name: 'Elections',
            title: 'Elections Settings',
            color: 'info',
            icon: 'fas fa-vote-yea',
            settings: [
                {key: 'VoterRegisterMode', label: 'Voter register', type: 'select', options: [
                    {value: 'Frozen', label: 'Frozen (strict)'},
                    {value: 'Live', label: 'Live (lenient)'}
                ], description: "The default for new elections. Frozen: the register is a snapshot taken when nominations close, so a student who changes class afterwards votes where they were registered. Live: eligibility follows each student's current class until they vote."},
                {key: 'DashboardRefreshSeconds', label: 'Results screen refresh (seconds)', type: 'text', description: 'The default for new elections: how often the live results screen refreshes. Default: 10.'},
                {key: 'BallotOrder', label: 'Order of names on the ballot', type: 'select', options: [
                    {value: 'Alphabetical', label: 'Alphabetical'},
                    {value: 'Random', label: 'Random - shuffled for each voter'}
                ], description: 'Alphabetical: every ballot lists the candidates in name order. Random: each ballot issued shows them in a fresh random order, so no candidate always appears first. Takes effect for the next ballot issued.'}
            ]
        },
        {
            name: 'Security',
            title: 'Security Settings',
            color: 'danger',
            icon: 'fas fa-shield-alt',
            settings: [
                {key: 'IdleTimeoutMinutes', label: 'Idle timeout (minutes)', type: 'text', description: 'Sign the user out after this many minutes of inactivity. Default: 30.'},
                {key: 'LogoutWarningSeconds', label: 'Logout warning countdown (seconds)', type: 'text', description: "How long the 'still there?' warning counts down before signing out. Default: 60."},
                {key: 'ShowUserGuides', label: 'Show user guides', type: 'boolean', description: 'The book icons at the top of every page: the user guide for everyone, the administrator guide for administrators. Each shows only the modules the school has bought. Switch off on a demo site.'}
            ]
        }
    ];

    settingValues: { [key: string]: string } = {};
    // Snapshot of settingValues as loaded, so saveAll() upserts only the
    // settings the user actually changed (instead of re-writing every one,
    // which churned the audit trail).
    originalValues: { [key: string]: string } = {};
    isSaving: boolean = false;
    accounts: any[] = [];

    constructor(
        private toastr: ToastrService,
        private globalSettingSvc: GlobalSettingService,
        private examTypeSvc: ExamTypeService,
        private accountSvc: AccountService,
        private curriculaSvc: CurriculumService,
        private educationLevelSvc: EducationLevelService,
        private licence: LicenceService
    ) {}

    ngOnInit(): void {
        // Only the sections of modules the school has bought.
        this.licence.load().subscribe(() => {
            this.modules = this.modules.filter((m) => this.licence.has(SECTION_MODULES[m.name]));
            this.init();
        });
    }

    private init() {
        // Open the first section (the licence may have left some out)
        this.openModule = this.modules[0]?.name ?? null;
        if (this.licence.has('Academics')) this.loadExamTypes();
        if (this.licence.has('Finance')) this.loadAccounts();
        // Inject the per-education-level "Exam Results" rows, THEN load values -
        // loadSettings() must run after the dynamic settings exist so their
        // saved values/defaults are mapped.
        this.loadGradingPerLevel();
    }

    // Appends one "Exam Results" grading selector per education level to the
    // Grading module. Each defaults to "Use global default" (empty value), so a
    // level only overrides the global Exam Results setting when explicitly set.
    loadGradingPerLevel = () => {
        forkJoin([
            this.curriculaSvc.get('/curricula'),
            this.educationLevelSvc.get('/educationLevels')
        ]).subscribe({
            next: ([curricula, edLevels]: any[]) => {
                let currName = (id: any) => curricula.find((c: any) => +c.id === +id)?.name || '';
                let grading = this.modules.find((m) => m.name === 'Grading');
                let levels = (edLevels || []).slice().sort((a: any, b: any) =>
                    (+a.curriculumId - +b.curriculumId) || ((a.rank || 0) - (b.rank || 0)));
                levels.forEach((el: any) => {
                    let cn = currName(el.curriculumId);
                    grading?.settings.push({
                        key: `ExamResults:${el.id}`,
                        label: `Exam Results - ${cn ? cn + ': ' : ''}${el.name}`,
                        type: 'select',
                        options: [
                            {value: '', label: 'Use global default'},
                            {value: '4-Point', label: '4-Point (EE, ME, AE, BE)'},
                            {value: '8-Point', label: '8-Point (EE1, EE2, ME1, ME2, AE1, AE2, BE1, BE2)'}
                        ],
                        description: "Exam results grading for this education level. 'Use global default' inherits the global Exam Results setting above."
                    } as any);
                    grading?.settings.push({
                        key: `RankingMethod:${el.id}`,
                        label: `Ranking Method - ${cn ? cn + ': ' : ''}${el.name}`,
                        type: 'select',
                        options: [
                            {value: '', label: 'Use global default'},
                            {value: 'mean_marks', label: 'Mean Marks (Average %)'},
                            {value: 'mean_points', label: 'Mean Points (Score)'}
                        ],
                        description: "Ranking method for this education level. 'Use global default' inherits the global Ranking Method setting above."
                    } as any);
                });
                this.loadSettings();
            },
            error: () => this.loadSettings()
        });
    };

    loadAccounts = () => {
        this.accountSvc.get('/accounts').subscribe({
            next: (accounts: any[]) => {
                let typeNames: any = {1: 'Asset', 2: 'Liability', 3: 'Equity', 4: 'Income', 5: 'Expense'};
                this.accounts = accounts
                    .map((a: any) => ({...a, accountTypeName: typeNames[a.accountType] || ''}))
                    .sort((a: any, b: any) => (a.code || '').localeCompare(b.code || ''));
            },
            error: () => {}
        });
    };

    loadExamTypes = () => {
        this.examTypeSvc.get('/examTypes').subscribe({
            next: (examTypes) => {
                let sorted = examTypes.sort((a, b) => (a.rank || 0) - (b.rank || 0));
                let options = sorted.map((et) => ({value: et.id.toString(), label: et.name}));
                let generalModule = this.modules.find((m) => m.name === 'General');
                if (generalModule) {
                    let examTypeSetting = generalModule.settings.find((s) => s.key === 'CurrentExamType');
                    if (examTypeSetting) {
                        examTypeSetting.options = options;
                    }
                }
            },
            error: () => {}
        });
    };

    loadSettings = () => {
        this.globalSettingSvc.get('/globalSettings').subscribe({
            next: (settings) => {
                settings.forEach((s) => {
                    this.settingValues[s.module + '.' + s.settingKey] = s.settingValue;
                });
                // Set defaults for missing settings
                this.modules.forEach((m) => {
                    m.settings.forEach((s: any) => {
                        let key = m.name + '.' + s.key;
                        if (!this.settingValues[key]) {
                            if (s.type === 'boolean') this.settingValues[key] = 'true';
                            else if (s.type === 'select' && s.options?.length > 0) this.settingValues[key] = s.options[0].value;
                            else if (s.type === 'text' && s.key === 'DepartmentCodePrefix') this.settingValues[key] = 'DEPT';
                            else if (s.type === 'text' && s.key === 'BudgetMasterCodePrefix') this.settingValues[key] = 'BUD';
                            else if (s.type === 'text' && s.key === 'ReportTypeLabel') this.settingValues[key] = 'SUMMATIVE';
                            else if (s.type === 'text' && s.key === 'IdleTimeoutMinutes') this.settingValues[key] = '30';
                            else if (s.type === 'text' && s.key === 'LogoutWarningSeconds') this.settingValues[key] = '60';
                        }
                    });
                });
                // Baseline for change-detection on save.
                this.originalValues = {...this.settingValues};
            },
            error: (err) => this.toastr.error(err.error)
        });
    };

    getValue = (module: string, key: string): string => {
        return this.settingValues[module + '.' + key] || '';
    };

    setValue = (module: string, key: string, value: string) => {
        this.settingValues[module + '.' + key] = value;
    };

    toggleBoolean = (module: string, key: string) => {
        let current = this.settingValues[module + '.' + key];
        this.settingValues[module + '.' + key] = current === 'true' ? 'false' : 'true';
    };

    saveAll = () => {
        // Only the settings whose value changed since load - leaves the rest
        // untouched so a save doesn't re-write (and re-audit) every setting.
        let requests: any[] = [];
        this.modules.forEach((m) => {
            m.settings.forEach((s) => {
                let key = m.name + '.' + s.key;
                let value = this.settingValues[key] || '';
                if (value !== (this.originalValues[key] || '')) {
                    requests.push(
                        this.globalSettingSvc.upsert({
                            module: m.name,
                            settingKey: s.key,
                            settingValue: value,
                            description: s.description
                        })
                    );
                }
            });
        });

        if (requests.length === 0) {
            this.toastr.info('No setting changes to save.');
            return;
        }

        Swal.fire({
            title: 'Save settings?',
            text: `${requests.length} changed setting(s) will be updated.`,
            width: 400, position: 'top', padding: '1em', icon: 'question',
            showCancelButton: true, confirmButtonText: 'Save', cancelButtonText: 'Cancel'
        }).then((result) => {
            if (result.value) {
                this.isSaving = true;
                import('rxjs').then(({forkJoin}) => {
                    forkJoin(requests).subscribe(
                        () => {
                            this.isSaving = false;
                            this.toastr.success(`${requests.length} setting(s) saved!`);
                            this.loadSettings();
                        },
                        (err) => {
                            this.isSaving = false;
                            this.toastr.error(err.error?.message || 'Error saving settings.');
                        }
                    );
                });
            }
        });
    };
}
