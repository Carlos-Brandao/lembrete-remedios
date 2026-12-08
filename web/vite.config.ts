import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Cada build tem uma versão. O app compara com /versao.json e se recarrega quando sai uma nova
// (no iPhone, o atalho da tela de início fica dias com o código antigo na memória).
const VERSAO = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || String(Date.now())

const versaoJson = (): Plugin => ({
  name: 'versao-json',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'versao.json', source: JSON.stringify({ versao: VERSAO }) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), versaoJson()],
  define: { __VERSAO__: JSON.stringify(VERSAO) },
})
