import { useSyncExternalStore } from 'react';

export type TtsStatus = 'idle' | 'playing' | 'paused';

export interface TtsRange {
    from: number;
    to: number;
}

export interface TtsState {
    status: TtsStatus;
    noteId: string | null;
    title: string;
    progress: number;
    supported: boolean;
    volume: number;
    rate: number;
    highlight: TtsRange | null;
}

interface SpeechChunk {
    from: number;
    to: number;
    text: string;
}

interface SpeakRequest {
    noteId: string;
    title: string;
    lang: string;
    source: string;
    chunks: SpeechChunk[];
}

const MAX_CHUNK_CHARS = 180;
const BOUNDARY_RE = /[.!?。！？；;\n]/g;
const SENTENCE_BOUNDARY = /[.!?。！？；;\n]/;

/** Masks non-spoken Markdown so speech offsets map exactly onto source offsets. */
function maskMarkdown(content: string): string {
    const out = content.split('');
    const blank = (from: number, to: number) => {
        for (let i = Math.max(0, from); i < Math.min(out.length, to); i += 1) out[i] = ' ';
    };
    const blankMatches = (pattern: RegExp) => {
        for (const match of content.matchAll(pattern)) blank(match.index ?? 0, (match.index ?? 0) + match[0].length);
    };
    blankMatches(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/gm);
    blankMatches(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm);
    blankMatches(/^ {0,3}(?:[-*_][ \t]*){3,}$/gm);
    blankMatches(/^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm);
    blankMatches(/^\[\^[^\]]+\]:[^\n]*/gm);
    blankMatches(/^ {0,3}#{1,6}[ \t]+/gm);
    blankMatches(/^[ \t]{0,3}>[ \t]?/gm);
    blankMatches(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/gm);
    blankMatches(/^[ \t]*[-*+][ \t]+/gm);
    blankMatches(/^[ \t]*\d+[.)][ \t]+/gm);
    blankMatches(/<[^>]{1,300}>/g);
    blankMatches(/\[\^[^\]]+\]/g);
    blankMatches(/\*{1,3}|_{1,3}|~~|==/g);
    blankMatches(/\$+/g);
    blankMatches(/`+/g);
    for (let i = 0; i < out.length; i += 1) {
        if (out[i] === '|') out[i] = ',';
    }
    const keepLabel = (pattern: RegExp, offset: number) => {
        for (const match of content.matchAll(pattern)) {
            const at = match.index ?? 0;
            blank(at, at + match[0].length);
            const label = match[1] ?? '';
            for (let i = 0; i < label.length && at + offset + i < out.length; i += 1) out[at + offset + i] = label[i]!;
        }
    };
    keepLabel(/!\[([^\]]*)\]\([^)]*\)/g, 2);
    keepLabel(/\[([^\]]*)\]\([^)]*\)/g, 1);
    for (const match of content.matchAll(/\[\[([^[\]|]+)(?:\|([^[\]]+))?\]\]/g)) {
        const at = match.index ?? 0;
        blank(at, at + match[0].length);
        const label = match[2] ?? match[1] ?? '';
        for (let i = 0; i < label.length && at + 2 + i < out.length; i += 1) out[at + 2 + i] = label[i]!;
    }
    return out.join('');
}

/** Splits text into offset-preserving chunks at sentence boundaries. */
function splitForSpeech(text: string, maxChars: number): SpeechChunk[] {
    const chunks: SpeechChunk[] = [];
    let chunkStart = 0;
    const flush = (to: number) => {
        if (to > chunkStart && text.slice(chunkStart, to).trim()) chunks.push({ from: chunkStart, to, text: text.slice(chunkStart, to) });
        chunkStart = to;
    };
    BOUNDARY_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = BOUNDARY_RE.exec(text))) {
        const end = match.index + 1;
        if (end - chunkStart >= maxChars) flush(end);
    }
    if (text.length > chunkStart) flush(text.length);
    const result: SpeechChunk[] = [];
    for (const chunk of chunks) {
        if (chunk.to - chunk.from <= maxChars) {
            result.push(chunk);
            continue;
        }
        for (let from = chunk.from; from < chunk.to; from += maxChars) {
            const to = Math.min(from + maxChars, chunk.to);
            result.push({ from, to, text: text.slice(from, to) });
        }
    }
    return result;
}

/** Finds the sentence range around a source offset for live highlighting. */
function sentenceRange(text: string, index: number): TtsRange {
    const at = Math.max(0, Math.min(index, text.length));
    let start = 0;
    for (let i = at; i >= 0; i -= 1) {
        if (SENTENCE_BOUNDARY.test(text[i] ?? '')) {
            start = i + 1;
            break;
        }
    }
    let end = text.length;
    for (let i = at; i < text.length; i += 1) {
        if (SENTENCE_BOUNDARY.test(text[i] ?? '')) {
            end = i + 1;
            break;
        }
    }
    while (start < end && /\s/.test(text[start] ?? '')) start += 1;
    while (end > start && /\s/.test(text[end - 1] ?? '')) end -= 1;
    if (end <= start) return { from: Math.min(at, text.length), to: Math.min(at + 1, text.length) };
    return { from: start, to: Math.min(end, start + 200) };
}

/** Owns speech synthesis state outside React so playback survives note and view changes. */
class TtsPlayer {
    private synth: SpeechSynthesis | null = null;
    private listeners = new Set<() => void>();
    private snapshot: TtsState = {
        status: 'idle',
        noteId: null,
        title: '',
        progress: 0,
        supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
        volume: 1,
        rate: 1,
        highlight: null,
    };
    private request: SpeakRequest | null = null;
    private chunkIndex = 0;
    private session = 0;
    private utterance: SpeechSynthesisUtterance | null = null;

    constructor() {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) this.synth = window.speechSynthesis;
    }

    /** Returns the cached immutable snapshot required by useSyncExternalStore. */
    getSnapshot = (): TtsState => this.snapshot;

    /** Registers a listener that is called whenever playback state changes. */
    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener) };
    };

    /** Reports whether the current browser exposes the Web Speech synthesis API. */
    isSupported = (): boolean => this.synth !== null;

    /** Starts speaking a note; the queue lives here, not in any component. */
    play = (markdown: string, options: { noteId: string; title: string; lang?: string }): void => {
        if (!this.synth) return;
        const source = maskMarkdown(markdown);
        const chunks = splitForSpeech(source, MAX_CHUNK_CHARS);
        if (!chunks.length) return;
        this.cancelCurrent();
        const lang = options.lang ?? (typeof navigator !== 'undefined' ? navigator.language : 'en-US');
        this.request = { noteId: options.noteId, title: options.title, lang, source, chunks };
        this.chunkIndex = 0;
        this.emit({
            status: 'playing', noteId: options.noteId, title: options.title, progress: 0,
            supported: true, volume: this.snapshot.volume, rate: this.snapshot.rate,
            highlight: sentenceRange(source, chunks[0]!.from),
        });
        this.speakNext();
    };

    /** Pauses the active utterance without discarding the remaining queue. */
    pause = (): void => {
        if (!this.synth || this.snapshot.status !== 'playing') return;
        this.synth.pause();
        this.emit({ ...this.snapshot, status: 'paused' });
    };

    /** Resumes an utterance that was previously paused. */
    resume = (): void => {
        if (!this.synth || this.snapshot.status !== 'paused') return;
        this.synth.resume();
        this.emit({ ...this.snapshot, status: 'playing' });
    };

    /** Toggles between paused and playing for the active utterance. */
    toggle = (): void => {
        if (this.snapshot.status === 'playing') this.pause();
        else if (this.snapshot.status === 'paused') this.resume();
    };

    /** Stops playback, clears the queue, and hides the global player. */
    stop = (): void => {
        this.cancelCurrent();
        this.request = null;
        this.chunkIndex = 0;
        this.emit({ ...this.snapshot, status: 'idle', noteId: null, title: '', progress: 0, highlight: null });
    };

    /** Applies a new volume to the state and the active utterance. */
    setVolume = (volume: number): void => {
        const next = Math.max(0, Math.min(1, volume));
        if (this.utterance) this.utterance.volume = next;
        this.emit({ ...this.snapshot, volume: next });
    };

    /** Applies a new speaking rate to the state and the active utterance. */
    setRate = (rate: number): void => {
        const next = Math.max(0.5, Math.min(2, rate));
        if (this.utterance) this.utterance.rate = next;
        this.emit({ ...this.snapshot, rate: next });
    };

    private cancelCurrent = (): void => {
        this.session += 1;
        this.utterance = null;
        if (!this.synth) return;
        this.synth.cancel();
        // Chrome can stay paused after cancel, which would block the next speak call.
        this.synth.resume();
    };

    private speakNext = (): void => {
        const request = this.request;
        if (!request || !this.synth) return;
        const chunk = request.chunks[this.chunkIndex];
        if (!chunk) {
            this.stop();
            return;
        }
        const session = this.session;
        const utterance = new SpeechSynthesisUtterance(chunk.text);
        utterance.lang = request.lang;
        utterance.volume = this.snapshot.volume;
        utterance.rate = this.snapshot.rate;
        this.utterance = utterance;
        const update = (index: number) => {
            if (session !== this.session) return;
            const next = sentenceRange(request.source, index);
            const current = this.snapshot.highlight;
            const same = current?.from === next.from && current?.to === next.to;
            const progress = index / Math.max(1, request.source.length);
            if (same && Math.abs(this.snapshot.progress - progress) < 0.005) return;
            this.emit({ ...this.snapshot, highlight: same ? current : next, progress: Math.min(1, progress) });
        };
        utterance.onstart = () => update(chunk.from);
        utterance.onboundary = (event) => update(Math.min(chunk.to, chunk.from + (event.charIndex || 0)));
        utterance.onend = () => {
            if (session !== this.session) return;
            this.chunkIndex += 1;
            this.speakNext();
        };
        utterance.onerror = (event) => {
            if (session !== this.session) return;
            if (event.error === 'interrupted' || event.error === 'canceled') return;
            this.stop();
        };
        this.synth.speak(utterance);
    };

    private emit = (next: TtsState): void => {
        this.snapshot = next;
        this.listeners.forEach((listener) => listener());
    };
}

/** Returns the offset-preserving speech text used by the preview highlighter. */
export function toSpeechText(markdown: string): string {
    return maskMarkdown(markdown);
}

export const ttsPlayer = new TtsPlayer();

/** Subscribes React components to the global player state. */
export function useTtsPlayer(): TtsState {
    return useSyncExternalStore(ttsPlayer.subscribe, ttsPlayer.getSnapshot, ttsPlayer.getSnapshot);
}
