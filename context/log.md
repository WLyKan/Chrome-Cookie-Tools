# Context Log

## [2026-07-30] wiki-init | Initial scaffold created

- Created `context/index.md`, `context/project.md`, `context/rules.md`, and `context/log.md`
- Initialized `context/specs/`, `context/changes/`, and `context/archive/changes/`
- Updated `AGENTS.md` with context/ navigation section

## [2026-08-21] write-flow-safety | 写入流程安全性调整

- 写入前增加 sessionStorage 全量清空，localStorage 与 sessionStorage 的清空失败互不影响
- 仅当待写数据包含 Cookie 时检查权限并清空 Cookie
- 写入成功 1 秒后刷新当前页面并关闭 Popup
- 写入相关按钮和历史项在 loading 期间禁用，防止重复写入
- 同步更新 `SPEC.md` 与 `docs/comet/specs/clear-before-write/spec.md` v1.1

## [2026-11-18] cookie-write-compatibility | Cookie 写入适配和回读

- 根据目标页协议适配 Secure 和 SameSite。Cookie 写入前停止全量清空，逐条写入并回读确认。

- 2026-11-27 新增 DevTools 网络记录导出，支持时间范围、脱敏与可选 cURL。

## 工作台确认与操作反馈

- 替换三处原生确认框，清理及切换显示操作范围，删除历史使用定位气泡。操作结果统一使用底部浮动提示。

## 外观中心与六款外观

- 顶栏增加外观中心，支持经典、初代、山水、终端、琉璃、画境以及独立的显示模式。初代布局参考 7cc6d8d。
- 抽取工作台共享状态，补充本地图案、界面缩略图、双栏预览和小屏适配。已验证隔离浏览器下的外观切换、历史操作和读写刷新。

## Chrome 扩展 1.3.4

- 将六款外观、独立显示模式与配套的弹窗确认和反馈打包进 Chrome 1.3.4。已核验 ZIP、清单、实际运行版本和切换后状态保留。详见[验收记录](archive/changes/extension-v134/review.md)。
