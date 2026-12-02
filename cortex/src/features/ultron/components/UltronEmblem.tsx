// Ultron's emblem — its counterpart to Jarvis's core. An angular outer
// ring of eight machined segments, a counter-rotating inner triangle and
// a glowing centre. At rest it turns slowly and breathes; while Ultron is
// working (research running, a question being answered) the ring spins
// up and the centre pulses.
export function UltronEmblem({
    active = false,
    size = 56,
}: {
    active?: boolean;
    size?: number;
}) {
    const segments = Array.from({ length: 8 }, (_unused, index) => index * 45);

    return (
        <svg
            className={[
                "ultron-emblem",
                active ? "ultron-emblem--active" : "",
            ].join(" ")}
            width={size}
            height={size}
            viewBox="0 0 100 100"
            aria-hidden="true"
        >
            <defs>
                <radialGradient id="ultron-emblem-core">
                    <stop offset="0%" stopColor="#ffd9a8" />
                    <stop offset="45%" stopColor="#ff8c09" />
                    <stop offset="100%" stopColor="#ff8c09" stopOpacity="0" />
                </radialGradient>

                <linearGradient id="ultron-emblem-steel" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#f2f4f7" />
                    <stop offset="55%" stopColor="#9aa1a9" />
                    <stop offset="100%" stopColor="#d7dbe0" />
                </linearGradient>
            </defs>

            {/* outer ring — eight angular segments with gaps */}
            <g className="ultron-emblem__ring">
                {segments.map((angle) => (
                    <path
                        key={angle}
                        d="M50 4 L62 6.5 L59 13 L50 11 L41 13 L38 6.5 Z"
                        fill="url(#ultron-emblem-steel)"
                        transform={`rotate(${angle} 50 50)`}
                    />
                ))}
            </g>

            {/* thin orange track inside the ring */}
            <circle
                className="ultron-emblem__track"
                cx="50"
                cy="50"
                r="33"
                fill="none"
                stroke="#ff8c09"
                strokeWidth="1.2"
                strokeDasharray="6 4"
            />

            {/* counter-rotating triangle */}
            <g className="ultron-emblem__triangle">
                <path
                    d="M50 26 L71 62 L29 62 Z"
                    fill="none"
                    stroke="url(#ultron-emblem-steel)"
                    strokeWidth="3"
                    strokeLinejoin="miter"
                />
            </g>

            <circle
                className="ultron-emblem__core"
                cx="50"
                cy="50"
                r="13"
                fill="url(#ultron-emblem-core)"
            />
            <circle cx="50" cy="50" r="3.2" fill="#fff4e6" />
        </svg>
    );
}
