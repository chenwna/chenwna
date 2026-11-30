import { getTenantAccessToken, isFeishuConfigured } from './feishuToken';

export interface FeishuUser {
  openId: string;
  unionId?: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  departmentIds: string[];
  primaryDepartmentId?: string | null;
  primaryDepartmentName?: string | null;
}

interface FeishuUserPayload {
  open_id: string;
  union_id?: string;
  name: string;
  email?: string;
  avatar?: { avatar_240?: string };
  department_ids?: string[];
}

export async function fetchFeishuUser(
  openId: string,
): Promise<FeishuUser | null> {
  if (!isFeishuConfigured()) return null;

  try {
    const token = await getTenantAccessToken();
    const res = await fetch(
      `https://open.feishu.cn/open-apis/contact/v3/users/${encodeURIComponent(
        openId,
      )}?user_id_type=open_id&department_id_type=open_department_id`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const body = (await res.json()) as {
      code: number;
      data?: { user?: FeishuUserPayload };
    };
    if (body.code !== 0 || !body.data?.user) return null;

    const user = body.data.user;
    const departmentIds = user.department_ids ?? [];
    return {
      openId: user.open_id,
      unionId: user.union_id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatar?.avatar_240,
      departmentIds,
      primaryDepartmentId: departmentIds[0] ?? null,
      primaryDepartmentName: null,
    };
  } catch (err) {
    console.error('[feishuContact] fetch user failed', err);
    return null;
  }
}

export async function fetchDepartmentUsers(
  departmentId: string,
): Promise<FeishuUser[]> {
  if (!isFeishuConfigured()) return [];

  const users: FeishuUser[] = [];
  let pageToken = '';
  try {
    const token = await getTenantAccessToken();
    do {
      const params = new URLSearchParams({
        department_id: departmentId,
        user_id_type: 'open_id',
        department_id_type: 'open_department_id',
        page_size: '50',
      });
      if (pageToken) params.set('page_token', pageToken);

      const res = await fetch(
        `https://open.feishu.cn/open-apis/contact/v3/users/find_by_department?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const body = (await res.json()) as {
        code: number;
        data?: {
          items?: FeishuUserPayload[];
          has_more?: boolean;
          page_token?: string;
        };
      };
      if (body.code !== 0) break;

      for (const user of body.data?.items ?? []) {
        const departmentIds = user.department_ids ?? [];
        users.push({
          openId: user.open_id,
          unionId: user.union_id,
          name: user.name,
          email: user.email,
          avatarUrl: user.avatar?.avatar_240,
          departmentIds,
          primaryDepartmentId: departmentIds[0] ?? null,
          primaryDepartmentName: null,
        });
      }

      pageToken = body.data?.has_more ? body.data.page_token ?? '' : '';
    } while (pageToken);
  } catch (err) {
    console.error('[feishuContact] list department users failed', err);
  }
  return users;
}
