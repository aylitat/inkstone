import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { IconButton } from '../../components/primitives';
import { t } from '../../lib/i18n';
import { ttsPlayer, useTtsPlayer } from '../../lib/tts';

/** Renders the single global speech control; it stays mounted across note switches. */
export function TtsPlayerBar() {
    const state = useTtsPlayer();
    if (state.status === 'idle') return null;
    const playing = state.status === 'playing';
    const action = playing ? t('tts.pause') : t('tts.resume');
    return (
        <div
            role="region"
            aria-label={t('tts.player_label')}
            className="fixed bottom-16 left-1/2 z-50 flex w-[min(440px,calc(100vw-24px))] -translate-x-1/2 items-center gap-2 rounded-[var(--r-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 shadow-[0_8px_30px_rgba(0,0,0,0.18)] md:bottom-4"
        >
            <Volume2 size={14} className="shrink-0 text-[var(--accent)]" />
            <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium text-[var(--text-primary)]" title={state.title}>
                    {state.title || t('tts.now_reading')}
                </div>
                <div className="mt-1 h-0.5 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                    <div className="h-full bg-[var(--accent)]" style={{ width: `${Math.round(state.progress * 100)}%` }} />
                </div>
            </div>
            <IconButton label={action} size="sm" onClick={ttsPlayer.toggle}>
                {playing ? <Pause size={14} /> : <Play size={14} />}
            </IconButton>
            <IconButton label={t('tts.stop')} size="sm" onClick={ttsPlayer.stop}>
                <Square size={13} />
            </IconButton>
        </div>
    );
}
