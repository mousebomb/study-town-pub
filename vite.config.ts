import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 部署在 GitHub Pages 项目页（/<仓库名>/），base 必须与线上子路径一致。
// CI 里由 deploy.yml 读取 Pages 的 base_path 注入 VITE_BASE，本地开发用默认值。
export default defineConfig({
  base: process.env.VITE_BASE ?? '/study-town-pub/',
  plugins: [react()],
})
