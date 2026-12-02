import { useEffect, useRef, useState } from "react";

import { AnimatedNumber } from "../../../components/Fx/AnimatedNumber";
import { DecodeText } from "../../../components/Fx/DecodeText";
import { useResearchJob } from "../hooks/useResearchJob";
import { listSubtopics, stopJob } from "../services/ultronApi";
import type { JobStage, SubtopicResult } from "../types/ultron";

import { PlanReview } from "./PlanReview";
import { UltronEmblem } from "./UltronEmblem";


interface ResearchProgressProps {
    jobId: string;
    profileId: string;
    onComplete: (profileId: string) => void;
    onBack: () => void;
}


const STAGE_LABELS: Record<JobStage, string> = {
    planning: "Planning research",
    researching: "Researching subtopics",
    curriculum: "Building curriculum",
    done: "Complete",
};

const NODE_LABELS: Record<SubtopicResult["status"], string> = {
    pending: "Queued",
    searching: "Searching",
    summarizing: "Reading",
    done: "Locked",
    failed: "No sources",
};

const SUBTOPIC_POLL_MS = 3000;
const LOG_LINES = 14;


function formatEventTime(iso: string): string {
    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}


function formatPercent(value: number | null | undefined): string {
    return value === null || value === undefined ? "–" : `${Math.round(value)}%`;
}


function formatCount(value: number | null | undefined): string {
    return value === null || value === undefined ? "–" : String(Math.round(value));
}


// The live research view: every planned subtopic as a node that lights
// up as it's searched, pulses while its sources are read and locks in
// when done; counters that tick up; and a terminal-style activity feed
// where each new line decodes in. Polls the job (useResearchJob) and
// the profile's subtopics, and hands off to the caller once complete.
export function ResearchProgress({
    jobId,
    profileId,
    onComplete,
    onBack,
}: ResearchProgressProps) {
    const { job, error } = useResearchJob(jobId);

    const [isStopping, setIsStopping] = useState(false);
    const [subtopics, setSubtopics] = useState<SubtopicResult[]>([]);
    const logRef = useRef<HTMLDivElement | null>(null);

    const isRunning =
        !job || job.status === "queued" || job.status === "running";

    useEffect(() => {
        if (job?.status === "completed") {
            onComplete(profileId);
        }
    }, [job?.status, profileId, onComplete]);

    // Subtopic statuses for the node map — polled while the job runs,
    // plus one final read once it stops
    useEffect(() => {
        const controller = new AbortController();

        async function load(): Promise<void> {
            try {
                const result = await listSubtopics(profileId, controller.signal);

                if (!controller.signal.aborted) {
                    setSubtopics(result);
                }
            } catch {
                // Transient — the next poll retries
            }
        }

        void load();

        if (!isRunning) {
            return () => controller.abort();
        }

        const interval = window.setInterval(() => void load(), SUBTOPIC_POLL_MS);

        return () => {
            controller.abort();
            window.clearInterval(interval);
        };
    }, [profileId, isRunning]);

    const events = job?.events ?? [];
    const visibleEvents = events.slice(-LOG_LINES);
    const firstVisibleIndex = events.length - visibleEvents.length;

    // Keep the newest line in view
    useEffect(() => {
        logRef.current?.scrollTo({
            top: logRef.current.scrollHeight,
            behavior: "smooth",
        });
    }, [events.length]);

    async function handleStop(): Promise<void> {
        if (isStopping) {
            return;
        }

        setIsStopping(true);

        try {
            await stopJob(jobId);
        } catch (stopError) {
            console.error("Unable to stop research:", stopError);
            setIsStopping(false);
        }
    }

    const jobRunning = job?.status === "queued" || job?.status === "running";
    const stopRequested = isStopping || job?.cancelRequested === true;

    return (
        <div className="ultron-progress">
            <div className="ultron-progress__header">
                <div className="ultron-progress__identity">
                    <UltronEmblem active={jobRunning} size={64} />

                    <div>
                        <h2>
                            <DecodeText text="Research in progress" />
                        </h2>

                        <p className="ultron-progress__stage">
                            {job
                                ? job.awaitingReview
                                    ? "Waiting for your approval"
                                    : job.kind === "refresh"
                                        ? "Refreshing — looking for new sources"
                                        : STAGE_LABELS[job.stage]
                                : "Connecting…"}
                        </p>
                    </div>
                </div>

                <div className="ultron-progress__actions">
                    {jobRunning && (
                        <button
                            type="button"
                            className="ultron-progress__stop"
                            onClick={handleStop}
                            disabled={stopRequested}
                        >
                            {stopRequested ? "Stopping…" : "Stop research"}
                        </button>
                    )}

                    <button
                        type="button"
                        className="ultron-progress__back"
                        onClick={onBack}
                    >
                        Back to library
                    </button>
                </div>
            </div>

            {error && <p className="ultron-progress__error">{error}</p>}

            {job && (
                <>
                    <div className="ultron-progress__metrics">
                        <div>
                            <span>Progress</span>
                            <AnimatedNumber
                                className="ultron-progress__metric-value"
                                value={job.progressPercent}
                                format={formatPercent}
                            />
                        </div>

                        <div>
                            <span>Sources read</span>
                            <AnimatedNumber
                                className="ultron-progress__metric-value"
                                value={job.sourceCount}
                                format={formatCount}
                            />
                        </div>

                        <div>
                            <span>Subtopics</span>
                            <strong className="ultron-progress__metric-value">
                                {job.subtopicsCompleted} / {job.subtopicsTotal || "–"}
                            </strong>
                        </div>

                        <div>
                            <span>Status</span>
                            <strong
                                className={`ultron-progress__metric-value ultron-indicator ultron-indicator--${job.status}`}
                            >
                                {job.status}
                            </strong>
                        </div>
                    </div>

                    <div className="ultron-progress__bar">
                        <div
                            className="ultron-progress__bar-fill"
                            style={{ width: `${job.progressPercent}%` }}
                        />
                    </div>

                    {job.status === "failed" && (
                        <p className="ultron-progress__error">
                            {job.error ?? "Research failed."}
                        </p>
                    )}

                    {job.awaitingReview && subtopics.length > 0 && (
                        <PlanReview
                            key={job.id}
                            profileId={profileId}
                            jobId={jobId}
                            subtopics={subtopics}
                        />
                    )}

                    <div
                        className="ultron-progress__grid"
                        hidden={job.awaitingReview}
                    >
                        <section className="ultron-progress__map" aria-label="Subtopics">
                            <div className="ultron-progress__panel-heading">
                                Research map
                            </div>

                            {subtopics.length === 0 ? (
                                <p className="ultron-progress__log-empty">
                                    Planning subtopics…
                                </p>
                            ) : (
                                <ol className="ultron-nodes">
                                    {subtopics.map((subtopic) => (
                                        <li
                                            key={subtopic.id}
                                            className={`ultron-node ultron-node--${subtopic.status}`}
                                        >
                                            <span className="ultron-node__marker" aria-hidden="true">
                                                {(subtopic.ordinal + 1).toString().padStart(2, "0")}
                                            </span>

                                            <span className="ultron-node__text">
                                                <span className="ultron-node__title">
                                                    {subtopic.title}
                                                </span>

                                                <span className="ultron-node__state">
                                                    {NODE_LABELS[subtopic.status]}
                                                    {subtopic.sourceIds.length > 0 &&
                                                        ` · ${subtopic.sourceIds.length} sources`}
                                                </span>
                                            </span>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </section>

                        <section className="ultron-progress__log" aria-label="Activity">
                            <div className="ultron-progress__panel-heading">
                                Activity feed
                            </div>

                            <div className="ultron-progress__log-lines" ref={logRef}>
                                {visibleEvents.length === 0 && (
                                    <p className="ultron-progress__log-empty">
                                        Starting up…
                                    </p>
                                )}

                                {visibleEvents.map((event, offset) => (
                                    <div
                                        key={firstVisibleIndex + offset}
                                        className={`ultron-progress__log-entry ultron-progress__log-entry--${event.level}`}
                                    >
                                        <span>{formatEventTime(event.at)}</span>
                                        <DecodeText text={event.message} />
                                    </div>
                                ))}

                                {jobRunning && (
                                    <div className="ultron-progress__cursor" aria-hidden="true">
                                        ▍
                                    </div>
                                )}
                            </div>
                        </section>
                    </div>
                </>
            )}

            {!job && !error && (
                <p className="ultron-progress__loading">Connecting…</p>
            )}
        </div>
    );
}
