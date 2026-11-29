import { Fragment, Slice } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';

// Leave the native shortcut intact so Chromium supplies clipboardData synchronously.
// Keeping this flag inside the editor avoids intercepting paste in settings or titles.
export function plainTextPasteEvents() {
  let requested = false;
  return {
    keydown(_view, event) {
      requested = (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey
        && (event.code === 'KeyV' || event.key.toLowerCase() === 'v');
      return false;
    },
    keyup() { requested = false; return false; },
    blur() { requested = false; return false; },
    paste(view, event) {
      const plain = requested || event.shiftKey;
      requested = false;
      if (!plain || !view.editable || !event.clipboardData) return false;
      event.preventDefault();
      const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
      if (!text) return true;
      const { schema, selection, storedMarks } = view.state;
      let tr = closeHistory(view.state.tr);
      if (selection.$from.parent.type.spec.code) {
        tr.insertText(text);
      } else {
        const marks = storedMarks || selection.$from.marks();
        const paragraphs = text.split('\n').map(line => schema.nodes.paragraph.create(
          null, line ? schema.text(line, marks) : null,
        ));
        tr.replaceSelection(new Slice(Fragment.fromArray(paragraphs), 1, 1));
      }
      // No HTML parser or Markdown paste rules: punctuation stays literal text.
      view.dispatch(tr.scrollIntoView());
      view.dispatch(closeHistory(view.state.tr));
      return true;
    },
  };
}
