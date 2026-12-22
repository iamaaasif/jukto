# Drafts for "good first issue"

Not posted anywhere. Create them when the repository is public. Each one can be
done without knowing the whole code.

## 1. Review the Hindi golden images

Can you read Hindi? Run `pnpm golden:review`, read the texts in the images and
approve what is right, as `corpus/REVIEWERS.md` explains. No programming.

## 2. Review the Tamil golden images

As above, for Tamil.

## 3. Review the Arabic golden images

As above, for Arabic. Please look at the marks above and below letters, and at
lines that contain numbers.

## 4. Review the Thai golden images

As above, for Thai. Please look at the line breaks too.

## 5. Add Marathi and Nepali words to the corpus

`corpus/cases/devanagari.json` has Hindi only. Add ten words each with letters
that Hindi does not use, such as ऱ्य and ळ, run `pnpm corpus:update` and
`pnpm golden:update`, and check the images.

## 6. Add Assamese to the corpus

Assamese uses the Bangla script with ৰ and ৱ. Add a few words with
`language: "as"` to `corpus/cases/bengali.json`.

## 7. Add Gujarati

Add `corpus/cases/gujarati.json` and Noto Sans Gujarati (SIL OFL, with its
licence in `fonts/licenses`). Follow `tamil.json`.

## 8. Add Khmer

As above with Noto Sans Khmer. Khmer has no spaces between words, so include a
case with `maxWidth` and check where the lines break.

## 9. Add Sinhala

As above with Noto Sans Sinhala. Include words with a zero-width joiner, such
as ශ්‍රී.

## 10. Example: pdf-lib in a Hono or Fastify server

Add a directory to `examples` that follows `examples/express-pdfkit`, and a
test for it to `tools/test-examples.ts`.

## 11. Example: Symfony

Add a small Symfony controller that uses `jukto/dompdf`, like
`examples/laravel`.

## 12. Example: a payslip

Add a payslip in Bangla to `examples`, with amounts in words, for example
"বারো হাজার পাঁচশ টাকা মাত্র".

## 13. Translate the guide into Bangla

VitePress supports several languages. Start with `docs/guide/why.md` and the
page of one library.

## 14. Playground: a link that contains the text

Add a button that copies a link with the text and font after `#`, so that
people can show each other a problem. The part after `#` is not sent to the
server. The text must only go into the address after a click on the button.

## 15. Playground: choose the size of the text

Add a control for the size, between 8 and 72 points.

## 16. Troubleshooting for other bundlers

Try Jukto with Parcel and Rspack, and add to `docs/guide/runtimes.md` what is
needed there.

## 17. Say which fonts on the computer have ৳

Add a table to `docs/guide/fonts.md`: which common Bangla fonts contain the
taka sign and the digits. `font.has(0x09f3)` tells.
