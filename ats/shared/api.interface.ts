/* 前后端共享的类型与固定取值：状态机、权限点、模板码、匹配权重 */

// ============================ 投递状态 ============================
export const APPLICATION_STATUSES = [
  'draft',
  'submitted',
  'screening',
  'screening_passed',
  'screening_failed',
  'interview_mode_pending',
  'interview_scheduling',
  'first_interview_passed',
  'first_interview_failed',
  'further_evaluation',
  'pending_hire',
  'offer_sent',
  'offer_confirmed',
  'hired',
  'not_hired',
  'candidate_withdrawn',
  'closed',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: '草稿',
  submitted: '已投递',
  screening: '初筛中',
  screening_passed: '初筛通过',
  screening_failed: '初筛未通过',
  interview_mode_pending: '待定面试方式',
  interview_scheduling: '面试安排中',
  first_interview_passed: '初试通过',
  first_interview_failed: '初试未通过',
  further_evaluation: '进一步评估',
  pending_hire: '待录用',
  offer_sent: 'Offer 已发送',
  offer_confirmed: 'Offer 已确认',
  hired: '已录用',
  not_hired: '未录用',
  candidate_withdrawn: '候选人撤回',
  closed: '已关闭',
};

export const isApplicationStatus = (v: string): v is ApplicationStatus =>
  (APPLICATION_STATUSES as readonly string[]).includes(v);

export const APPLICATION_TERMINAL_STATUSES: ApplicationStatus[] = [
  'hired',
  'not_hired',
  'candidate_withdrawn',
  'closed',
];

/** 服务端状态流转白名单；非法跳转返回 400 */
export const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  draft: ['submitted'],
  submitted: ['screening', 'candidate_withdrawn', 'closed'],
  screening: ['screening_passed', 'screening_failed'],
  screening_passed: ['interview_mode_pending'],
  screening_failed: ['not_hired'],
  interview_mode_pending: ['interview_scheduling'],
  interview_scheduling: [
    'first_interview_passed',
    'first_interview_failed',
    'further_evaluation',
    'pending_hire',
    'candidate_withdrawn',
    'closed',
  ],
  first_interview_passed: [
    'interview_scheduling',
    'further_evaluation',
    'pending_hire',
    'candidate_withdrawn',
    'closed',
  ],
  first_interview_failed: ['not_hired'],
  further_evaluation: ['pending_hire', 'not_hired', 'candidate_withdrawn', 'closed'],
  pending_hire: ['offer_sent', 'candidate_withdrawn', 'closed'],
  offer_sent: ['offer_confirmed', 'candidate_withdrawn', 'closed'],
  offer_confirmed: ['hired', 'closed'],
  hired: [],
  not_hired: [],
  candidate_withdrawn: [],
  closed: [],
};

export const canTransition = (from: ApplicationStatus, to: ApplicationStatus) =>
  ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;

// ============================ Offer ============================
export const OFFER_APPROVAL_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'cancelled',
] as const;
export type OfferApprovalStatus = (typeof OFFER_APPROVAL_STATUSES)[number];

export const OFFER_APPROVAL_STATUS_LABELS: Record<OfferApprovalStatus, string> = {
  draft: '草稿',
  pending_approval: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  cancelled: '已取消',
};

export const OFFER_FLOW_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'sent',
  'candidate_confirmed',
  'candidate_declined',
  'expired',
  'archived',
  'cancelled',
] as const;
export type OfferFlowStatus = (typeof OFFER_FLOW_STATUSES)[number];

export const OFFER_FLOW_STATUS_LABELS: Record<OfferFlowStatus, string> = {
  draft: '草稿',
  pending_approval: '待审批',
  approved: '已通过',
  sent: '已发送',
  candidate_confirmed: '已确认',
  candidate_declined: '候选人放弃',
  expired: '已过期',
  archived: '已归档',
  cancelled: '已取消',
};

// ============================ 面试 ============================
export const INTERVIEW_MODES = ['online', 'offline'] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];
export const INTERVIEW_MODE_LABELS: Record<InterviewMode, string> = {
  online: '线上',
  offline: '线下',
};

export const INTERVIEW_ROUND_TYPES = ['first', 'second', 'third', 'probation', 'other'] as const;
export type InterviewRoundType = (typeof INTERVIEW_ROUND_TYPES)[number];
export const INTERVIEW_ROUND_TYPE_LABELS: Record<InterviewRoundType, string> = {
  first: '初试',
  second: '复试',
  third: '终试',
  probation: '试用期沟通',
  other: '其他',
};

export const INTERVIEW_RESULTS = ['pending', 'passed', 'failed', 'tbd', 'next'] as const;
export type InterviewResult = (typeof INTERVIEW_RESULTS)[number];
export const INTERVIEW_RESULT_LABELS: Record<InterviewResult, string> = {
  pending: '待定',
  passed: '通过',
  failed: '未通过',
  tbd: '待定',
  next: '进入下一轮',
};

export const INTERVIEW_STATUSES = ['scheduled', 'done', 'cancelled'] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];
export const INTERVIEW_STATUS_LABELS: Record<InterviewStatus, string> = {
  scheduled: '已安排',
  done: '已完成',
  cancelled: '已取消',
};

// ============================ 通知 ============================
export const NOTIFICATION_STATUSES = ['pending', 'sent', 'failed', 'channel_unconfigured'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  pending: '待发送',
  sent: '已发送',
  failed: '发送失败',
  channel_unconfigured: '渠道未配置',
};

export const NOTIFICATION_CHANNELS = ['email', 'inapp'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  email: '邮件',
  inapp: '站内通知',
};

export const TEMPLATE_CODES = [
  'apply_success',
  'screening_passed',
  'screening_failed',
  'interview_scheduled',
  'interview_changed',
  'offer_created',
  'offer_approved',
  'offer_sent',
  'offer_confirm_reminder',
  'offer_expired',
  'hired',
  'not_hired',
  'candidate_declined',
] as const;
export type TemplateCode = (typeof TEMPLATE_CODES)[number];
export const TEMPLATE_CODE_LABELS: Record<TemplateCode, string> = {
  apply_success: '投递成功',
  screening_passed: '初筛通过',
  screening_failed: '初筛未通过',
  interview_scheduled: '面试安排',
  interview_changed: '面试变更',
  offer_created: 'Offer 创建（内部）',
  offer_approved: '审批通过（内部）',
  offer_sent: 'Offer 发放',
  offer_confirm_reminder: 'Offer 确认提醒',
  offer_expired: 'Offer 过期提醒',
  hired: '最终录用',
  not_hired: '未录用通知',
  candidate_declined: '候选人放弃（内部）',
};

export const TEMPLATE_VARIABLES = [
  'candidateName',
  'jobTitle',
  'companyName',
  'statusText',
  'actionUrl',
  'sentAt',
  'interviewTime',
  'interviewMode',
  'interviewLocation',
  'offerSalary',
  'offerStartDate',
  'offerExpireAt',
  'applicationNo',
  'portalUrl',
  'respondUrl',
  'nextStep',
  'interviewer',
  'offerNo',
  'approver',
  'startDate',
  'expireAt',
  'reason',
] as const;

// ============================ 权限点 ============================
export const PERMISSIONS = [
  { code: 'dashboard.view', name: '工作台', module: '工作台', sort: 1 },
  { code: 'analytics.view', name: '数据分析', module: '数据分析', sort: 2 },
  { code: 'application.view', name: '查看投递（脱敏）', module: '投递管理', sort: 3 },
  { code: 'application.sensitive.view', name: '查看敏感字段明文', module: '投递管理', sort: 4 },
  { code: 'application.edit', name: '编辑投递', module: '投递管理', sort: 5 },
  { code: 'application.screen', name: '初筛操作', module: '投递管理', sort: 6 },
  { code: 'application.export', name: '导出候选人', module: '投递管理', sort: 7 },
  { code: 'interview.manage', name: '面试管理', module: '面试管理', sort: 8 },
  { code: 'offer.view', name: '查看 Offer', module: 'Offer', sort: 9 },
  { code: 'offer.manage', name: 'Offer 创建/编辑/发送', module: 'Offer', sort: 10 },
  { code: 'offer.approve', name: 'Offer 审批', module: 'Offer', sort: 11 },
  { code: 'company.manage', name: '公司管理', module: '招聘配置', sort: 12 },
  { code: 'category.manage', name: '职位分类管理', module: '招聘配置', sort: 13 },
  { code: 'job.manage', name: '职位管理', module: '招聘配置', sort: 14 },
  { code: 'skill.manage', name: '技能标签管理', module: '招聘配置', sort: 15 },
  { code: 'link.manage', name: '投递链接管理', module: '招聘配置', sort: 16 },
  { code: 'user.manage', name: '用户管理', module: '系统管理', sort: 17 },
  { code: 'role.manage', name: '角色与权限', module: '系统管理', sort: 18 },
  { code: 'notification.manage', name: '通知模板与记录', module: '通知', sort: 19 },
  { code: 'audit.view', name: '审计日志', module: '治理', sort: 20 },
  { code: 'privacy.manage', name: '隐私审核与执行', module: '治理', sort: 21 },
  { code: 'settings.manage', name: '系统设置', module: '系统管理', sort: 22 },
  { code: 'portal.self', name: '候选人门户', module: '候选人', sort: 23 },
] as const;
export type PermissionCode = (typeof PERMISSIONS)[number]['code'];
export const PERMISSION_CODES = PERMISSIONS.map((p) => p.code) as unknown as PermissionCode[];
export const isPermissionCode = (v: string): v is PermissionCode =>
  (PERMISSIONS as readonly { code: string }[]).some((p) => p.code === v);

export const ROLE_CODES = ['system_admin', 'recruiter', 'approver', 'auditor', 'candidate'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

// ============================ 匹配权重 ============================
export const MATCH_WEIGHT_KEYS = ['skills', 'experience', 'education', 'salary', 'location'] as const;
export type MatchWeightKey = (typeof MATCH_WEIGHT_KEYS)[number];
export type MatchWeights = Record<MatchWeightKey, number>;
export const DEFAULT_MATCH_WEIGHTS: MatchWeights = {
  skills: 30,
  experience: 25,
  education: 20,
  salary: 15,
  location: 10,
};
export const MATCH_WEIGHT_LABELS: Record<MatchWeightKey, string> = {
  skills: '技能匹配',
  experience: '工作经历',
  education: '学历',
  salary: '薪资期望',
  location: '工作地点',
};

// ============================ 设置默认值 ============================
export const SETTING_KEYS = {
  offerValidDays: 'offer_valid_days',
  matchWeights: 'match_weights',
  maskPolicy: 'mask_policy',
  notificationChannelNote: 'notification_channel_note',
} as const;

export const DEFAULT_OFFER_VALID_DAYS = 7;

// ============================ 通用 ============================
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiError {
  code: string;
  message: string;
  details?: string;
}

export interface DateRangeQuery {
  startDate?: string;
  endDate?: string;
}

export const EDUCATION_LEVELS = [
  '初中及以下',
  '高中/中专',
  '大专',
  '本科',
  '硕士',
  '博士',
] as const;

export const GENDERS = ['男', '女', '保密'] as const;

export const POLITICAL_STATUSES = [
  '中共党员',
  '中共预备党员',
  '共青团员',
  '民主党派',
  '群众',
] as const;

export const JOB_STATUSES = ['draft', 'open', 'paused', 'closed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  draft: '草稿',
  open: '在招',
  paused: '暂停',
  closed: '已关闭',
};

export const PRIVACY_REQUEST_TYPES = ['delete', 'anonymize'] as const;
export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number];
export const PRIVACY_REQUEST_TYPE_LABELS: Record<PrivacyRequestType, string> = {
  delete: '删除',
  anonymize: '匿名化',
};

export const PRIVACY_REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'completed'] as const;
export type PrivacyRequestStatus = (typeof PRIVACY_REQUEST_STATUSES)[number];
export const PRIVACY_REQUEST_STATUS_LABELS: Record<PrivacyRequestStatus, string> = {
  pending: '待处理',
  approved: '已通过',
  rejected: '已驳回',
  completed: '已完成',
};
