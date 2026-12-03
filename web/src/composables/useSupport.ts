// Opens the support bubble (components/chat/SupportBubble.vue) from anywhere.
import { ref } from 'vue';

const open = ref(false);
/** Text to put in the message box, for example the order number. */
const draft = ref('');
/** A conversation to show, for example from a notification. */
const threadId = ref<string | null>(null);

export function useSupport() {
  return {
    open,
    draft,
    threadId,
    show(text = '', thread: string | null = null) {
      draft.value = text;
      threadId.value = thread;
      open.value = true;
    },
  };
}
