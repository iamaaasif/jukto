# Who has reviewed the golden images

A golden image is approved by a person who reads the script, never by the
person or program that wrote the code. An image without an approval is still
used by the tests, but only shows that the output did not change.

| Script     | Cases  | Reviewer                     |
| ---------- | ------ | ---------------------------- |
| Bengali    | `bn-*` | Abdullah Al Asif, 2026-12-24 |
| Devanagari | `hi-*` | not reviewed                 |
| Tamil      | `ta-*` | not reviewed                 |
| Arabic     | `ar-*` | not reviewed                 |
| Hebrew     | `he-*` | not reviewed                 |
| Thai       | `th-*` | not reviewed                 |
| Latin      | `la-*` | not reviewed                 |
| Korean     | `ko-*` | not reviewed                 |

## Reviewing

1. Run `pnpm golden:review` and open the page it names. Each case shows its
   text, the drawing of an independent text engine, the stored image and what
   every library draws now.
2. Read the text in the images. Look for wrong conjuncts, marks in the wrong
   place, missing or extra signs and dotted circles.
3. Approve what is right, with your name and the names of the cases:

   ```sh
   bash tools/ci-image/run.sh node --import ./tools/alias.mjs tools/golden.ts approve --by "Your Name" bn-spike bn-digits
   ```

   This needs Docker and writes `corpus/reviews.json`. It should say that 0
   images changed. An approval ends when its image changes.
4. Update the table above. When all cases of a script are approved, also update
   the tables in `README.md`, `README.bn.md` and `docs/guide/support.md`.

If something is wrong, open an issue with the case name instead.

## Why in the container

Approving draws the pages again and stores an image that differs. How a page
looks depends on the version of poppler, so another version on your computer
could replace the images. The test container always has the same one. Create new
images there too:

```sh
bash tools/ci-image/run.sh node --import ./tools/alias.mjs tools/golden.ts update
```
