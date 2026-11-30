import { useEffect, useRef, useState } from 'react';
import { Select } from '@arco-design/web-react';
import { api } from '../api/client';
import type { UserOption } from '../types';

interface Props {
  value?: string;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  style?: React.CSSProperties;
  onChange?: (openId: string | undefined, user?: UserOption) => void;
}

export default function UserSelect({
  value,
  placeholder = '搜索姓名或邮箱',
  allowClear = true,
  disabled,
  style,
  onChange,
}: Props) {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<number>();

  const load = async (keyword: string) => {
    setLoading(true);
    try {
      const list = await api.users(keyword);
      setUsers(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load('');
    return () => window.clearTimeout(timer.current);
  }, []);

  const handleSearch = (keyword: string, reason?: string) => {
    if (reason && reason !== 'manual') return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void load(keyword);
    }, 300);
  };

  return (
    <Select
      value={value}
      placeholder={placeholder}
      allowClear={allowClear}
      showSearch
      filterOption={false}
      loading={loading}
      disabled={disabled}
      style={style ?? { width: '100%' }}
      onSearch={handleSearch}
      options={users.map((user) => ({
        label: `${user.name}${user.departmentName ? ` · ${user.departmentName}` : ''}`,
        value: user.openId,
      }))}
      onChange={(next) => {
        const id = next ? String(next) : undefined;
        onChange?.(id, users.find((user) => user.openId === id));
      }}
    />
  );
}
