import { useEffect, useState } from 'react';
import { Input, Message, Modal } from '@arco-design/web-react';

interface Props {
  visible: boolean;
  title: string;
  placeholder?: string;
  required?: boolean;
  confirmLoading?: boolean;
  okText?: string;
  onCancel: () => void;
  onSubmit: (comment: string) => void;
}

export default function CommentModal({
  visible,
  title,
  placeholder = '请输入意见',
  required = false,
  confirmLoading,
  okText = '确认',
  onCancel,
  onSubmit,
}: Props) {
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (visible) setComment('');
  }, [visible]);

  const handleOk = () => {
    const text = comment.trim();
    if (required && !text) {
      Message.warning('请填写意见后再提交');
      return;
    }
    onSubmit(text);
  };

  return (
    <Modal
      visible={visible}
      title={title}
      onCancel={onCancel}
      onOk={handleOk}
      confirmLoading={confirmLoading}
      okText={okText}
      cancelText="取消"
      unmountOnExit
    >
      <Input.TextArea
        value={comment}
        onChange={setComment}
        placeholder={placeholder}
        autoSize={{ minRows: 3, maxRows: 6 }}
        maxLength={500}
        showWordLimit
      />
    </Modal>
  );
}
