import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import type { TtsRange } from '../lib/tts';

export const setTtsHighlight = StateEffect.define<TtsRange | null>();

const activeSentence = Decoration.mark({ class: 'cm-tts-active' });

/** Highlights the sentence currently being spoken by the global TTS player. */
export const ttsHighlight: Extension = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(decorations, transaction) {
        let next = decorations.map(transaction.changes);
        for (const effect of transaction.effects) {
            if (!effect.is(setTtsHighlight)) continue;
            const range = effect.value;
            next = range && range.to > range.from
                ? Decoration.set([
                    activeSentence.range(
                        Math.max(0, Math.min(range.from, transaction.state.doc.length)),
                        Math.max(0, Math.min(range.to, transaction.state.doc.length)),
                    ),
                ])
                : Decoration.none;
        }
        return next;
    },
    provide: (field) => EditorView.decorations.from(field),
});
