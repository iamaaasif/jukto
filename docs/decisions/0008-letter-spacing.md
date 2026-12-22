# Letter spacing between syllables, never inside, and not in joined scripts

## Context

Adding space after every glyph tears conjuncts and joined Arabic letters apart.

## Decision

Space goes between clusters and switches off optional ligatures (`liga`, `clig`), as CSS asks. In scripts whose letters join, such as Arabic, letter spacing is ignored.

## Alternatives

- Stretching Arabic with tatweel: changes the text that is copied.

## Cost

None known.
