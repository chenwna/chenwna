import { z } from 'zod';
import { adminRepo } from '../data/adminRepo';
import { userRepo } from '../data/userRepo';
import { loadFieldMatrix } from '../permission/fieldPolicy';
import { AppError, ErrorCode } from '../shared/errors';
import type { CurrentUser } from '../permission/roles';

const categorySchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(50),
  prefix: z.string().trim().min(2).max(10).toUpperCase(),
  enabled: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
});

const categoryUpdateSchema = categorySchema.partial();

const approverInputSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  approverOpenId: z.string().min(1),
  approverName: z.string().min(1).max(100),
  priority: z.coerce.number().int().optional(),
  enabled: z.boolean().optional(),
});

const approverListSchema = z.object({
  items: z.array(approverInputSchema),
});

const roleBindingSchema = z.object({
  role: z.enum(['admin', 'approver', 'member']),
  subjectType: z.enum(['user', 'department']),
  subjectId: z.string().min(1),
  subjectName: z.string().max(200).optional().nullable(),
});

const fieldPermissionSchema = z.object({
  items: z.array(
    z.object({
      role: z.enum(['admin', 'approver', 'member']),
      fieldKey: z.string().min(1).max(50),
      canView: z.boolean(),
      canEdit: z.boolean(),
    }),
  ),
});

export const adminService = {
  async categories(user: CurrentUser) {
    return adminRepo.listCategories(user.roles.includes('admin'));
  },

  async publicCategories() {
    return adminRepo.listCategories(false);
  },

  async createCategory(user: CurrentUser, raw: unknown) {
    const input = categorySchema.parse(raw);
    return adminRepo.createCategory(input, user.openId);
  },

  async updateCategory(user: CurrentUser, id: string, raw: unknown) {
    const input = categoryUpdateSchema.parse(raw);
    return adminRepo.updateCategory(id, input, user.openId);
  },

  async approvers() {
    return adminRepo.listApprovers();
  },

  async saveApprovers(user: CurrentUser, raw: unknown) {
    const { items } = approverListSchema.parse(raw);
    for (const item of items) {
      try {
        const approver = await userRepo.ensureByOpenId(item.approverOpenId);
        item.approverName = approver.name;
      } catch {
        throw new AppError(
          ErrorCode.HANDLER_INVALID,
          `审批人不存在：${item.approverOpenId}`,
        );
      }
    }
    await adminRepo.saveApprovers(
      items.map((item) => ({
        categoryId: item.categoryId ?? null,
        approverOpenId: item.approverOpenId,
        approverName: item.approverName,
        priority: item.priority,
        enabled: item.enabled,
      })),
      user.openId,
    );
    return adminRepo.listApprovers();
  },

  async roleBindings() {
    return adminRepo.listRoleBindings();
  },

  async addRoleBinding(user: CurrentUser, raw: unknown) {
    const input = roleBindingSchema.parse(raw);
    return adminRepo.addRoleBinding(input, user.openId);
  },

  async deleteRoleBinding(id: string) {
    await adminRepo.deleteRoleBinding(id);
  },

  async fieldPermissions() {
    return adminRepo.listFieldPermissions();
  },

  async saveFieldPermissions(user: CurrentUser, raw: unknown) {
    const { items } = fieldPermissionSchema.parse(raw);
    await adminRepo.saveFieldPermissions(items, user.openId);
    await loadFieldMatrix();
    return adminRepo.listFieldPermissions();
  },

  async users(keyword: string) {
    return userRepo.search(keyword);
  },

  async departments() {
    return userRepo.listDepartments();
  },

  async allUsers() {
    return userRepo.listAll();
  },

  async syncUsers() {
    return userRepo.syncFromFeishu();
  },

  async usersByIds(ids: string[]) {
    const all = await userRepo.listAll();
    const map = new Map(all.map((user) => [user.openId, user]));
    return ids.map((id) => map.get(id)).filter(Boolean);
  },
};
