import type { ReadHistoryRecord } from '@/types';

export type Account = ReadHistoryRecord;
export const label = (r: Account) => r.staffName || r.staffCode || '未识别身份';
export const identity = (r: Account) => [r.staffName, r.staffCode].filter(Boolean).join(' · ') || label(r);
export const time = (ms: number) => new Date(ms).toLocaleString('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});
export const host = (url: string) => URL.canParse(url) ? new URL(url).host : '未知站点';

export type AccountNote = { star?: boolean; note?: string; used?: number };

// 快捷写入时需要直接辨认同名人员和同一人员的不同来源。
export function frequentSubtitle(account: Account, visible: Account[]) {
  const peers = visible.filter(other => other !== account && label(other) === label(account));
  if (!peers.length) return '';
  return account.staffCode && peers.every(other => other.staffCode !== account.staffCode)
    ? account.staffCode : host(account.sourceUrl);
}

// 快捷区只从已筛选的账号取值，不改变列表顺序或当前选中项。
export function frequentAccounts(list: Account[], info: (record: Account) => AccountNote) {
  return [...list].sort((a, b) =>
    Number(!!info(b).star) - Number(!!info(a).star) ||
    (info(b).used ?? 0) - (info(a).used ?? 0)).slice(0, 5);
}
