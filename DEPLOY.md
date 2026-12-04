# 诗溯 · 部署到 GitHub Pages

本地开发与构建：

```bash
npm install          # 安装依赖
npm run dev          # 本地开发预览
npm run gen:data     # 修改语料数据后重新生成页面
npm run build        # 构建到 docs/.vitepress/dist
npm run preview      # 预览构建结果
```

## 部署步骤

### 1. 创建 GitHub 仓库

在 GitHub 新建一个仓库，建议命名为 `shisu-poetry`（与项目名一致）。仓库可以是公开或私有。

### 2. 开启 GitHub Pages

进入仓库 **Settings → Pages**，在 **Build and deployment** 区域：

- **Source** 选择 **GitHub Actions**

（首次部署时页面上会出现一个官方推荐的 workflow 模板，忽略它，用项目里已经写好的 `.github/workflows/deploy.yml`。）

### 3. 推送代码

```bash
cd 项目目录
git init
git add .
git commit -m "初始化诗溯项目"
git branch -M main
git remote add origin https://github.com/<你的用户名>/shisu-poetry.git
git push -u origin main
```

推送后，打开仓库的 **Actions** 标签页，可以看到名为 **Deploy 诗溯 to GitHub Pages** 的工作流正在运行。约 1-2 分钟后完成，站点地址为：

```
https://<你的用户名>.github.io/shisu-poetry/
```

### 4. 后续更新

每次推送到 `main` 分支都会自动重新构建并部署。也可以到 Actions 页面手动点击 **Run workflow** 触发。

## 关于 base 路径

`.github/workflows/deploy.yml` 会自动根据仓库名计算 base 路径：

- 仓库名 `shisu-poetry` → base 为 `/shisu-poetry/`，站点地址 `https://<用户>.github.io/shisu-poetry/`
- 仓库名 `<用户名>.github.io`（用户站点）→ base 为 `/`，站点地址 `https://<用户名>.github.io/`

如果你想绑定自定义域名（如 `poetry.example.com`）：在仓库 Settings → Pages → Custom domain 里填写域名，然后在工作流"计算 base 路径"步骤里把 `BASE_PATH` 固定设为 `/`，并在 `docs/public/` 下创建 `CNAME` 文件写入你的域名。

## 自定义主题说明

项目已使用 VitePress 默认主题，未做任何主题定制。顶部朝代下拉和按诗人划分的侧边栏均由 `docs/.vitepress/config.mts` 根据数据自动生成，属于配置而非主题修改。
