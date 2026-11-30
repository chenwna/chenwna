import UserSelect from './UserSelect';
import type { UserOption } from '../types';

interface Props {
  value?: string;
  onChange?: (value: string | undefined) => void;
  onUserSelected?: (user?: UserOption) => void;
}

export default function HandlerField({
  value,
  onChange,
  onUserSelected,
}: Props) {
  return (
    <UserSelect
      value={value}
      placeholder="搜索并选择飞书用户"
      onChange={(openId, user) => {
        onChange?.(openId);
        onUserSelected?.(user);
      }}
    />
  );
}
