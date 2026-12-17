import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, Search, Star, Trash2, Download, Monitor, UsersRound } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { MessageType, type StorageConfig, type ReadHistoryRecord, type StoredUnifiedInfo } from '@/types';
import { WRITE_SUCCESS_DELAY_MS } from '@/utils/writeFlow';
import { matchesHistoryQuery } from '@/utils/historySearch';
import { previewItems } from '@/utils/historyPreview';
import { environment, sameTarget, writable } from '@/utils/workbench';
import { ensureEffectiveHostPermission } from '@/utils/extension-storage-helpers';
import { HistoryDetails } from './HistoryDetails';
import { HistoryPreview, useHistoryPreview } from './HistoryPreview';

type Account = ReadHistoryRecord;
type Notes = Record<string, { star?: boolean; note?: string; used?: number }>;
const label = (r: Account) => r.staffName || r.staffCode || '未识别身份';
const time = (ms: number) => new Date(ms).toLocaleString('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});
const host = (url: string) => URL.canParse(url) ? new URL(url).host : '未知站点';

export function OperationTab({ onMissingStorageKeys }: { onMissingStorageKeys: () => void }) {
  const [config, setConfig] = useState<StorageConfig>();
  const [tab, setTab] = useState({ id: 0, url: '' });
  const [records, setRecords] = useState<Account[]>([]);
  const [notes, setNotes] = useState<Notes>({});
  const [selected, setSelected] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('全部');
  const [system, setSystem] = useState('');
  const [cursor, setCursor] = useState(0);
  const [details, setDetails] = useState(false);
  const [indexes, setIndexes] = useState<number[]>([]);
  const [diff, setDiff] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const preview = useHistoryPreview();
  const current = records.find(r => r.id === selected);
  const detailRows = useMemo(() => details && current
    ? previewItems(current.items) : [], [details, current]);
  const target = environment(tab.url, config);
  const allowed = !!config && writable(tab.url, config);
  const source = (r: Account) => environment(r.sourceUrl, config);
  const systems = [...new Set(records.map(r => source(r)?.system).filter(Boolean))];
  const custom = config?.strategy === 'custom';
  const reset = config?.strategy === 'reset';
  const quick = config?.quickWrite && !custom && allowed;
  const targetRestriction = !target ? '当前页面不支持存储操作'
    : !config ? '正在加载配置'
      : !allowed ? '生产环境禁止清理和写入'
        : busy ? '正在' + busy : '';
  const info = (r: Account) => notes[r.id] ?? {};
  const list = records.filter(r => (!system || source(r)?.system === system) &&
    (filter === '全部' || (filter === '收藏' ? info(r).star : info(r).used)) &&
    (matchesHistoryQuery(r, query) ||
      [info(r).note, host(r.sourceUrl), source(r)?.system].join(' ').toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => filter === '最近使用'
      ? (info(b).used ?? 0) - (info(a).used ?? 0)
      : Number(!!info(b).star) - Number(!!info(a).star) ||
        Number(source(b)?.system === target?.system) - Number(source(a)?.system === target?.system));
  const clearRestriction = targetRestriction || (!current?.items.length ? '请先读取或选择历史记录' : '');
  const writeRestriction = targetRestriction ||
    (!current?.items.length || (!details && !list.includes(current)) ? '请选择一条可写入的记录' : '') ||
    (custom && !indexes.length ? '请先勾选要写入的项' : '');

  async function load() {
    const data = await browser.storage.local.get(['readHistory', 'lastReadUnified', 'accountNotes']);
    const rows: Account[] = data.readHistory ?? [];
    const saved: StoredUnifiedInfo | undefined = data.lastReadUnified;
    let id = saved?.activeHistoryId;
    if (saved?.items.length && !rows.some(r => r.id === id)) {
      const match = rows.find(r => r.sourceUrl === saved.sourceUrl && r.timestamp === saved.timestamp);
      id = match?.id ?? 'cached';
      if (!match) rows.unshift({ ...saved, id, staffName: '', staffCode: '' });
    }
    setRecords(rows);
    setNotes(data.accountNotes ?? {});
    setSelected(id ?? '');
    setCursor(0);
    setIndexes([]);
    setDetails(false);
    setDiff([]);
  }

  useEffect(() => {
    Promise.all([browser.tabs.query({ active: true, currentWindow: true }),
      browser.runtime.sendMessage({ type: MessageType.GET_CONFIG }), load()])
      .then(([[page], result]) => {
        if (!result.success) throw new Error();
        setConfig(result.data);
        if (page?.id && page.url) setTab({ id: page.id, url: page.url });
      }).catch(() => setMessage('工作台加载失败，请重新打开'));
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [filter, query, system]);

  useEffect(() => {
    if (!details) search.current?.focus();
  }, [details]);

  async function annotate(r: Account, patch: Notes[string]) {
    const next = { ...notes, [r.id]: { ...info(r), ...patch } };
    setNotes(next);
    try {
      await browser.storage.local.set({ accountNotes: next });
    } catch {
      setMessage('备注或使用记录未能保存');
    }
  }

  async function run(action: string, fn: () => Promise<void>) {
    if (busy) return;
    preview.dismiss();
    setBusy(action);
    setMessage('');
    try {
      await fn();
    } catch {
      setMessage('操作中断，请检查页面和权限后重试');
    } finally {
      setBusy('');
    }
  }

  function forget(r: Account) {
    if (!confirm('从扩展历史中删除这条记录和备注？不会清除站点数据。')) return;
    void run('删除', async () => {
      const { readHistory = [], lastReadUnified } = await browser.storage.local.get(['readHistory', 'lastReadUnified']);
      const rest = { ...notes };
      delete rest[r.id];
      const removeCache = lastReadUnified && (r.id === 'cached' || lastReadUnified.activeHistoryId === r.id ||
        (lastReadUnified.sourceUrl === r.sourceUrl && lastReadUnified.timestamp === r.timestamp));
      await browser.storage.local.set({
        readHistory: readHistory.filter((row: Account) => row.id !== r.id),
        accountNotes: rest,
        ...(removeCache ? { lastReadUnified: null } : {}),
      });
      await load();
      setSystem('');
      setMessage('已删除历史记录');
    });
  }

  async function read() {
    const keys = target?.keys.length ? target.keys : config?.storageKeys ?? config?.cookieNames;
    if (!keys?.length) return onMissingStorageKeys();
    await run('读取', async () => {
      const res = await browser.runtime.sendMessage({
        type: MessageType.READ_STORAGE, payload: { sourceUrl: tab.url, keys },
      });
      if (!res.success) return setMessage(res.error || '读取失败');
      await load();
      setQuery('');
      setFilter('全部');
      setSystem('');
      setMessage(res.data.length ? '已读取 ' + res.data.length + ' 项' : '没有找到匹配项');
    });
  }

  async function refreshTarget(result: string) {
    try {
      if (!sameTarget(await browser.tabs.get(tab.id), tab.id, tab.url)) {
        setMessage(result + '，目标页面已变化，未刷新');
        return false;
      }
      await browser.tabs.reload(tab.id);
      return true;
    } catch {
      setMessage(result + '，请手动刷新目标页');
      return false;
    }
  }

  async function write(r: Account) {
    if (!allowed || busy) return;
    const items = custom ? r.items.filter((_, i) => indexes.includes(i)) : r.items;
    if (!items.length) return setMessage('请先勾选要写入的项');
    if (reset && !confirm('将清空 ' + target?.origin + ' 的全部 Local 和 Session，再写入所选账号。继续？')) return;
    await run('写入', async () => {
      if (!await ensureEffectiveHostPermission(new URL(tab.url))) return setMessage('未授权，未执行写入');
      const res = await browser.runtime.sendMessage({
        type: MessageType.WRITE_STORAGE,
        payload: { targetUrl: tab.url, tabId: tab.id, items, reset },
      });
      setDiff([]);
      const { okCount = 0, failCount = 0, cookieFailures = [] } = res.data ?? {};
      if (!res.success || failCount || okCount !== items.length) {
        return setMessage((res.error || ('已写 ' + okCount + ' 项，' + failCount + ' 项失败 · ' +
          (cookieFailures[0] ?? ''))) + '，可重试');
      }
      await annotate(r, { used: Date.now() });
      const result = '已写入 ' + okCount + ' 项';
      setMessage(result);
      await new Promise(resolve => setTimeout(resolve, WRITE_SUCCESS_DELAY_MS));
      if (await refreshTarget(result)) window.close();
    });
  }

  function choose(r: Account, inspect = false) {
    if (busy) return;
    preview.dismiss();
    setSelected(r.id);
    setIndexes([]);
    setDiff([]);
    setMessage('');
    setDetails(inspect || custom);
    if (!inspect && quick) void write(r);
  }

  function compare(r: Account) {
    void run('比较', async () => {
      const result = await browser.runtime.sendMessage({ type: MessageType.COMPARE_STORAGE,
        payload: { tabId: tab.id, sourceUrl: tab.url, items: r.items } });
      if (result.success) setDiff(result.data);
      else setMessage(result.error || '无法比较');
    });
  }

  function clearSite() {
    if (clearRestriction || !current || !target) return;
    if (!confirm('确定清除 ' + target?.origin + ' 的全部 Local 和 Cookie？此操作无法撤销。')) return;
    void run('清除', async () => {
      if (!await ensureEffectiveHostPermission(new URL(tab.url))) return setMessage('未授权，未执行清除');
      const result = await browser.runtime.sendMessage({ type: MessageType.CLEAR_STORAGE,
        payload: { targetUrl: tab.url, tabId: tab.id, items: current.items } });
      if (!result.success) return setMessage(result.error || '清除失败');
      setDiff([]);
      const { failCount = 0 } = result.data ?? {};
      const outcome = failCount ? '已清除 Local，' + failCount + ' 项 Cookie 清除失败' : '已清除 Local 和 Cookie';
      setMessage(outcome);
      await refreshTarget(outcome);
    });
  }

  return <section className="flex min-h-0 flex-1 flex-col text-sm" onKeyDown={e => {
    if (busy || e.nativeEvent.isComposing || e.repeat) return;
    if (preview.anchor && e.key === 'Tab') return;
    preview.dismiss();
    if (e.ctrlKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setDetails(false);
      search.current?.select();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDetails(false);
      setQuery('');
    } else if (e.key === 'Enter' && e.ctrlKey && current && (details || list.includes(current))) {
      e.preventDefault();
      void write(current);
    }
  }}>
    <div className="flex items-center gap-2 px-4 pb-3 text-xs">
      <Monitor size={15} />
      <span className="text-muted-foreground">目标</span>
      <b className="truncate">{target?.origin ?? '当前页面不可用'}</b>
      {target?.stage && <span className={target.stage === '生产' ? 'shrink-0 text-amber-600' : 'shrink-0 text-muted-foreground'}>
        {target.system} {target.stage}{target.stage === '生产' && ' · 只读'}
      </span>}
      <span className="ml-auto shrink-0" title={clearRestriction || '清除目标的 Local 和 Cookie'}>
        <Button type="button" variant="ghost" size="icon-sm"
          className="size-7 hover:bg-destructive/10 hover:text-destructive"
          aria-label="清除目标的 Local 和 Cookie" disabled={!!clearRestriction} onClick={clearSite}>
          <Trash2 size={15} />
        </Button>
      </span>
    </div>
    {details && current ? <>
      <div className="flex items-center gap-2 border-y bg-muted/50 px-4 py-2">
        <button onClick={() => setDetails(false)} className="flex items-center"><ChevronLeft size={16} />返回</button>
        <b className="truncate">{label(current)}</b>
        <button disabled={!!busy} className="ml-auto shrink-0 text-xs text-red-500"
          onClick={() => forget(current)}>删除历史</button>
        <Button size="sm" variant="outline" disabled={!target || !!busy}
          onClick={() => compare(current)}>对比当前页</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        <input aria-label="账号备注" placeholder="添加备注，如采购审批人" maxLength={64}
          className="mb-3 w-full rounded-md border px-3 py-2" disabled={!!busy}
          value={info(current).note ?? ''} onChange={e => void annotate(current, { note: e.target.value })} />
        <HistoryDetails key={current.id} rows={detailRows}
          busy={!!busy} diff={diff} selected={indexes}
          onSelect={custom ? setIndexes : undefined} />
      </div>
    </> : <>
      <div className="mx-4 flex items-center gap-2 rounded-lg border bg-muted/40 px-3 focus-within:ring-2 focus-within:ring-indigo-500">
        <Search size={16} />
        <input ref={search} type="search" className="min-w-0 flex-1 py-2 outline-none" value={query}
          placeholder="搜索姓名、工号、拼音或备注" aria-label="搜索账号"
          onChange={e => setQuery(e.target.value)} onKeyDown={e => {
            if (e.nativeEvent.isComposing || !list.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const next = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
              setCursor(next);
              document.getElementById('row-' + next)?.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter' && !e.ctrlKey && !e.repeat && list[cursor]) choose(list[cursor]);
          }} />
        <kbd className="text-xs text-muted-foreground">Ctrl K</kbd>
      </div>
      <div className="mt-2 flex items-center gap-4 border-b px-4 text-xs">
        {['全部', '收藏', '最近使用'].map(f => <button key={f} aria-pressed={filter === f}
          className={'border-b-2 py-2 ' + (filter === f ? 'border-indigo-500 font-semibold text-indigo-600 dark:text-indigo-300' : 'border-transparent text-muted-foreground')}
          onClick={() => setFilter(f)}>{f} {filter === f && list.length}</button>)}
        {!!systems.length && <select aria-label="系统" className="ml-auto max-w-36 bg-background"
          value={system} onChange={e => setSystem(e.target.value)}>
          <option value="">所有系统</option>{systems.map(s => <option key={s}>{s}</option>)}
        </select>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1"
        onScroll={preview.dismiss} onPointerDownCapture={preview.dismiss}>
        {!list.length && <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
          <UsersRound size={28} />
          {records.length ? '暂无匹配账号' : '在源站读取当前账号，即可在这里选择'}
          {!records.length && <button className="text-indigo-500" onClick={onMissingStorageKeys}>配置存储键名</button>}
        </div>}
        {list.map((r, i) => <div id={'row-' + i} key={r.id}
          onMouseEnter={e => !busy && preview.enter(r, e.currentTarget, e.clientX)}
          onMouseLeave={preview.leave}
          className={'my-1 flex items-center gap-2 rounded-lg border px-2 hover:bg-muted/70 ' +
            (selected === r.id ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950' : 'border-transparent') +
            (i === cursor ? ' ring-1 ring-inset ring-indigo-400/40' : '')}>
          <button className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left" disabled={!!busy}
            aria-pressed={selected === r.id} onClick={() => choose(r)}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-100 font-semibold text-indigo-800">
              {label(r)[0]}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{label(r)} <span className="text-xs font-normal">{r.staffName && r.staffCode}　{info(r).note}</span></span>
              <span className="block truncate text-xs text-muted-foreground">{source(r)?.system} {source(r)?.stage} · {host(r.sourceUrl)} · {r.items.length} 项</span>
            </span>
            <span className="text-right text-xs text-muted-foreground">
              {filter === '最近使用' ? '使用' : '读取'}<br />{time(filter === '最近使用' ? info(r).used! : r.timestamp)}
            </span>
          </button>
          <button aria-label={'收藏 ' + label(r)} aria-pressed={!!info(r).star} disabled={!!busy}
            onClick={() => void annotate(r, { star: !info(r).star })}>
            <Star size={16} className={info(r).star ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground'} />
          </button>
          <button className="px-1 text-xs" disabled={!!busy} onClick={() => choose(r, true)}>详情</button>
        </div>)}
      </div>
      {preview.anchor && list.includes(preview.anchor.record) && <HistoryPreview
        anchor={preview.anchor} name={label(preview.anchor.record)}
        site={host(preview.anchor.record.sourceUrl)}
        onEnter={preview.cancel} onLeave={preview.leave} />}
    </>}
    <footer className="shrink-0 space-y-2 border-t bg-muted/20 px-4 py-3 text-xs">
      {message && <p role="status" className="max-h-12 overflow-auto break-all font-medium">{message}</p>}
      <div className="flex items-center gap-1">
        <span className="min-w-0 truncate">{current ? label(current) + ' · ' + host(current.sourceUrl) : '请选择账号'}</span>
        <ArrowRight size={14} />
        <span className="truncate">{target && host(tab.url)}</span>
        <span className="ml-auto shrink-0 text-muted-foreground">
          {quick ? '点击快捷写入' : '先选择再写入'} · {reset ? '清空 Local / Session 后写入' : custom ? '已选 ' + indexes.length + ' 项' : '仅覆盖'}
        </span>
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" variant="outline" onClick={read} disabled={!config || !target || !!busy}>
          <Download size={15} />{busy === '读取' ? '读取中…' : '读取当前账号'}
        </Button>
        <span className="min-w-0 flex-1" title={writeRestriction || '写入当前页（Ctrl + Enter）'}>
          <Button className="w-full bg-indigo-600 text-white hover:bg-indigo-700"
            disabled={!!writeRestriction} onClick={() => current && void write(current)}>
            <span className="truncate">{busy === '写入' ? '写入中…' : current ? '切换为 ' + label(current) : '写入当前页'}</span>
          </Button>
        </span>
      </div>
    </footer>
  </section>;
}
