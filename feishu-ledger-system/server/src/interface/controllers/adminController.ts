import type { Request, Response } from 'express';
import { adminService } from '../../business/adminService';
import { ok } from '../../shared/http';

export const adminController = {
  async categories(req: Request, res: Response) {
    return ok(res, await adminService.categories(req.user!));
  },

  async publicCategories(_req: Request, res: Response) {
    return ok(res, await adminService.publicCategories());
  },

  async createCategory(req: Request, res: Response) {
    const data = await adminService.createCategory(req.user!, req.body);
    return res.status(201).json({ code: 0, message: '类别已创建', data });
  },

  async updateCategory(req: Request, res: Response) {
    const data = await adminService.updateCategory(
      req.user!,
      req.params.id,
      req.body,
    );
    return ok(res, data, '类别已更新');
  },

  async approvers(_req: Request, res: Response) {
    return ok(res, await adminService.approvers());
  },

  async saveApprovers(req: Request, res: Response) {
    const data = await adminService.saveApprovers(req.user!, req.body);
    return ok(res, data, '审批人配置已保存');
  },

  async roleBindings(_req: Request, res: Response) {
    return ok(res, await adminService.roleBindings());
  },

  async addRoleBinding(req: Request, res: Response) {
    const data = await adminService.addRoleBinding(req.user!, req.body);
    return res.status(201).json({ code: 0, message: '角色绑定已添加', data });
  },

  async deleteRoleBinding(req: Request, res: Response) {
    await adminService.deleteRoleBinding(req.params.id);
    return ok(res, { id: req.params.id }, '角色绑定已移除');
  },

  async fieldPermissions(_req: Request, res: Response) {
    return ok(res, await adminService.fieldPermissions());
  },

  async saveFieldPermissions(req: Request, res: Response) {
    const data = await adminService.saveFieldPermissions(
      req.user!,
      req.body,
    );
    return ok(res, data, '字段权限已保存');
  },

  async users(req: Request, res: Response) {
    const keyword = String(req.query.keyword ?? '');
    return ok(res, await adminService.users(keyword));
  },

  async departments(_req: Request, res: Response) {
    return ok(res, await adminService.departments());
  },

  async allUsers(_req: Request, res: Response) {
    return ok(res, await adminService.allUsers());
  },

  async syncUsers(_req: Request, res: Response) {
    return ok(res, await adminService.syncUsers(), '通讯录同步完成');
  },
};
