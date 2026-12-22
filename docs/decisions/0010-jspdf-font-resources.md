# jsPDF: extra font resources go through the first font

## Context

jsPDF writes the font dictionary of the page resources itself and calls no plug-in there. It writes one name and one object number per font, but Jukto may need several (0005, fallback fonts).

## Decision

The object number of the first Jukto font is a string that contains the further entries, as in `12 0 R /J2 15`.

## Alternatives

- Patching jsPDF's `putResourceDictionary`: it is private to the closure.
- One jsPDF font per resource, added while drawing: they show up in `getFontList()` and change the order of fonts.

## Cost

A change in how jsPDF writes that dictionary breaks it. The adapter tests would show it, and the peer range stays within jsPDF 4.
