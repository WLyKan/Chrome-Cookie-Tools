import { describe, expect, it } from 'vitest';

import { frequentAccounts, frequentSubtitle, type Account } from '../entrypoints/popup/accountDisplay';
import { artworkIndex, isSplit, parseColorMode, parseSkin, skins } from '../entrypoints/popup/appearance';

function account(id: string, staffCode = id, staffName = id): Account {
  return {
    id, staffCode, staffName, sourceUrl: 'https://source.example.test/item/' + id,
    items: [], timestamp: 1,
  };
}

describe('外观设置', () => {
  it('升级和无效偏好回退到经典工作台，兼容原 theme 值', () => {
    expect(parseSkin(null)).toBe('classic');
    expect(parseSkin('missing')).toBe('classic');
    expect(parseColorMode('light')).toBe('light');
    expect(parseColorMode('dark')).toBe('dark');
    for (const stored of [null, '', 'system', 'other']) expect(parseColorMode(stored)).toBe('system');
  });

  it('六种外观都可以独立恢复，仅终端和画境使用双栏', () => {
    const ids = skins.map(item => item.id);
    expect(new Set(ids)).toEqual(new Set(['legacy', 'classic', 'canvas', 'terminal', 'atelier', 'aurora']));
    expect(ids.map(parseSkin)).toEqual(ids);
    expect(ids.filter(isSplit)).toEqual(['terminal', 'canvas']);
  });
});

describe('账号图案与常用账号', () => {
  it('同一工号在不同来源、显示名和历史条目下使用相同的图案', () => {
    const before = account('a', 'U012', '示例甲');
    const after = { ...account('b', 'u012', '示例乙'), sourceUrl: 'https://other.example.test' };
    expect(artworkIndex(after)).toEqual(artworkIndex(before));
  });

  it('无工号时依次按姓名、站点回退，站点内路径不影响图案', () => {
    const a = account('x', '', '示例');
    expect(artworkIndex({ ...a, sourceUrl: 'https://other.example.test' })).toBe(artworkIndex(a));
    expect(artworkIndex(account('x', '', ''))).toBe(artworkIndex(account('y', '', '')));
  });

  it('仅使用内置的八个图案，所有图案都能分配', () => {
    const indices = Array.from({ length: 100 }, (_, i) => artworkIndex(account('user-' + i)));
    expect(new Set(indices)).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
  });

  it('快捷区同名人员显示工号，同一工号来自多个站点时显示来源', () => {
    const first = account('a', 'U01', '同名');
    const second = account('b', 'U02', '同名');
    const another = { ...first, id: 'c', sourceUrl: 'https://alternate.example.test:8043' };
    expect(frequentSubtitle(first, [first])).toBe('');
    expect(frequentSubtitle(first, [first, second])).toBe('U01');
    expect(frequentSubtitle(another, [first, second, another])).toBe('alternate.example.test:8043');
  });

  it('从筛选结果中取前五个，收藏优先，同组按使用时间，原始列表不重排', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const list = ids.map(id => account(id));
    const result = frequentAccounts(list, item => ({
      star: ['b', 'e'].includes(item.id),
      used: { b: 6, c: 10, e: 7 }[item.id],
    }));
    expect(result.map(item => item.id)).toEqual(['e', 'b', 'c', 'a', 'd']);
    expect(list.map(item => item.id)).toEqual(ids);
    expect(frequentAccounts([], () => ({}))).toEqual([]);
  });
});
