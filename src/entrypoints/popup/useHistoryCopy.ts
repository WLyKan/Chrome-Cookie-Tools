import { useEffect, useRef, useState } from 'react';

import { toast } from '@/components/ui/toast';

export function useHistoryCopy(busy = false) {
  const [copied, setCopied] = useState<number | 'all'>();
  const [pending, setPending] = useState(false);
  const reset = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(reset.current), []);

  async function copy(id: number | 'all', text: string) {
    if (pending || busy) return;
    window.clearTimeout(reset.current);
    setCopied(undefined);
    setPending(true);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      toast.success('已复制到剪贴板', 1500);
      reset.current = window.setTimeout(() => setCopied(undefined), 1500);
    } catch {
      toast.error('复制失败，请检查剪贴板权限后重试');
    } finally {
      setPending(false);
    }
  }

  return { copied, pending, copy };
}
