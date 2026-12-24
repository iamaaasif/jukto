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
3. Approve what is right: `pnpm golden:approve --by "Your Name" bn-spike bn-digits`.
   This writes `corpus/reviews.json`. An approval ends when its image changes.
4. Update the table above.

If something is wrong, open an issue with the case name instead.

Images depend on the version of poppler, so create them in the test container:

```sh
bash tools/ci-image/run.sh node --import ./tools/alias.mjs tools/golden.ts update
```
