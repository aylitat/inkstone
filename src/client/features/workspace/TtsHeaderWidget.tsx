import { useRef, useState } from 'react';
import { Crosshair, Pause, Play, SlidersHorizontal, Square } from 'lucide-react';
import { IconButton } from '../../components/primitives';
import { Tooltip, useClickOutside } from '../../components/overlay';
import { t } from '../../lib/i18n';
import { ttsPlayer, useTtsPlayer } from '../../lib/tts';

/** Always-visible in-header controls for the global speech player. */
export function TtsHeaderWidget({ noteId, title, content, lang, onLocate }: {
    noteId: string;
    title: string;
    content: string;
    lang: string;
    onLocate: () => void;
}) {
    const state = useTtsPlayer();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    useClickOutside([rootRef, panelRef], settingsOpen, () => setSettingsOpen(false));

    const readingHere = state.status !== 'idle' && state.noteId === noteId;
    const playing = readingHere && state.status === 'playing';
    const start = () => {
        if (readingHere) {
            if (state.status === 'paused') ttsPlayer.resume();
            return;
        }
        ttsPlayer.play(content, { noteId, title, lang });
    };
    return (
        <div ref={rootRef} className="relative flex shrink-0 items-center gap-0.5">
            <Tooltip label={t('tts.play')}>
                <IconButton label={t('tts.play')} size="sm" active={playing} onClick={start}>
                    <Play size={13} />
                </IconButton>
            </Tooltip>
            <Tooltip label={t('tts.pause')}>
                <IconButton label={t('tts.pause')} size="sm" disabled={!playing} onClick={ttsPlayer.pause}>
                    <Pause size={13} />
                </IconButton>
            </Tooltip>
            <Tooltip label={t('tts.stop')}>
                <IconButton label={t('tts.stop')} size="sm" disabled={state.status === 'idle'} onClick={ttsPlayer.stop}>
                    <Square size={12} />
                </IconButton>
            </Tooltip>
            <Tooltip label={t('tts.locate')}>
                <IconButton label={t('tts.locate')} size="sm" disabled={state.status === 'idle'} onClick={onLocate}>
                    <Crosshair size={14} />
                </IconButton>
            </Tooltip>
            <Tooltip label={t('tts.settings')}>
                <IconButton label={t('tts.settings')} size="sm" active={settingsOpen} onClick={() => setSettingsOpen((open) => !open)}>
                    <SlidersHorizontal size={14} />
                </IconButton>
            </Tooltip>
            {settingsOpen && (
                <div ref={panelRef} className="absolute right-0 top-full z-50 mt-1 w-52 rounded-[var(--r-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[0_8px_30px_rgba(0,0,0,0.18)]">
                    <label className="block text-[11px] text-[var(--text-secondary)]">
                        {t('tts.volume')}
                        <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={state.volume}
                            onChange={(event) => ttsPlayer.setVolume(Number(event.target.value))}
                            className="mt-1 w-full accent-[var(--accent)]"
                        />
                    </label>
                    <label className="mt-3 block text-[11px] text-[var(--text-secondary)]">
                        {t('tts.rate')}
                        <input
                            type="range"
                            min={0.5}
                            max={2}
                            step={0.1}
                            value={state.rate}
                            onChange={(event) => ttsPlayer.setRate(Number(event.target.value))}
                            className="mt-1 w-full accent-[var(--accent)]"
                        />
                    </label>
                    <div className="mt-1 text-right text-[10px] tabular text-[var(--text-quaternary)]">
                        {Math.round(state.volume * 100)}% · {state.rate.toFixed(1)}x
                    </div>
                </div>
            )}
        </div>
    );
}
