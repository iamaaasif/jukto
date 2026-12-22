<script setup lang="ts">
import { withBase } from 'vitepress';
import broken from './words/broken.svg?raw';
import joined from './words/joined.svg?raw';
</script>

<template>
  <header class="hero">
    <h1>Bangla in your PDFs, joined the way it is written</h1>
    <p class="lede">
      PDF libraries put one letter after the other. Jukto joins them with HarfBuzz, the engine in Chrome and Firefox.
      The text draws, copies and searches correctly in pdf-lib, jsPDF, PDFKit and dompdf.
    </p>
    <div class="stage">
      <figure class="broken">
        <!-- Made by tools/make-images.ts from real PDFs. -->
        <div class="word" role="img" aria-label="The word ক্ষত্রিয় with loose letters and a visible hasanta" v-html="broken" />
        <figcaption>What jsPDF draws</figcaption>
      </figure>
      <figure class="joined">
        <div class="word" role="img" aria-label="The word ক্ষত্রিয় with its letters joined" v-html="joined" />
        <figcaption>What jsPDF draws with Jukto</figcaption>
      </figure>
    </div>
    <p class="actions">
      <a class="primary" :href="withBase('/playground')">Try your own text</a>
      <a :href="withBase('/guide/why')">Read why it breaks</a>
    </p>
  </header>
</template>

<style scoped>
.hero {
  /* As large as the wider word allows. */
  --word: 32vw;
  max-width: 72rem;
  margin: 0 auto;
  padding: clamp(2.5rem, 5vw, 4rem) 1.5rem 3rem;
}
h1 {
  max-width: 24ch;
  font: 400 clamp(2.3rem, 5vw, 3.75rem) / 1.1 var(--jukto-display);
  letter-spacing: -0.015em;
  text-wrap: balance;
}
.lede {
  max-width: 38rem;
  margin-top: 1rem;
  font-size: 1.125rem;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}
.stage {
  display: flex;
  flex-wrap: wrap;
  gap: 2.5rem clamp(2rem, 6vw, 5rem);
  margin-top: clamp(1.5rem, 4vw, 3rem);
}
figure {
  margin: 0;
}
.word {
  position: relative;
  height: var(--word);
}
.word :deep(svg) {
  display: block;
  height: 100%;
  width: auto;
  fill: currentColor;
}
.broken .word {
  color: var(--jukto-wrong);
}
.joined {
  flex: 1;
  /* A flex item may not be narrower than the word. */
  min-width: min-content;
}
.joined .word {
  color: var(--vp-c-brand-1);
}
/* The headline stroke of the word goes on to the edge of the window. */
.joined .word::after {
  content: '';
  position: absolute;
  top: 28%;
  left: 1rem;
  width: 100vw;
  height: 5.26%;
  background: currentColor;
}
figcaption {
  margin-top: 0.25rem;
  color: var(--vp-c-text-2);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.75rem;
  margin-top: 2.5rem;
  font-weight: 500;
}
.actions a {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 0.25em;
}
.actions .primary {
  padding: 0.7rem 1.4rem;
  color: var(--vp-button-brand-text);
  background: var(--vp-button-brand-bg);
  text-decoration: none;
}
.actions .primary:hover {
  background: var(--vp-button-brand-hover-bg);
}
@media (min-width: 900px) {
  /* Both words next to each other. */
  .hero {
    --word: min(17vw, 14rem);
  }
}
</style>
