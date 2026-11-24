/// <reference types="vitest/config" />
import mdx from '@mdx-js/rollup'
import react from '@vitejs/plugin-react'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { OG_IMAGE, PAGES, SITE_URL } from './src/site/meta'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** Fills the share tags in index.html for one page. */
function withMeta(html: string, p: (typeof PAGES)[number]): string {
  return html
    .replace(/<title>.*?<\/title>/, `<title>${esc(p.title)}</title>`)
    .replace(/__TITLE__/g, esc(p.title))
    .replace(/__DESCRIPTION__/g, esc(p.description))
    .replace(/__URL__/g, SITE_URL + p.path)
    .replace(/__IMAGE__/g, SITE_URL + OG_IMAGE)
}

/** A sitemap.xml listing each page's full address. */
function sitemap(paths: string[]): string {
  const urls = paths.map((p) => `  <url><loc>${esc(SITE_URL + p)}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

/**
 * Static hosts serve /paper/index.html for /paper before falling back to the SPA
 * index, so writing one copy of index.html per page gives every page its own
 * title and link preview, with no server rendering.
 */
function pageCopies(): Plugin {
  let outDir = 'dist'
  let build = false
  return {
    name: 'mythicbench-page-copies',
    configResolved(c) { outDir = c.build.outDir; build = c.command === 'build' && !c.build.ssr },
    transformIndexHtml: { order: 'post', handler: (html) => withMeta(html, PAGES[0]) },
    closeBundle() {
      if (!build) return
      // dist/index.html carries the home page's tags; swap them for each other page's.
      const home = PAGES[0]
      const html = readFileSync(join(outDir, 'index.html'), 'utf8')
      for (const p of PAGES.slice(1)) {
        const dir = join(outDir, p.path)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, 'index.html'), html
          .split(esc(home.title)).join(esc(p.title))
          .split(esc(home.description)).join(esc(p.description))
          .split(`content="${SITE_URL}/"`).join(`content="${SITE_URL}${p.path}"`)
          .split(`href="${SITE_URL}/"`).join(`href="${SITE_URL}${p.path}"`))
      }
      // The sitemap that robots.txt points to, from the same page list, so a new
      // page in meta.ts is listed without a second list to keep in step.
      writeFileSync(join(outDir, 'sitemap.xml'), sitemap(PAGES.map((p) => p.path)))
    },
  }
}

// Absolute base: the site uses real paths (/watch/<model>/...), so assets must
// resolve from the root on every page.
export default defineConfig({
  plugins: [{ enforce: 'pre', ...mdx() }, react({ include: /\.(mdx|tsx?)$/ }), pageCopies()],
  base: '/',
  // The dev server listens on this machine only. `host: true` would serve the
  // working tree (unpublished local runs included) to everyone on the same
  // network; opt in with `npm run dev -- --host` when testing on a phone.
  server: { port: Number(process.env.PORT) || 5173 },
  test: { environment: 'node' },
})
