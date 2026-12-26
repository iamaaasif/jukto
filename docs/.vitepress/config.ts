import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitepress';

// Sites that show a preview of a link need the picture's whole address.
const PREVIEW = 'https://iamaaasif.github.io/jukto/link-preview.png';

const guide = [
  {
    text: 'Start here',
    items: [
      { text: 'Why your Bangla PDF is broken', link: '/guide/why' },
      { text: 'Playground', link: '/playground' },
    ],
  },
  {
    text: 'Your library',
    items: [
      { text: 'pdf-lib', link: '/guide/pdf-lib' },
      { text: 'jsPDF', link: '/guide/jspdf' },
      { text: 'PDFKit', link: '/guide/pdfkit' },
      { text: 'dompdf and Laravel', link: '/guide/dompdf' },
      { text: 'WooCommerce invoices', link: '/guide/woocommerce' },
      { text: 'Another library', link: '/guide/core' },
    ],
  },
  {
    text: 'Moving over',
    items: [
      { text: 'From @pdf-lib/fontkit', link: '/guide/from-fontkit' },
      { text: "From jsPDF's addFont", link: '/guide/from-addfont' },
    ],
  },
  {
    text: 'Running it',
    items: [
      { text: 'Browsers, Workers, Next.js', link: '/guide/runtimes' },
      { text: 'The server', link: '/guide/server' },
      { text: 'Fonts', link: '/guide/fonts' },
      { text: 'Speed and size', link: '/guide/performance' },
      { text: 'Security', link: '/guide/security' },
      { text: 'Troubleshooting', link: '/guide/troubleshooting' },
      { text: 'Scripts, limits, roadmap', link: '/guide/support' },
    ],
  },
];

const api = [
  {
    text: 'API reference',
    items: ['core', 'pdf-lib', 'jspdf', 'pdfkit', 'server'].map((name) => ({
      text: `@jukto/${name}`,
      link: `/api/@jukto/${name}`,
    })),
  },
];

export default defineConfig({
  title: 'Jukto',
  description: 'Bangla and other complex scripts in PDFs, drawn and copied correctly.',
  lang: 'en',
  // GitHub Pages serves the site from a directory with the name of the repository.
  base: process.env.DOCS_BASE ?? '/',
  srcExclude: ['decisions/**', 'spike/**', 'launch/**', 'JUKTO_IMPLEMENTATION_PLAN.md'],
  cleanUrls: true,
  lastUpdated: false,
  transformHead: ({ title, description }) => [
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Jukto' }],
    ['meta', { property: 'og:title', content: title }],
    ['meta', { property: 'og:description', content: description }],
    ['meta', { property: 'og:image', content: PREVIEW }],
    ['meta', { property: 'og:image:width', content: '1464' }],
    ['meta', { property: 'og:image:height', content: '768' }],
    ['meta', { property: 'og:image:alt', content: 'The same Bangla invoice by jsPDF alone and with Jukto' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/why', activeMatch: '/guide/' },
      { text: 'Playground', link: '/playground' },
      { text: 'API', link: '/api/@jukto/core', activeMatch: '/api/' },
    ],
    sidebar: { '/guide/': guide, '/api/': api },
    socialLinks: [{ icon: 'github', link: 'https://github.com/iamaaasif/jukto' }],
    // Searches in the browser; nothing is sent anywhere.
    search: { provider: 'local' },
    outline: { level: [2, 3] },
  },
  vite: {
    // The fonts of the playground are the ones the tests use.
    server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
    optimizeDeps: { exclude: ['@jukto/core', '@jukto/jspdf', '@jukto/pdf-lib'] },
    build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  },
});
