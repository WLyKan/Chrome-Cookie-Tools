import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { serializeHistoryValues, type PreviewItem } from '@/utils/historyPreview';

interface DetailProps {
  rows: PreviewItem[];
  diff: string[];
  busy: boolean;
  selected: number[];
  onSelect?: (indexes: number[]) => void;
}

export function HistoryDetails({ rows, diff, busy, selected, onSelect }: DetailProps) {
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
      reset.current = window.setTimeout(() => setCopied(undefined), 1500);
    } catch {
      toast.error('复制失败，请检查剪贴板权限后重试');
    } finally {
      setPending(false);
    }
  }

  return <div onKeyDown={e => {
    // 复制按钮上的键盘操作不应冒泡为工作台写入快捷键。
    if (e.target instanceof HTMLButtonElement && e.key === 'Enter') e.stopPropagation();
  }}>
    <div className="flex items-center justify-between gap-2 border-b pb-2">
      <div>
        <h3 className="font-semibold">存储数据 · {rows.length} 项</h3>
        <div className="mt-1 text-xs text-muted-foreground" role="status">
          {copied === 'all' ? '已复制 ' + rows.length + ' 项' :
            copied !== undefined ? '已复制单项原文' : '可复制 ' + rows.length + ' 项'}
        </div>
      </div>
      <Button variant="outline" size="sm" disabled={busy || pending || !rows.length}
        title="按存储来源复制当前历史记录的全部原值"
        onClick={() => copy('all', serializeHistoryValues(rows))}>
        {copied === 'all' ? <Check className="text-emerald-600" /> : <Copy />}
        全部复制
      </Button>
    </div>
    {onSelect && <p className="pt-2 text-xs text-muted-foreground">勾选仅影响写入范围</p>}
    <div className="divide-y">
      {rows.map((row, i) => <div key={i} className="py-2.5">
        <div className="flex min-h-8 items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            {onSelect && <input type="checkbox" disabled={busy} checked={selected.includes(i)}
              onChange={e => onSelect(e.target.checked
                ? [...selected, i] : selected.filter(n => n !== i))} />}
            <code className="break-all text-[13px] font-semibold">{row.key}</code>
          </label>
          {diff[i] && <span className="rounded bg-muted px-1.5 text-xs">{diff[i]}</span>}
          {row.expires !== undefined && row.expires * 1000 < Date.now() &&
            <span className="text-xs text-amber-600">已过期</span>}
          <span className="text-xs text-muted-foreground">{row.source} · {row.bytes} B</span>
          <Button variant="ghost" size="icon-sm"
            aria-label={'复制 ' + row.source + ' 的 ' + row.key} title="复制原文"
            disabled={busy || pending} onClick={() => copy(i, row.value)}>
            {copied === i ? <Check className="text-emerald-600" /> : <Copy />}
          </Button>
        </div>
        <pre className="mt-1 select-text whitespace-pre-wrap break-all rounded-md border bg-muted/40 px-3 py-2 text-xs leading-5">
          {row.value || <span className="text-muted-foreground">空字符串</span>}
        </pre>
      </div>)}
    </div>
  </div>;
}
