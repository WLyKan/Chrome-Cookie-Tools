import type { StorageConfig, UnifiedStorageItem } from '../types';

export interface Environment {
  system: string;
  stage: string;
  origin: string;
  keys: string[];
}

export function environments(input = ''): Environment[] {
  const seen = new Set<string>();
  return input.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [system, stage, address, keys = '', ...extra] = line.split(/\s+/);
    const url = URL.canParse(address) ? new URL(address) : null;
    if (!url || !/^https?:$/.test(url.protocol) || url.href !== url.origin + '/' ||
        !['开发', '测试', '生产', '本地'].includes(stage) || extra.length || seen.has(url.origin)) {
      throw new Error('请按示例填写环境，每个站点只允许出现一次');
    }
    seen.add(url.origin);
    return { system, stage, origin: url.origin, keys: keys.split(',').filter(Boolean) };
  });
}

export function environment(address: string, config?: StorageConfig) {
  if (!URL.canParse(address)) return;
  const url = new URL(address);
  if (!/^https?:$/.test(url.protocol)) return;
  const match = environments(config?.environments).find(e => e.origin === url.origin);
  if (match) return match;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return { system: '', stage: local ? '本地' : '未配置', origin: url.origin, keys: [] };
}

export function writable(address: string, config?: StorageConfig) {
  const env = environment(address, config);
  return !!env && ['开发', '测试', '本地'].includes(env.stage);
}

export function differences(source: UnifiedStorageItem[], target: UnifiedStorageItem[]) {
  return source.map(item => {
    const other = target.find(t => item.source === t.source && item.key === t.key);
    return !other ? '新增' : other.value === item.value ? '相同' : '变更';
  });
}

export function sameTarget(tab: { id?: number; url?: string } | undefined,
  id: number | undefined, url: string) {
  return !!tab?.id && tab.id === id && tab.url === url;
}
