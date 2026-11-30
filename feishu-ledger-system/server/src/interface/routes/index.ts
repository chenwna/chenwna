import { Router } from 'express';
import { adminController } from '../controllers/adminController';
import { approvalController } from '../controllers/approvalController';
import { authController } from '../controllers/authController';
import { dashboardController } from '../controllers/dashboardController';
import { fileController } from '../controllers/fileController';
import { ledgerController } from '../controllers/ledgerController';
import { asyncHandler } from '../../shared/http';
import { auth, requireRole } from '../middleware/auth';
import { uploadMiddleware } from '../middleware/upload';

export const api = Router();

api.get('/health', (_req, res) => {
  res.json({ code: 0, message: 'ok', data: { status: 'up' } });
});

api.use(auth);

api.get('/me', authController.me);
api.get('/categories', asyncHandler(adminController.publicCategories));
api.get('/departments', asyncHandler(adminController.departments));
api.get('/users/search', asyncHandler(adminController.users));
api.get('/dashboard/summary', asyncHandler(dashboardController.summary));

api.get('/ledgers', asyncHandler(ledgerController.list));
api.post('/ledgers', asyncHandler(ledgerController.create));
api.post('/ledgers/export', asyncHandler(ledgerController.export));

api.get('/ledgers/:id', asyncHandler(ledgerController.detail));
api.patch('/ledgers/:id', asyncHandler(ledgerController.update));
api.delete('/ledgers/:id', asyncHandler(ledgerController.remove));
api.post('/ledgers/:id/submit', asyncHandler(ledgerController.submit));
api.post('/ledgers/:id/approve', asyncHandler(ledgerController.approve));
api.post('/ledgers/:id/reject', asyncHandler(ledgerController.reject));
api.post('/ledgers/:id/void', asyncHandler(ledgerController.void));
api.get('/ledgers/:id/history', asyncHandler(ledgerController.history));

api.get(
  '/approvals/pending',
  requireRole('approver', 'admin'),
  asyncHandler(approvalController.pending),
);
api.get(
  '/approvals/processed',
  requireRole('approver', 'admin'),
  asyncHandler(approvalController.processed),
);

api.post('/files', uploadMiddleware, asyncHandler(fileController.upload));
api.get('/files/:id/url', asyncHandler(fileController.url));
api.get('/files/:id/content', asyncHandler(fileController.content));

api.use('/admin', requireRole('admin'));
api.get('/admin/categories', asyncHandler(adminController.categories));
api.post('/admin/categories', asyncHandler(adminController.createCategory));
api.patch(
  '/admin/categories/:id',
  asyncHandler(adminController.updateCategory),
);
api.get('/admin/approvers', asyncHandler(adminController.approvers));
api.put('/admin/approvers', asyncHandler(adminController.saveApprovers));
api.get(
  '/admin/role-bindings',
  asyncHandler(adminController.roleBindings),
);
api.post(
  '/admin/role-bindings',
  asyncHandler(adminController.addRoleBinding),
);
api.delete(
  '/admin/role-bindings/:id',
  asyncHandler(adminController.deleteRoleBinding),
);
api.get(
  '/admin/field-permissions',
  asyncHandler(adminController.fieldPermissions),
);
api.put(
  '/admin/field-permissions',
  asyncHandler(adminController.saveFieldPermissions),
);
api.get('/admin/users', asyncHandler(adminController.users));
api.get('/admin/users/all', asyncHandler(adminController.allUsers));
api.post('/admin/users/sync', asyncHandler(adminController.syncUsers));
