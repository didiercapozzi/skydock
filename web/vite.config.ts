import { transformAsync } from '@babel/core'
import { lingui } from '@lingui/vite-plugin'
import { reactRouter } from '@react-router/dev/vite'
import tailwindcss from '@tailwindcss/vite'
import * as fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import babel from 'vite-plugin-babel'
import { watchStalls } from './server/stallWatchdog'

const building = process.argv.includes('build')

const version = (
  JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string
  }
).version

const watchedServer = {
  name: 'watched-server',
  configureServer: (server: { watcher: { add: (path: string) => unknown } }) => {
    server.watcher.add(fileURLToPath(new URL('../packages', import.meta.url)))
    watchStalls((lagMs) => console.warn(`[Server] held for ${lagMs} ms`))
  }
}

const linguiMacros = {
  name: 'lingui-macros',
  enforce: 'pre' as const,
  transform: async (code: string, id: string) => {
    const file = id.split('?')[0] ?? id
    if (!/\.[jt]sx?$/.test(file) || file.includes('node_modules') || !code.includes('@lingui/'))
      return null
    const out = await transformAsync(code, {
      filename: file,
      babelrc: false,
      configFile: false,
      sourceMaps: true,
      parserOpts: { plugins: ['typescript', 'jsx'] },
      plugins: ['@lingui/babel-plugin-lingui-macro']
    })
    return out?.code ? { code: out.code, map: out.map } : null
  }
}

export default defineConfig({
  server: { port: 5180, strictPort: true },
  define: { __SKYDOCK_VERSION__: JSON.stringify(version) },
  ssr: building ? { noExternal: true } : {},
  plugins: [
    watchedServer,
    tailwindcss(),
    reactRouter(),
    lingui(),
    linguiMacros,
    babel({
      include: /\.tsx?$/,
      exclude: /node_modules/,
      babelConfig: {
        presets: ['@babel/preset-typescript'],
        plugins: ['babel-plugin-react-compiler']
      }
    })
  ]
})
