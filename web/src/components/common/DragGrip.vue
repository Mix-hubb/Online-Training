<script setup lang="ts">
// The handle used with useSortable: a 44px button. Drag it, or focus it and press the up / down arrow keys.
defineProps<{ name: string; sortKey: string }>();
</script>

<template>
  <button type="button" class="drag-grip" :data-sort-grip="sortKey" :aria-label="`Reorder ${name}. Drag, or use the up and down arrow keys.`" title="Drag to reorder">
    <v-icon icon="mdi-drag-vertical" size="22" />
  </button>
</template>

<style scoped>
.drag-grip {
  flex: none;
  width: var(--ot-control-h);
  height: var(--ot-control-h);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--ot-radius-control);
  background: none;
  cursor: grab;
  color: var(--ot-muted);
  touch-action: none;
  user-select: none;
  transition: background var(--ot-transition), color var(--ot-transition);
}
.drag-grip:hover,
.drag-grip:focus-visible {
  background: var(--ot-accent-hover);
  color: var(--ot-accent-strong);
}
.drag-grip:focus-visible {
  outline: 2px solid var(--ot-accent);
  outline-offset: 1px;
}
.drag-grip:active {
  cursor: grabbing;
}
</style>
