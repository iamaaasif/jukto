# Why your Bangla PDF is broken

You print an invoice. On the screen it says ক্ষুদ্র. In the PDF, the same word
has loose letters, with a small stroke (্) hanging under two of them. Nothing
is wrong with your font or your text. A step is missing.

![The same invoice made by jsPDF alone, with loose letters, and by jsPDF with Jukto, with the letters joined](/before-after.png)

## Letters are not shapes

Text is stored as characters. ক্ষ is three of them: ক, ্ and ষ. A font
stores glyphs, which are drawings, and it has one drawing for the whole
conjunct. Something has to know that these three characters become that one
glyph. In Bangla, it also has to know that

- ি, ে and ৈ are typed after their consonant but drawn before it,
- ো and ৌ are one character but two drawings, one on each side,
- র before a consonant turns into a small stroke above it, the reph,
- য after a consonant becomes ্য, the ya-phala,
- ু and ূ sit at a different place under every letter.

The rules are in the font, in tables named GSUB (which glyph replaces which)
and GPOS (where each one goes). The program that applies them is called a
**shaping engine**. Chrome, Firefox, Android and LibreOffice use one named HarfBuzz.
Hindi, Tamil, Arabic, Thai and many other scripts need it as well.

A PDF does not contain text in this sense. It contains glyph numbers and
positions, so whoever writes the file has to do the shaping. Most PDF
libraries were made for scripts that work without it.

## What each library does

Measured in December 2026 with Noto Sans Bengali and these four lines:
বাংলাদেশ, ক্ষুদ্র উদ্যোক্তার চালান, হোসেন স্বাস্থ্য পরীক্ষা, মোট: ৳ ১,২৩৪.

| Library                              | Drawing                                               | Text copied from the PDF |
| ------------------------------------ | ----------------------------------------------------- | ------------------------ |
| jsPDF 4.2.1                          | Loose letters, ে and ি on the wrong side              | Correct                  |
| dompdf 3.1.6                         | Loose letters, ে and ি on the wrong side              | Correct                  |
| pdf-lib 1.17.1 with @pdf-lib/fontkit | Letters joined, but signs such as ু in the wrong place | Wrong: বাংলােদশ for বাংলাদেশ |
| PDFKit 0.21.0                        | Correct                                               | Wrong: বাংলােদশ for বাংলাদেশ |
| Any of them with Jukto               | Correct                                               | Correct                  |

## Why copying breaks too

A PDF may say which characters each glyph stands for, in a table called
ToUnicode. Readers use it to copy, to search and to read aloud. But they go
through the glyphs in the order they are drawn. In দেশ the ে is drawn first, so
a simple table gives "েদশ". Searching for দেশ then finds nothing, and the word
looks odd wherever it is pasted.

The PDF standard has a way out, called ActualText: the correct text for a
group of glyphs. Some readers use it. pdf.js, the reader inside Firefox,
ignores it.

## What Jukto does

1. It splits text by script, direction and font, and has HarfBuzz shape every
   part.
2. For each syllable it builds one glyph out of the pieces the font returned,
   with the pieces exactly where the font wants them. This glyph stands for
   the whole syllable in its real order, so every reader copies it correctly.
3. It embeds a font with only the glyphs in use.

Your library still makes the document. Jukto only takes over the text.

## How we know that it works

Every case in the [test corpus](https://github.com/iamaaasif/jukto/tree/main/corpus)
is drawn by each library in each version we support. The tests compare the
result pixel by pixel with a stored image, and read the text back with three
independent PDF readers: poppler, pdf.js and MuPDF. See
[what is supported](./support) for the scripts and the known limits.

[Try it with your own text](/playground), or go to the page of your library:
[pdf-lib](./pdf-lib), [jsPDF](./jspdf), [PDFKit](./pdfkit) or
[dompdf](./dompdf).
