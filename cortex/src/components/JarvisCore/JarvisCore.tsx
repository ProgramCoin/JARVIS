export type JarvisState =
    | "offline"
    | "idle"
    | "listening"
    | "thinking"
    | "speaking"
    | "executing";

type JarvisCoreProps = {
    state?: JarvisState;
    message?: string;
};

export default function JarvisCore({
    state = "idle",
    message = "Awaiting your command.",
}: JarvisCoreProps) {
    return (
        <section className="jarvis-core-section">
            <div className="jarvis-core" data-state={state}>
                <div
                    className="jarvis-core__ring jarvis-core__ring--outer"
                    aria-hidden="true"
                />
                <div
                    className="jarvis-core__ring jarvis-core__ring--middle"
                    aria-hidden="true"
                />
                <div
                    className="jarvis-core__ring jarvis-core__ring--inner"
                    aria-hidden="true"
                />

                <div className="jarvis-core__center">
                    <p className="jarvis-core__name">J.A.R.V.I.S.</p>
                </div>
            </div>

            <div className="jarvis-state">
                <div className="jarvis-state__status">
                    <span
                        className="jarvis-state__indicator"
                        aria-hidden="true"
                    />
                    <span>{state}</span>
                </div>

                <p className="jarvis-state__message">{message}</p>
            </div>
        </section>
    );
}