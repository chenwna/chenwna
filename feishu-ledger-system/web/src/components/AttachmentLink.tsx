import { useState } from 'react';
import { Message } from '@arco-design/web-react';
import { api } from '../api/client';
import type { Attachment } from '../types';

export default function AttachmentLink({
  attachment,
}: {
  attachment: Attachment;
}) {
  const [loading, setLoading] = useState(false);

  const open = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const blob = await api.fileContent(attachment.id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <a onClick={open} className={loading ? 'link-loading' : undefined}>
      {attachment.fileName}
      {loading ? '（加载中）' : ''}
    </a>
  );
}
