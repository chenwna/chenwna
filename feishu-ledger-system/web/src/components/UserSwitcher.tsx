import { Select } from '@arco-design/web-react';
import { useApp } from '../context/AppContext';

const DEMO_USERS = [
  { value: 'ou_admin', label: '管理员（财务部）' },
  { value: 'ou_approver', label: '李四（审批人）' },
  { value: 'ou_member', label: '张三（市场部成员）' },
  { value: 'ou_member2', label: '王五（技术部成员）' },
];

export default function UserSwitcher() {
  const { devUser, switchUser } = useApp();

  if (!import.meta.env.DEV) return null;

  return (
    <div className="dev-switcher">
      <span className="dev-switcher-label">演示身份</span>
      <Select
        size="small"
        value={devUser}
        options={DEMO_USERS}
        style={{ width: 180 }}
        onChange={(value) => switchUser(String(value))}
      />
    </div>
  );
}
