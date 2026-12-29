import type { ReadHistoryRecord } from '@/types';

export const skins = [
  { id: 'classic', name: '经典', english: 'Classic', hint: '圆形头像和单列工作台，沿用当前界面' },
  { id: 'legacy', name: '初代', english: 'Legacy', hint: '操作与配置双标签，当前数据和读取历史同屏' },
  { id: 'atelier', name: '山水', english: 'Atelier', hint: '用横向山水票展示所选账号和写入路径' },
  { id: 'terminal', name: '终端', english: 'Terminal', hint: '像素头像、双栏控制台，推荐深色模式' },
  { id: 'aurora', name: '琉璃', english: 'Aurora', hint: '玻璃质感的常用账号栏，快速切换常用身份' },
  { id: 'canvas', name: '画境', english: 'Canvas', hint: '左侧查找账号，右侧核对身份票和写入路径' },
] as const;

export type Skin = typeof skins[number]['id'];
export type ColorMode = 'light' | 'dark' | 'system';

export function parseSkin(value: string | null): Skin {
  return skins.find(skin => skin.id === value)?.id ?? 'classic';
}

export function parseColorMode(value: string | null): ColorMode {
  return value === 'dark' || value === 'light' ? value : 'system';
}

export function isSplit(skin: Skin) {
  return skin === 'terminal' || skin === 'canvas';
}

// 以人员身份为准，跨站点、排序、备注修改和明暗切换均保留同一图案。
// 本地图集按雪山、海浪、樱花、城市、松林、月夜、白云、秋枫排列。
export function artworkIndex(record: Pick<ReadHistoryRecord, 'staffCode' | 'staffName' | 'sourceUrl'>) {
  const key = record.staffCode?.trim() || record.staffName?.trim() ||
    (URL.canParse(record.sourceUrl) ? new URL(record.sourceUrl).origin : record.sourceUrl);
  let hash = 0;
  for (const char of key.toLowerCase()) {
    hash = (Math.imul(hash, 31) + char.codePointAt(0)!) | 0;
  }
  return (hash ^ (hash >>> 16)) & 7;
}
