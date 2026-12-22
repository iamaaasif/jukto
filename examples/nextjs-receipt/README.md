# Receipt from a Next.js route handler

```sh
npm install
npm run dev      # http://localhost:3000
```

`app/receipt/route.js` returns the PDF. `next.config.mjs` has the two settings
that matter: Jukto stays outside the bundle, and the fonts are deployed.
