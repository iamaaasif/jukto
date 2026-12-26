---
'@jukto/core': patch
'@jukto/server': patch
---

A damaged TrueType font could take up to 4 GB of memory when it was embedded
whole. It is now refused. The same is fixed in `jukto/dompdf`.
