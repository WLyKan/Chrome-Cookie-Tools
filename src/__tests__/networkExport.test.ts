import { describe, expect, it } from 'vitest';
import { exportNetwork, type NetworkEntry } from '../lib/network-export';
import { isExcluded, parseExclusions } from '../lib/network-exclusions';

function entry(type = 'xhr', time = 1000): NetworkEntry {
  return { startedDateTime: new Date(time).toISOString(), time: 5,
    _resourceType: type, request: { method: 'POST', url: 'https://example.test/?token=secret-value',
      headers: [{ name: 'Authorization', value: 'secret-value' }],
      postData: { mimeType: 'application/json', text: '{"password":"secret-value"}' } },
    response: { status: 400, content: { size: 10, mimeType: 'application/json' } },
    getContent: done => done('{"access_token":"secret-value","error":"invalid"}', '') };
}

describe('网络导出', () => {
  it('去除空项和重复规则，并定位无效地址', () => {
    const result = parseExclusions(' \r\n logs.example.com\nLOGS.example.com/ \n http://\n /path');
    expect(result.rules).toHaveLength(1);
    expect(result.invalid).toEqual(['http://', '/path']);
  });
  it('精确匹配域名、协议端口、路径分段和重复参数的子集', () => {
    const { rules } = parseExclusions('logs.test\nhttps://api.test:8443/report?a=1&a=1&b=2');
    expect(isExcluded('http://logs.test/x?z=1', rules)).toBe(true);
    expect(isExcluded('http://sub.logs.test/x', rules)).toBe(false);
    const base = 'https://api.test:8443/report';
    expect(isExcluded(base + '/x?b=2&a=1&extra=y&a=1', rules)).toBe(true);
    for (const url of [base + '?b=2&a=1', base + 's?a=1&a=1&b=2',
      base.replace(':8443', '') + '?a=1&a=1&b=2']) expect(isExcluded(url, rules)).toBe(false);
  });
  it('保留查询值内的逗号并拒绝同一行的逗号分隔域名', () => {
    const { rules, invalid } = parseExclusions('api.test/report?ids=1,2\nlogs.test,other.test');
    expect(invalid).toEqual(['logs.test,other.test']);
    expect(isExcluded('https://api.test/report?ids=1%2C2', rules)).toBe(true);
    expect(isExcluded('https://api.test/report?ids=1', rules)).toBe(false);
  });
  it('全部命中时跳过响应读取', async () => {
    const record = entry();
    let reads = 0;
    record.getContent = () => { reads++; };
    const report = await exportNetwork([record], true, 0, true, parseExclusions('example.test').rules);
    expect(reads).toBe(0);
    expect(report).toMatchObject({ count: 0, excluded: 1, records: [] });
  });
  it('按类型和开始时间筛选，排序并对所有导出形式脱敏', async () => {
    const report = await exportNetwork([entry('fetch', 3000), entry('image'), entry('xhr', 2000),
      entry('xhr', 500)], false, 1000, true);
    expect(report.count).toBe(2);
    expect(report.records[0].startedAt).toBe(new Date(2000).toISOString());
    expect(report.records[0].responseBody).toContain('invalid');
    expect(report.records[0].curl).toContain('--data-raw');
    expect(JSON.stringify(report)).not.toContain('secret-value');
  });
  it('全部范围保留失败、超长和二进制记录', async () => {
    const missing = entry();
    missing.getContent = undefined;
    const large = entry();
    large.response.content.text = 'x'.repeat(20000);
    const image = entry('image');
    image.response.content.mimeType = 'image/png';
    const result = await exportNetwork([missing, large, image], true, 0, false);
    expect(result).toMatchObject({ count: 3, unavailableBodies: 1, truncatedBodies: 1 });
    expect(result.records[2].responseBody).toContain('二进制');
  });
});
