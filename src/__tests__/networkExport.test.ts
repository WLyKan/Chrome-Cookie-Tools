import { describe, expect, it } from 'vitest';
import { exportNetwork, type NetworkEntry } from '../lib/network-export';

function entry(type = 'xhr', time = 1000): NetworkEntry {
  return { startedDateTime: new Date(time).toISOString(), time: 5,
    _resourceType: type, request: { method: 'POST', url: 'https://example.test/?token=secret-value',
      headers: [{ name: 'Authorization', value: 'secret-value' }],
      postData: { mimeType: 'application/json', text: '{"password":"secret-value"}' } },
    response: { status: 400, content: { size: 10, mimeType: 'application/json' } },
    getContent: done => done('{"access_token":"secret-value","error":"invalid"}', '') };
}

describe('网络导出', () => {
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
