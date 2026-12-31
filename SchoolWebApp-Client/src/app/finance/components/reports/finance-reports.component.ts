import {StandardMessageSender} from '@/communications/services/standard-message-sender.service';
import {Component, OnInit, ViewChild} from '@angular/core';
import {FinanceDrilldownComponent} from './drilldown/finance-drilldown.component';
import {BreadCrumb} from '@/core/models/bread-crumb';
import {ToastrService} from 'ngx-toastr';
import {FinanceReportsService, SponsorService} from '@/finance/services/finance-services';
import {AcademicYearsService} from '@/school/services/academic-years.service';
import {SchoolDetailsService} from '@/school/services/school-details.service';
import {SessionsService} from '@/class/services/sessions.service';
import {SchoolClassesService} from '@/class/services/school-classes.service';
import {StudentClassService} from '@/students/services/student-class.service';
import {Status} from '@/core/enums/status';
import {formatDate} from '@angular/common';
import {ActivatedRoute, Router} from '@angular/router';
import {currentSession, firstOf} from '@/core/utils/current-defaults';
import {matchOptionId, pushQueryParams} from '@/shared/utils/query-param-sync';

@Component({
    selector: 'app-finance-reports',
    templateUrl: './finance-reports.component.html',
    styleUrls: ['./finance-reports.component.scss']
})
export class FinanceReportsComponent implements OnInit {
    breadcrumbs: BreadCrumb[] = [
        {link: ['/'], title: 'Dashboard'},
        {link: ['/finance/reports'], title: 'Finance Reports'}
    ];
    dashboardTitle = 'Finance: Reports';

    // Report group - driven by route data. One of 'fees' | 'expenses' | 'statements'.
    reportGroup: 'fees' | 'expenses' | 'statements' = 'fees';

    // Tab-to-group map; controls which tabs are visible.
    tabGroups: {[key: string]: 'fees' | 'expenses' | 'statements'} = {
        feeCollection: 'fees',
        outstanding: 'fees',
        feeBalancesByClass: 'fees',
        discounts: 'fees',
        studentStatement: 'fees',
        expenses: 'expenses',
        notes: 'expenses',
        consolidatedBudget: 'statements',
        trialBalance: 'statements',
        incomeStatement: 'statements',
        balanceSheet: 'statements'
    };

    isInGroup(tab: string): boolean {
        return this.tabGroups[tab] === this.reportGroup;
    }

    activeTab: string = 'feeCollection';

    fromDate: string = '';
    toDate: string = '';
    asOfDate: string = '';

    trialBalance: any[] = [];
    incomeStatement: any = null;
    balanceSheet: any = null;
    feeCollection: any = null;
    outstanding: any[] = [];
    allOutstanding: any[] = [];
    expenseReport: any = null;

    academicYears: any[] = [];
    selectedAcademicYearId: any = null;
    consolidatedBudget: any = null;

    // Outstanding filters
    allSessions: any[] = [];
    outstandingSessions: any[] = [];
    outstandingYearId: any = null;
    outstandingSessionId: any = null;
    outstandingSearch: string = '';

    // Fee balances by class
    feeBalanceYearId: any = null;
    feeBalanceSessionId: any = null;
    feeBalanceClassId: any = null;
    feeBalanceSessions: any[] = [];
    feeBalanceClasses: any[] = [];
    feeBalancesReport: any = null;

    // Fee collection filters
    feeCollectionYearId: any = null;
    feeCollectionSessionId: any = null;
    feeCollectionClassId: any = null;
    feeCollectionSessions: any[] = [];
    feeCollectionClasses: any[] = [];
    // Optional: left empty, the year and term decide what is in the report.
    feeCollectionFrom: string = '';
    feeCollectionTo: string = '';
    // The class open on screen (one at a time); the first opens on load. Printing shows all.
    openFeeClasses = new Set<number>();

    // Student discounts
    discountYearId: any = null;
    discountSessionId: any = null;
    discountClassId: any = null;
    // A sponsor, -1 for discounts the school gave itself, or null for all.
    discountSponsorId: any = null;
    sponsors: any[] = [];
    discountSessions: any[] = [];
    discountClasses: any[] = [];
    discountReport: any = null;
    expandedDiscountStudents: Set<number> = new Set();

    // Credit / debit notes
    notesYearId: any = null;
    notesSessionId: any = null;
    notesClassId: any = null;
    notesType: string = '';
    notesStatus: string = '';
    notesSessions: any[] = [];
    notesClasses: any[] = [];
    notesReport: any = null;

    // Student statement
    statementYearId: any = null;
    statementSessionId: any = null;
    statementClassId: any = null;
    statementStudentId: any = null;
    statementSessions: any[] = [];
    statementClasses: any[] = [];
    statementStudents: any[] = [];
    studentStatement: any = null;
    expandedDepts: Set<number> = new Set();

    isLoading: boolean = false;
    school: any = null;

    constructor(
        private toastr: ToastrService,
        private reportsSvc: FinanceReportsService,
        private sponsorSvc: SponsorService,
        private yearSvc: AcademicYearsService,
        private schoolSvc: SchoolDetailsService,
        private sessionSvc: SessionsService,
        private classSvc: SchoolClassesService,
        private studentClassSvc: StudentClassService,
        private route: ActivatedRoute,
        private router: Router,
        public messageSender: StandardMessageSender
    ) {}

    ngOnInit(): void {
        // Pick up the group from the route - 'fees' | 'expenses' | 'statements'.
        let group = this.route.snapshot.data?.['reportGroup'] || 'fees';
        this.reportGroup = group;
        let defaults: any = {fees: 'feeCollection', expenses: 'expenses', statements: 'trialBalance'};
        this.activeTab = defaults[this.reportGroup] || 'feeCollection';
        // The tab is kept in the address (?tab=outstanding), so a refresh or a shared link opens on it.
        this.route.queryParamMap.subscribe((q) => {
            let tab = q.get('tab');
            if (tab && this.isInGroup(tab) && tab !== this.activeTab) {
                this.activeTab = tab;
                this.autoLoad();
            }
        });
        let titles: any = {fees: 'Fee Reports', expenses: 'Expenses Report', statements: 'Statements'};
        this.dashboardTitle = 'Finance: ' + (titles[this.reportGroup] || 'Reports');
        this.breadcrumbs = [
            {link: ['/'], title: 'Dashboard'},
            {link: ['/finance/reports/' + this.reportGroup], title: titles[this.reportGroup]}
        ];

        let today = new Date();
        let yearStart = new Date(today.getFullYear(), 0, 1);
        this.fromDate = formatDate(yearStart, 'yyyy-MM-dd', 'en');
        this.toDate = formatDate(today, 'yyyy-MM-dd', 'en');
        this.asOfDate = formatDate(today, 'yyyy-MM-dd', 'en');

        this.sponsorSvc.getAll().subscribe({
            next: (s) => { this.sponsors = (s || []).sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')); },
            error: () => {}
        });
        this.schoolSvc.get('/schoolDetails').subscribe({
            next: (schools: any[]) => { this.school = schools?.[0] || null; },
            error: () => {}
        });
        this.yearSvc.get('/academicYears').subscribe({
            next: (years) => {
                this.academicYears = (years || []).sort((a: any, b: any) => (b.rank || 0) - (a.rank || 0));
                let active = this.academicYears.find((y: any) => y.status === true);
                this.selectedAcademicYearId = active ? active.id : (this.academicYears[0]?.id || null);
                this.outstandingYearId = this.selectedAcademicYearId;
                this.onOutstandingYearChange();
                this.feeBalanceYearId = this.selectedAcademicYearId;
                this.onFeeBalanceYearChange();
                this.feeCollectionYearId = this.selectedAcademicYearId;
                this.onFeeCollectionYearChange();
                this.statementYearId = this.selectedAcademicYearId;
                this.onStatementYearChange();
                this.discountYearId = this.selectedAcademicYearId;
                this.onDiscountYearChange();
                this.notesYearId = this.selectedAcademicYearId;
                this.onNotesYearChange();
                this.filtersReady.years = true;
                this.autoLoad();
            },
            error: () => {}
        });
        this.sessionSvc.get('/sessions').subscribe({
            next: (sess: any[]) => {
                this.allSessions = sess || [];
                this.onOutstandingYearChange();
                this.onFeeBalanceYearChange();
                this.onFeeCollectionYearChange();
                this.onStatementYearChange();
                this.onDiscountYearChange();
                this.onNotesYearChange();
                this.filtersReady.sessions = true;
                this.autoLoad();
            },
            error: () => {}
        });
    }

    switchTab(tab: string) {
        this.activeTab = tab;
        this.autoLoad();
        // Into the address without a new history entry for every tab clicked.
        this.router.navigate([], {relativeTo: this.route, queryParams: {tab}, queryParamsHandling: 'merge', replaceUrl: true});
    }

    // A tab opens on its report for the default filters (this year, this term, all classes) rather
    // than blank; once loaded, going back to it keeps what was there. The years and terms must be
    // in first, since the defaults come from them. The student statement waits for a student.
    private loadedTabs = new Set<string>();
    private filtersReady = {years: false, sessions: false};

    // A changed filter clears the report below it, so what is on screen never belongs to other filters.
    // Text boxes are left out: the outstanding search filters the loaded list as you type.
    filterChanged(e: Event) {
        let el = e.target as HTMLInputElement;
        if (el?.type === 'text' || el?.type === 'search') return;
        // The From / To dates are shared by these reports, so a new date clears them all.
        let sharesDates = ['trialBalance', 'incomeStatement', 'expenses', 'notes'];
        if (el?.type === 'date' && sharesDates.includes(this.activeTab)) sharesDates.forEach((tab) => this.clearReport(tab));
        else this.clearReport(this.activeTab);
    }

    clearReport(tab: string) {
        let clear: Record<string, () => void> = {
            trialBalance: () => (this.trialBalance = []),
            incomeStatement: () => (this.incomeStatement = null),
            balanceSheet: () => (this.balanceSheet = null),
            consolidatedBudget: () => (this.consolidatedBudget = null),
            feeCollection: () => (this.feeCollection = null),
            outstanding: () => { this.allOutstanding = []; this.outstanding = []; this.outstandingLoaded = false; },
            feeBalancesByClass: () => (this.feeBalancesReport = null),
            studentStatement: () => (this.studentStatement = null),
            discounts: () => (this.discountReport = null),
            expenses: () => (this.expenseReport = null),
            notes: () => (this.notesReport = null)
        };
        clear[tab]?.();
        // Opening the tab again loads it afresh for the filters then set.
        if (tab !== this.activeTab) this.loadedTabs.delete(tab);
    }

    private autoLoad() {
        if (!this.filtersReady.years || !this.filtersReady.sessions || this.loadedTabs.has(this.activeTab)) return;
        let loaders: Record<string, () => void> = {
            trialBalance: () => this.loadTrialBalance(),
            incomeStatement: () => this.loadIncomeStatement(),
            balanceSheet: () => this.loadBalanceSheet(),
            consolidatedBudget: () => this.loadConsolidatedBudget(),
            feeCollection: () => this.loadFeeCollection(),
            outstanding: () => this.loadOutstanding(),
            feeBalancesByClass: () => this.loadFeeBalancesByClass(),
            studentStatement: () => this.openStatementTab(),
            discounts: () => this.loadStudentDiscounts(),
            expenses: () => this.loadExpenseReport(),
            notes: () => this.loadCreditDebitNotes()
        };
        let load = loaders[this.activeTab];
        if (!load) return;
        this.loadedTabs.add(this.activeTab);
        load();
    }

    getAccountTypeLabel(t: any): string {
        const labels: any = {1: 'Asset', 2: 'Liability', 3: 'Equity', 4: 'Income', 5: 'Expense'};
        return labels[t] || '';
    }

    loadTrialBalance() {
        if (!this.fromDate || !this.toDate) return;
        this.isLoading = true;
        this.reportsSvc.trialBalance(this.fromDate, this.toDate).subscribe({
            next: (r) => { this.trialBalance = r; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    loadIncomeStatement() {
        if (!this.fromDate || !this.toDate) return;
        this.isLoading = true;
        this.reportsSvc.incomeStatement(this.fromDate, this.toDate).subscribe({
            next: (r) => { this.incomeStatement = r; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    loadBalanceSheet() {
        if (!this.asOfDate) return;
        this.isLoading = true;
        this.reportsSvc.balanceSheet(this.asOfDate).subscribe({
            next: (r) => { this.balanceSheet = r; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    loadFeeCollection() {
        this.isLoading = true;
        this.reportsSvc.feeCollection(this.feeCollectionFrom, this.feeCollectionTo, this.feeCollectionYearId, this.feeCollectionSessionId, this.feeCollectionClassId).subscribe({
            next: (r) => {
                this.feeCollection = r;
                this.openFeeClasses = new Set(r?.classes?.length ? [0] : []);
                this.isLoading = false;
            },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    onFeeCollectionYearChange() {
        this.feeCollectionSessions = this.feeCollectionYearId
            ? this.allSessions.filter((s: any) => s.academicYearId == this.feeCollectionYearId)
            : [];
        let activeSession = this.feeCollectionSessions.find((s: any) => s.status === true);
        this.feeCollectionSessionId = activeSession ? activeSession.id : null;
        this.feeCollectionClasses = [];
        this.feeCollectionClassId = null;
        if (this.feeCollectionYearId) {
            this.classSvc.get(`/schoolClasses/byAcademicYearId/${this.feeCollectionYearId}`).subscribe({
                next: (classes: any) => {
                    this.feeCollectionClasses = (classes || []).sort((a: any, b: any) =>
                        (a.learningLevel?.rank || 0) - (b.learningLevel?.rank || 0));
                },
                error: () => {}
            });
        }
    }

    // Printed under the title: the year, term and class chosen, and the dates only when given.
    feeCollectionLabel(): string {
        let year = this.academicYears.find((y: any) => y.id == this.feeCollectionYearId)?.name || 'All years';
        let term = this.allSessions.find((t: any) => t.id == this.feeCollectionSessionId)?.sessionName || 'All terms';
        let cls = this.feeCollectionClasses.find((c: any) => c.id == this.feeCollectionClassId);
        let parts = [`Academic Year: ${year}`, `Term: ${term}`];
        if (cls) parts.push(`Class: ${cls.learningLevel?.name || ''}${cls.schoolStream?.name ? ' - ' + cls.schoolStream.name : ''}`);
        let fmt = (d: string) => formatDate(d, 'mediumDate', 'en');
        if (this.feeCollectionFrom || this.feeCollectionTo)
            parts.push(`Period: ${this.feeCollectionFrom ? fmt(this.feeCollectionFrom) : 'start'} to ${this.feeCollectionTo ? fmt(this.feeCollectionTo) : 'today'}`);
        return parts.join(' | ');
    }

    // ---------- Report tables shared by the tabs: one group open at a time, a search across them all ----------

    // The open group on each tab (a class, a category, a student), and each tab's search text.
    openKey: Record<string, any> = {};
    query: Record<string, string> = {outstanding: '', feeBalancesByClass: '', discounts: '', expenses: '', notes: ''};

    searching(tab: string): boolean { return !!(this.query[tab] || '').trim(); }

    // While searching, every group with a match shows open; otherwise only the one clicked.
    isOpen(tab: string, key: any): boolean { return this.searching(tab) || this.openKey[tab] === key; }

    toggleOpen(tab: string, key: any) {
        if (this.searching(tab)) return;
        this.openKey[tab] = this.openKey[tab] === key ? null : key;
    }

    matches(tab: string, ...fields: any[]): boolean {
        let q = (this.query[tab] || '').trim().toLowerCase();
        return !q || fields.some((f) => String(f ?? '').toLowerCase().includes(q));
    }

    plural(n: number, one: string, many = one + 's'): string { return `${n} ${n === 1 ? one : many}`; }

    // Balances by class: the students in a class matching the search.
    balanceStudents(cls: any): any[] {
        return (cls.students || []).filter((s: any) => this.matches('feeBalancesByClass', s.studentName, s.studentUPI));
    }

    classSum(cls: any, field: string): number { return (cls.students || []).reduce((n: number, s: any) => n + (+s[field] || 0), 0); }

    balanceTotals(): {invoiced: number; paid: number; students: number} {
        let classes = this.feeBalancesReport?.classes || [];
        return {
            invoiced: classes.reduce((n: number, c: any) => n + this.classSum(c, 'totalInvoiced'), 0),
            paid: classes.reduce((n: number, c: any) => n + this.classSum(c, 'totalPaid'), 0),
            students: classes.reduce((n: number, c: any) => n + (c.studentCount || 0), 0)
        };
    }

    balanceSearchSummary(): string {
        let found = (this.feeBalancesReport?.classes || []).map((c: any) => this.balanceStudents(c).length);
        let students = found.reduce((a: number, b: number) => a + b, 0);
        return students ? `${this.plural(students, 'student')} in ${this.plural(found.filter((n: number) => n > 0).length, 'class', 'classes')}` : 'none found';
    }

    // Discounts: the students matching the search (name, Adm No, class or an invoice number).
    discountStudents(): any[] {
        return (this.discountReport?.students || []).filter((s: any) =>
            this.matches('discounts', s.studentName, s.studentUPI, s.className, s.givenBy, ...(s.invoices || []).map((i: any) => i.invoiceNumber)));
    }

    // Expenses: each category's expenses matching the search (reference, vendor, description).
    categoryExpenses(c: any): any[] {
        return (this.expenseReport?.detail || []).filter((d: any) => d.expenseCategoryId === c.categoryId &&
            this.matches('expenses', d.referenceNumber, d.vendor, d.description, d.category));
    }

    expenseSearchSummary(): string {
        let found = (this.expenseReport?.byCategory || []).map((c: any) => this.categoryExpenses(c).length);
        let n = found.reduce((a: number, b: number) => a + b, 0);
        return n ? `${this.plural(n, 'expense')} in ${this.plural(found.filter((x: number) => x > 0).length, 'category', 'categories')}` : 'none found';
    }

    largestCategory(): any {
        return (this.expenseReport?.byCategory || []).reduce((a: any, b: any) => (!a || b.amount > a.amount ? b : a), null);
    }

    notesShown(): any[] {
        return (this.notesReport?.notes || []).filter((n: any) =>
            this.matches('notes', n.receiptNumber, n.studentName, n.studentUPI, n.invoiceNumber, n.className, n.reason, n.description));
    }

    // Loaded and empty, as against not loaded yet.
    outstandingLoaded = false;
    outstandingLoadedEmpty(): boolean { return this.outstandingLoaded && !this.allOutstanding.length; }

    outstandingInvoiced(): number { return (this.allOutstanding || []).reduce((s, r) => s + (r.totalInvoiced || 0), 0); }
    outstandingPaid(): number { return (this.allOutstanding || []).reduce((s, r) => s + (r.totalPaid || 0), 0); }
    outstandingBfAll(): number { return (this.allOutstanding || []).reduce((s, r) => s + (r.broughtForward || 0), 0); }
    outstandingBf(): number { return (this.outstanding || []).reduce((s, r) => s + (r.broughtForward || 0), 0); }
    outstandingAwaiting(): number { return (this.outstanding || []).reduce((s, r) => s + (r.awaitingSponsor || 0), 0); }
    outstandingAll(): number { return (this.allOutstanding || []).reduce((s, r) => s + (r.balance || 0), 0); }

    feeOnlyOwing = false;

    // Share of what was invoiced that has come in, 0-100.
    collectionRate(c: {totalInvoiced: number; totalCollected: number}): number {
        return c.totalInvoiced > 0 ? Math.min(100, (c.totalCollected / c.totalInvoiced) * 100) : 0;
    }

    rateClass(rate: number): string {
        return rate >= 90 ? 'bg-success' : rate >= 70 ? 'bg-warning' : 'bg-danger';
    }

    // Search within the open class, by name or admission number.
    feeStudentSearch = '';

    feeStudents(cls: any): any[] {
        let q = this.feeStudentSearch.trim().toLowerCase();
        return (cls.students || []).filter((s: any) =>
            (!this.feeOnlyOwing || s.balance > 0) &&
            (!q || (s.studentName || '').toLowerCase().includes(q) || String(s.studentUPI || '').toLowerCase().includes(q)));
    }

    feeStudentTotal(): number {
        return (this.feeCollection?.classes || []).reduce((n: number, c: any) => n + (c.studentCount || 0), 0);
    }

    // The search covers every class: while it is on, only classes with a match show, each open on the
    // students found. Cleared, the table goes back to one class open at a time.
    feeSearching(): boolean { return !!this.feeStudentSearch.trim(); }

    isFeeClassOpen(idx: number): boolean { return this.feeSearching() || this.openFeeClasses.has(idx); }

    feeSearchCount(): {students: number; classes: number} {
        let found = (this.feeCollection?.classes || []).map((c: any) => this.feeStudents(c).length);
        return {students: found.reduce((a: number, b: number) => a + b, 0), classes: found.filter((n: number) => n > 0).length};
    }

    feeSearchSummary(): string {
        let {students, classes} = this.feeSearchCount();
        return students ? `${students} student${students === 1 ? '' : 's'} in ${classes} class${classes === 1 ? '' : 'es'}` : 'none found';
    }

    // One class open at a time: opening another folds the one that was open; clicking the open one folds it.
    toggleFeeClass(idx: number) {
        if (this.feeSearching()) return;
        this.openFeeClasses = new Set(this.openFeeClasses.has(idx) ? [] : [idx]);
    }

    clearFeeCollectionFilters() {
        this.clearReport(this.activeTab);
        let active = this.academicYears.find((y: any) => y.status === true);
        this.feeCollectionYearId = active ? active.id : null;
        this.onFeeCollectionYearChange();
        this.feeCollectionFrom = '';
        this.feeCollectionTo = '';
    }

    // ========== Student Statement ==========
    // The tab opens on this term, the first class and its first learner, statement loaded - or on
    // the filters in the address (?stYearId=&stSessionId=&stClassId=&stStudentId=), kept as they change.
    private openStatementTab() {
        let q = this.route.snapshot.queryParamMap;
        let year = q.get('stYearId');
        if (year) this.statementYearId = matchOptionId(this.academicYears, year);
        this.onStatementYearChange({session: q.get('stSessionId'), cls: q.get('stClassId'), student: q.get('stStudentId')});
    }

    // `pick` (opening the tab) chooses the term, class and learner - from the address, else the defaults.
    onStatementYearChange(pick?: {session: string | null; cls: string | null; student: string | null}) {
        this.statementSessions = this.statementYearId
            ? this.allSessions.filter((s: any) => s.academicYearId == this.statementYearId)
            : [];
        this.statementSessionId = null;
        this.statementClasses = [];
        this.statementClassId = null;
        this.statementStudents = [];
        this.statementStudentId = null;
        this.studentStatement = null;
        if (pick) {
            this.statementSessionId = pick.session
                ? matchOptionId(this.statementSessions, pick.session)
                : currentSession(this.statementSessions)?.id ?? null;
        }
        if (this.statementYearId) {
            this.classSvc.get(`/schoolClasses/byAcademicYearId/${this.statementYearId}`).subscribe({
                next: (classes: any) => {
                    this.statementClasses = (classes || []).sort((a: any, b: any) =>
                        (a.learningLevel?.rank || 0) - (b.learningLevel?.rank || 0));
                    if (!pick) return;
                    this.statementClassId = pick.cls ? matchOptionId(this.statementClasses, pick.cls) : firstOf(this.statementClasses)?.id ?? null;
                    this.onStatementClassChange(pick.student ?? '');
                },
                error: () => {}
            });
        }
    }

    // `pickStudent` (opening the tab): that learner, or '' for the first; then the statement loads.
    onStatementClassChange(pickStudent?: string) {
        this.statementStudents = [];
        this.statementStudentId = null;
        this.studentStatement = null;
        if (!this.statementClassId) return;
        this.studentClassSvc.getBySchoolClassId(+this.statementClassId, Status.Active).subscribe({
            next: (scs: any[]) => {
                this.statementStudents = (scs || [])
                    .filter((sc: any) => sc.student)
                    .map((sc: any) => {
                        let s = sc.student;
                        s.displayName = `${s.upi || ''} - ${s.fullName || ''}`;
                        return s;
                    })
                    .sort((a: any, b: any) => (a.fullName || '').localeCompare(b.fullName || ''));
                if (pickStudent === undefined) return;
                this.statementStudentId = pickStudent ? matchOptionId(this.statementStudents, pickStudent) : firstOf(this.statementStudents)?.id ?? null;
                if (this.statementStudentId) this.loadStudentStatement();
                else this.syncStatementUrl();
            },
            error: () => {}
        });
    }

    // Filters picked by hand go into the address (the cascades run on page load too, so not from there).
    syncStatementUrl() {
        if (this.activeTab !== 'studentStatement') return;
        pushQueryParams(this.router, this.route, {
            stYearId: this.statementYearId,
            stSessionId: this.statementSessionId,
            stClassId: this.statementClassId,
            stStudentId: this.statementStudentId
        });
    }

    loadStudentStatement() {
        if (!this.statementStudentId) {
            this.toastr.info('Please select a student.');
            return;
        }
        this.syncStatementUrl();
        this.isLoading = true;
        this.reportsSvc.studentStatement(+this.statementStudentId, this.statementYearId, this.statementSessionId).subscribe({
            next: (r) => { this.studentStatement = r; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    clearStatementFilters() {
        this.clearReport(this.activeTab);
        let active = this.academicYears.find((y: any) => y.status === true);
        this.statementYearId = active ? active.id : null;
        this.onStatementYearChange();
        this.syncStatementUrl();
    }

    // The statement's columns added up as listed, the balance brought forward included.
    statementTotal(side: 'debit' | 'credit'): number {
        return this.studentStatement.transactions.reduce((n: number, t: any) => n + (+t[side] || 0), 0);
    }

    getStatementYearName(): string {
        if (!this.studentStatement?.academicYearId) return 'All Years';
        let y = this.academicYears.find((yr: any) => yr.id == this.studentStatement.academicYearId);
        return y?.name || '';
    }

    getStatementSessionName(): string {
        if (!this.studentStatement?.sessionId) return 'All Terms';
        let s = this.allSessions.find((ss: any) => ss.id == this.studentStatement.sessionId);
        return s?.sessionName || '';
    }

    getStatementStudentClass(): string {
        let cls = this.statementClasses.find((c: any) => c.id == this.statementClassId);
        if (!cls) return '';
        return `${cls.learningLevel?.name || ''}${cls.schoolStream?.name ? ' - ' + cls.schoolStream.name : ''}`;
    }

    onOutstandingYearChange() {
        this.outstandingSessions = this.outstandingYearId
            ? this.allSessions.filter((s: any) => s.academicYearId == this.outstandingYearId)
            : [];
        let activeSession = this.outstandingSessions.find((s: any) => s.status === true);
        this.outstandingSessionId = activeSession ? activeSession.id : null;
    }

    // Fee balance reminders to the parents of the learners listed. The message
    // states each learner's whole outstanding balance (all invoices), whatever
    // year or session the report is filtered to.
    remindOutstanding() {
        this.messageSender.send('feeBalances', {studentIds: this.outstanding.map((r) => r.studentId)});
    }

    remindFeeBalances(cls?: any) {
        let classes = cls ? [cls] : (this.feeBalancesReport?.classes || []);
        let ids = classes.flatMap((c: any) => (c.students || []).map((s: any) => s.studentId));
        if (!ids.length) { this.toastr.info('No learners with a balance.'); return; }
        this.messageSender.send('feeBalances', {studentIds: ids});
    }

    loadOutstanding() {
        this.isLoading = true;
        // Load without the search - we'll apply search client-side so it's instant as the user types
        this.reportsSvc.outstandingBalances(this.outstandingYearId, this.outstandingSessionId).subscribe({
            next: (r) => {
                this.allOutstanding = r || [];
                this.outstandingLoaded = true;
                this.applyOutstandingSearch();
                this.isLoading = false;
            },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    applyOutstandingSearch() {
        if (!this.outstandingSearch) {
            this.outstanding = this.allOutstanding;
            return;
        }
        let q = this.outstandingSearch.trim().toLowerCase();
        this.outstanding = this.allOutstanding.filter((r: any) =>
            (r.studentName || '').toLowerCase().includes(q) ||
            (r.studentUPI || '').toLowerCase().includes(q)
        );
    }

    clearOutstandingFilters() {
        this.clearReport(this.activeTab);
        let active = this.academicYears.find((y: any) => y.status === true);
        this.outstandingYearId = active ? active.id : null;
        this.onOutstandingYearChange();
        this.outstandingSearch = '';
        this.applyOutstandingSearch();
    }

    // ========== Fee Balances by Class ==========
    onFeeBalanceYearChange() {
        this.feeBalanceSessions = this.feeBalanceYearId
            ? this.allSessions.filter((s: any) => s.academicYearId == this.feeBalanceYearId)
            : [];
        let activeSession = this.feeBalanceSessions.find((s: any) => s.status === true);
        this.feeBalanceSessionId = activeSession ? activeSession.id : null;
        this.feeBalanceClasses = [];
        this.feeBalanceClassId = null;
        if (this.feeBalanceYearId) {
            this.classSvc.get(`/schoolClasses/byAcademicYearId/${this.feeBalanceYearId}`).subscribe({
                next: (classes: any) => {
                    this.feeBalanceClasses = (classes || []).sort((a: any, b: any) =>
                        (a.learningLevel?.rank || 0) - (b.learningLevel?.rank || 0));
                },
                error: () => {}
            });
        }
    }

    loadFeeBalancesByClass() {
        this.isLoading = true;
        this.reportsSvc.feeBalancesByClass(this.feeBalanceYearId, this.feeBalanceSessionId, this.feeBalanceClassId).subscribe({
            next: (r) => { this.feeBalancesReport = r; this.openKey['feeBalancesByClass'] = 0; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    clearFeeBalanceFilters() {
        this.clearReport(this.activeTab);
        let active = this.academicYears.find((y: any) => y.status === true);
        this.feeBalanceYearId = active ? active.id : null;
        this.onFeeBalanceYearChange();
    }

    getClassBalance(cls: any): number {
        return (cls.students || []).reduce((s: number, r: any) => s + (+r.balance || 0), 0);
    }

    loadExpenseReport() {
        if (!this.fromDate || !this.toDate) return;
        this.isLoading = true;
        this.reportsSvc.expenseReport(this.fromDate, this.toDate).subscribe({
            next: (r) => { this.expenseReport = r; this.openKey['expenses'] = r?.byCategory?.[0]?.categoryId ?? null; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    // ========== Student Discounts ==========
    onDiscountYearChange() {
        this.discountSessions = this.discountYearId
            ? this.allSessions.filter((s: any) => s.academicYearId == this.discountYearId)
            : [];
        let activeSession = this.discountSessions.find((s: any) => s.status === true);
        this.discountSessionId = activeSession ? activeSession.id : null;
        this.discountClasses = [];
        this.discountClassId = null;
        if (this.discountYearId) {
            this.classSvc.get(`/schoolClasses/byAcademicYearId/${this.discountYearId}`).subscribe({
                next: (classes: any) => {
                    this.discountClasses = (classes || []).sort((a: any, b: any) =>
                        (a.learningLevel?.rank || 0) - (b.learningLevel?.rank || 0));
                },
                error: () => {}
            });
        }
    }

    loadStudentDiscounts() {
        this.isLoading = true;
        this.reportsSvc.studentDiscounts(this.discountYearId, this.discountSessionId, this.discountClassId, this.discountSponsorId).subscribe({
            next: (r) => {
                this.discountReport = r;
                this.expandedDiscountStudents.clear();
                this.isLoading = false;
            },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    clearDiscountFilters() {
        this.clearReport(this.activeTab);
        let active = this.academicYears.find((y: any) => y.status === true);
        this.discountYearId = active ? active.id : null;
        this.onDiscountYearChange();
        this.discountReport = null;
        this.discountSponsorId = null;
    }

    // One student open at a time, as on the other report tabs.
    toggleDiscountStudent(studentId: number) {
        let open = this.expandedDiscountStudents.has(studentId);
        this.expandedDiscountStudents.clear();
        if (!open) this.expandedDiscountStudents.add(studentId);
    }

    isDiscountStudentExpanded(studentId: number): boolean {
        return this.expandedDiscountStudents.has(studentId);
    }

    // ========== Credit / Debit Notes ==========
    onNotesYearChange() {
        this.notesSessions = this.notesYearId
            ? this.allSessions.filter((s: any) => s.academicYearId == this.notesYearId)
            : [];
        let activeSession = this.notesSessions.find((s: any) => s.status === true);
        this.notesSessionId = activeSession ? activeSession.id : null;
        this.notesClasses = [];
        this.notesClassId = null;
        if (this.notesYearId) {
            this.classSvc.get(`/schoolClasses/byAcademicYearId/${this.notesYearId}`).subscribe({
                next: (classes: any) => {
                    this.notesClasses = (classes || []).sort((a: any, b: any) =>
                        (a.learningLevel?.rank || 0) - (b.learningLevel?.rank || 0));
                },
                error: () => {}
            });
        }
    }

    loadCreditDebitNotes() {
        if (!this.fromDate || !this.toDate) return;
        this.isLoading = true;
        this.reportsSvc.creditDebitNotes(this.fromDate, this.toDate,
            this.notesYearId, this.notesSessionId, this.notesClassId,
            this.notesType, this.notesStatus).subscribe({
            next: (r) => { this.notesReport = r; this.isLoading = false; },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    clearNotesFilters() {
        this.clearReport(this.activeTab);
        let active = this.academicYears.find((y: any) => y.status === true);
        this.notesYearId = active ? active.id : null;
        this.onNotesYearChange();
        this.notesType = '';
        this.notesStatus = '';
        this.notesReport = null;
    }

    getStatusBadge(status: string): string {
        const map: any = {Draft: 'bg-secondary', Submitted: 'bg-warning', Approved: 'bg-success', Rejected: 'bg-danger'};
        return map[status] || 'bg-secondary';
    }

    printReport() { window.print(); }

    // ---------- Drill-down: the transactions behind a figure, in a pop-up ----------

    @ViewChild('drill') drillDown!: FinanceDrilldownComponent;

    openLedger(accountId: number | null, from: string, to: string) {
        if (accountId) this.drillDown.show({kind: 'ledger', accountId}, {from, to});
    }

    // The balance sheet is at a date: its ledgers run from the start of that year.
    openBalanceLedger(accountId: number | null) {
        this.openLedger(accountId, this.asOfDate.slice(0, 4) + '-01-01', this.asOfDate);
    }

    openStatement(studentId: number, academicYearId: any, sessionId: any) {
        let year = this.academicYears.find((y) => y.id == academicYearId)?.name;
        let term = this.allSessions.find((s) => s.id == sessionId)?.sessionName;
        this.drillDown.show({kind: 'statement', studentId, academicYearId, sessionId, label: [term, year].filter(Boolean).join(' ')},
            {from: this.fromDate, to: this.toDate});
    }

    openDocument(type: string, id: number) {
        if (id) this.drillDown.show({kind: 'document', type, id}, {from: this.fromDate, to: this.toDate});
    }

    openExpenseCategory(c: any) {
        let rows = (this.expenseReport?.detail || []).filter((d: any) => d.expenseCategoryId === c.categoryId);
        this.drillDown.show({kind: 'expenses', title: c.category, subtitle: `Expenses, ${this.fromDate} to ${this.toDate}`, rows},
            {from: this.fromDate, to: this.toDate});
    }

    openBudgetLine(d: any, l: any) {
        let b = this.consolidatedBudget;
        let from = (b.startDate || '').slice(0, 10), to = (b.endDate || '').slice(0, 10);
        this.drillDown.show({kind: 'budgetLine', academicYearId: b.academicYearId, departmentId: d.departmentId, accountId: l.accountId,
            shared: !!l.shared, from, to}, {from, to});
    }

    tbTotalDebit(): number { return (this.trialBalance || []).reduce((s, r) => s + (r.debit || 0), 0); }
    tbTotalCredit(): number { return (this.trialBalance || []).reduce((s, r) => s + (r.credit || 0), 0); }
    outstandingTotal(): number { return (this.outstanding || []).reduce((s, r) => s + (r.balance || 0), 0); }

    loadConsolidatedBudget() {
        if (!this.selectedAcademicYearId) { this.toastr.info('Select an academic year.'); return; }
        this.isLoading = true;
        this.reportsSvc.consolidatedBudget(+this.selectedAcademicYearId).subscribe({
            next: (r) => {
                this.consolidatedBudget = r;
                this.expandedDepts.clear();
                this.isLoading = false;
            },
            error: (err) => { this.isLoading = false; this.toastr.error(err.error?.message || 'Error.'); }
        });
    }

    // One department open at a time, as on the other report tabs; the printout shows them all.
    toggleDept(deptId: number) {
        let open = this.expandedDepts.has(deptId);
        this.expandedDepts.clear();
        if (!open) this.expandedDepts.add(deptId);
    }

    isDeptExpanded(deptId: number): boolean {
        return this.expandedDepts.has(deptId);
    }

    getVarianceClass(v: number): string {
        if (v > 0) return 'text-success';
        if (v < 0) return 'text-danger';
        return '';
    }
}
