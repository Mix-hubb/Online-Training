<script setup lang="ts">
// Edit one question: MCQ (2–6 options, exactly one correct) or essay.
import { ref, watch } from 'vue';
import type { QuestionInput } from '@/api/admin/quiz';
import type { AdminQuestion } from '@/api/admin/courses';

const open = defineModel<boolean>({ default: false });
const props = defineProps<{ question: AdminQuestion | null; loading?: boolean }>();
const emit = defineEmits<{ save: [QuestionInput] }>();
const f = ref<QuestionInput>({ type: 'MCQ', text: '', points: 1, options: [] });
const correct = ref(0);
const err = ref('');
const MAX_OPTIONS = 6;
const TYPES = [
  { value: 'MCQ' as const, icon: 'mdi-format-list-checks', title: 'Multiple choice', text: 'Scored at once' },
  { value: 'ESSAY' as const, icon: 'mdi-text-box-edit-outline', title: 'Written answer', text: 'The instructor grades it' },
];
const letter = (i: number) => String.fromCharCode(65 + i);

watch(open, (o) => {
  if (!o) return;
  err.value = '';
  const q = props.question;
  f.value = q
    ? { type: q.type, text: q.text, points: q.points, options: q.options.map((x) => ({ id: x.id, text: x.text, isCorrect: x.isCorrect })) }
    : { type: 'MCQ', text: '', points: 1, options: [{ text: '', isCorrect: true }, { text: '', isCorrect: false }] };
  // A written question changed to multiple choice starts with two empty options.
  if (!f.value.options.length) f.value.options = [{ text: '', isCorrect: true }, { text: '', isCorrect: false }];
  correct.value = Math.max(0, f.value.options.findIndex((x) => x.isCorrect));
});
function points(d: number) {
  f.value.points = Math.min(100, Math.max(1, Math.round(Number(f.value.points) || 1) + d));
}
function addOption() {
  f.value.options.push({ text: '', isCorrect: false });
  const i = f.value.options.length - 1;
  setTimeout(() => document.getElementById(`q-opt-${i}`)?.focus());
}
function removeOption(i: number) {
  f.value.options.splice(i, 1);
  if (correct.value === i) correct.value = 0;
  else if (correct.value > i) correct.value--;
}
function save() {
  err.value = '';
  if (!f.value.text.trim()) return void (err.value = 'Write the question.');
  const pts = Math.round(Number(f.value.points));
  if (!(pts >= 1 && pts <= 100)) return void (err.value = 'Points must be from 1 to 100.');
  if (f.value.type === 'MCQ') {
    const opts = f.value.options.map((o, i) => ({ id: o.id, text: o.text.trim(), isCorrect: i === correct.value }));
    if (opts.length < 2 || opts.some((o) => !o.text)) return void (err.value = 'Fill in every option, at least 2.');
    emit('save', { ...f.value, points: pts, text: f.value.text.trim(), options: opts });
  } else emit('save', { ...f.value, points: pts, text: f.value.text.trim(), options: [] });
}
</script>

<template>
  <v-dialog v-model="open" max-width="680" scrollable>
    <v-card color="surface" class="qe">
      <div class="head">
        <span class="ic" aria-hidden="true"><v-icon :icon="question ? 'mdi-pencil-outline' : 'mdi-help-circle-outline'" size="22" /></span>
        <div class="flex-grow-1">
          <h2 id="qe-h">{{ question ? 'Edit question' : 'New question' }}</h2>
          <p class="sub">Part of the final test of this course.</p>
        </div>
        <v-btn icon="mdi-close" variant="text" size="small" aria-label="Close" @click="open = false" />
      </div>

      <v-card-text class="body">
        <div class="field">
          <span id="qe-type" class="lbl">Question type</span>
          <div class="types" role="radiogroup" aria-labelledby="qe-type">
            <label v-for="t in TYPES" :key="t.value" class="type" :class="{ on: f.type === t.value }">
              <input v-model="f.type" type="radio" name="qe-type" :value="t.value" class="sr-only" />
              <span class="t-ic" aria-hidden="true"><v-icon :icon="t.icon" size="22" /></span>
              <span class="d-flex flex-column">
                <strong>{{ t.title }}</strong>
                <span class="text-caption text-muted">{{ t.text }}</span>
              </span>
              <v-icon v-if="f.type === t.value" icon="mdi-check-circle" size="20" class="tick" aria-hidden="true" />
            </label>
          </div>
        </div>

        <div class="field">
          <label for="qe-text" class="lbl">Question</label>
          <v-textarea id="qe-text" v-model="f.text" rows="3" auto-grow placeholder="Write the question as learners will read it" hide-details :maxlength="2000" />
        </div>

        <div class="field">
          <label for="qe-points" class="lbl">Points</label>
          <div class="stepper">
            <button type="button" aria-label="Fewer points" :disabled="f.points <= 1" @click="points(-1)"><v-icon icon="mdi-minus" size="18" /></button>
            <input id="qe-points" v-model.number="f.points" type="number" min="1" max="100" inputmode="numeric" />
            <button type="button" aria-label="More points" :disabled="f.points >= 100" @click="points(1)"><v-icon icon="mdi-plus" size="18" /></button>
          </div>
        </div>

        <div v-if="f.type === 'MCQ'" class="field">
          <div class="d-flex align-baseline justify-space-between ga-2">
            <span id="qe-opts" class="lbl">Answers</span>
            <span class="text-caption text-muted">Tick the correct one</span>
          </div>
          <div class="opts" role="radiogroup" aria-labelledby="qe-opts">
            <div v-for="(o, i) in f.options" :key="i" class="opt" :class="{ right: correct === i }">
              <label class="mark" :title="correct === i ? 'Correct answer' : 'Mark as correct'">
                <input v-model="correct" type="radio" name="qe-correct" :value="i" class="sr-only" :aria-label="`Answer ${letter(i)} is correct`" />
                <v-icon :icon="correct === i ? 'mdi-check' : ''" size="18" aria-hidden="true" />
                <span v-if="correct !== i" class="letter" aria-hidden="true">{{ letter(i) }}</span>
              </label>
              <input :id="`q-opt-${i}`" v-model="o.text" class="opt-in" :placeholder="`Answer ${letter(i)}`" :aria-label="`Answer ${letter(i)}`" maxlength="500" />
              <span v-if="correct === i" class="pill success">Correct</span>
              <button type="button" class="x" :disabled="f.options.length <= 2" :aria-label="`Remove answer ${letter(i)}`" @click="removeOption(i)">
                <v-icon icon="mdi-trash-can-outline" size="18" />
              </button>
            </div>
          </div>
          <button v-if="f.options.length < MAX_OPTIONS" type="button" class="add" @click="addOption">
            <v-icon icon="mdi-plus" size="18" aria-hidden="true" />Add answer<span class="text-muted">({{ f.options.length }} of {{ MAX_OPTIONS }})</span>
          </button>
        </div>
        <div v-else class="callout">
          <v-icon icon="mdi-information-outline" size="20" aria-hidden="true" />
          <span>Learners type their answer. The instructor gives the points on the Grading page, and the learner gets the result after that.</span>
        </div>

        <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
      </v-card-text>

      <div class="foot">
        <v-btn variant="text" @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="loading" @click="save">{{ question ? 'Save changes' : 'Add question' }}</v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 16px 16px 24px;
  border-bottom: 1px solid var(--ot-border);
}
.ic {
  flex: none;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--ot-accent-tint);
  color: var(--ot-accent-strong);
}
h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
}
.sub {
  margin: 2px 0 0;
  font-size: 13px;
  color: var(--ot-muted);
}
.body {
  display: flex;
  flex-direction: column;
  gap: 22px;
  padding: 22px 24px !important;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lbl {
  font-size: 14px;
  font-weight: 600;
  color: var(--ot-text);
}
.types {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.type {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border: 1.5px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  cursor: pointer;
  transition: border-color var(--ot-transition), background var(--ot-transition);
}
.type:hover {
  border-color: var(--ot-accent);
}
.type.on {
  border-color: var(--ot-accent);
  background: var(--ot-info-bg);
}
.type:has(input:focus-visible),
.mark:has(input:focus-visible) {
  outline: 3px solid var(--ot-accent);
  outline-offset: 2px;
}
.t-ic {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--ot-radius-control);
  background: var(--ot-raised);
  color: var(--ot-text-2);
}
.type.on .t-ic {
  background: var(--ot-accent);
  color: #fff;
}
.tick {
  position: absolute;
  top: 8px;
  right: 8px;
  color: var(--ot-accent);
}
.stepper {
  display: inline-flex;
  align-self: flex-start;
  border: 1px solid var(--ot-border);
  border-radius: var(--ot-radius-control);
  overflow: hidden;
}
.stepper button {
  width: 44px;
  height: 44px;
  border: 0;
  background: var(--ot-raised);
  color: var(--ot-text-2);
  cursor: pointer;
}
.stepper button:disabled {
  opacity: 0.4;
  cursor: default;
}
.stepper input {
  width: 64px;
  border: 0;
  border-inline: 1px solid var(--ot-border);
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  color: var(--ot-text);
  -moz-appearance: textfield;
}
.stepper input::-webkit-inner-spin-button,
.stepper input::-webkit-outer-spin-button {
  -webkit-appearance: none;
}
.stepper input:focus-visible {
  outline: 2px solid var(--ot-accent);
  outline-offset: -2px;
}
.opts {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.opt {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 6px 6px 8px;
  border: 1.5px solid var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: var(--ot-surface);
  transition: border-color var(--ot-transition), background var(--ot-transition);
}
.opt:focus-within {
  border-color: var(--ot-accent);
}
.opt.right {
  border-color: var(--ot-success);
  background: var(--ot-success-bg);
}
.mark {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1.5px solid var(--ot-border);
  border-radius: 50%;
  background: var(--ot-raised);
  color: #fff;
  cursor: pointer;
}
.mark:hover {
  border-color: var(--ot-success);
}
.opt.right .mark {
  border-color: var(--ot-success);
  background: var(--ot-success);
}
.letter {
  position: absolute;
  font-size: 13px;
  font-weight: 700;
  color: var(--ot-text-2);
}
.opt-in {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  font-size: 15px;
  color: var(--ot-text);
  outline: none;
}
.x {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ot-muted);
  cursor: pointer;
}
.x:hover:not(:disabled) {
  background: var(--ot-raised);
  color: var(--ot-danger);
}
.x:disabled {
  opacity: 0.35;
  cursor: default;
}
.add {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 48px;
  border: 1.5px dashed var(--ot-border);
  border-radius: var(--ot-radius-card);
  background: transparent;
  color: var(--ot-accent-strong);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.add:hover {
  border-color: var(--ot-accent);
  background: var(--ot-info-bg);
}
.add .text-muted {
  font-weight: 400;
}
.foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 24px;
  border-top: 1px solid var(--ot-border);
}
@media (max-width: 520px) {
  .types {
    grid-template-columns: 1fr;
  }
  .opt .pill {
    display: none;
  }
  .body {
    padding: 18px 16px !important;
  }
}
</style>
