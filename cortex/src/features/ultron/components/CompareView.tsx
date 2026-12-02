import { type ReactNode, useEffect, useState } from "react";

import { DecodeText } from "../../../components/Fx/DecodeText";
import { compareProfiles, type ProfileComparison } from "../services/ultronApi";

import { UltronEmblem } from "./UltronEmblem";


// [A3] / [B5] → links to that profile's source 3 / 5
function renderPoint(text: string, comparison: ProfileComparison): ReactNode[] {
    return text.split(/(\[[AB]\d+\])/).map((part, index) => {
        const match = /^\[([AB])(\d+)\]$/.exec(part);

        if (!match) {
            return part;
        }

        const sources = match[1] === "A" ? comparison.sourcesA : comparison.sourcesB;
        const source = sources[match[2]];

        if (!source) {
            return part;
        }

        return (
            <a
                key={index}
                className={`ultron-citation ultron-compare__cite--${match[1].toLowerCase()}`}
                href={source.url}
                target="_blank"
                rel="noreferrer"
                title={`${source.title} — ${source.domain}`}
            >
                {match[1]}
                {match[2]}
            </a>
        );
    });
}


// Two profiles side by side: a summary, where they agree, where they
// differ, and what only one of them covers — every point cited to the
// profile (A or B) and source it came from
export function CompareView({
    profileA,
    profileB,
    onBack,
}: {
    profileA: string;
    profileB: string;
    onBack: () => void;
}) {
    const [comparison, setComparison] = useState<ProfileComparison | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        compareProfiles(profileA, profileB)
            .then((result) => !cancelled && setComparison(result))
            .catch((compareError: unknown) =>
                !cancelled &&
                setError(compareError instanceof Error ? compareError.message : "Comparison failed."),
            );

        return () => {
            cancelled = true;
        };
    }, [profileA, profileB]);

    const sections: [string, keyof ProfileComparison][] = [
        ["Where they agree", "agreements"],
        ["Where they differ", "differences"],
        [`Only in ${comparison?.profileA.subject ?? "A"}`, "onlyA"],
        [`Only in ${comparison?.profileB.subject ?? "B"}`, "onlyB"],
    ];

    return (
        <div className="ultron-compare">
            <div className="ultron-detail__header">
                <button type="button" className="ultron-detail__back" onClick={onBack}>
                    ← Library
                </button>

                <div className="ultron-detail__identity">
                    <UltronEmblem active={!comparison && !error} size={48} />
                    <div>
                        <h2>
                            <DecodeText
                                text={
                                    comparison
                                        ? `${comparison.profileA.subject} vs ${comparison.profileB.subject}`
                                        : "Comparing…"
                                }
                            />
                        </h2>
                        <p>
                            <span className="ultron-compare__tag ultron-compare__tag--a">A</span>
                            {comparison?.profileA.subject}
                            <span className="ultron-compare__tag ultron-compare__tag--b">B</span>
                            {comparison?.profileB.subject}
                        </p>
                    </div>
                </div>
            </div>

            {error && <p className="ultron-progress__error">{error}</p>}

            {!comparison && !error && (
                <p className="ultron-progress__loading">
                    Reading both profiles — this takes a moment on the local model…
                </p>
            )}

            {comparison && (
                <div className="ultron-compare__body">
                    <p className="ultron-compare__summary">{renderPoint(comparison.summary, comparison)}</p>

                    <div className="ultron-compare__grid">
                        {sections.map(([title, key]) => {
                            const points = comparison[key] as string[];

                            return (
                                <section key={key} className="ultron-compare__section">
                                    <h3>{title}</h3>

                                    {points.length === 0 ? (
                                        <p className="ultron-compare__empty">Nothing notable.</p>
                                    ) : (
                                        <ul>
                                            {points.map((point) => (
                                                <li key={point}>{renderPoint(point, comparison)}</li>
                                            ))}
                                        </ul>
                                    )}
                                </section>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
