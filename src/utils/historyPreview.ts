import type { UnifiedStorageItem, UnifiedStorageSource } from '@/types';

export function previewItems(items: UnifiedStorageItem[]) {
  return items.map(item => ({
    source: item.source,
    key: item.key,
    bytes: new Blob([item.value]).size,
    expires: item.cookieData?.expirationDate,
    value: item.value,
  }));
}

export type PreviewItem = ReturnType<typeof previewItems>[number];

export function serializeHistoryValues(rows: PreviewItem[]) {
  const groups: Partial<Record<UnifiedStorageSource, { key: string; value: string }[]>> = {};
  for (const { source, key, value } of rows) {
    (groups[source] ??= []).push({ key, value });
  }
  return JSON.stringify(groups, null, 2);
}
