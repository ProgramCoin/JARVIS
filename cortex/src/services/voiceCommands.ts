import type { Depth } from "../features/ultron/types/ultron";

import {
    nextSpotifyTrack,
    pauseSpotify,
    playSpotify,
    previousSpotifyTrack,
} from "./spotifyApi";


// The bag of existing Mission Control actions (Home.tsx already has all
// of these — this is a router in front of them, not new action plumbing)
// a matched voice command may call
export type VoiceCommandContext = {
    openMap: () => void;
    openUltron: () => void;
    openTelemetry: () => void;
    openHolograms: () => void;
    closeFeature: () => void;
    openChat: () => void;
    sleepInterface: () => void;

    // JARVIS's own background music (not Spotify)
    stopMusic: () => void;
    resumeMusic: () => void;

    // Start an Ultron research profile in the background
    startResearch: (subject: string, depth: Depth) => Promise<void>;

    // Show and read the morning briefing
    briefing: () => void;
};


type VoiceCommand = {
    test: (transcript: string) => boolean;
    run: (ctx: VoiceCommandContext, transcript: string) => void | Promise<void>;

    // Spoken back once the command runs — empty skips speaking (the UI
    // transition itself is confirmation enough). A function builds it
    // from what was said.
    ack: string | ((transcript: string) => string);
};


// "Ultron, research turbo sizing for a GR86", "start a deep research on
// photosynthesis", "do quick research about tide pools". Requires the
// command shape at the start, so a question like "what does my research
// say about…" still goes to chat (which can search the research itself).
const RESEARCH_COMMAND =
    /^(?:(?:hey\s+)?(?:ultron|jarvis)[,.]?\s+)?(?:please\s+|can you\s+|could you\s+)?(?:start|do|run|begin|kick off)?\s*(?:an?\s+)?(quick|overview|standard|deep|in-depth|thorough)?\s*research\s+(?:on|about|into|for)?\s*(.+?)[.?!]*$/;

const DEPTH_WORDS: Record<string, Depth> = {
    quick: "overview",
    overview: "overview",
    standard: "standard",
    deep: "deep",
    "in-depth": "deep",
    thorough: "deep",
};

const DEPTH_LABELS: Record<Depth, string> = {
    overview: "a quick",
    standard: "standard",
    deep: "deep",
};


function parseResearch(transcript: string): { subject: string; depth: Depth } | null {
    if (/\bmy research\b/.test(transcript)) {
        return null;
    }

    const match = RESEARCH_COMMAND.exec(transcript.trim());

    if (!match || match[2].trim().length < 3) {
        return null;
    }

    return {
        subject: match[2].trim(),
        depth: DEPTH_WORDS[match[1] ?? ""] ?? "standard",
    };
}


// Ordered list of known commands, matched against the lowercased final
// transcript — first match wins. Deliberately a fixed list rather than
// LLM-driven intent parsing: the backend has no function-calling layer
// today, and a small local model routing actions would be slower and
// less reliable than matching the app's actual, finite action surface.
// Anything that doesn't match falls through to the normal chat pipeline
// (see useVoiceControl.ts), so JARVIS can still be asked/told anything —
// this table only fast-paths the app's existing UI actions.
export const VOICE_COMMANDS: VoiceCommand[] = [
    {
        test: (t) => /^(good morning|morning)\b|\b(briefing|brief me|morning report|catch me up)\b/.test(t),
        run: (ctx) => ctx.briefing(),
        // The briefing reads itself out
        ack: "",
    },
    {
        test: (t) => parseResearch(t) !== null,
        run: (ctx, t) => {
            const research = parseResearch(t)!;
            return ctx.startResearch(research.subject, research.depth);
        },
        ack: (t) => {
            const research = parseResearch(t)!;
            return `Starting ${DEPTH_LABELS[research.depth]} research on ${research.subject}. I'll let you know when it's done.`;
        },
    },
    {
        test: (t) => /\b(open|show|go to)\b.*\bmaps?\b/.test(t),
        run: (ctx) => ctx.openMap(),
        ack: "Opening the map.",
    },
    {
        test: (t) => /\b(open|show|go to)\b.*\bultron\b/.test(t),
        run: (ctx) => ctx.openUltron(),
        ack: "Opening Ultron.",
    },
    {
        test: (t) => /\b(open|show|go to)\b.*\b(system|telemetry|status)\b/.test(t),
        run: (ctx) => ctx.openTelemetry(),
        ack: "Opening system telemetry.",
    },
    {
        test: (t) => /\b(open|show|go to)\b.*\bhologram/.test(t),
        run: (ctx) => ctx.openHolograms(),
        ack: "Opening holograms.",
    },
    {
        test: (t) => /\bopen chat\b/.test(t),
        run: (ctx) => ctx.openChat(),
        ack: "Opening chat.",
    },
    {
        test: (t) => /\b(go home|close (this|it)|back to (home|dashboard))\b/.test(t),
        run: (ctx) => ctx.closeFeature(),
        ack: "Going home.",
    },
    {
        test: (t) => /\b(stand by|go to sleep|power down)\b/.test(t) || /^sleep\b/.test(t),
        run: (ctx) => ctx.sleepInterface(),
        ack: "Standing by.",
    },
    // Background music — checked before the bare "pause"/"play" Spotify
    // commands below, so anything mentioning "music" lands here
    {
        test: (t) =>
            /\b(stop|pause|mute|kill|silence|cut|turn off|shut off)\b.*\bmusic\b/.test(t) ||
            /\bmusic\b.*\b(off|stop)\b/.test(t),
        run: (ctx) => ctx.stopMusic(),
        ack: "Music stopped.",
    },
    {
        test: (t) =>
            /\b(resume|play|start|unmute|unpause|restart|turn on|bring back)\b.*\bmusic\b/.test(t) ||
            /\bmusic\b.*\b(on|back)\b/.test(t),
        run: (ctx) => ctx.resumeMusic(),
        ack: "Resuming the music.",
    },
    {
        test: (t) => /\bpause\b/.test(t),
        run: () => pauseSpotify(),
        ack: "Paused.",
    },
    {
        test: (t) => /\b(next|skip)\b/.test(t),
        run: () => nextSpotifyTrack(),
        ack: "Skipping.",
    },
    {
        test: (t) => /\b(previous|last) track\b|\bgo back\b/.test(t),
        run: () => previousSpotifyTrack(),
        ack: "Playing the previous track.",
    },
    {
        test: (t) => /\bplay\b/.test(t),
        run: () => playSpotify(),
        ack: "Playing.",
    },
];


// Finds the first command whose pattern matches the given transcript
export function matchVoiceCommand(transcript: string): VoiceCommand | null {
    return VOICE_COMMANDS.find((command) => command.test(transcript)) ?? null;
}
