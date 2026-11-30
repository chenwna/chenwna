import { z } from 'zod';
import { pool, withTransaction } from '../data/db';
import { ledgerRepo, type UpdateLedgerPatch } from '../data/ledgerRepo';
import { approvalRepo } from '../data/approvalRepo';
import { changeRepo } from '../data/changeRepo';
import { attachmentRepo } from '../data/attachmentRepo';
import { userRepo } from '../data/userRepo';
import {
  canDeleteLedger,
  canEditLedger,
  type LedgerLike,
} from '../permission/policies';
import { assertEditableFields } from '../permission/fieldPolicy';
import { notificationService } from './notificationService';
import { AppError, ErrorCode } from '../shared/errors';
import {
  toApprovalDto,
  toAttachmentDto,
  toChangeDto,
  toLedgerDto,
} from '../shared/serializers';
import { isAdmin, type CurrentUser } from '../permission/roles';
import type { LedgerFilter } from '../data/ledgerQuery';

const todayShanghai = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(
    new Date(),
  );

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD');

const createSchema = z.object({
  ledgerNo: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, '台账编号只能包含字母、数字、下划线和中划线')
    .optional()
    .transform((value) => value || undefined),
  categoryId: z.string().uuid('请选择台账类别'),
  occurredDate: dateString.refine(
    (value) => value <= todayShanghai(),
    '发生日期不能晚于今天',
  ),
  amount: z.coerce
    .number()
    .min(0, '金额必须大于等于 0')
    .max(999_999_999_999.99),
  handlerId: z.string().min(1, '请选择经办人'),
  departmentId: z.string().nullable().optional(),
  departmentName: z.string().nullable().optional(),
  project: z.string().max(200).nullable().optional(),
  counterparty: z.string().max(200).nullable().optional(),
  remark: z.string().max(500).nullable().optional(),
  attachmentIds: z.array(z.string().uuid()).max(10).optional(),
});

const updateSchema = createSchema
  .omit({ ledgerNo: true })
  .partial()
  .extend({ version: z.coerce.number().int().positive() });

const submitSchema = z.object({
  version: z.coerce.number().int().positive(),
});

const approveSchema = z.object({
  version: z.coerce.number().int().positive(),
  comment: z.string().max(500).optional(),
});

const rejectSchema = z.object({
  version: z.coerce.number().int().positive(),
  comment: z.string().trim().min(1, '请填写驳回意见').max(500),
});

const voidSchema = z.object({
  version: z.coerce.number().int().positive(),
  comment: z.string().trim().min(1, '请填写作废原因').max(200),
});

const deleteSchema = z.object({
  reason: z.string().max(200).optional(),
});

const FIELD_KEYS: Record<string, string> = {
  categoryId: 'category',
  occurredDate: 'occurred_date',
  amount: 'amount',
  handlerId: 'handler',
  departmentId: 'department',
  departmentName: 'department',
  project: 'project',
  counterparty: 'counterparty',
  remark: 'remark',
};

async function getCategory(categoryId: string) {
  const { rows } = await pool.query<{ id: string; prefix: string }>(
    `SELECT id, prefix FROM ledger_category WHERE id = $1 AND enabled = TRUE`,
    [categoryId],
  );
  if (!rows[0]) {
    throw new AppError(ErrorCode.CATEGORY_INVALID, '台账类别不存在或已停用');
  }
  return rows[0];
}

async function getHandler(handlerId: string) {
  try {
    const handler = await userRepo.ensureByOpenId(handlerId);
    return handler;
  } catch {
    throw new AppError(
      ErrorCode.HANDLER_INVALID,
      '经办人必须来自飞书通讯录，请重新选择',
    );
  }
}

async function assertUniqueLedgerNo(ledgerNo: string) {
  const { rows } = await pool.query(
    `SELECT 1 FROM ledger WHERE ledger_no = $1 LIMIT 1`,
    [ledgerNo],
  );
  if (rows.length > 0) {
    throw new AppError(ErrorCode.DUPLICATE_LEDGER_NO, '台账编号已存在');
  }
}

async function nextLedgerNo(prefix: string): Promise<string> {
  const { rows } = await pool.query<{ n: string }>(
    `SELECT nextval('ledger_no_seq') AS n`,
  );
  const date = todayShanghai().replace(/-/g, '');
  return `${prefix}-${date}-${String(rows[0].n).padStart(4, '0')}`;
}

async function getDetail(user: CurrentUser, id: string) {
  const ledger = await ledgerRepo.findByIdScoped(user, id);
  if (!ledger) {
    throw new AppError(ErrorCode.NOT_FOUND, '台账不存在或无权查看', 404);
  }

  const [attachments, approvals, changes] = await Promise.all([
    attachmentRepo.listByLedger(id),
    approvalRepo.listByLedger(id),
    changeRepo.list(id, 20, 0),
  ]);

  return {
    ...toLedgerDto(ledger, user),
    attachments: attachments.map(toAttachmentDto),
    approvals: approvals.map(toApprovalDto),
    changes: changes.items.map(toChangeDto),
    changeTotal: changes.total,
  };
}

export const ledgerService = {
  parseCreate(input: unknown) {
    return createSchema.parse(input);
  },

  parseUpdate(input: unknown) {
    return updateSchema.parse(input);
  },

  async list(user: CurrentUser, filter: LedgerFilter, page: number, pageSize: number) {
    const result = await ledgerRepo.page(user, filter, page, pageSize);
    return {
      ...result,
      items: result.items.map((row) => toLedgerDto(row, user)),
    };
  },

  async detail(user: CurrentUser, id: string) {
    return getDetail(user, id);
  },

  async create(user: CurrentUser, input: z.infer<typeof createSchema>) {
    const category = await getCategory(input.categoryId);
    const handler = await getHandler(input.handlerId);

    if (input.departmentId && !handler.departmentIds.includes(input.departmentId)) {
      throw new AppError(
        ErrorCode.HANDLER_INVALID,
        '经办人不属于所选部门',
      );
    }

    const ledgerNo = input.ledgerNo ?? (await nextLedgerNo(category.prefix));
    await assertUniqueLedgerNo(ledgerNo);

    const created = await withTransaction(async (client) => {
      const ledger = await ledgerRepo.insert(client, {
        ledgerNo,
        categoryId: input.categoryId,
        occurredDate: input.occurredDate,
        amount: input.amount,
        handlerId: handler.openId,
        handlerName: handler.name,
        departmentId:
          input.departmentId ?? handler.primaryDepartmentId ?? null,
        departmentName:
          input.departmentName ?? handler.primaryDepartmentName ?? null,
        project: input.project ?? null,
        counterparty: input.counterparty ?? null,
        remark: input.remark ?? null,
        createdBy: user.openId,
      });

      if (input.attachmentIds?.length) {
        await attachmentRepo.bind(
          client,
          ledger.id,
          input.attachmentIds,
          user,
        );
      }

      await changeRepo.append(
        client,
        ledger.id,
        'create',
        null,
        {
          ledgerNo: ledger.ledger_no,
          categoryId: input.categoryId,
          occurredDate: input.occurredDate,
          amount: input.amount,
          handlerId: handler.openId,
          handlerName: handler.name,
          project: input.project ?? null,
          counterparty: input.counterparty ?? null,
          remark: input.remark ?? null,
        },
        user,
      );

      return ledger;
    });

    return getDetail(user, created.id);
  },

  async update(
    user: CurrentUser,
    id: string,
    input: z.infer<typeof updateSchema>,
  ) {
    const { version, attachmentIds, ...patch } = input;

    if (patch.categoryId) {
      await getCategory(patch.categoryId);
    }
    if (patch.handlerId) {
      const handler = await getHandler(patch.handlerId);
      if (
        patch.departmentId &&
        !handler.departmentIds.includes(patch.departmentId)
      ) {
        throw new AppError(
          ErrorCode.HANDLER_INVALID,
          '经办人不属于所选部门',
        );
      }
    }

    assertEditableFields(
      user,
      Object.keys(patch)
        .map((key) => FIELD_KEYS[key])
        .filter(Boolean),
    );
    if (attachmentIds?.length) {
      assertEditableFields(user, ['attachments']);
    }

    let handlerName: string | null = null;
    let nextHandler:
      | Awaited<ReturnType<typeof getHandler>>
      | null = null;
    if (patch.handlerId) {
      nextHandler = await getHandler(patch.handlerId);
      handlerName = nextHandler.name;
    }

    await withTransaction(async (client) => {
      const ledger = await ledgerRepo.findRawById(client, id);
      if (!ledger) {
        throw new AppError(ErrorCode.NOT_FOUND, '台账不存在', 404);
      }
      if (!canEditLedger(user, ledger as LedgerLike)) {
        throw new AppError(
          ErrorCode.LEDGER_FORBIDDEN,
          '无权编辑该台账，仅本人草稿或驳回记录可编辑',
          403,
        );
      }

      if (
        nextHandler &&
        !patch.departmentId &&
        ledger.department_id &&
        !nextHandler.departmentIds.includes(ledger.department_id)
      ) {
        throw new AppError(
          ErrorCode.HANDLER_INVALID,
          '新经办人不属于台账当前部门，请同时调整部门',
        );
      }

      const repoPatch: UpdateLedgerPatch = {
        ...patch,
        userId: user.openId,
      };
      if (patch.handlerId) {
        repoPatch.handlerName = handlerName;
      }

      const updated = await ledgerRepo.update(client, id, version, repoPatch);
      if (!updated) {
        throw new AppError(
          ErrorCode.CONFLICT,
          '数据已被他人修改，或当前状态不可编辑，请刷新后重试',
          409,
        );
      }

      if (attachmentIds?.length) {
        await attachmentRepo.bind(client, id, attachmentIds, user);
      }

      await changeRepo.append(
        client,
        id,
        'update',
        {
          categoryId: ledger.category_id,
          occurredDate: ledger.occurred_date,
          amount: ledger.amount,
          handlerId: ledger.handler_id,
          departmentId: ledger.department_id,
          project: ledger.project,
          counterparty: ledger.counterparty,
          remark: ledger.remark,
        },
        patch,
        user,
      );
    });

    return getDetail(user, id);
  },

  async submit(user: CurrentUser, id: string, raw: unknown) {
    const { version } = submitSchema.parse(raw);

    const result = await withTransaction(async (client) => {
      const ledger = await ledgerRepo.findRawById(client, id);
      if (!ledger) {
        throw new AppError(ErrorCode.NOT_FOUND, '台账不存在', 404);
      }
      if (!canEditLedger(user, ledger as LedgerLike)) {
        throw new AppError(
          ErrorCode.LEDGER_FORBIDDEN,
          '无权提交该台账',
          403,
        );
      }
      if (!['draft', 'rejected'].includes(ledger.status)) {
        throw new AppError(
          ErrorCode.STATE_INVALID,
          '当前状态不可提交审批',
          409,
        );
      }

      const approver = await approvalRepo.resolveApprover(
        client,
        ledger.category_id,
      );
      if (!approver) {
        throw new AppError(
          ErrorCode.APPROVER_NOT_CONFIGURED,
          '该类别未配置审批人，请联系管理员',
          409,
        );
      }

      const updated = await ledgerRepo.submit(
        client,
        id,
        version,
        approver,
        user.openId,
      );
      if (!updated) {
        throw new AppError(
          ErrorCode.CONFLICT,
          '数据已被他人修改，请刷新后重试',
          409,
        );
      }

      await approvalRepo.insert(client, {
        ledgerId: id,
        action: 'submit',
        fromStatus: ledger.status,
        toStatus: 'pending',
        operatorId: user.openId,
        operatorName: user.name,
      });
      await changeRepo.append(
        client,
        id,
        'submit',
        { status: ledger.status },
        { status: 'pending', approver: approver.name },
        user,
      );

      return { updated, approver };
    });

    await notificationService.notifyPending(result.updated, result.approver);
    return getDetail(user, id);
  },

  async approve(user: CurrentUser, id: string, raw: unknown) {
    const { version, comment } = approveSchema.parse(raw);

    const result = await withTransaction(async (client) => {
      const ledger = await ledgerRepo.findRawById(client, id);
      if (!ledger) {
        throw new AppError(ErrorCode.NOT_FOUND, '台账不存在', 404);
      }
      if (
        ledger.current_approver_id !== user.openId &&
        !isAdmin(user)
      ) {
        throw new AppError(
          ErrorCode.LEDGER_FORBIDDEN,
          '无权审批该台账',
          403,
        );
      }
      if (ledger.status !== 'pending') {
        throw new AppError(
          ErrorCode.STATE_INVALID,
          '当前状态不可审批',
          409,
        );
      }

      const updated = await ledgerRepo.approve(
        client,
        id,
        version,
        user,
        isAdmin(user),
      );
      if (!updated) {
        throw new AppError(
          ErrorCode.CONFLICT,
          '数据已被他人修改，请刷新后重试',
          409,
        );
      }

      await approvalRepo.insert(client, {
        ledgerId: id,
        action: 'approve',
        fromStatus: 'pending',
        toStatus: 'approved',
        operatorId: user.openId,
        operatorName: user.name,
        comment: comment ?? null,
      });
      await changeRepo.append(
        client,
        id,
        'approve',
        { status: 'pending' },
        { status: 'approved', comment: comment ?? '' },
        user,
      );

      return updated;
    });

    await notificationService.notifyResult(
      result,
      'approved',
      comment,
      user,
    );
    return getDetail(user, id);
  },

  async reject(user: CurrentUser, id: string, raw: unknown) {
    const { version, comment } = rejectSchema.parse(raw);

    const result = await withTransaction(async (client) => {
      const ledger = await ledgerRepo.findRawById(client, id);
      if (!ledger) {
        throw new AppError(ErrorCode.NOT_FOUND, '台账不存在', 404);
      }
      if (
        ledger.current_approver_id !== user.openId &&
        !isAdmin(user)
      ) {
        throw new AppError(
          ErrorCode.LEDGER_FORBIDDEN,
          '无权审批该台账',
          403,
        );
      }
      if (ledger.status !== 'pending') {
        throw new AppError(
          ErrorCode.STATE_INVALID,
          '当前状态不可审批',
          409,
        );
      }

      const updated = await ledgerRepo.reject(
        client,
        id,
        version,
        user,
        isAdmin(user),
      );
      if (!updated) {
        throw new AppError(
          ErrorCode.CONFLICT,
          '数据已被他人修改，请刷新后重试',
          409,
        );
      }

      await approvalRepo.insert(client, {
        ledgerId: id,
        action: 'reject',
        fromStatus: 'pending',
        toStatus: 'rejected',
        operatorId: user.openId,
        operatorName: user.name,
        comment,
      });
      await changeRepo.append(
        client,
        id,
        'reject',
        { status: 'pending' },
        { status: 'rejected', comment },
        user,
      );

      return updated;
    });

    await notificationService.notifyResult(
      result,
      'rejected',
      comment,
      user,
    );
    return getDetail(user, id);
  },

  async void(user: CurrentUser, id: string, raw: unknown) {
    if (!isAdmin(user)) {
      throw new AppError(ErrorCode.FORBIDDEN, '仅管理员可作废台账', 403);
    }
    const { version, comment } = voidSchema.parse(raw);

    const result = await withTransaction(async (client) => {
      const ledger = await ledgerRepo.findRawById(client, id);
      if (!ledger) {
        throw new AppError(ErrorCode.NOT_FOUND, '台账不存在', 404);
      }
      if (ledger.status !== 'approved') {
        throw new AppError(
          ErrorCode.STATE_INVALID,
          '仅已审批台账可作废',
          409,
        );
      }

      const updated = await ledgerRepo.void(
        client,
        id,
        version,
        user,
      );
      if (!updated) {
        throw new AppError(
          ErrorCode.CONFLICT,
          '数据已被他人修改，请刷新后重试',
          409,
        );
      }

      await approvalRepo.insert(client, {
        ledgerId: id,
        action: 'void',
        fromStatus: 'approved',
        toStatus: 'voided',
        operatorId: user.openId,
        operatorName: user.name,
        comment,
      });
      await changeRepo.append(
        client,
        id,
        'void',
        { status: 'approved' },
        { status: 'voided', comment },
        user,
      );

      return updated;
    });

    await notificationService.notifyResult(
      result,
      'voided',
      comment,
      user,
    );
    return getDetail(user, id);
  },

  async remove(user: CurrentUser, id: string, raw: unknown) {
    const { reason } = deleteSchema.parse(raw ?? {});

    await withTransaction(async (client) => {
      const ledger = await ledgerRepo.findRawById(client, id);
      if (!ledger) {
        throw new AppError(ErrorCode.NOT_FOUND, '台账不存在', 404);
      }
      if (!canDeleteLedger(user, ledger as LedgerLike)) {
        throw new AppError(
          ErrorCode.LEDGER_FORBIDDEN,
          '无权删除该台账',
          403,
        );
      }

      await ledgerRepo.softDelete(client, id, user, reason ?? null);
      await changeRepo.append(
        client,
        id,
        'delete',
        { status: ledger.status },
        { deleted: true, reason: reason ?? '' },
        user,
      );
    });

    return { id, deleted: true };
  },

  async history(
    user: CurrentUser,
    id: string,
    limit: number,
    offset: number,
  ) {
    const ledger = await ledgerRepo.findByIdScoped(user, id);
    if (!ledger) {
      throw new AppError(ErrorCode.NOT_FOUND, '台账不存在或无权查看', 404);
    }
    const result = await changeRepo.list(id, limit, offset);
    return {
      ...result,
      items: result.items.map(toChangeDto),
    };
  },
};
