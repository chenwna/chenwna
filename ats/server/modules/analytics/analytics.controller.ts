import { Controller, Get, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MysqlService } from '../../database/mysql.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { maskCandidate } from '../shared/ats.util';

const scopeClause = (scopes: string[] | null | undefined, alias: string) => {
  if (!scopes || !scopes.length) return { sql: '', params: [] as any[] };
  return { sql: ` AND ${alias}.company_id IN (${scopes.map(() => '?').join(',')})`, params: scopes };
};

@Controller('api/admin')
export class AnalyticsController {
  constructor(private readonly db: MysqlService) {}

  @Get('dashboard')
  @RequirePermissions('dashboard.view')
  async dashboard(@Req() req: Request) {
    const scope = scopeClause(req.authz?.companyScopes, 'a');
    const statusRows = await this.db.query<any>(
      `SELECT status, COUNT(*) AS count FROM applications a WHERE 1 = 1${scope.sql} GROUP BY status`, scope.params,
    );
    const statusMap: Record<string, number> = {};
    for (const row of statusRows) statusMap[row.status] = Number(row.count);
    const totalApplications = statusRows.reduce((sum, r) => sum + Number(r.count), 0);

    const openJobs = await this.db.queryOne<any>(
      `SELECT COUNT(*) AS total FROM jobs j WHERE j.status = 'open'${scope.sql.replace('a.company_id', 'j.company_id')}`,
      scope.params,
    );
    const pendingApprovals = await this.db.queryOne<any>(
      `SELECT COUNT(*) AS total FROM offers o WHERE o.approval_status = 'pending_approval'${scope.sql.replace('a.company_id', 'o.company_id')}`,
      scope.params,
    );
    const upcomingInterviews = await this.db.queryOne<any>(
      `SELECT COUNT(*) AS total FROM interviews i JOIN applications a ON a.id = i.application_id
        WHERE i.status = 'scheduled' AND i.scheduled_at BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 7 DAY)${scope.sql}`,
      scope.params,
    );
    const expiringOffers = await this.db.queryOne<any>(
      `SELECT COUNT(*) AS total FROM offers o WHERE o.offer_status IN ('sent','approved')
        AND o.expires_at BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 7 DAY)${scope.sql.replace('a.company_id', 'o.company_id')}`,
      scope.params,
    );
    const todaySubmitted = await this.db.queryOne<any>(
      `SELECT COUNT(*) AS total FROM applications a WHERE a.submitted_at >= CURDATE()${scope.sql}`, scope.params,
    );
    const recent = await this.db.query<any>(
      `SELECT a.id, a.application_no, a.status, a.match_score, a.submitted_at, c.name AS candidate_name,
              j.title AS job_title, co.name AS company_name
         FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
         LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id
        WHERE 1 = 1${scope.sql} ORDER BY a.submitted_at DESC LIMIT 8`,
      scope.params,
    );
    const trend = await this.db.query<any>(
      `SELECT DATE_FORMAT(a.submitted_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM applications a WHERE a.submitted_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)${scope.sql}
        GROUP BY DATE_FORMAT(a.submitted_at, '%Y-%m-%d') ORDER BY date ASC`,
      scope.params,
    );
    const byCompany = await this.db.query<any>(
      `SELECT co.id AS company_id, co.name AS company_name, COUNT(*) AS count
         FROM applications a JOIN companies co ON co.id = a.company_id WHERE 1 = 1${scope.sql}
        GROUP BY co.id, co.name ORDER BY count DESC`,
      scope.params,
    );
    return {
      total_applications: totalApplications,
      open_jobs: Number(openJobs?.total || 0),
      pending_approvals: Number(pendingApprovals?.total || 0),
      upcoming_interviews: Number(upcomingInterviews?.total || 0),
      expiring_offers: Number(expiringOffers?.total || 0),
      today_submitted: Number(todaySubmitted?.total || 0),
      status_counts: statusMap,
      funnel: ['submitted', 'screening', 'screening_passed', 'interview_scheduling', 'pending_hire', 'offer_sent', 'offer_confirmed', 'hired']
        .map((status) => ({ status, count: statusMap[status] || 0 })),
      trend,
      by_company: byCompany,
      recent_applications: recent.map((r) => maskCandidate(r)),
    };
  }

  @Get('analytics/overview')
  @RequirePermissions('analytics.view')
  async overview(@Query() query: Record<string, any>, @Req() req: Request) {
    const clauses: string[] = ['1 = 1'];
    const params: any[] = [];
    if (query.startDate) { clauses.push('a.submitted_at >= ?'); params.push(new Date(`${query.startDate} 00:00:00`)); }
    if (query.endDate) { clauses.push('a.submitted_at <= ?'); params.push(new Date(`${query.endDate} 23:59:59`)); }
    if (query.companyId) { clauses.push('a.company_id = ?'); params.push(query.companyId); }
    if (query.jobId) { clauses.push('a.job_id = ?'); params.push(query.jobId); }
    const scopes = req.authz?.companyScopes;
    if (scopes && scopes.length) {
      clauses.push(`a.company_id IN (${scopes.map(() => '?').join(',')})`);
      params.push(...scopes);
    }
    const where = clauses.join(' AND ');
    const statusRows = await this.db.query<any>(
      `SELECT status, COUNT(*) AS count FROM applications a WHERE ${where} GROUP BY status`, params,
    );
    const total = statusRows.reduce((sum, r) => sum + Number(r.count), 0);
    const statusMap: Record<string, number> = {};
    for (const row of statusRows) statusMap[row.status] = Number(row.count);
    const byDay = await this.db.query<any>(
      `SELECT DATE_FORMAT(a.submitted_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM applications a WHERE ${where} GROUP BY DATE_FORMAT(a.submitted_at, '%Y-%m-%d') ORDER BY date ASC`, params,
    );
    const byJob = await this.db.query<any>(
      `SELECT a.job_id, j.title AS job_title, co.name AS company_name, COUNT(*) AS count
         FROM applications a LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN companies co ON co.id = a.company_id
        WHERE ${where} GROUP BY a.job_id, j.title, co.name ORDER BY count DESC LIMIT 10`, params,
    );
    const byCompany = await this.db.query<any>(
      `SELECT a.company_id, co.name AS company_name, COUNT(*) AS count
         FROM applications a LEFT JOIN companies co ON co.id = a.company_id
        WHERE ${where} GROUP BY a.company_id, co.name ORDER BY count DESC`, params,
    );
    const byEducation = await this.db.query<any>(
      `SELECT c.education_level, COUNT(*) AS count FROM applications a LEFT JOIN candidates c ON c.id = a.candidate_id
        WHERE ${where} GROUP BY c.education_level ORDER BY count DESC`, params,
    );
    const interviewCount = await this.db.queryOne<any>(
      `SELECT COUNT(*) AS total FROM interviews i JOIN applications a ON a.id = i.application_id WHERE ${where} AND i.status <> 'cancelled'`, params,
    );
    const offerRows = await this.db.query<any>(
      `SELECT o.offer_status, COUNT(*) AS count FROM offers o JOIN applications a ON a.id = o.application_id WHERE ${where} GROUP BY o.offer_status`, params,
    );
    const offerMap: Record<string, number> = {};
    for (const row of offerRows) offerMap[row.offer_status] = Number(row.count);
    const hired = statusMap.hired || 0;
    const offered = (statusMap.offer_sent || 0) + (statusMap.offer_confirmed || 0) + hired;
    return {
      total_applications: total,
      interviews: Number(interviewCount?.total || 0),
      offers: offerRows.reduce((sum, r) => sum + Number(r.count), 0),
      hired,
      offer_status_counts: offerMap,
      status_counts: statusMap,
      by_status: statusRows.map((r) => ({ status: r.status, count: Number(r.count) })),
      by_day: byDay,
      by_job: byJob,
      by_company: byCompany,
      by_education: byEducation,
      conversion: {
        screening_rate: total ? Number((((statusMap.screening_passed || 0) + (statusMap.screening_failed || 0)) / total * 100).toFixed(1)) : 0,
        interview_rate: total ? Number(((Number(interviewCount?.total || 0) / total) * 100).toFixed(1)) : 0,
        offer_rate: total ? Number(((offered / total) * 100).toFixed(1)) : 0,
        hire_rate: total ? Number(((hired / total) * 100).toFixed(1)) : 0,
      },
    };
  }
}
