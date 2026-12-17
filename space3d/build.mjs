// Package the page, renderer, font files, icons and licenses for direct file:// use.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
const dep = process.env.SPACE_MODULES || join(root, 'node_modules')
const require = createRequire(import.meta.url)
const esbuild = require(join(dep, 'esbuild'))
const icons = require(join(dep, 'lucide'))
const read = file => readFileSync(file, 'utf8')
const font = file => readFileSync(join(dep, file)).toString('base64')
const licenses = ['three','@fontsource-variable/inter','@fontsource/ibm-plex-mono','lucide']
  .map(name => name + '\n' + read(join(dep,name,'LICENSE'))).join('\n\n')
const bundle = await esbuild.build({
  entryPoints: [join(root,'app.mjs')], nodePaths: [dep], minify: true,
  write: false, bundle: true, format: 'iife', target: 'es2020', legalComments: 'none'
})
const css = read(join(root,'style.css'))
  .replace('INTER_WOFF',font('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'))
  .replace('PLEX_WOFF',font('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'))
const html = read(join(root,'template.html'))
  .replace(/<i data-icon="(\w+)"><\/i>/g, (_,key) => {
    const paths = icons[key].map(([tag,attrs]) => '<' + tag + ' ' +
      Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ') + '/>').join('')
    return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' + paths + '</svg>'
  })
  .replace('/* styles */', () => css)
  .replace('/* script */', () => bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
  .replace('<!-- licenses -->', () => '<script type="text/plain" id="licenses">\n' + licenses + '</script>')
writeFileSync(join(root, '..','spawned-space-3d.html'), html)
