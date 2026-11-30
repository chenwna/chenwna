import { Button } from '@arco-design/web-react';
import { useApp } from '../context/AppContext';
import UserSwitcher from '../components/UserSwitcher';

export default function Forbidden({
  error,
}: {
  error?: { status: number; message: string } | null;
}) {
  const { me, switchUser } = useApp();
  const isPageForbidden = Boolean(me) && !error;

  return (
    <div className="forbidden-page">
      <div className="forbidden-card">
        <div className="forbidden-code">{isPageForbidden ? '403' : '401'}</div>
        <h1>{isPageForbidden ? '当前账号无权访问该页面' : '无法进入台账系统'}</h1>
        <p>
          {error?.message ??
            '请确认你的飞书账号已被管理员加入台账系统，并具备对应角色。'}
        </p>

        <div className="forbidden-actions">
          <UserSwitcher />
          <Button type="primary" onClick={() => (window.location.href = '/')}>
            返回首页
          </Button>
        </div>

        {import.meta.env.DEV && (
          <div className="forbidden-hint">
            本地演示可切换身份：管理员 ou_admin、审批人 ou_approver、成员
            ou_member、成员 ou_member2。
          </div>
        )}
      </div>
    </div>
  );
}
