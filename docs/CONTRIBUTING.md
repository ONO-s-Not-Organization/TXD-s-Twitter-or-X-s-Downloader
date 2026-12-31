# TXD 开发与维护

[返回首页](../README.md) · [使用指南](usage.md)

TXD 由 **ONO's'Not Organization** 独立维护。普通用户只需安装 [TXD.user.js](../TXD.user.js)。开发时请修改 [src/](../src/)，根目录的脚本由构建工具生成，手动修改会被覆盖。

| 目录或文件 | 职责 |
| --- | --- |
| [src/main.js](../src/main.js) · [src/header.txt](../src/header.txt) | 入口、页面监听、下载任务、元数据与许可 |
| [src/core/](../src/core/) | 配置、浏览器兼容、设置、历史与通用工具 |
| [src/media/](../src/media/) | 推文接口与缓存、媒体解析、下载队列与 GIF 编码 |
| [src/ui/](../src/ui/) | 面板和按钮、样式、图标与中英文文案 |
| [tools/build.js](../tools/build.js) | 合并模块，压缩脚本与样式，校验安装文件 |
| [tests/](../tests/) | 自动化测试 |

新增功能模块放在对应的 `src/` 子目录，并从入口或已有模块导入。用户文档放在 `docs/`，配图放在 `docs/assets/`。将个人配置和临时草稿放在 `.local/`，不要让公开源码依赖这些文件。

## 本地构建

使用 Node.js 20 或更新版本及 npm。在仓库目录运行：

```sh
npm ci --ignore-scripts
npm run build
npm run check
```

构建时将 JS、CSS 和图标打包到单个脚本，浏览器无需加载外部依赖。`npm run check` 会验证安装文件与源码一致并运行测试。新增测试放入 `tests/` 或其子目录，使用 `*.test.js` 或 `*.spec.js` 命名，也支持 `.mjs` 和 `.cjs`。只运行测试时使用 `npm test`。

## 提交改动

1. 修改源文件，在仓库根目录运行 `npm run build` 和 `npm run check`。
2. 涉及界面或下载行为时，在脚本管理器中安装刚生成的 `TXD.user.js`，检查桌面端与移动端的实际表现。
3. 提交源码和对应的构建产物。请在拉取请求中说明要解决的问题、改动后的行为和验证方法。仅修改文档时，保持脚本版本和安装文件不变。
