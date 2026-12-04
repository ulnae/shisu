# 诗溯 · 部署到 GitHub Pages

**仓库**：https://github.com/ulnae/shisu
**站点地址**：https://ulnae.github.io/shisu/

代码已推送至 `main` 分支，Actions 会自动构建部署。

## 开启 GitHub Pages（如尚未开启）

进入仓库 **Settings → Pages**，在 **Build and deployment** 区域：

- **Source** 选择 **GitHub Actions**

（首次部署时页面上会出现一个官方推荐的 workflow 模板，忽略它，用项目里已经写好的 `.github/workflows/deploy.yml`。）

推送后打开仓库的 **Actions** 标签页，可以看到名为 **Deploy 诗溯 to GitHub Pages** 的工作流。约 1-2 分钟后完成，站点即可访问。

## 本地开发与构建

```bash
npm install          # 安装依赖
npm run dev          # 本地开发预览
npm run gen:data     # 修改语料数据后重新生成页面
npm run build        # 构建到 docs/.vitepress/dist
npm run preview      # 预览构建结果
```

## 后续更新

每次推送到 `main` 分支都会自动重新构建并部署。也可以到 Actions 页面手动点击 **Run workflow** 触发。

## 关于 base 路径

`.github/workflows/deploy.yml` 会自动根据仓库名计算 base 路径：

- 当前仓库 `shisu` → base 为 `/shisu/`，站点地址 `https://ulnae.github.io/shisu/`
- 若改为 `<用户名>.github.io`（用户站点）→ base 为 `/`，站点地址 `https://<用户名>.github.io/`

如果你想绑定自定义域名（如 `poetry.example.com`）：在仓库 Settings → Pages → Custom domain 里填写域名，然后在工作流"计算 base 路径"步骤里把 `BASE_PATH` 固定设为 `/`，并在 `docs/public/` 下创建 `CNAME` 文件写入你的域名。

## 主题说明

项目使用 VitePress 默认主题，未做任何主题定制。顶部朝代下拉和按诗人划分的侧边栏均由 `docs/.vitepress/config.mts` 根据数据自动生成，属于配置而非主题修改。
