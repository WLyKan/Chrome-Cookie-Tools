import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { toast } from '@/components/ui/toast';
import { MessageType, type StorageConfig, type StoredUnifiedInfo } from '@/types';
import { WRITE_SUCCESS_DELAY_MS } from '@/utils/writeFlow';
import { matchesHistoryQuery } from '@/utils/historySearch';
import { previewItems } from '@/utils/historyPreview';
import { environment, sameTarget, writable } from '@/utils/workbench';
import { ensureEffectiveHostPermission } from '@/utils/extension-storage-helpers';
import { host, identity, label, type Account, type AccountNote } from './accountDisplay';
import type { Confirmation } from './ActionConfirm';
import { useHistoryPreview } from './HistoryPreview';

type Notes = Record<string, AccountNote>;

// 外观切换只替换展示，不通过重新加载账号来恢复工作台状态。
export function useWorkbench(onMissingStorageKeys: () => void, appearanceOpen: boolean) {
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
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [busy, setBusy] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const preview = useHistoryPreview();
  useEffect(() => {
    if (appearanceOpen) preview.dismiss();
  }, [appearanceOpen, preview.dismiss]);

  const current = records.find(r => r.id === selected);
  const detailRows = useMemo(() => details && current
    ? previewItems(current.items) : [], [details, current]);
  const target = environment(tab.url, config);
  const allowed = !!config && writable(tab.url, config);
  const source = (r: Account) => environment(r.sourceUrl, config);
  const systems = [...new Set(records.map(r => source(r)?.system).filter(Boolean))];
  const custom = config?.strategy === 'custom';
  const reset = config?.strategy === 'reset';
  const quick = !!config?.quickWrite && !custom && allowed;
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
      }).catch(() => toast.error('工作台加载失败，请重新打开'));
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [filter, query, system]);

  useEffect(() => {
    if (!details && !appearanceOpen) search.current?.focus({ preventScroll: true });
  }, [details, appearanceOpen]);

  async function annotate(r: Account, patch: Notes[string]) {
    const next = { ...notes, [r.id]: { ...info(r), ...patch } };
    setNotes(next);
    try {
      await browser.storage.local.set({ accountNotes: next });
    } catch {
      toast.error('备注或使用记录未能保存');
    }
  }

  async function run(action: string, fn: () => Promise<void>) {
    if (busy) return;
    preview.dismiss();
    setBusy(action);
    try {
      await fn();
    } catch {
      toast.error('操作中断，请检查页面和权限后重试');
    } finally {
      setBusy('');
    }
  }

  function forget(r: Account) {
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
      toast.success('已删除历史记录');
    });
  }

  async function read() {
    const keys = target?.keys.length ? target.keys : config?.storageKeys ?? config?.cookieNames;
    if (!keys?.length) return onMissingStorageKeys();
    await run('读取', async () => {
      const res = await browser.runtime.sendMessage({
        type: MessageType.READ_STORAGE, payload: { sourceUrl: tab.url, keys },
      });
      if (!res.success) return toast.error(res.error || '读取失败');
      await load();
      setQuery('');
      setFilter('全部');
      setSystem('');
      if (res.data.length) toast.success('已读取 ' + res.data.length + ' 项');
      else toast.info('没有找到匹配项');
    });
  }

  async function refreshTarget(result: string) {
    try {
      if (!sameTarget(await browser.tabs.get(tab.id), tab.id, tab.url)) {
        toast.warning(result + '，目标页面已变化，未刷新');
        return false;
      }
      await browser.tabs.reload(tab.id);
      return true;
    } catch {
      toast.warning(result + '，请手动刷新目标页');
      return false;
    }
  }

  function write(r: Account) {
    if (!target || !allowed || busy) return;
    const items = custom ? r.items.filter((_, i) => indexes.includes(i)) : r.items;
    if (!items.length) return toast.error('请先勾选要写入的项');
    const execute = () => run('写入', async () => {
      if (!await ensureEffectiveHostPermission(new URL(tab.url))) return toast.error('未授权，未执行写入');
      const res = await browser.runtime.sendMessage({
        type: MessageType.WRITE_STORAGE,
        payload: { targetUrl: tab.url, tabId: tab.id, items, reset },
      });
      setDiff([]);
      const { okCount = 0, failCount = 0, cookieFailures = [] } = res.data ?? {};
      if (!res.success || failCount || okCount !== items.length) {
        const reason = res.error || ['已写 ' + okCount + ' 项，' + failCount + ' 项失败', cookieFailures[0]]
          .filter(Boolean).join(' · ');
        const notify = okCount ? toast.warning : toast.error;
        return notify(reason + '，可重试');
      }
      await annotate(r, { used: Date.now() });
      const result = '已切换至 ' + label(r) + '，写入 ' + okCount + ' 项';
      toast.success(result);
      await new Promise(resolve => setTimeout(resolve, WRITE_SUCCESS_DELAY_MS));
      if (await refreshTarget(result)) window.close();
    });
    if (reset) {
      preview.dismiss();
      setConfirmation({ kind: 'reset', origin: target.origin, account: identity(r), execute });
    } else {
      void execute();
    }
  }

  function choose(r: Account, inspect = false) {
    if (busy) return;
    preview.dismiss();
    setSelected(r.id);
    setIndexes([]);
    setDiff([]);
    setDetails(inspect || custom);
    if (!inspect && quick) void write(r);
  }

  function compare(r: Account) {
    void run('比较', async () => {
      const result = await browser.runtime.sendMessage({ type: MessageType.COMPARE_STORAGE,
        payload: { tabId: tab.id, sourceUrl: tab.url, items: r.items } });
      if (result.success) setDiff(result.data);
      else toast.error(result.error || '无法比较');
    });
  }

  function clearSite() {
    if (clearRestriction || !current || !target) return;
    void run('清除', async () => {
      if (!await ensureEffectiveHostPermission(new URL(tab.url))) return toast.error('未授权，未执行清除');
      const result = await browser.runtime.sendMessage({ type: MessageType.CLEAR_STORAGE,
        payload: { targetUrl: tab.url, tabId: tab.id, items: current.items } });
      if (!result.success) return toast.error(result.error || '清除失败');
      setDiff([]);
      const { failCount = 0 } = result.data ?? {};
      const outcome = failCount ? '已清理 LocalStorage，' + failCount + ' 项 Cookie 清理失败' : '已清理站点数据';
      if (await refreshTarget(outcome)) {
        if (failCount) toast.warning(outcome);
        else toast.success(outcome + '，已请求刷新页面');
      }
    });
  }

  function requestClear() {
    preview.dismiss();
    if (target && !clearRestriction) {
      setConfirmation({ kind: 'clear', origin: target.origin, execute: clearSite });
    }
  }

  function requestDelete(anchor: DOMRect) {
    if (!current || busy) return;
    setConfirmation({
      kind: 'delete', anchor, account: identity(current),
      origin: host(current.sourceUrl), execute: () => forget(current),
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (confirmation || appearanceOpen || busy || e.nativeEvent.isComposing || e.repeat) return;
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
      write(current);
    }
  }

  const strategy = reset ? '清空 Local / Session 后写入' : custom ? '已选 ' + indexes.length + ' 项' : '仅覆盖';
  const mode = quick ? '点击快捷写入' : '先选择再写入';
  return {
    current, target, source, list, info, busy, quick, custom, strategy, mode,
    hasRecords: records.length > 0, canRead: !!config && !!target && !busy,
    writeRestriction, clearRestriction, details, detailRows, diff, indexes,
    search, query, filter, system, systems, cursor, confirmation, preview, appearanceOpen,
    onMissingStorageKeys, onKeyDown, choose, annotate, read, write, compare,
    requestClear, requestDelete, setConfirmation, setDetails, setIndexes,
    setQuery, setFilter, setSystem, setCursor,
  };
}

export type Workbench = ReturnType<typeof useWorkbench>;
