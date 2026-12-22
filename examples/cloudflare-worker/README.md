# Arabic receipt from a Cloudflare Worker

```sh
npm install
npm run dev      # http://localhost:8787
```

Shows right-to-left text with prices on the left, and the two things a Worker
needs: the `.wasm` files imported as modules, and a rule in `wrangler.jsonc`
for font files.
