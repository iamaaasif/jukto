<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type * as Engine from './engine';

const SAMPLES = [
  { name: 'Bangla', lang: 'bn', font: 'Noto Sans Bengali', text: 'ক্ষুদ্র উদ্যোক্তার চালান\nহোসেন স্বাস্থ্য পরীক্ষা\nমোট: ৳ ১,২৩৪' },
  { name: 'Hindi', lang: 'hi', font: 'Noto Sans Devanagari', text: 'विद्यार्थियों की परीक्षा\nकुल राशि: ₹ १,२३४' },
  { name: 'Tamil', lang: 'ta', font: 'Noto Sans Tamil', text: 'கொள்முதல் ரசீது\nவாடிக்கையாளருக்கு நன்றி' },
  { name: 'Arabic', lang: 'ar', font: 'Noto Naskh Arabic', text: 'فاتورة ضريبية مبسّطة\nشكرًا لزيارتكم' },
  { name: 'Hebrew', lang: 'he', font: 'Noto Sans Hebrew', text: 'שָׁלוֹם עוֹלָם\nקבלה מספר ארבע' },
  { name: 'Thai', lang: 'th', font: 'Noto Sans Thai', text: 'ใบเสร็จรับเงิน\nขอบคุณที่ใช้บริการ' },
] as const;
const LIBRARIES = { jspdf: 'jsPDF', 'pdf-lib': 'pdf-lib' } as const;

const text = ref<string>(SAMPLES[0].text);
const lang = ref<string>('bn');
const font = ref<string>(SAMPLES[0].font);
const library = ref<Engine.Library>('jspdf');
const fonts = ref<string[]>([SAMPLES[0].font]);
const state = ref<'loading' | 'ready' | 'failed'>('loading');
const problem = ref('');
const fontProblem = ref('');
/** The two PDFs, with the text and library they were made from. */
const outputs = shallowRef<{ alone: Engine.Output; joined: Engine.Output; text: string; library: Engine.Library }>();
const canvases: { alone?: unknown; joined?: unknown } = {};

let engine: typeof Engine | undefined;
let turn = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function keep(side: 'alone' | 'joined', element: unknown) {
  canvases[side] = element;
}

/** Line breaks and spaces differ between readers; the words must not. */
const plain = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').trim();

const panes = computed(() =>
  (['alone', 'joined'] as const).map((side) => {
    const output = outputs.value?.[side];
    return {
      side,
      title: `${LIBRARIES[outputs.value?.library ?? library.value]} ${side === 'alone' ? 'alone' : 'with Jukto'}`,
      output,
      same: output?.copied !== undefined && plain(output.copied) === plain(outputs.value?.text ?? ''),
    };
  }),
);

async function update() {
  const mine = ++turn;
  if (!text.value.trim()) {
    outputs.value = undefined;
    return;
  }
  if (state.value === 'failed') state.value = 'loading';
  try {
    engine ??= await import('./engine');
    fonts.value = [...new Set([...engine.FONTS, ...fonts.value])];
    const source = { text: text.value, library: library.value };
    const result = await engine.compare(source.text, font.value, source.library);
    // Typing went on: a newer update is on its way.
    if (mine !== turn) return;
    outputs.value = { ...result, ...source };
    state.value = 'ready';
    await nextTick();
    for (const side of ['alone', 'joined'] as const) {
      const canvas = canvases[side];
      const pdf = result[side].pdf;
      if (canvas instanceof HTMLCanvasElement && pdf) await engine.draw(pdf, canvas);
      if (mine !== turn) return;
    }
  } catch (error) {
    if (mine !== turn) return;
    problem.value = error instanceof Error ? error.message : String(error);
    outputs.value = undefined;
    state.value = 'failed';
  }
}

function soon() {
  clearTimeout(timer);
  timer = setTimeout(update, 150);
}

function choose(sample: (typeof SAMPLES)[number]) {
  text.value = sample.text;
  lang.value = sample.lang;
  font.value = sample.font;
}

async function addFont(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  fontProblem.value = '';
  try {
    engine ??= await import('./engine');
    const name = await engine.addFont(file);
    fonts.value = [...fonts.value, name];
    font.value = name;
  } catch (error) {
    fontProblem.value = error instanceof Error ? error.message : String(error);
  }
}

function save() {
  const pdf = outputs.value?.joined.pdf;
  if (!pdf) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
  link.download = 'jukto.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

watch([text, font, library], soon);
watch(font, () => {
  fontProblem.value = '';
});
onMounted(() => {
  update();
  window.addEventListener('resize', soon);
});
onBeforeUnmount(() => {
  turn++;
  clearTimeout(timer);
  window.removeEventListener('resize', soon);
});
</script>

<template>
  <div class="playground">
    <h1>Playground</h1>
    <p class="lede">
      Both pages below are real PDFs, made in this browser. Your text and fonts are not sent or stored anywhere.
    </p>

    <div class="controls">
      <div class="samples" role="group" aria-label="Sample texts">
        <button v-for="sample in SAMPLES" :key="sample.lang" type="button" :aria-pressed="lang === sample.lang" @click="choose(sample)">
          {{ sample.name }}
        </button>
      </div>
      <label class="text">
        <span>Text</span>
        <textarea v-model="text" :lang="lang" dir="auto" rows="4" maxlength="2000" spellcheck="false" autocomplete="off" />
      </label>
      <div class="choices">
        <div>
          <label for="playground-font"><span>Font</span></label>
          <select id="playground-font" v-model="font">
            <option v-for="name in fonts" :key="name">{{ name }}</option>
          </select>
        </div>
        <label class="file">
          <span>Use your own font</span>
          <input type="file" accept=".ttf,.otf,.ttc" @change="addFont" />
        </label>
        <fieldset>
          <legend>Library</legend>
          <label v-for="(name, key) in LIBRARIES" :key="key">
            <input v-model="library" type="radio" name="library" :value="key" /> {{ name }}
          </label>
        </fieldset>
      </div>
      <p v-if="fontProblem" class="problem" role="alert">{{ fontProblem }}</p>
    </div>

    <p v-if="state === 'loading'" class="status" role="status">Loading the shaping engine and a font, about 1 MB…</p>
    <p v-else-if="state === 'failed'" class="problem" role="alert">
      This could not be drawn: {{ problem }}
      <button type="button" @click="update">Try again</button>
    </p>
    <p v-else-if="!text.trim()" class="status">Type some text to see it in a PDF.</p>

    <div v-if="outputs && text.trim()" class="panes">
      <section v-for="pane in panes" :key="pane.side" :class="pane.side" :aria-label="pane.title">
        <h2>{{ pane.title }}</h2>
        <p v-if="pane.output?.error" class="problem">This text and font end in an error: {{ pane.output.error }}</p>
        <template v-else>
          <canvas :ref="(element) => keep(pane.side, element)" role="img" :aria-label="`The page made by ${pane.title}`" />
          <p class="verdict">{{ pane.same ? 'Copied from the PDF, the text is what you typed.' : 'Copied from the PDF, the text is different:' }}</p>
          <pre v-if="!pane.same" :lang="lang" dir="auto">{{ pane.output?.copied || '(nothing)' }}</pre>
        </template>
        <button v-if="pane.side === 'joined' && pane.output?.pdf" type="button" class="save" @click="save">Download this PDF</button>
      </section>
    </div>

    <p class="note">
      PDFKit and dompdf run on servers, so they are not on this page. PDFKit alone draws Bangla well but copies it
      wrong; dompdf alone draws it like jsPDF does.
    </p>
  </div>
</template>

<style scoped>
.playground {
  max-width: 72rem;
  margin: 0 auto;
  padding: 3rem 1.5rem 5rem;
}
h1 {
  font: 400 2.75rem / 1.15 var(--jukto-display);
}
.lede {
  max-width: 38rem;
  margin: 0.5rem 0 2rem;
  color: var(--vp-c-text-2);
}
.controls {
  display: grid;
  gap: 1rem;
}
.samples {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.25rem;
}
.samples button {
  padding: 0.25rem 0;
  border-bottom: 3px solid transparent;
  color: var(--vp-c-text-2);
}
.samples button:hover {
  color: var(--vp-c-text-1);
}
.samples button[aria-pressed='true'] {
  color: var(--vp-c-brand-1);
  border-color: currentColor;
}
.text span,
.choices label > span,

legend {
  display: block;
  margin-bottom: 0.25rem;
  font-size: 0.875rem;
  color: var(--vp-c-text-2);
}
textarea {
  display: block;
  width: 100%;
  padding: 0.75rem 1rem;
  border: 1px solid var(--jukto-field);
  background: var(--vp-c-bg);
  font: 1.35rem / 1.6 var(--vp-font-family-base);
  resize: vertical;
}
.choices {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1rem 2.5rem;
}
select {
  min-width: 14rem;
  height: 2.5rem;
  padding: 0 0.75rem;
  border: 1px solid var(--jukto-field);
  background: var(--vp-c-bg);
  appearance: auto;
}
input[type='file'] {
  display: block;
  max-width: 17rem;
  height: 2.5rem;
  padding-top: 0.35rem;
}
fieldset {
  border: 0;
}
fieldset label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  height: 2.5rem;
  margin-right: 1.25rem;
}
input[type='radio'] {
  accent-color: var(--vp-c-brand-1);
}
.panes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: 2.5rem 2rem;
  margin-top: 2.5rem;
}
/* The start page's idea: the page hangs from a line, whole or broken. */
section {
  border-top: 6px solid var(--vp-c-brand-1);
  padding-top: 0.75rem;
}
section.alone {
  border-image: repeating-linear-gradient(90deg, var(--jukto-wrong) 0 3.25rem, transparent 3.25rem 4rem) 6;
}
h2 {
  font-weight: 500;
}
.joined h2 {
  color: var(--vp-c-brand-1);
}
.alone h2 {
  color: var(--jukto-wrong);
}
canvas {
  display: block;
  width: 100%;
  margin: 0.75rem 0;
  background: #fff;
  border: 1px solid var(--vp-c-divider);
}
pre {
  margin-top: 0.25rem;
  font: 1.05rem / 1.6 var(--vp-font-family-base);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.verdict,
.status,
.note {
  color: var(--vp-c-text-2);
}
.status,
.problem {
  margin-top: 1.5rem;
}
.problem {
  color: var(--jukto-wrong);
}
.problem button {
  text-decoration: underline;
}
.save {
  margin-top: 1rem;
  padding: 0.6rem 1.2rem;
  color: var(--vp-button-brand-text);
  background: var(--vp-button-brand-bg);
  font-weight: 500;
}
.save:hover {
  background: var(--vp-button-brand-hover-bg);
}
.note {
  max-width: 38rem;
  margin-top: 3rem;
}
</style>
