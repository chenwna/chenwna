import { Controller, Get, Injectable, Module, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { MysqlService } from '../../database/mysql.service';
import { daysAgo, startOfDay } from '../../common/utils/time';

interface Filters {
  where: string;
  params: unknown[];
  start: Date;
  end: Date;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly db: MysqlService) {}

  private buildFilters(query: Record<string, unknown>): Filters {
    const start = query.startDate ? new Date(`${query.startDate}T00:00:00.000Z`) : daysAgo(30);
    const end = query.endDate ? new Date(`${query.endDate}T23:59:59.999Z`) : new Date();
    const where: string[] = ['a.submitted_at BETWEEN ? AND ?'];
    const params: unknown[] = [start, end];
    if (query.companyId) {
      where.push('a.company_id = ?');
      params.push(query.companyId);
    }
    if (query.jobId) {
      where.push('a.job_id = ?');
      params.push(query.jobId);
    }
    return { where: where.join(' AND '), params, start, end };
  }

  async overview(query: Record<string, unknown>, req: Request) {
    const { where, params, start, end } = this.buildFilters(query);
    const today = startOfDay(new Date());
    const week = daysAgo(7);
    const month = daysAgo(30);

    const [counts, resume, screening, interview, offerStats, trend, jobsTop, companies, channels, education, majors, locations] =
      await Promise.all([
        this.db.queryOne<Record<string, number>>(
          `SELECT COUNT(*) AS total,
                  SUM(a.submitted_at >= ?) AS today,
                  SUM(a.submitted_at >= ?) AS week,
                  SUM(a.submitted_at >= ?) AS month
             FROM applications a WHERE ${where}`,
          [today, week, month, ...params],
        ),
        this.db.queryOne<Record<string, number>>(
          `SELECT COUNT(*) AS total,
                  SUM(EXISTS(SELECT 1 FROM resumes r WHERE r.application_id = a.id AND r.deleted_at IS NULL)) AS with_resume
             FROM applications a WHERE ${where}`,
          params,
        ),
        this.db.queryOne<Record<string, number>>(
          `SELECT
             SUM(a.status IN ('screening_passed','interview_mode_pending','interview_scheduling','first_interview_passed','further_evaluation','pending_hire','offer_sent','offer_confirmed','hired')) AS passed,
             SUM(a.status IN ('screening_failed','not_hired')) AS failed
             FROM applications a WHERE ${where}`,
          params,
        ),
        this.db.queryOne<Record<string, number>>(
          `SELECT COUNT(DISTINCT a.id) AS with_interview
             FROM applications a JOIN interviews i ON i.application_id = a.id
            WHERE ${where}`,
          params,
        ),
        this.db.queryOne<Record<string, number>>(
          `SELECT SUM(o.sent_at IS NOT NULL) AS sent,
                  SUM(o.offer_status = 'candidate_confirmed') AS confirmed,
                  SUM(o.offer_status = 'candidate_declined') AS declined
             FROM offers o JOIN applications a ON a.id = o.application_id
            WHERE ${where}`,
          params,
        ),
        this.db.query<{ d: string; total: number }>(
          `SELECT DATE_FORMAT(a.submitted_at, '%Y-%m-%d') AS d, COUNT(*) AS total
             FROM applications a WHERE ${where} GROUP BY DATE_FORMAT(a.submitted_at, '%Y-%m-%d') ORDER BY d`,
          params,
        ),
        this.db.query(
          `SELECT j.title AS name, COUNT(*) AS total
             FROM applications a JOIN jobs j ON j.id = a.job_id
            WHERE ${where} GROUP BY j.id, j.title ORDER BY total DESC LIMIT 10`,
          params,
        ),
        this.db.query(
          `SELECT co.name AS name, COUNT(*) AS total
             FROM applications a JOIN companies co ON co.id = a.company_id
            WHERE ${where} GROUP BY co.id, co.name ORDER BY total DESC LIMIT 10`,
          params,
        ),
        this.db.query(
          `SELECT COALESCE(a.source_channel, '未知') AS name, COUNT(*) AS total
             FROM applications a WHERE ${where} GROUP BY a.source_channel ORDER BY total DESC`,
          params,
        ),
        this.db.query(
          `SELECT COALESCE(c.education_level, '未知') AS name, COUNT(*) AS total
             FROM applications a JOIN candidates c ON c.id = a.candidate_id
            WHERE ${where} GROUP BY c.education_level ORDER BY total DESC`,
          params,
        ),
        this.db.query(
          `SELECT COALESCE(c.major, '未知') AS name, COUNT(*) AS total
             FROM applications a JOIN candidates c ON c.id = a.candidate_id
            WHERE ${where} GROUP BY c.major ORDER BY total DESC LIMIT 10`,
          params,
        ),
        this.db.query(
          `SELECT COALESCE(c.city, '未知') AS name, COUNT(*) AS total
             FROM applications a JOIN candidates c ON c.id = a.candidate_id
            WHERE ${where} GROUP BY c.city ORDER BY total DESC LIMIT 10`,
          params,
        ),
      ]);

    const [salaryBuckets, skillsTop, stageDurations, funnel] = await Promise.all([
      this.db.query(
        `SELECT bucket, COUNT(*) AS total FROM (
           SELECT CASE
             WHEN c.expected_salary_min IS NULL THEN '未知'
             WHEN c.expected_salary_min < 5000 THEN '<5k'
             WHEN c.expected_salary_min < 10000 THEN '5k-10k'
             WHEN c.expected_salary_min < 20000 THEN '10k-20k'
             WHEN c.expected_salary_min < 30000 THEN '20k-30k'
             ELSE '30k+'
           END AS bucket
           FROM applications a JOIN candidates c ON c.id = a.candidate_id WHERE ${where}
         ) t GROUP BY bucket`,
        params,
      ),
      this.db.query<{ skill_ids: unknown }>(
        `SELECT c.skill_ids FROM applications a JOIN candidates c ON c.id = a.candidate_id WHERE ${where}`,
        params,
      ),
      this.db.query(
        `SELECT to_status, ROUND(AVG(sec)) AS avg_seconds, COUNT(*) AS samples FROM (
           SELECT application_id, to_status,
                  TIMESTAMPDIFF(SECOND, LAG(created_at) OVER (PARTITION BY application_id ORDER BY created_at), created_at) AS sec
             FROM application_status_logs
         ) t WHERE sec IS NOT NULL GROUP BY to_status ORDER BY avg_seconds DESC`,
      ),
      this.db.query(
        `SELECT
           SUM(a.status IN ('submitted','screening','screening_passed','screening_failed','interview_mode_pending','interview_scheduling','first_interview_passed','first_interview_failed','further_evaluation','pending_hire','offer_sent','offer_confirmed','hired')) AS applied,
           SUM(a.status IN ('screening_passed','interview_mode_pending','interview_scheduling','first_interview_passed','further_evaluation','pending_hire','offer_sent','offer_confirmed','hired')) AS screened,
           SUM(a.status IN ('interview_mode_pending','interview_scheduling','first_interview_passed','further_evaluation','pending_hire','offer_sent','offer_confirmed','hired')) AS interviewed,
           SUM(a.status IN ('pending_hire','offer_sent','offer_confirmed','hired')) AS offer,
           SUM(a.status IN ('offer_confirmed','hired')) AS accepted,
           SUM(a.status = 'hired') AS hired
         FROM applications a WHERE ${where}`,
        params,
      ),
    ]);

    const skillCount = new Map<string, number>();
    for (const row of skillsTop as { skill_ids: unknown }[]) {
      const ids = typeof row.skill_ids === 'string' ? JSON.parse(row.skill_ids) : row.skill_ids;
      if (Array.isArray(ids)) {
        for (const id of ids) skillCount.set(String(id), (skillCount.get(String(id)) || 0) + 1);
      }
    }
    let skillNames: { name: string; total: number }[] = [];
    if (skillCount.size) {
      const ids = [...skillCount.keys()];
      const rows = await this.db.query<{ id: string; name: string }>(
        `SELECT id, name FROM skills WHERE id IN (${ids.map(() => '?').join(',')})`,
        ids,
      );
      skillNames = rows
        .map((s) => ({ name: s.name, total: skillCount.get(s.id) || 0 }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 10);
    }

    const total = Number(counts?.total || 0);
    const passed = Number(screening?.passed || 0);
    const failed = Number(screening?.failed || 0);
    const sent = Number(offerStats?.sent || 0);
    const confirmed = Number(offerStats?.confirmed || 0);
    const declined = Number(offerStats?.declined || 0);
    const withResume = Number(resume?.with_resume || 0);
    const withInterview = Number(interview?.with_interview || 0);

    const trendMap = new Map(trend.map((t) => [t.d, Number(t.total)]));
    const filledTrend: { date: string; total: number }[] = [];
    const cursor = new Date(start);
    while (cursor <= end && filledTrend.length < 120) {
      const key = cursor.toISOString().slice(0, 10);
      filledTrend.push({ date: key, total: trendMap.get(key) || 0 });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    return {
      range: { start: start.toISOString(), end: end.toISOString() },
      metrics: {
        total,
        today: Number(counts?.today || 0),
        week: Number(counts?.week || 0),
        month: Number(counts?.month || 0),
        resumeRate: total ? Math.round((withResume / total) * 1000) / 10 : 0,
        screeningPassRate: passed + failed ? Math.round((passed / (passed + failed)) * 1000) / 10 : 0,
        interviewConversion: passed ? Math.round((withInterview / passed) * 1000) / 10 : 0,
        offersSent: sent,
        offerAcceptRate: sent ? Math.round((confirmed / sent) * 1000) / 10 : 0,
        declineRate: sent + declined ? Math.round((declined / (sent + declined)) * 1000) / 10 : 0,
        hired: Number((funnel[0] as Record<string, number> | undefined)?.hired || 0),
      },
      trend: filledTrend,
      jobsTop,
      companies,
      channels,
      education,
      majors,
      locations,
      salaryBuckets,
      skillsTop: skillNames,
      stageDurations,
      funnel: funnel[0] || {},
      permissions: req.authz?.permissions || [],
    };
  }

  async dashboard(req: Request) {
    const [counts, trend, todos, interviews] = await Promise.all([
      this.db.queryOne<Record<string, number>>(
        `SELECT COUNT(*) AS total,
                SUM(submitted_at >= ?) AS today,
                SUM(status IN ('submitted','screening')) AS pending_screen,
                SUM(status IN ('screening_passed','interview_mode_pending')) AS pending_interview
           FROM applications`,
        [startOfDay(new Date())],
      ),
      this.db.query<{ d: string; total: number }>(
        `SELECT DATE_FORMAT(submitted_at, '%Y-%m-%d') AS d, COUNT(*) AS total
           FROM applications WHERE submitted_at >= ? GROUP BY DATE_FORMAT(submitted_at, '%Y-%m-%d') ORDER BY d`,
        [daysAgo(14)],
      ),
      this.db.queryOne<Record<string, number>>(
        `SELECT
           (SELECT COUNT(*) FROM offers WHERE approval_status = 'pending_approval') AS pending_approvals,
           (SELECT COUNT(*) FROM offers WHERE offer_status = 'sent') AS offers_to_confirm,
           (SELECT COUNT(*) FROM privacy_requests WHERE status = 'pending') AS pending_privacy`,
      ),
      this.db.queryOne<Record<string, number>>(
        `SELECT COUNT(*) AS upcoming FROM interviews
          WHERE status = 'scheduled' AND scheduled_at BETWEEN CURRENT_TIMESTAMP(3) AND DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL 7 DAY)`,
      ),
    ]);

    const trendMap = new Map(trend.map((t) => [t.d, Number(t.total)]));
    const filled: { date: string; total: number }[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = daysAgo(i);
      const key = d.toISOString().slice(0, 10);
      filled.push({ date: key, total: trendMap.get(key) || 0 });
    }

    return {
      permissions: req.authz?.permissions || [],
      metrics: {
        total: Number(counts?.total || 0),
        today: Number(counts?.today || 0),
        pendingScreen: Number(counts?.pending_screen || 0),
        pendingApprovals: Number(todos?.pending_approvals || 0),
        upcomingInterviews: Number(interviews?.upcoming || 0),
      },
      trend: filled,
      todos: {
        pendingScreen: Number(counts?.pending_screen || 0),
        pendingInterviews: Number(counts?.pending_interview || 0),
        offersToConfirm: Number(todos?.offers_to_confirm || 0),
        pendingPrivacy: Number(todos?.pending_privacy || 0),
      },
    };
  }
}

@Controller('api/admin')
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get('dashboard')
  @RequirePermissions('dashboard.view')
  dashboard(@Req() req: Request) {
    return this.service.dashboard(req);
  }

  @Get('analytics/overview')
  @RequirePermissions('analytics.view')
  overview(@Query() query: Record<string, unknown>, @Req() req: Request) {
    return this.service.overview(query, req);
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
