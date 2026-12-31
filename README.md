# TXD · Twitter / X 媒体下载器

在 X 网页上下载图片、视频和动图。支持整帖保存、单项下载、自定义文件名和本地下载记录。

**[安装 TXD][install]** · [备用安装地址][cdn] · [使用指南](docs/usage.md) · [报告问题][bug] · [已有问题][issues]

当前脚本版本：**26.12.31.4**

## 开始使用

1. 安装 Tampermonkey、Violentmonkey 等用户脚本管理器。手机上可使用支持用户脚本的浏览器，例如 Via。
2. 打开 **[TXD.user.js][install]** 并确认安装，登录 [X](https://x.com/) 后刷新页面。
3. 找到带媒体的推文，点分享按钮旁的下载图标。多项媒体会分别保存。

| 下载目标 | 操作 |
| --- | --- |
| 一条推文的全部媒体 | 点推文操作栏的下载按钮，或在电脑上将鼠标移到推文上按 <kbd>D</kbd>。 |
| 自选几项 | 右键点击整帖下载按钮，手机上长按。在选择面板中勾选要保存的项目。 |
| 其中一项 | 点图片或视频右下角的下载按钮。电脑上先将鼠标移到媒体上。 |
| 用户主页的照片网格 | 缩略图按钮下载对应推文的全部媒体。只想保存一张时，先打开推文。 |

## 设置与帮助

电脑端点左下角、手机端点右下角的**下载中心**图标。在「任务」中查看进度和重试失败项，在「记录」中搜索作者与推文 ID，在「设置」中调整格式、命名和外观。

- [格式与偏好](docs/usage.md#设置)：图片可保留原格式或转换为 JPG、PNG、WebP；动图可保存为 GIF 或 MP4。
- [文件名模板](docs/usage.md#文件名模板)：按作者、发帖日期和媒体序号命名，支持补零和实时预览。
- [下载记录](docs/usage.md#下载记录)：查看进度、取消 GIF 编码，或回到原帖重试。
- [常见问题](docs/usage.md#常见问题) · [权限与数据](docs/usage.md#权限与数据)

## 开发与维护

由 **ONO's'Not Organization** 独立维护。阅读源码从 [src/main.js](src/main.js) 开始。根目录的 [TXD.user.js](TXD.user.js) 是脚本管理器直接安装和更新的文件，由源码构建生成。构建与测试步骤见[开发指南](docs/CONTRIBUTING.md)。

## 许可与致谢

TXD 基于 [ShanksSU/twitter-media-downloader][upstream] 开发。用户主页媒体网格适配、图片格式转换、GIF 编码和序号补零参考或移植自 [上游 v0.4.2][upstream-version]。

上游原始代码保留 MIT 许可及版权声明，见 [脚本文件头](src/header.txt)。修改后的合成作品按 [GNU AGPL-3.0](LICENSE) 发布。

[install]: https://raw.githubusercontent.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader/main/TXD.user.js
[cdn]: https://cdn.jsdelivr.net/gh/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader@main/TXD.user.js
[issues]: https://github.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader/issues
[bug]: https://github.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader/issues/new?template=bug_report.yml
[upstream]: https://github.com/ShanksSU/twitter-media-downloader
[upstream-version]: https://github.com/ShanksSU/twitter-media-downloader/commit/74f9b06de88c27c64d1763b8c80d1e175ba4eb82
