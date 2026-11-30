import { approvalRepo } from '../data/approvalRepo';
import { toLedgerDto } from '../shared/serializers';
import type { CurrentUser } from '../permission/roles';

export const approvalService = {
  async pending(user: CurrentUser, page: number, pageSize: number) {
    const result = await approvalRepo.pending(user, page, pageSize);
    return {
      items: result.items.map((row) => toLedgerDto(row, user)),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / pageSize),
    };
  },

  async processed(user: CurrentUser, page: number, pageSize: number) {
    const result = await approvalRepo.processed(user, page, pageSize);
    return {
      items: result.items.map((row) => toLedgerDto(row, user)),
      page,
      pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / pageSize),
    };
  },
};
