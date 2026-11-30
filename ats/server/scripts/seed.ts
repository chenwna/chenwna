/* eslint-disable no-console */
import { config } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { randomUUID } from 'crypto';
import {
  DEFAULT_MATCH_WEIGHTS,
  DEFAULT_OFFER_VALID_DAYS,
  MATCH_WEIGHT_KEYS,
  PERMISSIONS,
  SETTING_KEYS,
} from '../../shared/api.interface';

config({ path: '.env.local' });
config();

type Row = Record<string, unknown>;

const pad = (n: number, len = 4) => String(n).padStart(len, '0');
const DID = (prefix: string, n: number) => `${prefix.padEnd(8, '0')}-0000-4000-8000-${pad(n, 12)}`;
const token = (prefix: string, n: number) => `${prefix}${pad(n, 3)}`.padEnd(40, '0');
const now = new Date();
const daysAgo = (n: number, hours = 0) => new Date(now.getTime() - n * 86400000 - hours * 3600000);
const daysAhead = (n: number) => new Date(now.getTime() + n * 86400000);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const dateCode = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1, 2)}${pad(now.getUTCDate(), 2)}`;
const json = (v: unknown) => JSON.stringify(v);

const APPLICATION_STATUS_PLAN = [
  ...Array(8).fill('submitted'),
  ...Array(7).fill('screening'),
  ...Array(9).fill('screening_passed'),
  ...Array(5).fill('screening_failed'),
  ...Array(4).fill('interview_mode_pending'),
  ...Array(3).fill('interview_scheduling'),
  ...Array(4).fill('first_interview_passed'),
  ...Array(2).fill('first_interview_failed'),
  ...Array(2).fill('further_evaluation'),
  ...Array(3).fill('pending_hire'),
  ...Array(3).fill('offer_sent'),
  ...Array(2).fill('offer_confirmed'),
  ...Array(2).fill('hired'),
  ...Array(3).fill('not_hired'),
  ...Array(2).fill('candidate_withdrawn'),
  ...Array(1).fill('closed'),
];

const ROLE_PERMISSIONS: Record<string, string[]> = {
  system_admin: PERMISSIONS.map((p) => p.code),
  recruiter: [
    'dashboard.view', 'analytics.view', 'application.view', 'application.edit', 'application.screen',
    'application.export', 'interview.manage', 'offer.view', 'offer.manage', 'company.manage',
    'category.manage', 'job.manage', 'skill.manage', 'link.manage', 'notification.manage', 'privacy.manage',
  ],
  approver: ['offer.view', 'offer.approve'],
  auditor: ['audit.view'],
  candidate: ['portal.self'],
};

const ROLES = [
  { code: 'system_admin', name: '系统管理员', description: '拥有全部权限', is_system: 1 },
  { code: 'recruiter', name: '招聘管理员', description: '负责投递、面试、Offer 与招聘配置', is_system: 1 },
  { code: 'approver', name: '审批人', description: '仅处理 Offer 审批', is_system: 1 },
  { code: 'auditor', name: '审计查看员', description: '只读查看审计日志', is_system: 1 },
  { code: 'candidate', name: '候选人', description: '候选人门户身份', is_system: 1 },
];

const DEMO_USERS = [
  { login: 'u-admin', name: '陈系统', role: 'system_admin', account: 'admin' },
  { login: 'u-recruiter', name: '林招聘', role: 'recruiter', account: 'recruiter' },
  { login: 'u-approver', name: '周审批', role: 'approver', account: 'approver' },
  { login: 'u-auditor', name: '吴审计', role: 'auditor', account: 'auditor' },
  { login: 'u-candidate', name: '候选人示例', role: 'candidate', account: 'candidate' },
];

const COMPANIES = [
  { id: DID('c', 1), name: '星海科技（杭州）有限公司', contact: '沈女士', phone: '0571-88001234', address: '杭州市西湖区文三路 88 号' },
  { id: DID('c', 2), name: '云杉数字科技有限公司', contact: '韩先生', phone: '021-66001234', address: '上海市浦东新区张江路 66 号' },
  { id: DID('c', 3), name: '远景智能制造有限公司', contact: '顾女士', phone: '0512-68001234', address: '苏州市工业园区星湖街 18 号' },
];

const CATEGORIES = [
  { id: DID('k', 1), name: '技术研发', parent: null, level: 1, sort: 1 },
  { id: DID('k', 2), name: '产品设计', parent: null, level: 1, sort: 2 },
  { id: DID('k', 3), name: '职能支持', parent: null, level: 1, sort: 3 },
  { id: DID('k', 4), name: '后端开发', parent: DID('k', 1), level: 2, sort: 1 },
  { id: DID('k', 5), name: '前端开发', parent: DID('k', 1), level: 2, sort: 2 },
  { id: DID('k', 6), name: '产品经理', parent: DID('k', 2), level: 2, sort: 1 },
];

const SKILLS = [
  ['Java', '后端'], ['Spring Boot', '后端'], ['MySQL', '数据'], ['Redis', '后端'],
  ['React', '前端'], ['TypeScript', '前端'], ['Node.js', '后端'], ['Python', '数据'],
  ['数据分析', '数据'], ['产品设计', '产品'], ['招聘管理', '职能'], ['财务分析', '职能'],
];

const JOBS = [
  { id: DID('j', 1), title: '高级后端工程师', company: 0, category: DID('k', 4), location: '杭州', salary: [25000, 40000], status: 'open', skills: [0, 1, 2, 3] },
  { id: DID('j', 2), title: '前端工程师', company: 0, category: DID('k', 5), location: '杭州', salary: [18000, 30000], status: 'open', skills: [4, 5, 6] },
  { id: DID('j', 3), title: '产品经理', company: 0, category: DID('k', 6), location: '杭州', salary: [20000, 35000], status: 'open', skills: [9, 8] },
  { id: DID('j', 4), title: 'Java 开发工程师', company: 1, category: DID('k', 4), location: '上海', salary: [20000, 32000], status: 'open', skills: [0, 1, 2, 3] },
  { id: DID('j', 5), title: '数据分析师', company: 1, category: DID('k', 1), location: '上海', salary: [15000, 25000], status: 'open', skills: [7, 8, 2] },
  { id: DID('j', 6), title: '招聘专员', company: 1, category: DID('k', 3), location: '上海', salary: [8000, 12000], status: 'open', skills: [10, 8] },
  { id: DID('j', 7), title: '财务主管', company: 2, category: DID('k', 3), location: '苏州', salary: [12000, 18000], status: 'open', skills: [11, 8] },
  { id: DID('j', 8), title: '前端实习生', company: 2, category: DID('k', 5), location: '苏州', salary: [4000, 6000], status: 'paused', skills: [4, 5] },
];

const REGIONS = [
  ['浙江省', '杭州市', '西湖区'], ['上海市', '上海市', '浦东新区'], ['江苏省', '苏州市', '工业园区'],
  ['广东省', '深圳市', '南山区'], ['北京市', '北京市', '朝阳区'],
];
const EDU = ['本科', '硕士', '大专', '本科', '博士'];
const SCHOOLS = ['浙江大学', '复旦大学', '南京大学', '华南理工大学', '北京大学', '上海交通大学'];
const MAJORS = ['计算机科学与技术', '软件工程', '信息管理与信息系统', '市场营销', '人力资源管理', '财务管理'];
const SURNAMES = ['张', '王', '李', '赵', '陈', '刘', '杨', '黄', '周', '吴', '徐', '孙', '马', '朱', '胡', '郭', '何', '高', '林', '罗'];
const GIVEN = ['伟', '芳', '娜', '敏', '静', '强', '磊', '洋', '艳', '勇', '军', '杰', '娟', '涛', '明', '超', '秀英', '霞', '平', '刚', '建华', '丽', '文', '辉', '玲', '鹏', '飞', '浩', '宇', '欣'];
const POLITICAL = ['中共党员', '共青团员', '群众', '共青团员', '群众'];

const TEMPLATES = [
  ['apply_success', '投递成功', '候选人-投递', '已收到你投递的 {{jobTitle}}', '{{candidateName}} 你好：\n\n你已成功投递 {{companyName}} 的 {{jobTitle}}，投递编号 {{applicationNo}}。\n你可通过专属链接查看进度：{{portalUrl}}\n\n请留意后续通知。', ['email', 'inapp']],
  ['screening_passed', '初筛通过', '候选人-初筛', '{{companyName}} 初筛通过通知', '{{candidateName}} 你好：\n\n你投递的 {{jobTitle}} 已通过初筛。{{nextStep}}\n进度链接：{{portalUrl}}', ['email', 'inapp']],
  ['screening_failed', '初筛未通过', '候选人-初筛', '关于 {{jobTitle}} 投递的说明', '{{candidateName}} 你好：\n\n感谢你投递 {{companyName}} 的 {{jobTitle}}。经综合评估，本次暂不进入下一环节。\n祝你求职顺利。', ['email', 'inapp']],
  ['interview_scheduled', '面试安排', '候选人-面试', '{{companyName}} 面试邀约', '{{candidateName}} 你好：\n\n{{jobTitle}} 面试安排如下：\n时间：{{interviewTime}}\n方式：{{interviewMode}}\n地点/链接：{{interviewLocation}}\n面试官：{{interviewer}}\n\n进度链接：{{portalUrl}}', ['email', 'inapp']],
  ['interview_changed', '面试变更', '候选人-面试', '面试安排已更新', '{{candidateName}} 你好：\n\n{{jobTitle}} 的面试安排已更新。\n新时间：{{interviewTime}}\n方式：{{interviewMode}}\n地点/链接：{{interviewLocation}}', ['email', 'inapp']],
  ['offer_created', 'Offer 创建（内部）', '内部-Offer', 'Offer {{offerNo}} 已创建', '{{candidateName}} 的 {{jobTitle}} Offer 已创建，等待提交审批。', ['inapp']],
  ['offer_approved', '审批通过（内部）', '内部-Offer', 'Offer {{offerNo}} 审批通过', '{{candidateName}} 的 Offer 已由 {{approver}} 审批通过，可发送给候选人。', ['inapp']],
  ['offer_sent', 'Offer 发放', '候选人-Offer', '{{companyName}} 录用通知', '{{candidateName}} 你好：\n\n恭喜你获得 {{companyName}} 的 {{jobTitle}} Offer！\n薪资：{{offerSalary}}\n入职日期：{{offerStartDate}}\n有效期至：{{offerExpireAt}}\n\n请通过链接确认：{{respondUrl}}', ['email', 'inapp']],
  ['offer_confirm_reminder', 'Offer 确认提醒', '候选人-Offer', 'Offer 待你确认', '{{candidateName}} 你好：\n\n你的 Offer 将于 {{offerExpireAt}} 到期，请尽快确认：{{respondUrl}}', ['email', 'inapp']],
  ['offer_expired', 'Offer 过期提醒', '候选人-Offer', 'Offer 已过期', '{{candidateName}} 你好：\n\n你的 Offer 已于 {{offerExpireAt}} 过期。如有疑问请联系招聘团队。', ['email', 'inapp']],
  ['hired', '最终录用', '候选人-录用', '欢迎加入 {{companyName}}', '{{candidateName}} 你好：\n\n欢迎加入 {{companyName}}！请于 {{startDate}} 到岗。', ['email', 'inapp']],
  ['not_hired', '未录用通知', '候选人-录用', '关于 {{jobTitle}} 投递的最终说明', '{{candidateName}} 你好：\n\n感谢你参与 {{companyName}} 的招聘流程，本次暂不录用。祝你前程似锦。', ['email', 'inapp']],
  ['candidate_declined', '候选人放弃（内部）', '内部-Offer', '候选人放弃 Offer', '{{candidateName}} 已放弃 {{jobTitle}} 的 Offer。原因：{{reason}}', ['inapp']],
];

const STATUS_PATH: Record<string, string[]> = {
  submitted: ['submitted'],
  screening: ['submitted', 'screening'],
  screening_passed: ['submitted', 'screening', 'screening_passed'],
  screening_failed: ['submitted', 'screening', 'screening_failed'],
  interview_mode_pending: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending'],
  interview_scheduling: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling'],
  first_interview_passed: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed'],
  first_interview_failed: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_failed'],
  further_evaluation: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'further_evaluation'],
  pending_hire: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'pending_hire'],
  offer_sent: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'pending_hire', 'offer_sent'],
  offer_confirmed: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'pending_hire', 'offer_sent', 'offer_confirmed'],
  hired: ['submitted', 'screening', 'screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'pending_hire', 'offer_sent', 'offer_confirmed', 'hired'],
  not_hired: ['submitted', 'screening', 'screening_failed', 'not_hired'],
  candidate_withdrawn: ['submitted', 'candidate_withdrawn'],
  closed: ['submitted', 'screening', 'closed'],
};

function scoreFor(candidateSkills: number[], jobSkills: number[], expCount: number, edu: string, location: string, jobLocation: string) {
  const hit = jobSkills.filter((s) => candidateSkills.includes(s)).length;
  const skill = jobSkills.length ? hit / jobSkills.length : 0.5;
  const exp = expCount >= 2 ? 1 : expCount === 1 ? 0.65 : 0.3;
  const eduScore = edu === '博士' ? 1 : edu === '硕士' ? 0.92 : edu === '本科' ? 0.75 : 0.55;
  const salary = 0.8;
  const loc = location === jobLocation ? 1 : 0.5;
  const w = DEFAULT_MATCH_WEIGHTS;
  return Math.round(skill * w.skills + exp * w.experience + eduScore * w.education + salary * w.salary + loc * w.location);
}

async function main() {
  mkdirSync(resolve('uploads/seed'), { recursive: true });
  writeFileSync(
    resolve('uploads/seed/sample.pdf'),
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  );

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

  await conn.query(readFileSync(resolve('server/database/schema.sql'), 'utf8'));

  const bulk = async (table: string, columns: string[], rows: unknown[][]) => {
    if (!rows.length) return;
    const placeholders = rows.map(() => `(${columns.map(() => '?').join(',')})`).join(',');
    await conn.query(`INSERT IGNORE INTO ${table} (${columns.join(',')}) VALUES ${placeholders}`, rows.flat());
  };

  // 权限 / 角色 / 用户
  const permissionRows = PERMISSIONS.map((p, index) => [DID('p', index + 1), p.code, p.name, p.module, p.sort]);
  await bulk('permissions', ['id', 'code', 'name', 'module', 'sort'], permissionRows);

  const roleRows = ROLES.map((r, index) => [DID('r', index + 1), r.code, r.name, r.description, r.is_system, 'active', now, now]);
  await bulk('roles', ['id', 'code', 'name', 'description', 'is_system', 'status', 'created_at', 'updated_at'], roleRows);
  const roleIdByCode = new Map<string, string>(ROLES.map((r, index) => [r.code, DID('r', index + 1)]));
  const permissionIdByCode = new Map<string, string>(PERMISSIONS.map((p, index) => [p.code, DID('p', index + 1)]));

  const rolePermissionRows: unknown[][] = [];
  for (const role of ROLES) {
    for (const code of ROLE_PERMISSIONS[role.code]) {
      rolePermissionRows.push([roleIdByCode.get(role.code), permissionIdByCode.get(code)]);
    }
  }
  await bulk('role_permissions', ['role_id', 'permission_id'], rolePermissionRows);

  const userRows = DEMO_USERS.map((u, index) => [
    DID('u', index + 1), u.login, u.name, u.account, `1380000${pad(index + 1, 4)}`,
    `${u.account}@ats.example.com`, COMPANIES[index % 3].id, 'active', now, now,
  ]);
  await bulk('app_users', ['id', 'miaoda_user_id', 'name', 'account', 'phone', 'email', 'company_id', 'status', 'created_at', 'updated_at'], userRows);
  const userRoleRows = DEMO_USERS.map((u, index) => [
    DID('ur', index + 1), DID('u', index + 1), roleIdByCode.get(u.role), null, now,
  ]);
  await bulk('user_roles', ['id', 'user_id', 'role_id', 'scope_company_id', 'created_at'], userRoleRows);

  // 公司 / 分类 / 职位 / 技能
  await bulk(
    'companies',
    ['id', 'name', 'address', 'contact_name', 'contact_phone', 'status', 'created_at', 'updated_at'],
    COMPANIES.map((c) => [c.id, c.name, c.address, c.contact, c.phone, 'active', now, now]),
  );
  await bulk(
    'job_categories',
    ['id', 'name', 'parent_id', 'level', 'sort', 'status', 'created_at', 'updated_at'],
    CATEGORIES.map((c) => [c.id, c.name, c.parent, c.level, c.sort, 'active', now, now]),
  );
  await bulk(
    'skills',
    ['id', 'name', 'category', 'status', 'created_at', 'updated_at'],
    SKILLS.map(([name, cat], index) => [DID('s', index + 1), name, cat, 'active', now, now]),
  );
  await bulk(
    'jobs',
    ['id', 'title', 'category_id', 'company_id', 'location', 'description', 'requirements', 'salary_min', 'salary_max', 'headcount', 'status', 'created_by', 'created_at', 'updated_at', 'updated_by'],
    JOBS.map((j) => [
      j.id, j.title, j.category, COMPANIES[j.company].id, j.location,
      `${j.title}岗位，负责${j.title}相关工作，参与核心业务建设。`,
      `本科及以上学历，3 年以上相关经验，熟悉岗位所需技能。`,
      j.salary[0], j.salary[1], 2, j.status, 'u-recruiter', daysAgo(20), daysAgo(1), 'u-recruiter',
    ]),
  );
  const jobSkillRows: unknown[][] = [];
  JOBS.forEach((j) => j.skills.forEach((s) => jobSkillRows.push([j.id, DID('s', s + 1)])));
  await bulk('job_skills', ['job_id', 'skill_id'], jobSkillRows);

  const linkRows = JOBS.map((j, index) => [
    DID('l', index + 1), token('seedlink', index + 1), j.id, COMPANIES[j.company].id,
    index % 3 === 0 ? '官网' : index % 3 === 1 ? '内推' : '招聘平台',
    index % 2 === 0 ? '秋招2026' : null, daysAhead(90), 'active', 0, 'u-recruiter', now, now,
  ]);
  await bulk(
    'apply_links',
    ['id', 'token', 'job_id', 'company_id', 'channel', 'campaign', 'expires_at', 'status', 'submit_count', 'created_by', 'created_at', 'updated_at'],
    linkRows,
  );

  // 候选人 / 投递
  const candidateRows: unknown[][] = [];
  const applicationRows: unknown[][] = [];
  const logRows: unknown[][] = [];
  const candidateSkills: number[][] = [];
  const applications: {
    id: string; index: number; status: string; candidateId: string; jobIndex: number;
    submittedAt: Date; statusChangedAt: Date; accessToken: string; applicationNo: string;
    name: string; email: string;
  }[] = [];

  for (let i = 0; i < 60; i += 1) {
    const jobIndex = i % JOBS.length;
    const job = JOBS[jobIndex];
    const [province, city, district] = REGIONS[i % REGIONS.length];
    const name = `${SURNAMES[i % SURNAMES.length]}${GIVEN[(i * 7) % GIVEN.length]}${i >= 30 ? GIVEN[(i * 3 + 5) % GIVEN.length] : ''}`;
    const edu = EDU[i % EDU.length];
    const gender = i % 2 === 0 ? '男' : '女';
    const age = 22 + (i % 16);
    const skills = [...new Set([i % 12, (i * 3 + 2) % 12, (i * 5 + 4) % 12])];
    const expCount = i % 3;
    const workExperiences = Array.from({ length: expCount }, (_, k) => ({
      company: `${['启明', '云帆', '恒远'][(i + k) % 3]}科技有限公司`,
      title: job.title,
      startDate: `${2019 + ((i + k) % 5)}-0${((i + k) % 9) + 1}`,
      endDate: k === 0 && i % 2 === 0 ? '' : `${2022 + ((i + k) % 3)}-0${((i + k) % 9) + 1}`,
      description: '负责核心业务开发与项目交付。',
    }));
    const salaryMin = 8000 + (i % 18) * 1000;
    const submittedAt = daysAgo(i % 30, i % 20);
    const status = APPLICATION_STATUS_PLAN[i];
    const path = STATUS_PATH[status] || ['submitted'];
    const statusChangedAt = path.length > 1
      ? new Date(submittedAt.getTime() + ((now.getTime() - submittedAt.getTime()) * (path.length - 1)) / path.length)
      : submittedAt;
    const candidateId = DID('d', i + 1);
    const applicationId = DID('a', i + 1);
    const accessToken = token('seedapp', i + 1);
    const applicationNo = `ATS${dateCode}${pad(i + 1)}`;
    candidateSkills.push(skills);

    candidateRows.push([
      candidateId, name, gender, age, i % 7 === 0 ? '回族' : '汉族', POLITICAL[i % POLITICAL.length],
      province, city, district, `${city}市示例街道 ${100 + i} 号`, edu, i % 4 === 0 ? '非全日制' : '全日制',
      SCHOOLS[i % SCHOOLS.length], MAJORS[i % MAJORS.length], salaryMin, salaryMin + 5000, '元/月',
      `candidate${i + 1}@example.com`, `138${pad(10000000 + i, 8)}`,
      json(workExperiences), json(skills), `${job.title}方向，具备项目交付经验，期望在${city}长期发展。`,
      0, null, now, now,
    ]);

    applicationRows.push([
      applicationId, applicationNo, candidateId, job.id, COMPANIES[job.company].id,
      DID('l', jobIndex + 1), linkRows[jobIndex][4], linkRows[jobIndex][5], status,
      submittedAt, statusChangedAt,
      scoreFor(skills, job.skills, expCount, edu, city, job.location),
      json({ source: 'seed', jobTitle: job.title }),
      0, null, accessToken, 'seed', 'seed',
    ]);

    path.forEach((to, index) => {
      const from = index === 0 ? null : path[index - 1];
      const t = new Date(submittedAt.getTime() + ((statusChangedAt.getTime() - submittedAt.getTime()) * index) / Math.max(path.length - 1, 1));
      logRows.push([
        DID('sl', logRows.length + 1), applicationId, from, to,
        index === 0 ? 'candidate' : 'u-recruiter',
        index === 0 ? '候选人' : '林招聘',
        index === 0 ? '在线投递' : '流程推进', t,
      ]);
    });

    applications.push({
      id: applicationId, index: i, status, candidateId, jobIndex, submittedAt, statusChangedAt,
      accessToken, applicationNo, name, email: `candidate${i + 1}@example.com`,
    });
  }

  await bulk(
    'candidates',
    ['id', 'name', 'gender', 'age', 'ethnicity', 'political_status', 'province', 'city', 'district', 'address_detail',
      'education_level', 'education_type', 'school', 'major', 'expected_salary_min', 'expected_salary_max', 'salary_unit',
      'email', 'phone', 'work_experiences', 'skill_ids', 'self_description', 'is_anonymized', 'anonymized_at', 'created_at', 'updated_at'],
    candidateRows,
  );
  await bulk(
    'applications',
    ['id', 'application_no', 'candidate_id', 'job_id', 'company_id', 'link_id', 'source_channel', 'campaign', 'status',
      'submitted_at', 'status_changed_at', 'match_score', 'form_snapshot', 'is_supplement', 'parent_application_id',
      'access_token', 'created_by', 'updated_by'],
    applicationRows,
  );
  await bulk(
    'application_status_logs',
    ['id', 'application_id', 'from_status', 'to_status', 'operator_id', 'operator_name', 'note', 'created_at'],
    logRows,
  );

  // 简历（约 45 份）
  const resumeRows: unknown[][] = [];
  applications.slice(0, 45).forEach((app, i) => {
    resumeRows.push([
      DID('rs', i + 1), app.id, app.candidateId, `resume-${app.name}.pdf`, 1024, 'application/pdf',
      'local', '/uploads/seed/sample.pdf', 'seed-checksum', 'valid', 'candidate', daysAgo(i % 20), now, now,
    ]);
  });
  await bulk(
    'resumes',
    ['id', 'application_id', 'candidate_id', 'file_name', 'file_size', 'mime_type', 'bucket_id', 'file_path',
      'checksum', 'scan_status', 'uploaded_by', 'uploaded_at', 'created_at', 'updated_at'],
    resumeRows,
  );

  // 面试
  const interviewApps = applications.filter((a) =>
    ['interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'first_interview_failed', 'further_evaluation', 'pending_hire', 'offer_sent', 'offer_confirmed', 'hired'].includes(a.status),
  ).slice(0, 15);
  const interviewRows: unknown[][] = [];
  interviewApps.forEach((app, i) => {
    const done = ['first_interview_passed', 'first_interview_failed', 'further_evaluation', 'pending_hire', 'offer_sent', 'offer_confirmed', 'hired'].includes(app.status);
    const scheduledAt = done ? daysAgo(3 + (i % 5), 2) : daysAhead(2 + (i % 5));
    const result = app.status === 'first_interview_failed' ? 'failed' : done ? 'passed' : 'pending';
    interviewRows.push([
      DID('iv', i + 1), app.id, 1, 'first', i % 2 === 0 ? 'online' : 'offline', scheduledAt, 60,
      i % 2 === 0 ? null : '杭州市西湖区文三路 88 号 3 楼会议室',
      i % 2 === 0 ? '飞书会议' : null, i % 2 === 0 ? 'https://vc.example.com/ats-room' : null,
      json(['u-recruiter', 'u-approver']), json(['林招聘', '周审批']), '请提前 10 分钟准备',
      result, done ? '面试反馈已记录' : null, done ? 'done' : 'scheduled', now, now,
    ]);
  });
  await bulk(
    'interviews',
    ['id', 'application_id', 'round', 'round_type', 'mode', 'scheduled_at', 'duration_min', 'location',
      'meeting_platform', 'meeting_link', 'interviewer_ids', 'interviewer_names', 'note', 'result', 'result_note',
      'status', 'created_at', 'updated_at'],
    interviewRows,
  );

  // Offer
  const pendingHire = applications.filter((a) => a.status === 'pending_hire');
  const offerSentApps = applications.filter((a) => a.status === 'offer_sent');
  const confirmedApps = applications.filter((a) => a.status === 'offer_confirmed');
  const hiredApps = applications.filter((a) => a.status === 'hired');
  const offerPlans = [
    { app: pendingHire[0], approval: 'draft', flow: 'draft' },
    { app: pendingHire[1], approval: 'pending_approval', flow: 'pending_approval' },
    { app: pendingHire[2], approval: 'draft', flow: 'draft' },
    { app: offerSentApps[0], approval: 'approved', flow: 'sent' },
    { app: offerSentApps[1], approval: 'approved', flow: 'approved' },
    { app: offerSentApps[2], approval: 'approved', flow: 'expired' },
    { app: confirmedApps[0], approval: 'approved', flow: 'candidate_confirmed' },
    { app: hiredApps[0], approval: 'approved', flow: 'archived' },
  ].filter((p) => p.app);

  const offerRows: unknown[][] = [];
  const offerLogRows: unknown[][] = [];
  offerPlans.forEach((plan, i) => {
    const app = plan.app;
    const job = JOBS[app.jobIndex];
    const salary = Math.round((job.salary[0] + job.salary[1]) / 2);
    const expiresAt = plan.flow === 'expired' ? daysAgo(2) : plan.flow === 'sent' ? daysAhead(5) : daysAhead(7);
    const offerId = DID('o', i + 1);
    offerRows.push([
      offerId, `OF${dateCode}${pad(i + 1)}`, app.id, app.candidateId, COMPANIES[job.company].id, job.id,
      salary, '元/月', 'CNY', dateOnly(daysAhead(30)), 7, expiresAt, plan.approval, plan.flow,
      '标准福利：五险一金、带薪年假、年度体检。', '示例 Offer',
      'u-recruiter', plan.approval === 'approved' ? 'u-approver' : null,
      plan.approval === 'approved' ? daysAgo(2) : null,
      ['sent', 'candidate_confirmed', 'archived'].includes(plan.flow) ? daysAgo(1) : null,
      ['candidate_confirmed', 'archived'].includes(plan.flow) ? daysAgo(1, 2) : null,
      token('seedoffer', i + 1), daysAgo(3), daysAgo(1),
    ]);
    const actions = ['create'];
    if (plan.approval !== 'draft') actions.push('submit');
    if (['approved', 'sent', 'expired', 'candidate_confirmed', 'archived'].includes(plan.flow)) actions.push('approve');
    if (['sent', 'candidate_confirmed', 'archived'].includes(plan.flow)) actions.push('send');
    if (['candidate_confirmed', 'archived'].includes(plan.flow)) actions.push('accept');
    if (plan.flow === 'archived') actions.push('archive');
    if (plan.flow === 'expired') actions.push('expire');
    actions.forEach((action, index) => {
      offerLogRows.push([
        DID('ol', offerLogRows.length + 1), offerId, action,
        action === 'approve' ? 'u-approver' : action === 'accept' ? 'candidate' : 'u-recruiter',
        action === 'approve' ? '周审批' : action === 'accept' ? app.name : '林招聘',
        action === 'approve' ? 'approver' : action === 'accept' ? 'candidate' : 'recruiter',
        '示例流程记录', daysAgo(3 - Math.min(index, 2)),
      ]);
    });
  });
  await bulk(
    'offers',
    ['id', 'offer_no', 'application_id', 'candidate_id', 'company_id', 'job_id', 'salary', 'salary_period', 'currency',
      'start_date', 'valid_days', 'expires_at', 'approval_status', 'offer_status', 'conditions', 'remark', 'created_by',
      'approver_id', 'approved_at', 'sent_at', 'responded_at', 'confirm_token', 'created_at', 'updated_at'],
    offerRows,
  );
  await bulk(
    'offer_logs',
    ['id', 'offer_id', 'action', 'operator_id', 'operator_name', 'operator_role', 'comment', 'created_at'],
    offerLogRows,
  );

  // 通知
  const templateRows = TEMPLATES.map((t, index) => [
    DID('t', index + 1), t[0], t[1], t[2], t[3], t[4], json(t[5]), 1, 'u-admin', now, now,
  ]);
  await bulk(
    'notification_templates',
    ['id', 'code', 'name', 'scene', 'subject', 'body', 'channels', 'enabled', 'updated_by', 'created_at', 'updated_at'],
    templateRows,
  );
  const templateByCode = new Map(TEMPLATES.map((t) => [t[0], t]));

  const render = (text: string, vars: Record<string, string>) =>
    text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => vars[key] || '');

  const notificationRows: unknown[][] = [];
  applications.forEach((app, i) => {
    const job = JOBS[app.jobIndex];
    const vars = {
      candidateName: app.name, jobTitle: job.title, companyName: COMPANIES[job.company].id ? COMPANIES[job.company].name : '',
      applicationNo: app.applicationNo, portalUrl: `http://localhost:8080/portal/${app.accessToken}`,
      statusText: app.status, sentAt: daysAgo(1).toLocaleString('zh-CN'),
      interviewTime: daysAhead(3).toLocaleString('zh-CN'), interviewMode: '线下', interviewLocation: '杭州市西湖区',
      interviewer: '林招聘', offerSalary: '25000 元/月', offerStartDate: dateOnly(daysAhead(30)),
      offerExpireAt: daysAhead(7).toLocaleString('zh-CN'), respondUrl: 'http://localhost:8080/offers/respond/demo',
      offerNo: `OF${dateCode}0001`, approver: '周审批', startDate: dateOnly(daysAhead(30)), expireAt: daysAhead(7).toLocaleString('zh-CN'),
      reason: '个人规划', nextStep: '我们会尽快安排面试',
    };
    const codes = ['apply_success'];
    if (['screening_passed', 'interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'further_evaluation', 'pending_hire', 'offer_sent', 'offer_confirmed', 'hired'].includes(app.status)) {
      codes.push('screening_passed');
    }
    if (['screening_failed', 'not_hired'].includes(app.status)) codes.push('screening_failed');
    if (['interview_mode_pending', 'interview_scheduling', 'first_interview_passed', 'first_interview_failed', 'further_evaluation', 'pending_hire', 'offer_sent', 'offer_confirmed', 'hired'].includes(app.status)) {
      codes.push('interview_scheduled');
    }
    if (['offer_sent', 'offer_confirmed', 'hired'].includes(app.status)) codes.push('offer_sent');
    if (app.status === 'hired') codes.push('hired');
    if (app.status === 'not_hired') codes.push('not_hired');
    if (app.status === 'candidate_withdrawn') codes.push('candidate_declined');
    codes.forEach((code) => {
      const tpl = templateByCode.get(code);
      if (!tpl) return;
      const channel = (tpl[5] as string[]).includes('email') ? 'email' : 'inapp';
      const unconfigured = channel === 'email' && i % 7 === 0;
      notificationRows.push([
        DID('n', notificationRows.length + 1), code, app.id, null, app.candidateId, app.name,
        app.email, channel, render(String(tpl[3]), vars), render(String(tpl[4]), vars),
        'u-recruiter', unconfigured ? 'channel_unconfigured' : 'sent',
        unconfigured ? 'SMTP 未配置，仅保留站内记录' : null,
        unconfigured ? null : daysAgo(1), 0, daysAgo(1),
      ]);
    });
  });
  await bulk(
    'notifications',
    ['id', 'template_code', 'application_id', 'offer_id', 'candidate_id', 'recipient_name', 'recipient_email',
      'channel', 'subject', 'body', 'sender_id', 'status', 'failure_reason', 'sent_at', 'retry_count', 'created_at'],
    notificationRows,
  );

  // 隐私申请
  const privacyRows = [
    [DID('pr', 1), applications[4].id, applications[4].candidateId, 'delete', '不希望继续保留个人资料', 'pending', null, null, null, daysAgo(1), daysAgo(1)],
    [DID('pr', 2), applications[9].id, applications[9].candidateId, 'anonymize', '希望匿名化处理我的简历', 'approved', 'u-admin', daysAgo(1), '审核通过，待执行', daysAgo(2), daysAgo(1)],
    [DID('pr', 3), applications[59].id, applications[59].candidateId, 'anonymize', '申请删除个人信息', 'completed', 'u-admin', daysAgo(5), '匿名化完成', daysAgo(6), daysAgo(5)],
  ];
  await bulk(
    'privacy_requests',
    ['id', 'application_id', 'candidate_id', 'type', 'reason', 'status', 'reviewed_by', 'reviewed_at', 'result_note', 'created_at', 'updated_at'],
    privacyRows,
  );
  await conn.query(
    `UPDATE candidates SET name = ?, phone = NULL, email = NULL, address_detail = NULL, work_experiences = NULL,
            skill_ids = NULL, self_description = NULL, is_anonymized = 1, anonymized_at = ? WHERE id = ?`,
    [`候选人${applications[59].applicationNo.slice(-4)}`, daysAgo(5), applications[59].candidateId],
  );

  // 导出记录 / 审计 / 设置
  await bulk(
    'data_exports',
    ['id', 'operator_id', 'operator_name', 'field_scope', 'filters', 'row_count', 'file_name', 'file_hash', 'created_at'],
    [
      [DID('e', 1), 'u-admin', '陈系统', json(['application_no', 'candidate_name', 'job_title', 'status']), json({ status: 'submitted' }), 8, 'ats-applications-demo-1.csv', 'demo-hash-1', daysAgo(1)],
      [DID('e', 2), 'u-recruiter', '林招聘', json(['application_no', 'candidate_name', 'job_title', 'status']), json({ companyId: COMPANIES[0].id }), 20, 'ats-applications-demo-2.csv', 'demo-hash-2', daysAgo(2)],
    ],
  );
  await bulk(
    'audit_logs',
    ['id', 'created_at', 'operator_id', 'operator_name', 'operator_roles', 'action', 'module', 'object_type', 'object_id', 'before_summary', 'after_summary', 'ip', 'user_agent', 'result', 'failure_reason', 'remark'],
    [
      [DID('al', 1), daysAgo(1), 'u-admin', '陈系统', 'system_admin', 'create', 'jobs', 'job', JOBS[0].id, null, json({ title: JOBS[0].title }), '127.0.0.1', 'seed', 'success', null, '种子数据'],
      [DID('al', 2), daysAgo(1), 'u-recruiter', '林招聘', 'recruiter', 'status_change', 'applications', 'application', applications[1].id, json({ status: 'submitted' }), json({ status: 'screening' }), '127.0.0.1', 'seed', 'success', null, '种子数据'],
      [DID('al', 3), daysAgo(2), 'u-admin', '陈系统', 'system_admin', 'reveal_sensitive', 'applications', 'application', applications[2].id, null, null, '127.0.0.1', 'seed', 'success', null, '查看敏感字段'],
      [DID('al', 4), daysAgo(2), 'u-admin', '陈系统', 'system_admin', 'execute_anonymize', 'privacy', 'privacy_request', DID('pr', 3), json({ status: 'approved' }), json({ status: 'completed' }), '127.0.0.1', 'seed', 'success', null, '匿名化演练'],
      [DID('al', 5), daysAgo(3), 'u-recruiter', '林招聘', 'recruiter', 'export', 'applications', 'application_export', DID('e', 2), null, json({ rowCount: 20 }), '127.0.0.1', 'seed', 'success', null, '导出候选人'],
    ],
  );
  const settingRows = [
    [SETTING_KEYS.offerValidDays, json(DEFAULT_OFFER_VALID_DAYS), 'u-admin'],
    [SETTING_KEYS.matchWeights, json(DEFAULT_MATCH_WEIGHTS), 'u-admin'],
    [SETTING_KEYS.maskPolicy, json('default'), 'u-admin'],
    [SETTING_KEYS.notificationChannelNote, json('SMTP 未配置时通知仅保留站内记录'), 'u-admin'],
  ];
  await bulk('settings', ['setting_key', 'value', 'updated_by'], settingRows);

  const countResult = (await conn.query(
    `SELECT
       (SELECT COUNT(*) FROM applications) AS applications,
       (SELECT COUNT(*) FROM candidates) AS candidates,
       (SELECT COUNT(*) FROM jobs) AS jobs,
       (SELECT COUNT(*) FROM offers) AS offers,
       (SELECT COUNT(*) FROM interviews) AS interviews,
       (SELECT COUNT(*) FROM notifications) AS notifications,
       (SELECT COUNT(*) FROM notification_templates) AS templates`,
  )) as unknown as [Row[], unknown];
  const counts = countResult[0][0];

  console.log('seed completed:', counts);
  console.log('demo logins (x-dev-user-id): u-admin / u-recruiter / u-approver / u-auditor / u-candidate');
  await conn.end();
}

main().catch((error) => {
  console.error('seed failed:', error);
  process.exit(1);
});
