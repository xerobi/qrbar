import { defineConfig } from 'vitepress'

/**
 * Documentation site, served from https://xerobi.github.io/qrbar/.
 *
 * @see https://vitepress.dev/reference/site-config
 */
export default defineConfig({
  lang: 'en',
  title: 'qrbar',
  description: 'Generate and read QR codes and barcodes, with zero dependencies',
  base: '/qrbar/',
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/getting-started' },
      { text: 'API', link: '/api' },
      { text: 'Playground', link: '/playground' },
      { text: 'npm', link: 'https://www.npmjs.com/package/qrbar' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/getting-started' },
          { text: 'QR codes', link: '/qr-codes' },
          { text: 'Barcodes', link: '/barcodes' },
          { text: 'Rendering', link: '/rendering' },
          { text: 'Reading codes', link: '/reading' },
          { text: 'Playground', link: '/playground' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'API', link: '/api' },
          { text: 'Command line', link: '/cli' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/xerobi/qrbar' }],
    search: { provider: 'local' },
    footer: { message: 'Released under the MIT License.', copyright: 'Copyright © Xerobi Labs' },
  },
})
