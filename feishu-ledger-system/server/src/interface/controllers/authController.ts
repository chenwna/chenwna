import type { Request, Response } from 'express';
import { getFieldMatrix } from '../../permission/fieldPolicy';
import { ok } from '../../shared/http';

export const authController = {
  me(req: Request, res: Response) {
    const user = req.user!;
    const matrix = getFieldMatrix();
    const fieldPermissions: Record<string, { view: boolean; edit: boolean }> = {};

    for (const role of user.roles) {
      for (const [fieldKey, rule] of Object.entries(matrix[role] ?? {})) {
        const current = fieldPermissions[fieldKey] ?? {
          view: false,
          edit: false,
        };
        fieldPermissions[fieldKey] = {
          view: current.view || rule.view,
          edit: current.edit || rule.edit,
        };
      }
    }

    if (user.roles.includes('admin')) {
      for (const key of Object.keys(fieldPermissions)) {
        fieldPermissions[key] = { view: true, edit: true };
      }
    }

    return ok(res, { ...user, fieldPermissions });
  },
};
