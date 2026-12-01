import { config } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { readFileSync, mkdirSync, writeFileSync } from 'fs';
import { createHash } from 'crypto';
import { resolve } from 'path';
import { PERMISSIONS, TEMPLATE_CODES } from '../../shared/api.interface';

config({ path: '.env.local' });
config();

const ID_PREFIX = (prefix: string) => prefix.padEnd(8, '0');
const makeId = (prefix: string, seq: number) =>
  `${ID_PREFIX(prefix)}-0000-4000-8000-${String(seq).padStart(12, '0')}`;

const now = Date.now();
const DAY = 86_400_000;
const atDays = (days: number) => new Date(now + days * DAY);
const atHours = (hours: number) => new Date(now + hours * 3_600_000);
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

// ---------- 基础数据 ----------
const COMPANY_DEFS = [
  { name: '星海科技有限公司', credit: '91310000MA1FL00101', address: '上海市浦东新区张江高科技园区博云路 88 号', contact: '周敏', phone: '021-58881234' },
  { name: '云帆数字科技有限公司', credit: '91440300MA5G00202X', address: '深圳市南山区科技园科苑路 15 号', contact: '陈立', phone: '0755-86661234' },
  { name: '青禾医疗健康集团', credit: '91330100MA2J00303Y', address: '杭州市西湖区文三路 259 号', contact: '林岚', phone: '0571-88881234' },
];

const CATEGORY_DEFS = [
  { name: '技术研发', parent: -1, sort: 1 },
  { name: '产品与运营', parent: -1, sort: 2 },
  { name: '后端开发', parent: 0, sort: 1 },
  { name: '前端开发', parent: 0, sort: 2 },
  { name: '产品经理', parent: 1, sort: 1 },
  { name: '市场运营', parent: 1, sort: 2 },
];

const SKILL_NAMES = ['Java', 'Spring Boot', 'MySQL', 'Redis', 'React', 'TypeScript', 'CSS', 'Node.js', 'Python', 'Docker', '产品设计', '数据分析'];
const SKILL_CATEGORIES = ['后端', '后端', '数据库', '后端', '前端', '前端', '前端', '后端', '后端', '运维', '产品', '数据'];

const JOB_DEFS = [
  { title: '高级后端工程师', company: 0, category: 2, location: '上海', salaryMin: 25000, salaryMax: 40000, headcount: 3, status: 'open', skills: [0, 1, 2, 3] },
  { title: '前端开发工程师', company: 0, category: 3, location: '上海', salaryMin: 20000, salaryMax: 35000, headcount: 2, status: 'open', skills: [4, 5, 6] },
  { title: 'Node.js 全栈工程师', company: 1, category: 2, location: '深圳', salaryMin: 22000, salaryMax: 36000, headcount: 2, status: 'open', skills: [7, 5, 2] },
  { title: '数据平台工程师', company: 1, category: 2, location: '深圳', salaryMin: 28000, salaryMax: 45000, headcount: 1, status: 'open', skills: [8, 2, 3, 9] },
  { title: '产品经理', company: 1, category: 4, location: '深圳', salaryMin: 20000, salaryMax: 32000, headcount: 2, status: 'open', skills: [10, 11, 2] },
  { title: '市场运营专员', company: 2, category: 5, location: '杭州', salaryMin: 10000, salaryMax: 18000, headcount: 2, status: 'open', skills: [11, 10, 6] },
  { title: '医疗产品经理', company: 2, category: 4, location: '杭州', salaryMin: 18000, salaryMax: 30000, headcount: 1, status: 'open', skills: [10, 11, 2] },
  { title: '测试工程师', company: 0, category: 2, location: '上海', salaryMin: 15000, salaryMax: 25000, headcount: 1, status: 'paused', skills: [8, 9, 2] },
];

const STATUS_DISTRIBUTION: { status: string; count: number }[] = [
  { status: 'submitted', count: 8 },
  { status: 'screening', count: 7 },
  { status: 'screening_passed', count: 9 },
  { status: 'screening_failed', count: 5 },
  { status: 'interview_mode_pending', count: 4 },
  { status: 'interview_scheduling', count: 3 },
  { status: 'first_interview_passed', count: 4 },
  { status: 'first_interview_failed', count: 2 },
  { status: 'further_evaluation', count: 2 },
  { status: 'pending_hire', count: 3 },
  { status: 'offer_sent', count: 3 },
  { status: 'offer_confirmed', count: 2 },
  { status: 'hired', count: 2 },
  { status: 'not_hired', count: 3 },
  { status: 'candidate_withdrawn', count: 2 },
  { status: 'closed', count: 1 },
];
const STATUSES: string[] = [];
for (const item of STATUS_DISTRIBUTION) for (let i = 0; i < item.count; i += 1) STATUSES.push(item.status);

const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙', '马', '朱', '胡', '郭', '何', '高', '林', '罗'];
const GIVEN = ['伟', '芳', '娜', '敏', '静', '丽', '强', '磊', '军', '洋', '勇', '艳', '杰', '娟', '涛', '明', '超', '秀英', '霞', '平', '刚', '桂英', '建国', '丹', '鹏', '辉', '雪', '梅', '晨', '子涵'];
const ETHNICITIES = ['汉族', '汉族', '汉族', '汉族', '回族', '满族', '壮族'];
const POLITICS = ['共青团员', '群众', '中共党员', '中共预备党员', '群众'];
const REGIONS = [
  ['上海', '上海市'], ['江苏', '南京'], ['浙江', '杭州'], ['广东', '深圳'],
  ['北京', '北京'], ['四川', '成都'], ['湖北', '武汉'], ['山东', '青岛'],
];
const EDUCATION = ['本科', '本科', '本科', '硕士', '大专', '博士', '高中/中专', '硕士', '本科', '本科'];
const SCHOOLS = ['复旦大学', '上海交通大学', '浙江大学', '深圳大学', '华中科技大学', '四川大学', '南京大学', '北京邮电大学', '杭州电子科技大学', '同济大学'];
const MAJORS = ['计算机科学与技术', '软件工程', '信息管理与信息系统', '市场营销', '临床医学', '数据科学与大数据技术', '电子信息工程', '工商管理'];

const skillId = (index: number) => makeId('skill', index + 1);
const companyId = (index: number) => makeId('com', index + 1);
const categoryId = (index: number) => makeId('cat', index + 1);
const jobId = (index: number) => makeId('job', index + 1);
const linkId = (index: number) => makeId('link', index + 1);
const candidateId = (index: number) => makeId('cand', index + 1);
const applicationId = (index: number) => makeId('app', index + 1);

interface CandidateSeed {
  index: number; name: string; gender: string; age: number; ethnicity: string; political: string;
  province: string; city: string; education: string; school: string; major: string;
  salaryMin: number; salaryMax: number; email: string; phone: string;
  skills: string[]; workExperiences: unknown[]; description: string;
}

const candidates: CandidateSeed[] = [];
for (let i = 0; i < 60; i += 1) {
  const region = REGIONS[i % REGIONS.length];
  const name = `${SURNAMES[i % SURNAMES.length]}${GIVEN[(i * 3) % GIVEN.length]}`;
  const salaryMin = 8000 + (i % 10) * 2200;
  const skills = [skillId(i % 12), skillId((i + 3) % 12), skillId((i + 7) % 12)];
  if (i % 2 === 0) skills.push(skillId((i + 10) % 12));
  const workExperiences: unknown[] = [];
  const expCount = i % 3;
  for (let e = 0; e < expCount; e += 1) {
    workExperiences.push({
      company: ['启明信息', '远航网络', '新程科技', '博远数据'][(i + e) % 4],
      title: ['工程师', '高级工程师', '技术主管'][((i + e) % 3)],
      start_date: `${2018 + e}-03`,
      end_date: `${2020 + e}-06`,
      description: '负责核心业务系统研发与团队协作，具备良好的工程实践能力。',
    });
  }
  candidates.push({
    index: i + 1,
    name,
    gender: i % 2 === 0 ? '男' : '女',
    age: 22 + (i % 18),
    ethnicity: ETHNICITIES[i % ETHNICITIES.length],
    political: POLITICS[i % POLITICS.length],
    province: region[0],
    city: region[1],
    education: EDUCATION[i % EDUCATION.length],
    school: SCHOOLS[i % SCHOOLS.length],
    major: MAJORS[i % MAJORS.length],
    salaryMin,
    salaryMax: salaryMin + 5000 + (i % 5) * 1000,
    email: `candidate${String(i + 1).padStart(2, '0')}@example.com`,
    phone: `138${String(10000000 + i).slice(-8)}`,
    skills,
    workExperiences,
    description: `我是${name}，有${expCount}段相关工作经历，熟悉${SKILL_NAMES[i % 12]}与${SKILL_NAMES[(i + 3) % 12]}，希望在${region[1]}长期发展。`,
  });
}

const EDU_SCORE: Record<string, number> = { 初中及以下: 0.2, '高中/中专': 0.4, 大专: 0.55, 本科: 0.75, 硕士: 0.92, 博士: 1 };
const computeScore = (candidate: CandidateSeed, job: typeof JOB_DEFS[number]) => {
  const jobSkills = job.skills.map((s) => skillId(s));
  const hit = jobSkills.filter((id) => candidate.skills.includes(id)).length;
  const skillRatio = jobSkills.length ? hit / jobSkills.length : 0.5;
  const expCount = candidate.workExperiences.length;
  const expRatio = expCount >= 2 ? 1 : expCount === 1 ? 0.65 : 0.3;
  const eduRatio = EDU_SCORE[candidate.education] ?? 0.5;
  const salaryRatio = candidate.salaryMin <= job.salaryMax ? 1 : 0.35;
  const jobCity = job.location.split(/[ /-]/)[0];
  const locationRatio = candidate.city.includes(jobCity) || jobCity.includes(candidate.city) ? 1 : 0.5;
  return Math.round(skillRatio * 30 + expRatio * 25 + eduRatio * 20 + salaryRatio * 15 + locationRatio * 10);
};

const applicationRows: any[][] = [];
const statusLogRows: any[][] = [];
const candidateRows: any[][] = [];

candidates.forEach((candidate, index) => {
  const job = JOB_DEFS[index % JOB_DEFS.length];
  const status = STATUSES[index];
  const submittedAt = new Date(now - (59 - index) * 1.15 * DAY);
  const changedAt = new Date(Math.min(now - 3_600_000, submittedAt.getTime() + ((index % 4) + 1) * 0.7 * DAY));
  const matchScore = computeScore(candidate, job);
  candidateRows.push([
    candidateId(index), candidate.name, candidate.gender, candidate.age, candidate.ethnicity, candidate.political,
    candidate.province, candidate.city, null,
    `${candidate.city}示例路 ${100 + index} 号`, candidate.education, index % 2 === 0 ? '全日制' : '非全日制',
    candidate.school, candidate.major, candidate.salaryMin, candidate.salaryMax, '元/月',
    candidate.email, candidate.phone, JSON.stringify(candidate.workExperiences), JSON.stringify(candidate.skills),
    candidate.description, submittedAt, changedAt,
  ]);
  const applicationNo = `ATS${dateOnly(submittedAt).replace(/-/g, '')}${String(100000 + index + 1)}`;
  const accessToken = `seed${String(index + 1).padStart(20, '0')}`;
  applicationRows.push([
    applicationId(index), applicationNo, candidateId(index), jobId(index % JOB_DEFS.length), companyId(job.company),
    linkId(index % JOB_DEFS.length), ['官网', '内推', '招聘平台', '校园招聘'][index % 4], `2026 秋季招聘-${index % 5 + 1}`,
    status, submittedAt, changedAt, matchScore, JSON.stringify({ source: 'seed', candidate_index: index + 1 }),
    0, null, accessToken, submittedAt, changedAt,
  ]);
  statusLogRows.push([
    makeId('slog', statusLogRows.length + 1), applicationId(index), null, 'submitted', 'candidate', candidate.name,
    '候选人提交投递', submittedAt,
  ]);
  if (status !== 'submitted') {
    statusLogRows.push([
      makeId('slog', statusLogRows.length + 1), applicationId(index), 'submitted', status, 'u-recruiter', '招聘管理员',
      '演示数据状态流转', changedAt,
    ]);
  }
});

// 面试：应用 30-44（索引 29-43）
const interviewRows: any[][] = [];
for (let k = 0; k < 15; k += 1) {
  const appIndex = 29 + k;
  const candidate = candidates[appIndex];
  const status = STATUSES[appIndex];
  const upcoming = status === 'interview_scheduling';
  const done = !['interview_mode_pending', 'interview_scheduling'].includes(status);
  const scheduledAt = upcoming ? atDays(2 + k) : atDays(-(4 + k * 1.2));
  const roundType = k % 3 === 0 ? 'second' : 'first';
  const result = done ? ['passed', 'failed', 'next', 'tbd'][k % 4] : 'pending';
  interviewRows.push([
    makeId('intv', k + 1), applicationId(appIndex), roundType === 'second' ? 2 : 1, roundType,
    k % 2 === 0 ? 'online' : 'offline', scheduledAt, 60,
    k % 2 === 0 ? null : `上海市浦东新区示例大厦 ${k + 1} 楼会议室`,
    k % 2 === 0 ? '飞书会议' : null, k % 2 === 0 ? `https://meeting.example.com/${k + 1}` : null,
    JSON.stringify(['u-approver', 'u-recruiter']), JSON.stringify(['张伟', '李娜']),
    '面试官请重点考察专业技能与沟通表达。', result, done ? 'ok' : null, done ? 'done' : 'scheduled',
    'u-recruiter', 'u-recruiter', atDays(-(20 + k)), atDays(-(20 + k)),
  ]);
}

// Offer：8 条
const OFFER_DEFS = [
  { appIndex: 44, offerStatus: 'draft', approval: 'draft' },
  { appIndex: 45, offerStatus: 'pending_approval', approval: 'pending_approval' },
  { appIndex: 46, offerStatus: 'approved', approval: 'approved' },
  { appIndex: 47, offerStatus: 'sent', approval: 'approved' },
  { appIndex: 48, offerStatus: 'expired', approval: 'approved' },
  { appIndex: 50, offerStatus: 'candidate_confirmed', approval: 'approved' },
  { appIndex: 52, offerStatus: 'archived', approval: 'approved' },
  { appIndex: 51, offerStatus: 'archived', approval: 'approved' },
];
const offerRows: any[][] = [];
const offerLogRows: any[][] = [];
OFFER_DEFS.forEach((def, k) => {
  const appIndex = def.appIndex;
  const candidate = candidates[appIndex];
  const job = JOB_DEFS[appIndex % JOB_DEFS.length];
  const sent = ['sent', 'expired', 'candidate_confirmed', 'archived'].includes(def.offerStatus);
  const responded = def.offerStatus === 'candidate_confirmed';
  const expired = def.offerStatus === 'expired';
  const startDate = atDays(30 + k * 3);
  const expiresAt = expired ? atDays(-3) : atDays(7 + k);
  offerRows.push([
    makeId('offer', k + 1), `OF${dateOnly(atDays(-10 + k)).replace(/-/g, '')}${String(200000 + k)}`,
    applicationId(appIndex), candidateId(appIndex), companyId(job.company), jobId(appIndex % JOB_DEFS.length),
    18000 + k * 1800, '元/月', 'CNY', dateOnly(startDate), 7, expiresAt, def.approval, def.offerStatus,
    '标准福利：五险一金、补充商业保险、年度体检。', '本 Offer 以候选人通过背景调查为生效条件。',
    'u-recruiter', def.approval === 'approved' ? 'u-approver' : null,
    def.approval === 'approved' ? atDays(-5 + k) : null,
    sent ? atDays(-4 + k) : null, responded ? atDays(-1) : null,
    `seedconfirm${String(k + 1).padStart(16, '0')}`,
    atDays(-12 + k), atDays(-8 + k),
  ]);
  offerLogRows.push([
    makeId('olog', offerLogRows.length + 1), makeId('offer', k + 1), 'create', 'u-recruiter', '招聘管理员', 'recruiter',
    '创建 Offer', atDays(-12 + k),
  ]);
  if (def.approval !== 'draft') {
    offerLogRows.push([
      makeId('olog', offerLogRows.length + 1), makeId('offer', k + 1), def.approval === 'pending_approval' ? 'submit' : 'approve',
      'u-approver', '审批人', 'approver', def.approval === 'pending_approval' ? '提交审批' : '审批通过', atDays(-6 + k),
    ]);
  }
});

// 通知 140 条
const notificationRows: any[][] = [];
for (let i = 0; i < 140; i += 1) {
  const appIndex = i % 60;
  const candidate = candidates[appIndex];
  const code = TEMPLATE_CODES[i % TEMPLATE_CODES.length];
  const channel = i % 3 === 0 ? 'inapp' : 'email';
  let status = 'sent';
  if (channel === 'email') {
    const mod = i % 10;
    if (mod >= 5 && mod <= 7) status = 'channel_unconfigured';
    else if (mod === 8) status = 'failed';
    else if (mod === 9) status = 'pending';
  }
  const createdAt = atDays(-((i * 7) % 42));
  notificationRows.push([
    makeId('notif', i + 1), code, applicationId(appIndex), null, candidateId(appIndex), candidate.name, candidate.email,
    channel, `【${candidate.name}】${code} 通知`, `候选人 ${candidate.name} 触发 ${code} 通知，请及时处理。`,
    'u-recruiter', status, status === 'failed' ? 'SMTP 连接超时（演示数据）' : null,
    status === 'sent' ? createdAt : null, status === 'failed' ? 1 : 0, createdAt,
  ]);
}

// 模板 / 角色 / 权限 / 用户
const TEMPLATE_META: Record<string, { name: string; scene: string; subject: string }> = {
  apply_success: { name: '投递成功', scene: '候选人提交投递后', subject: '【{{companyName}}】投递成功：{{jobTitle}}' },
  screening_passed: { name: '初筛通过', scene: '简历初筛通过', subject: '【{{companyName}}】初筛通过：{{jobTitle}}' },
  screening_failed: { name: '初筛未通过', scene: '简历初筛未通过', subject: '【{{companyName}}】投递进展通知' },
  interview_scheduled: { name: '面试安排', scene: '安排面试后', subject: '【{{companyName}}】面试邀请：{{jobTitle}}' },
  interview_changed: { name: '面试变更', scene: '面试时间或地点变更', subject: '【{{companyName}}】面试安排变更' },
  offer_created: { name: 'Offer 创建（内部）', scene: '创建 Offer 后通知招聘负责人', subject: 'Offer 已创建：{{offerNo}}' },
  offer_approved: { name: '审批通过（内部）', scene: 'Offer 审批通过', subject: 'Offer 审批通过：{{offerNo}}' },
  offer_sent: { name: 'Offer 发放', scene: 'Offer 发送给候选人', subject: '【{{companyName}}】录用通知：{{jobTitle}}' },
  offer_confirm_reminder: { name: 'Offer 确认提醒', scene: 'Offer 即将到期', subject: '【提醒】Offer 待确认：{{offerNo}}' },
  offer_expired: { name: 'Offer 过期提醒', scene: 'Offer 过期', subject: '【{{companyName}}】Offer 已过期' },
  hired: { name: '最终录用', scene: '候选人确认入职', subject: '【{{companyName}}】欢迎加入：{{jobTitle}}' },
  not_hired: { name: '未录用通知', scene: '流程结束未录用', subject: '【{{companyName}}】投递结果通知' },
  candidate_declined: { name: '候选人放弃（内部）', scene: '候选人拒绝 Offer', subject: '候选人放弃 Offer：{{offerNo}}' },
};
const templateRows: any[][] = TEMPLATE_CODES.map((code, index) => {
  const meta = TEMPLATE_META[code];
  return [
    makeId('tpl', index + 1), code, meta.name, meta.scene, meta.subject,
    `您好 {{candidateName}}：\n\n{{companyName}} 的 {{jobTitle}} 职位有了新的进展：{{statusText}}。\n\n投递编号：{{applicationNo}}\n可访问候选人门户查看详情：{{portalUrl}}\n\n如有疑问请联系招聘团队。`,
    JSON.stringify(['email', 'inapp']), 1, 'u-admin', atDays(-90), atDays(-30),
  ];
});

const ROLE_DEFS = [
  { code: 'system_admin', name: '系统管理员', description: '拥有全部权限', system: 1 },
  { code: 'recruiter', name: '招聘管理员', description: '负责招聘配置、投递、面试与 Offer 管理', system: 1 },
  { code: 'approver', name: '审批人', description: '负责 Offer 审批', system: 1 },
  { code: 'auditor', name: '审计员', description: '查看审计日志与运营数据', system: 1 },
  { code: 'candidate', name: '候选人', description: '候选人门户访问角色', system: 1 },
];
const roleRows: any[][] = ROLE_DEFS.map((role, index) => [
  makeId('role', index + 1), role.code, role.name, role.description, role.system, 'active', atDays(-90), atDays(-90),
]);

const permissionRows: any[][] = PERMISSIONS.map((p, index) => [
  makeId('perm', index + 1), p.code, p.name, p.module, p.sort,
]);
const permissionIdByCode = new Map<string, string>(PERMISSIONS.map((p, index) => [p.code, makeId('perm', index + 1)]));
const roleIdByCode = new Map<string, string>(ROLE_DEFS.map((r, index) => [r.code, makeId('role', index + 1)]));

const rolePermissionCodes: Record<string, string[]> = {
  system_admin: PERMISSIONS.map((p) => p.code),
  recruiter: [
    'dashboard.view', 'analytics.view', 'application.view', 'application.sensitive.view', 'application.edit',
    'application.screen', 'application.export', 'interview.manage', 'offer.view', 'offer.manage',
    'company.manage', 'category.manage', 'job.manage', 'skill.manage', 'link.manage', 'notification.manage',
    'portal.self',
  ],
  approver: ['offer.view', 'offer.approve'],
  auditor: ['audit.view'],
  candidate: ['portal.self'],
};
const rolePermissionRows: any[][] = [];
for (const [roleCode, codes] of Object.entries(rolePermissionCodes)) {
  for (const code of codes) rolePermissionRows.push([roleIdByCode.get(roleCode), permissionIdByCode.get(code)]);
}

const USER_DEFS = [
  { id: 'u-admin', name: '系统管理员', account: 'admin', email: 'admin@example.com', phone: '13800000001', role: 'system_admin', company: null },
  { id: 'u-recruiter', name: '招聘管理员', account: 'recruiter', email: 'recruiter@example.com', phone: '13800000002', role: 'recruiter', company: 0 },
  { id: 'u-approver', name: '审批人', account: 'approver', email: 'approver@example.com', phone: '13800000003', role: 'approver', company: null },
  { id: 'u-auditor', name: '审计员', account: 'auditor', email: 'auditor@example.com', phone: '13800000004', role: 'auditor', company: null },
  { id: 'u-candidate', name: '候选人', account: 'candidate', email: 'candidate@example.com', phone: '13800000005', role: 'candidate', company: null },
];
const userRows: any[][] = USER_DEFS.map((user, index) => [
  makeId('user', index + 1), user.id, user.name, user.account, user.phone, user.email,
  user.company != null ? companyId(user.company) : null, null, 'active', atDays(-60), atDays(-30), atDays(-1),
]);
const userRoleRows: any[][] = USER_DEFS.map((user, index) => [
  makeId('urole', index + 1), makeId('user', index + 1), roleIdByCode.get(user.role), null, atDays(-60),
]);

// 隐私申请 / 导出 / 审计 / 设置
const privacyRows: any[][] = [
  [makeId('prv', 1), applicationId(50), candidateId(50), 'anonymize', '希望删除个人联系方式，仅保留投递记录。', 'pending', null, null, null, atDays(-6), atDays(-6)],
  [makeId('prv', 2), applicationId(43), candidateId(43), 'delete', '不再考虑该机会，申请删除全部个人信息。', 'approved', 'u-admin', atDays(-4), '已审核通过，等待执行', atDays(-7), atDays(-4)],
  [makeId('prv', 3), applicationId(59), candidateId(59), 'anonymize', '流程已结束，申请匿名化处理。', 'completed', 'u-admin', atDays(-20), '已完成匿名化', atDays(-25), atDays(-20)],
];

const exportRows: any[][] = [
  [makeId('exp', 1), 'u-admin', '系统管理员', JSON.stringify(['application_no', 'candidate_name', 'status', 'job_title']), JSON.stringify({ status: 'hired' }), 2, 'applications_hired.csv', createHash('sha256').update('seed-export-1').digest('hex'), atDays(-9)],
  [makeId('exp', 2), 'u-recruiter', '招聘管理员', JSON.stringify(['application_no', 'candidate_name', 'status']), JSON.stringify({ companyId: companyId(0) }), 20, 'applications_company1.csv', createHash('sha256').update('seed-export-2').digest('hex'), atDays(-3)],
];

const auditRows: any[][] = [
  ['login', 'auth', null, null, 'success', '登录系统', atDays(-1)],
  ['create', 'jobs', 'job', jobId(0), 'success', '创建职位：高级后端工程师', atDays(-30)],
  ['update', 'jobs', 'job', jobId(1), 'success', '更新职位：前端开发工程师', atDays(-22)],
  ['create', 'links', 'apply_link', linkId(0), 'success', '创建投递链接', atDays(-20)],
  ['batch_screen', 'applications', 'application', applicationId(0), 'success', '批量初筛 5 条', atDays(-15)],
  ['create', 'interviews', 'interview', makeId('intv', 1), 'success', '安排初试', atDays(-12)],
  ['create', 'offers', 'offer', makeId('offer', 1), 'success', '创建 Offer', atDays(-10)],
  ['approve', 'offers', 'offer', makeId('offer', 3), 'success', 'Offer 审批通过', atDays(-6)],
  ['send', 'offers', 'offer', makeId('offer', 4), 'success', '发送 Offer', atDays(-4)],
  ['export', 'applications', 'data_export', makeId('exp', 1), 'success', '导出候选人 CSV', atDays(-9)],
  ['review_approved', 'privacy', 'privacy_request', makeId('prv', 2), 'success', '隐私申请审核通过', atDays(-4)],
  ['update', 'settings', 'settings', 'global', 'success', '更新匹配权重', atDays(-2)],
];
const auditLogRows: any[][] = auditRows.map((row, index) => [
  makeId('audit', index + 1), row[6], 'u-admin', '系统管理员', 'system_admin',
  row[0], row[1], row[2], row[3], null, null, '127.0.0.1', 'seed-script', row[4], null, row[5],
]);

const settingRows: any[][] = [
  ['offer_valid_days', JSON.stringify(7), 'u-admin', atDays(-30)],
  ['match_weights', JSON.stringify({ skills: 30, experience: 25, education: 20, salary: 15, location: 10 }), 'u-admin', atDays(-30)],
  ['mask_policy', JSON.stringify('default'), 'u-admin', atDays(-30)],
  ['notification_channel_note', JSON.stringify('当前 SMTP 未配置，邮件通知将记录为“渠道未配置”，站内通知正常写入。'), 'u-admin', atDays(-30)],
];

// ---------- 示例 PDF ----------
function buildSamplePdf(): Buffer {
  const objects: string[] = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    '',
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  const stream = 'BT\n/F1 24 Tf\n72 760 Td\n(ATS Sample Resume) Tj\nET\n';
  objects[3] = `<</Length ${Buffer.byteLength(stream)}>>\nstream\n${stream}endstream`;
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

async function multi(conn: any, table: string, columns: string[], rows: any[][]) {
  if (!rows.length) return;
  await conn.query(`INSERT IGNORE INTO ${table} (${columns.join(', ')}) VALUES ?`, [rows]);
}

async function main() {
  const conn = await createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    multipleStatements: true,
    charset: 'utf8mb4',
    timezone: 'Z',
    ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  console.log('执行 schema.sql ...');
  await conn.query(readFileSync(resolve('server/database/schema.sql'), 'utf8'));

  console.log('写入演示数据 ...');
  await multi(conn, 'companies', ['id', 'name', 'credit_code', 'address', 'contact_name', 'contact_phone', 'status', 'created_at', 'updated_at'], COMPANY_DEFS.map((c, i) => [
    companyId(i), c.name, c.credit, c.address, c.contact, c.phone, 'active', atDays(-120), atDays(-30),
  ]));

  await multi(conn, 'job_categories', ['id', 'name', 'parent_id', 'level', 'sort', 'status', 'created_at', 'updated_at'], CATEGORY_DEFS.map((c, i) => [
    categoryId(i), c.name, c.parent >= 0 ? categoryId(c.parent) : null, c.parent >= 0 ? 2 : 1, c.sort, 'active', atDays(-120), atDays(-60),
  ]));

  await multi(conn, 'skills', ['id', 'name', 'category', 'status', 'created_at', 'updated_at'], SKILL_NAMES.map((name, i) => [
    skillId(i), name, SKILL_CATEGORIES[i], 'active', atDays(-120), atDays(-60),
  ]));

  await multi(conn, 'jobs', ['id', 'title', 'category_id', 'company_id', 'location', 'description', 'requirements', 'salary_min', 'salary_max', 'headcount', 'status', 'created_by', 'created_at', 'updated_at'], JOB_DEFS.map((job, i) => [
    jobId(i), job.title, categoryId(job.category), companyId(job.company), job.location,
    `${job.title}岗位，负责相关业务系统的设计、开发与迭代。`,
    '本科及以上学历，具备扎实的专业基础与良好的沟通协作能力。',
    job.salaryMin, job.salaryMax, job.headcount, job.status, 'u-recruiter', atDays(-60 + i), atDays(-10 + i),
  ]));

  const jobSkillRows: any[][] = [];
  JOB_DEFS.forEach((job, i) => {
    for (const skill of job.skills) jobSkillRows.push([jobId(i), skillId(skill)]);
  });
  await multi(conn, 'job_skills', ['job_id', 'skill_id'], jobSkillRows);

  await multi(conn, 'apply_links', ['id', 'token', 'job_id', 'company_id', 'channel', 'campaign', 'expires_at', 'status', 'submit_count', 'created_by', 'created_at', 'updated_at'], JOB_DEFS.map((job, i) => [
    linkId(i), `seedlink${String(i + 1).padStart(8, '0')}`, jobId(i), companyId(job.company),
    ['官网', '内推', '招聘平台', '校园招聘'][i % 4], `2026 秋季招聘-${i + 1}`, atDays(90), 'active',
    Math.max(1, 8 - i), 'u-recruiter', atDays(-45), atDays(-5),
  ]));

  await multi(conn, 'candidates', ['id', 'name', 'gender', 'age', 'ethnicity', 'political_status', 'province', 'city', 'district', 'address_detail', 'education_level', 'education_type', 'school', 'major', 'expected_salary_min', 'expected_salary_max', 'salary_unit', 'email', 'phone', 'work_experiences', 'skill_ids', 'self_description', 'created_at', 'updated_at'], candidateRows);

  await multi(conn, 'applications', ['id', 'application_no', 'candidate_id', 'job_id', 'company_id', 'link_id', 'source_channel', 'campaign', 'status', 'submitted_at', 'status_changed_at', 'match_score', 'form_snapshot', 'is_supplement', 'parent_application_id', 'access_token', 'created_at', 'updated_at'], applicationRows);

  await multi(conn, 'application_status_logs', ['id', 'application_id', 'from_status', 'to_status', 'operator_id', 'operator_name', 'note', 'created_at'], statusLogRows);

  const pdf = buildSamplePdf();
  const uploadDir = resolve(process.env.UPLOAD_DIR || 'uploads', 'seed');
  mkdirSync(uploadDir, { recursive: true });
  writeFileSync(resolve(uploadDir, 'sample.pdf'), pdf);

  await multi(conn, 'resumes', ['id', 'application_id', 'candidate_id', 'file_name', 'file_size', 'mime_type', 'bucket_id', 'file_path', 'checksum', 'scan_status', 'uploaded_by', 'uploaded_at', 'created_at', 'updated_at'], Array.from({ length: 45 }, (_, i) => [
    makeId('res', i + 1), applicationId(i), candidateId(i), 'sample.pdf', pdf.length, 'application/pdf', 'local',
    '/uploads/seed/sample.pdf', createHash('sha256').update(pdf).digest('hex'), 'valid', 'candidate', atDays(-50 + i), atDays(-50 + i), atDays(-50 + i),
  ]));

  await multi(conn, 'interviews', ['id', 'application_id', 'round', 'round_type', 'mode', 'scheduled_at', 'duration_min', 'location', 'meeting_platform', 'meeting_link', 'interviewer_ids', 'interviewer_names', 'note', 'result', 'result_note', 'status', 'created_by', 'updated_by', 'created_at', 'updated_at'], interviewRows);

  await multi(conn, 'offers', ['id', 'offer_no', 'application_id', 'candidate_id', 'company_id', 'job_id', 'salary', 'salary_period', 'currency', 'start_date', 'valid_days', 'expires_at', 'approval_status', 'offer_status', 'conditions', 'remark', 'created_by', 'approver_id', 'approved_at', 'sent_at', 'responded_at', 'confirm_token', 'created_at', 'updated_at'], offerRows);
  await multi(conn, 'offer_logs', ['id', 'offer_id', 'action', 'operator_id', 'operator_name', 'operator_role', 'comment', 'created_at'], offerLogRows);

  await multi(conn, 'notification_templates', ['id', 'code', 'name', 'scene', 'subject', 'body', 'channels', 'enabled', 'updated_by', 'created_at', 'updated_at'], templateRows);
  await multi(conn, 'notifications', ['id', 'template_code', 'application_id', 'offer_id', 'candidate_id', 'recipient_name', 'recipient_email', 'channel', 'subject', 'body', 'sender_id', 'status', 'failure_reason', 'sent_at', 'retry_count', 'created_at'], notificationRows);

  await multi(conn, 'roles', ['id', 'code', 'name', 'description', 'is_system', 'status', 'created_at', 'updated_at'], roleRows);
  await multi(conn, 'permissions', ['id', 'code', 'name', 'module', 'sort'], permissionRows);
  await multi(conn, 'role_permissions', ['role_id', 'permission_id'], rolePermissionRows);

  await multi(conn, 'app_users', ['id', 'miaoda_user_id', 'name', 'account', 'phone', 'email', 'company_id', 'avatar', 'status', 'created_at', 'updated_at', 'last_login_at'], userRows);
  await multi(conn, 'user_roles', ['id', 'user_id', 'role_id', 'scope_company_id', 'created_at'], userRoleRows);

  await multi(conn, 'privacy_requests', ['id', 'application_id', 'candidate_id', 'type', 'reason', 'status', 'reviewed_by', 'reviewed_at', 'result_note', 'created_at', 'updated_at'], privacyRows);
  await multi(conn, 'data_exports', ['id', 'operator_id', 'operator_name', 'field_scope', 'filters', 'row_count', 'file_name', 'file_hash', 'created_at'], exportRows);
  await multi(conn, 'audit_logs', ['id', 'created_at', 'operator_id', 'operator_name', 'operator_roles', 'action', 'module', 'object_type', 'object_id', 'before_summary', 'after_summary', 'ip', 'user_agent', 'result', 'failure_reason', 'remark'], auditLogRows);
  await multi(conn, 'settings', ['setting_key', 'value', 'updated_by', 'updated_at'], settingRows);

  const [counts] = await conn.query(
    `SELECT (SELECT COUNT(*) FROM companies) AS companies, (SELECT COUNT(*) FROM job_categories) AS categories,
            (SELECT COUNT(*) FROM jobs) AS jobs, (SELECT COUNT(*) FROM skills) AS skills,
            (SELECT COUNT(*) FROM apply_links) AS links, (SELECT COUNT(*) FROM candidates) AS candidates,
            (SELECT COUNT(*) FROM applications) AS applications, (SELECT COUNT(*) FROM resumes) AS resumes,
            (SELECT COUNT(*) FROM interviews) AS interviews, (SELECT COUNT(*) FROM offers) AS offers,
            (SELECT COUNT(*) FROM notification_templates) AS templates, (SELECT COUNT(*) FROM notifications) AS notifications,
            (SELECT COUNT(*) FROM roles) AS roles, (SELECT COUNT(*) FROM permissions) AS permissions,
            (SELECT COUNT(*) FROM app_users) AS users, (SELECT COUNT(*) FROM privacy_requests) AS privacy,
            (SELECT COUNT(*) FROM data_exports) AS exports`,
  );
  console.log('种子完成：', (counts as any[])[0]);
  console.log('演示账号：u-admin / u-recruiter / u-approver / u-auditor / u-candidate');
  await conn.end();
}

main().catch((error) => {
  console.error('seed failed:', error);
  process.exit(1);
});
