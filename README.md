# 八人双将国战

[**下载 Windows x64 免安装版**](https://github.com/YiZiyang321/noname-guozhan/releases/download/guozhan-d77056c/Guozhan-win32-x64.zip) · [版本说明和校验文件](https://github.com/YiZiyang321/noname-guozhan/releases/tag/guozhan-d77056c) · [技能一览](资料/国战技能正文.md)

提供势备、怀旧、应变三套规则。当前测试版为 `d77056c`，收录 142 位武将、267 项直属技能。

## 开始单机游戏

1. 下载 `Guozhan-win32-x64.zip`（约 1.28 GiB），完整解压到可写目录。
2. 双击 **浏览器启动.cmd**，游玩时保留命令窗口。首次启动请阅读游戏内协议。
3. 在国战模式中选择规则。想试用本地 AI 推演，可在「选项 → 开始 → 国战 → 国战 AI 复盘」选择「短程推演（试用）」并重新开局。「AI 选将配合」可以单独开启。

局末导出复盘文件后，用压缩包里的 `资料/国战AI复盘.html` 打开。复盘可能包含隐藏信息，请妥善保管。

## 联机与兼容性

浏览器入口仅支持单机。桌面端正常启动时，可用相同版本在可信局域网内尝试直连。当前协议会向客户端发送隐藏信息，跨机对局和重连仍需验证。桌面启动失败时推荐使用浏览器入口。兼容模式会关闭渲染进程沙箱，房间限本机。

## 从源码构建

[游戏源码](noname-guozhan/)对应本次发布。使用 Node.js 24 和 pnpm 10，在仓库根目录执行以下命令构建网页版。

```sh
cd noname-guozhan
pnpm install --frozen-lockfile
pnpm build
pnpm serve
```

网页产物位于 `noname-guozhan/dist`。Windows 包中的 `Notices/Source` 和 `resources/app` 提供封装脚本和桌面入口。

基于 [libnoname/noname](https://github.com/libnoname/noname/tree/7aa5e00a860fa886bfc4a1ff81c34ff380c4c74a) 修改。请遵守 [GPL-3.0](LICENSE) 和[上游关于署名、素材与非商业使用的说明](noname-guozhan/README.md)。
