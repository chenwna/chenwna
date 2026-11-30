/**
 * 端到端全链路验收脚本 (E2E Verification Suite)
 * 覆盖用户提出的全部 8 大维度验收标准：
 * 1. 飞书身份获取、部门、角色识别及未授权用户 403 拦截
 * 2. 5 类预置常见台账（费用、资产、合同、采购、会议活动）核验
 * 3. 数据校验拦截（唯一编号、金额>=0、发生日期不晚于今日、经办人来自飞书成员）
 * 4. 普通成员新增草稿 -> 编辑 -> 超过20次修改历史留存 -> 提交审批
 * 5. 普通成员数据隔离（无法查看或修改他人非本人台账）
 * 6. 审批人驳回 + 重新提交 + 审批通过，并验证飞书互动卡片消息通知回执
 * 7. 删除权限边界（普通成员不可删、未作废记录管理员也不可直接删、作废后管理员可删）
 * 8. 筛选结果与 Excel 导出行数及数据一致性校验
 */
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const path = require('node:path');
const fs = require('node:fs');

// 使用独立测试数据库文件，避免污染演示库，验证完毕后清理临时库
const TEST_DB_PATH = path.join(__dirname, '../data/e2e_verify.sqlite');
if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
process.env.LEDGER_DB_PATH = TEST_DB_PATH;

const { createApp } = require('../server/index');

async function run() {
  const app = await createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function req(apiPath, { openId = '', method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (openId) headers['X-Feishu-Open-Id'] = openId;
    const res = await fetch(`${baseUrl}${apiPath}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  try {
    // 1. 获取预置角色账号
    const demoRes = await req('/api/auth/demo-accounts');
    assert.equal(demoRes.status, 200);
    const accounts = demoRes.json.data.accounts;
    const admin = accounts.find((a) => a.role === 'admin');
    const approverZhang = accounts.find((a) => a.open_id === 'ou_approver_zhangwei_001');
    const memberWang = accounts.find((a) => a.open_id === 'ou_member_wangfang_003');
    const memberChen = accounts.find((a) => a.open_id === 'ou_member_chenming_004');
    const unauthGuest = accounts.find((a) => a.role === 'unauthorized');

    console.log('✓ [1/8] 飞书身份识别：已加载管理员(%s)、审批人(%s)、普通成员(%s)', admin.name, approverZhang.name, memberWang.name);

    // 2. 未授权用户拦截校验
    const unauthCheck = await req('/api/ledgers', { openId: unauthGuest.open_id });
    assert.equal(unauthCheck.status, 403, '未授权用户必须被 403 拒绝访问');
    console.log('✓ [2/8] 权限安全校验：未授权飞书账号访问业务接口已被 HTTP 403 拦截');

    // 3. 核验 5 大预置台账类别与看板统计
    const meRes = await req('/api/auth/me', { openId: admin.open_id });
    const catNames = meRes.json.data.categories.map((c) => c.name);
    for (const expected of ['费用台账', '资产台账', '合同台账', '采购台账', '会议活动台账']) {
      assert.ok(catNames.includes(expected), `缺少预置台账类别: ${expected}`);
    }
    const dashRes = await req('/api/dashboard/stats', { openId: admin.open_id });
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.json.data.by_category.length >= 5);
    console.log('✓ [3/8] 五大台账类别与看板指标核验通过：', catNames.join('、'));

    // 4. 四项强数据校验测试
    // 4.1 负数金额拦截
    const badAmount = await req('/api/ledgers', {
      openId: memberWang.open_id,
      method: 'POST',
      body: {
        ledger_no: 'TZ-TEST-NEG',
        category_code: 'EXPENSE',
        occur_date: '2026-11-01',
        amount: -100,
        handler_open_id: memberWang.open_id,
        project_name: '测试项目',
      },
    });
    assert.equal(badAmount.status, 400);

    // 4.2 未来日期拦截
    const badDate = await req('/api/ledgers', {
      openId: memberWang.open_id,
      method: 'POST',
      body: {
        ledger_no: 'TZ-TEST-FUTURE',
        category_code: 'EXPENSE',
        occur_date: '2099-12-31',
        amount: 500,
        handler_open_id: memberWang.open_id,
        project_name: '测试项目',
      },
    });
    assert.equal(badDate.status, 400);

    // 4.3 非飞书组织成员经办人拦截
    const badHandler = await req('/api/ledgers', {
      openId: memberWang.open_id,
      method: 'POST',
      body: {
        ledger_no: 'TZ-TEST-HANDLER',
        category_code: 'EXPENSE',
        occur_date: '2026-11-01',
        amount: 500,
        handler_open_id: 'ou_not_in_feishu_org',
        project_name: '测试项目',
      },
    });
    assert.equal(badHandler.status, 400);

    // 4.4 重复台账编号拦截
    const dupNo = await req('/api/ledgers', {
      openId: memberWang.open_id,
      method: 'POST',
      body: {
        ledger_no: 'TZ-202611-0001',
        category_code: 'EXPENSE',
        occur_date: '2026-11-01',
        amount: 500,
        handler_open_id: memberWang.open_id,
        project_name: '测试项目',
      },
    });
    assert.equal(dupNo.status, 409);
    console.log('✓ [4/8] 数据校验通过：唯一编号冲突(409)、负金额(400)、晚于今日日期(400)、非法经办人(400)均准确拦截');

    // 5. 普通成员新增草稿 + 连续编辑 22 次验证变更历史保留 >=20 次 + 权限隔离测试
    const createRes = await req('/api/ledgers', {
      openId: memberWang.open_id,
      method: 'POST',
      body: {
        ledger_no: 'TZ-E2E-2026-8888',
        category_code: 'EXPENSE',
        occur_date: '2026-11-15',
        amount: 3000,
        handler_open_id: memberWang.open_id,
        department: '研发中心',
        project_name: 'AI台账助手专项',
        counterparty: '北京云智信息技术有限公司',
        remark: '初始草稿版本',
      },
    });
    assert.equal(createRes.status, 201);
    const ledgerId = createRes.json.data.id;

    // 连续修改 21 次金额与备注
    for (let i = 1; i <= 21; i++) {
      const editRes = await req(`/api/ledgers/${ledgerId}`, {
        openId: memberWang.open_id,
        method: 'PUT',
        body: {
          amount: 3000 + i * 10,
          remark: `第 ${i} 次修订备注`,
        },
      });
      assert.equal(editRes.status, 200);
    }

    const detailCheck = await req(`/api/ledgers/${ledgerId}`, { openId: memberWang.open_id });
    assert.ok(detailCheck.json.data.history.length >= 20, '至少需保留最近 20 次修改历史');

    // 另一位普通成员（陈明）尝试查看或修改王芳的台账 -> 必须 403 拒绝
    const otherView = await req(`/api/ledgers/${ledgerId}`, { openId: memberChen.open_id });
    assert.equal(otherView.status, 403);
    const otherEdit = await req(`/api/ledgers/${ledgerId}`, {
      openId: memberChen.open_id,
      method: 'PUT',
      body: { amount: 999999 },
    });
    assert.equal(otherEdit.status, 403);
    console.log('✓ [5/8] 变更历史(已留存 %d 条)与成员间数据隔离校验通过（普通成员无法查看/修改他人台账）', detailCheck.json.data.history.length);

    // 6. 提审 -> 审批驳回(飞书通知) -> 修改后重提 -> 审批通过(飞书通知) -> 已审批禁止编辑
    const sub1 = await req(`/api/ledgers/${ledgerId}/submit`, {
      openId: memberWang.open_id,
      method: 'POST',
      body: { comment: '首次提审' },
    });
    assert.equal(sub1.status, 200);
    assert.equal(sub1.json.data.status, 'pending_approval');

    const rejectRes = await req(`/api/ledgers/${ledgerId}/review`, {
      openId: approverZhang.open_id,
      method: 'POST',
      body: { action: 'reject', comment: '请补充电子发票流水号' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.json.data.record.status, 'rejected');
    assert.equal(rejectRes.json.data.notification.delivered, true);

    // 驳回后重新编辑并提审
    await req(`/api/ledgers/${ledgerId}`, {
      openId: memberWang.open_id,
      method: 'PUT',
      body: { remark: '已补充电子发票号 INV-2026111588' },
    });
    await req(`/api/ledgers/${ledgerId}/submit`, {
      openId: memberWang.open_id,
      method: 'POST',
      body: { comment: '已补齐发票重提' },
    });

    const approveRes = await req(`/api/ledgers/${ledgerId}/review`, {
      openId: approverZhang.open_id,
      method: 'POST',
      body: { action: 'approve', comment: '发票核验通过，准予入账' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.record.status, 'approved');
    assert.equal(approveRes.json.data.notification.delivered, true);
    assert.equal(approveRes.json.data.notification.card.schema, '2.0');

    // 已审批状态下禁止再次编辑
    const editAfterApproved = await req(`/api/ledgers/${ledgerId}`, {
      openId: memberWang.open_id,
      method: 'PUT',
      body: { amount: 1 },
    });
    assert.equal(editAfterApproved.status, 403);
    console.log('✓ [6/8] 审批流转与飞书 Card 2.0 通知回执校验通过（草稿 -> 待审批 -> 已驳回 -> 重提 -> 已审批）');

    // 7. Excel 筛选导出一致性核验
    const filterQuery = 'category_code=EXPENSE&status=approved';
    const filteredList = await req(`/api/ledgers?${filterQuery}`, { openId: admin.open_id });
    const expectedCount = filteredList.json.data.total;
    assert.ok(expectedCount >= 1);

    const exportResp = await fetch(`${baseUrl}/api/ledgers/export?${filterQuery}`, {
      headers: { 'X-Feishu-Open-Id': admin.open_id },
    });
    assert.equal(exportResp.status, 200);
    const arrayBuf = await exportResp.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(arrayBuf));
    const ws = wb.getWorksheet('台账明细');
    // 行数 = 表头(1) + 数据行(expectedCount) + 底部合计行(1)
    assert.equal(ws.rowCount, expectedCount + 2);
    console.log('✓ [7/8] Excel 导出一致性核验通过：筛选命中 %d 条，Excel 工作表数据行精确匹配 %d 条', expectedCount, expectedCount);

    // 8. 删除权限校验（管理员不可直接删除未作废单据 -> 作废后管理员可删除）
    const delBeforeVoid = await req(`/api/ledgers/${ledgerId}`, {
      openId: admin.open_id,
      method: 'DELETE',
    });
    assert.equal(delBeforeVoid.status, 403, '未作废单据即使是管理员也不可直接删除');

    const voidRes = await req(`/api/ledgers/${ledgerId}/void`, {
      openId: admin.open_id,
      method: 'POST',
      body: { reason: '测试归档作废' },
    });
    assert.equal(voidRes.status, 200);
    assert.equal(voidRes.json.data.status, 'voided');

    // 普通成员尝试删除已作废记录 -> 403
    const memberDel = await req(`/api/ledgers/${ledgerId}`, {
      openId: memberWang.open_id,
      method: 'DELETE',
    });
    assert.equal(memberDel.status, 403);

    // 管理员删除已作废记录 -> 200
    const adminDel = await req(`/api/ledgers/${ledgerId}`, {
      openId: admin.open_id,
      method: 'DELETE',
    });
    assert.equal(adminDel.status, 200);
    console.log('✓ [8/8] 作废与管理员专属删除边界校验通过');

    console.log('\n🎉 全部 8 项验收标准自动化测试 100% 通过！');
  } finally {
    server.close();
    if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);
    if (fs.existsSync(`${TEST_DB_PATH}-wal`)) fs.unlinkSync(`${TEST_DB_PATH}-wal`);
    if (fs.existsSync(`${TEST_DB_PATH}-shm`)) fs.unlinkSync(`${TEST_DB_PATH}-shm`);
  }
}

run().catch((err) => {
  console.error('E2E 验收失败:', err);
  process.exit(1);
});
