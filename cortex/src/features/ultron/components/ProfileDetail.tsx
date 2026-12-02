import { useState } from "react";

import { DecodeText } from "../../../components/Fx/DecodeText";
import { usePersistentState } from "../../../hooks/usePersistentState";
import { exportUrl, setRefreshSchedule } from "../services/ultronApi";

import { AddSourceControls } from "./AddSourceControls";
import { CurriculumView } from "./CurriculumView";
import { QuestionAnswer } from "./QuestionAnswer";
import { ResearchWindows } from "./ResearchWindows";
import { SourceList } from "./SourceList";
import { SourceNetwork } from "./SourceNetwork";
import { UltronEmblem } from "./UltronEmblem";

import { useProfileDetail } from "../hooks/useProfileDetail";


interface ProfileDetailProps {
    profileId: string;
    onBack: () => void;
    onResume: (profileId: string) => Promise<void>;
    onRefresh: (profileId: string) => Promise<void>;
}


type DetailTab = "research" | "curriculum" | "sources" | "ask";


// A completed expertise profile: per-subtopic research windows,
// curriculum, sources, and retrieval-based Q&A, all backed by
// useProfileDetail
export function ProfileDetail({
    profileId,
    onBack,
    onResume,
    onRefresh,
}: ProfileDetailProps) {
    // Bumped after a document/link is added, to reload the profile
    const [version, setVersion] = useState(0);
    const [notice, setNotice] = useState<string | null>(null);

    const { profile, sources, subtopics, curriculum, isLoading, error } =
        useProfileDetail(profileId, version);

    // Remembered per profile / across sessions
    const [activeTab, setActiveTab] = usePersistentState<DetailTab>(
        `ultron.tab.${profileId}`,
        "research",
    );
    const [highlightedSourceId, setHighlightedSourceId] = useState<
        string | null
    >(null);
    const [isResuming, setIsResuming] = useState(false);
    const [isAsking, setIsAsking] = useState(false);
    const [sourceView, setSourceView] = usePersistentState<"list" | "network">(
        "ultron.sourceView",
        "list",
    );
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [refreshDays, setRefreshDays] = useState<number | null>(null);

    async function handleRefresh(): Promise<void> {
        if (isRefreshing) {
            return;
        }

        setIsRefreshing(true);

        try {
            await onRefresh(profileId);
        } catch (refreshError) {
            console.error("Unable to refresh research:", refreshError);
            setIsRefreshing(false);
        }
    }

    async function handleScheduleChange(days: number): Promise<void> {
        setRefreshDays(days);

        try {
            await setRefreshSchedule(profileId, days);
        } catch (scheduleError) {
            console.error("Unable to save refresh schedule:", scheduleError);
            setRefreshDays(null);
        }
    }

    async function handleExportMarkdown(): Promise<void> {
        const response = await fetch(exportUrl(profileId, "md"));
        const blob = await response.blob();
        const link = document.createElement("a");

        link.href = URL.createObjectURL(blob);
        link.download = `${(profile?.subject ?? "ultron-research")
            .replace(/[^a-z0-9]+/gi, "-")
            .toLowerCase()}.md`;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    function handleCitationClick(sourceId: string): void {
        setActiveTab("sources");
        setSourceView("list");
        setHighlightedSourceId(sourceId);
    }

    async function handleResume(): Promise<void> {
        if (isResuming) {
            return;
        }

        setIsResuming(true);

        try {
            await onResume(profileId);
        } catch (resumeError) {
            console.error("Unable to resume research:", resumeError);
            setIsResuming(false);
        }
    }

    const pending = profile?.pendingSubtopicCount ?? 0;

    return (
        <div className="ultron-detail">
            <div className="ultron-detail__header">
                <button
                    type="button"
                    className="ultron-detail__back"
                    onClick={onBack}
                >
                    ← Library
                </button>

                {profile && (
                    <div className="ultron-detail__identity">
                        <UltronEmblem active={isAsking} size={48} />

                        <div>
                            <h2>
                                <DecodeText text={profile.subject} />
                            </h2>
                            <p>{profile.goal}</p>
                        </div>
                    </div>
                )}

                {profile && profile.status === "ready" && (
                    <div className="ultron-detail__actions">
                        <button
                            type="button"
                            className="ultron-detail__resume"
                            onClick={handleResume}
                            disabled={isResuming}
                        >
                            {isResuming
                                ? "Resuming…"
                                : pending > 0
                                    ? `Resume (${pending} left)`
                                    : "Research further"}
                        </button>

                        <button
                            type="button"
                            className="ultron-detail__resume"
                            onClick={handleRefresh}
                            disabled={isRefreshing}
                            title="Search again for new sources and update the write-ups"
                        >
                            {isRefreshing ? "Refreshing…" : "Refresh now"}
                        </button>

                        <label className="ultron-detail__schedule">
                            <span>Auto-refresh</span>
                            <select
                                value={refreshDays ?? profile.refreshDays}
                                onChange={(event) =>
                                    void handleScheduleChange(Number(event.target.value))
                                }
                            >
                                <option value={0}>Off</option>
                                <option value={7}>Weekly</option>
                                <option value={30}>Monthly</option>
                                <option value={90}>Quarterly</option>
                            </select>
                        </label>

                        <AddSourceControls
                            profileId={profileId}
                            onAdded={(message) => {
                                setNotice(message);
                                setVersion((current) => current + 1);
                            }}
                        />

                        <div className="ultron-detail__export">
                            <button
                                type="button"
                                className="ultron-detail__resume"
                                onClick={() => void handleExportMarkdown()}
                                title="Download as Markdown"
                            >
                                Export .md
                            </button>
                            <a
                                className="ultron-detail__resume"
                                href={exportUrl(profileId, "html")}
                                target="_blank"
                                rel="noreferrer"
                                title="Open a printable page — choose Save as PDF"
                            >
                                Print / PDF
                            </a>
                        </div>
                    </div>
                )}
            </div>

            {notice && (
                <p className="ultron-detail__message ultron-detail__notice">
                    {notice}
                    <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
                        ×
                    </button>
                </p>
            )}

            {isLoading && (
                <p className="ultron-detail__message">Loading...</p>
            )}

            {error && (
                <p className="ultron-detail__message ultron-detail__message--error">
                    {error}
                </p>
            )}

            {profile && (
                <>
                    <div className="ultron-detail__tabs">
                        <button
                            type="button"
                            className={[
                                "ultron-detail__tab",
                                activeTab === "research"
                                    ? "ultron-detail__tab--active"
                                    : "",
                            ].join(" ")}
                            onClick={() => setActiveTab("research")}
                        >
                            Research ({subtopics.length})
                        </button>

                        <button
                            type="button"
                            className={[
                                "ultron-detail__tab",
                                activeTab === "curriculum"
                                    ? "ultron-detail__tab--active"
                                    : "",
                            ].join(" ")}
                            onClick={() => setActiveTab("curriculum")}
                        >
                            Curriculum
                        </button>

                        <button
                            type="button"
                            className={[
                                "ultron-detail__tab",
                                activeTab === "sources"
                                    ? "ultron-detail__tab--active"
                                    : "",
                            ].join(" ")}
                            onClick={() => setActiveTab("sources")}
                        >
                            Sources ({sources.length})
                        </button>

                        <button
                            type="button"
                            className={[
                                "ultron-detail__tab",
                                activeTab === "ask"
                                    ? "ultron-detail__tab--active"
                                    : "",
                            ].join(" ")}
                            onClick={() => setActiveTab("ask")}
                        >
                            Ask
                        </button>
                    </div>

                    <div className="ultron-detail__body">
                        {activeTab === "research" && (
                            <ResearchWindows
                                key={profileId}
                                profileId={profileId}
                                subtopics={subtopics}
                                sources={sources}
                            />
                        )}

                        {activeTab === "curriculum" && (
                            <CurriculumView
                                profileId={profileId}
                                curriculum={curriculum}
                                sources={sources}
                            />
                        )}

                        {activeTab === "sources" && (
                            <div className="ultron-source-view">
                                <div
                                    className="ultron-source-view__switch"
                                    role="tablist"
                                    aria-label="Source view"
                                >
                                    {(["list", "network"] as const).map((view) => (
                                        <button
                                            key={view}
                                            type="button"
                                            role="tab"
                                            aria-selected={sourceView === view}
                                            className={[
                                                "ultron-source-view__option",
                                                sourceView === view
                                                    ? "ultron-source-view__option--active"
                                                    : "",
                                            ].join(" ")}
                                            onClick={() => setSourceView(view)}
                                        >
                                            {view === "list" ? "List" : "Network"}
                                        </button>
                                    ))}
                                </div>

                                {sourceView === "list" ? (
                                    <SourceList
                                        sources={sources}
                                        highlightedSourceId={highlightedSourceId}
                                    />
                                ) : (
                                    <SourceNetwork
                                        subject={profile.subject}
                                        subtopics={subtopics}
                                        sources={sources}
                                    />
                                )}
                            </div>
                        )}

                        {activeTab === "ask" && (
                            <QuestionAnswer
                                profileId={profileId}
                                sourceCount={sources.length}
                                onCitationClick={handleCitationClick}
                                onBusyChange={setIsAsking}
                            />
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
