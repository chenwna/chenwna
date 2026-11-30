import { dashboardRepo } from '../data/dashboardRepo';
import { toLedgerDto } from '../shared/serializers';
import type { CurrentUser } from '../permission/roles';

export const dashboardService = {
  async summary(user: CurrentUser) {
    const [summary, byCategory, recent] = await Promise.all([
      dashboardRepo.summary(user),
      dashboardRepo.categoryStats(user),
      dashboardRepo.recent(user, 6),
    ]);

    return {
      todayNew: Number(summary?.today_new ?? 0),
      pendingCount: Number(summary?.pending_count ?? 0),
      monthAmount: Number(summary?.month_amount ?? 0),
      total: Number(summary?.total ?? 0),
      byCategory: byCategory.map((row) => ({
        id: row.id,
        name: row.name,
        total: Number(row.total ?? 0),
        pending: Number(row.pending ?? 0),
      })),
      recent: recent.map((row) => toLedgerDto(row, user)),
    };
  },
};
