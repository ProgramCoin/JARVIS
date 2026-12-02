import { useCallback, useEffect, useRef, useState } from "react";

import { usePersistentState } from "../../hooks/usePersistentState";
import { getTelemetryHistory, type HistoryPoint } from "../../services/personalApi";

import "./telemetry-history.css";


type Range = "1h" | "24h" | "7d";

type Series = {
    key: keyof HistoryPoint;
    label: string;
    color: string;
};

// Categorical slots 1-4 of the dataviz reference palette's dark steps,
// validated (scripts/validate_palette.js) against this panel's surface
// #050f18: all checks pass, worst adjacent CVD ΔE 11.1. Fixed order —
// a series keeps its colour in every chart and range.
const BLUE = "#338ced";
const ORANGE = "#e76624";
const AQUA = "#00a888";
const YELLOW = "#d28e05";

const UTILIZATION: Series[] = [
    { key: "cpu", label: "CPU", color: BLUE },
    { key: "mem", label: "RAM", color: ORANGE },
    { key: "gpu", label: "GPU 1", color: AQUA },
    { key: "gpu0", label: "GPU 0", color: YELLOW },
];

const TEMPERATURE: Series[] = [{ key: "gpu_temp", label: "GPU temp", color: BLUE }];

const NETWORK: Series[] = [
    { key: "net_down", label: "Download", color: BLUE },
    { key: "net_up", label: "Upload", color: ORANGE },
];

const REFRESH_MS = 60_000;
const HEIGHT = 150;
const MARGIN = { top: 10, right: 64, bottom: 22, left: 40 };


function formatRate(bytes: number): string {
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB/s`;
    if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(0)} KB/s`;
    return `${Math.round(bytes)} B/s`;
}


function formatTime(iso: string, range: Range): string {
    const date = new Date(iso);

    return range === "7d"
        ? date.toLocaleDateString([], { weekday: "short", hour: "numeric" })
        : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}


// One line chart: a single y-axis, thin 2px lines (gaps where there was
// no data), recessive grid, a legend for 2+ series plus direct labels at
// the line ends, and a crosshair + tooltip on hover.
function LineChart({
    title,
    points,
    series,
    yMax,
    format,
    range,
}: {
    title: string;
    points: HistoryPoint[];
    series: Series[];
    yMax: number;
    format: (value: number) => string;
    range: Range;
}) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const [width, setWidth] = useState(600);
    const [hover, setHover] = useState<number | null>(null);

    useEffect(() => {
        const element = wrapperRef.current;

        if (!element) {
            return;
        }

        const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const plotWidth = Math.max(100, width - MARGIN.left - MARGIN.right);
    const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
    const count = points.length;

    const x = (index: number) =>
        MARGIN.left + (count <= 1 ? 0 : (index / (count - 1)) * plotWidth);
    const y = (value: number) =>
        MARGIN.top + plotHeight - (Math.min(value, yMax) / yMax) * plotHeight;

    function pathFor(key: keyof HistoryPoint): string {
        let path = "";
        let drawing = false;

        points.forEach((point, index) => {
            const value = point[key] as number | null;

            if (value === null || value === undefined) {
                drawing = false;
                return;
            }

            path += `${drawing ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
            drawing = true;
        });

        return path;
    }

    // Direct labels at each line's last value, nudged apart so they don't collide
    const endLabels = series
        .map((item) => {
            for (let index = count - 1; index >= 0; index -= 1) {
                const value = points[index][item.key] as number | null;

                if (value !== null && value !== undefined) {
                    return { ...item, y: y(value) };
                }
            }

            return null;
        })
        .filter((item): item is Series & { y: number } => item !== null)
        .sort((a, b) => a.y - b.y);

    for (let index = 1; index < endLabels.length; index += 1) {
        endLabels[index].y = Math.max(endLabels[index].y, endLabels[index - 1].y + 12);
    }

    const ticks = [0, 0.5, 1].map((fraction) => fraction * yMax);
    const timeTicks = count > 1 ? [0, Math.floor((count - 1) / 2), count - 1] : [];

    function handleMove(event: React.PointerEvent<SVGRectElement>): void {
        const box = event.currentTarget.getBoundingClientRect();
        const fraction = (event.clientX - box.left) / box.width;
        setHover(Math.max(0, Math.min(count - 1, Math.round(fraction * (count - 1)))));
    }

    const hovered = hover !== null ? points[hover] : null;

    return (
        <figure className="history-chart" ref={wrapperRef}>
            <figcaption className="history-chart__title">
                {title}

                {series.length >= 2 && (
                    <span className="history-chart__legend">
                        {series.map((item) => (
                            <span key={item.key}>
                                <i style={{ background: item.color }} aria-hidden="true" />
                                {item.label}
                            </span>
                        ))}
                    </span>
                )}
            </figcaption>

            <svg width={width} height={HEIGHT} role="img" aria-label={`${title} over time`}>
                {ticks.map((tick) => (
                    <g key={tick}>
                        <line
                            className="history-chart__grid"
                            x1={MARGIN.left}
                            x2={MARGIN.left + plotWidth}
                            y1={y(tick)}
                            y2={y(tick)}
                        />
                        <text className="history-chart__tick" x={MARGIN.left - 6} y={y(tick)} textAnchor="end" dominantBaseline="middle">
                            {format(tick)}
                        </text>
                    </g>
                ))}

                {timeTicks.map((index) => (
                    <text
                        key={index}
                        className="history-chart__tick"
                        x={x(index)}
                        y={HEIGHT - 6}
                        textAnchor={index === 0 ? "start" : index === count - 1 ? "end" : "middle"}
                    >
                        {formatTime(points[index].ts, range)}
                    </text>
                ))}

                {series.map((item) => (
                    <path
                        key={item.key}
                        d={pathFor(item.key)}
                        fill="none"
                        stroke={item.color}
                        strokeWidth={2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                ))}

                {endLabels.map((item) => (
                    <text
                        key={item.key}
                        className="history-chart__end-label"
                        x={MARGIN.left + plotWidth + 6}
                        y={item.y}
                        dominantBaseline="middle"
                    >
                        <tspan fill={item.color}>●</tspan> {item.label}
                    </text>
                ))}

                {hovered && hover !== null && (
                    <g pointerEvents="none">
                        <line
                            className="history-chart__crosshair"
                            x1={x(hover)}
                            x2={x(hover)}
                            y1={MARGIN.top}
                            y2={MARGIN.top + plotHeight}
                        />
                        {series.map((item) => {
                            const value = hovered[item.key] as number | null;

                            return value === null || value === undefined ? null : (
                                <circle
                                    key={item.key}
                                    cx={x(hover)}
                                    cy={y(value)}
                                    r={4}
                                    fill={item.color}
                                    stroke="#050f18"
                                    strokeWidth={2}
                                />
                            );
                        })}
                    </g>
                )}

                {/* Hit area bigger than the lines */}
                <rect
                    x={MARGIN.left}
                    y={0}
                    width={plotWidth}
                    height={HEIGHT}
                    fill="transparent"
                    onPointerMove={handleMove}
                    onPointerLeave={() => setHover(null)}
                />
            </svg>

            {hovered && hover !== null && (
                <div
                    className="history-chart__tooltip"
                    style={{
                        left: Math.min(x(hover) + 12, width - 170),
                    }}
                >
                    <strong>{formatTime(hovered.ts, range)}</strong>
                    {series.map((item) => {
                        const value = hovered[item.key] as number | null;

                        return (
                            <span key={item.key}>
                                <i style={{ background: item.color }} aria-hidden="true" />
                                {item.label}: {value === null || value === undefined ? "—" : format(value)}
                            </span>
                        );
                    })}
                </div>
            )}
        </figure>
    );
}


// History panel for the telemetry page: utilization, GPU temperature and
// network over the last hour / day / week, from the per-minute samples
// the Core records. Each measure gets its own chart (never two y-axes).
// A table view gives the same numbers without the charts.
export function TelemetryHistory() {
    const [range, setRange] = usePersistentState<Range>("telemetry.historyRange", "24h");
    const [points, setPoints] = useState<HistoryPoint[]>([]);
    const [showTable, setShowTable] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const result = await getTelemetryHistory(range);
            setPoints(result.points);
            setError(null);
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : "History unavailable.");
        }
    }, [range]);

    useEffect(() => {
        const first = window.setTimeout(() => void load(), 0);
        const interval = window.setInterval(() => void load(), REFRESH_MS);

        return () => {
            window.clearTimeout(first);
            window.clearInterval(interval);
        };
    }, [load]);

    const hasData = points.some((point) => point.cpu !== null);
    const maxTemp = Math.max(90, ...points.map((point) => point.gpu_temp ?? 0));
    const maxRate = Math.max(
        1e5,
        ...points.map((point) => Math.max(point.net_up ?? 0, point.net_down ?? 0)),
    );

    return (
        <section className="telemetry-panel telemetry-panel--history">
            <header className="telemetry-panel__header">
                <span>History</span>

                <div className="history__controls">
                    {(["1h", "24h", "7d"] as const).map((value) => (
                        <button
                            key={value}
                            type="button"
                            className={range === value ? "is-active" : ""}
                            onClick={() => setRange(value)}
                            aria-pressed={range === value}
                        >
                            {value}
                        </button>
                    ))}

                    <button
                        type="button"
                        onClick={() => setShowTable((current) => !current)}
                        aria-pressed={showTable}
                    >
                        {showTable ? "Charts" : "Table"}
                    </button>
                </div>
            </header>

            <div className="history__body">
                {error && <p className="history__empty">{error}</p>}

                {!error && !hasData && (
                    <p className="history__empty">
                        Collecting history — the Core records a sample every minute.
                    </p>
                )}

                {hasData && !showTable && (
                    <div className="history__charts">
                        <LineChart
                            title="Utilization (%)"
                            points={points}
                            series={UTILIZATION}
                            yMax={100}
                            format={(value) => `${Math.round(value)}%`}
                            range={range}
                        />
                        <LineChart
                            title="GPU temperature (°C)"
                            points={points}
                            series={TEMPERATURE}
                            yMax={Math.ceil(maxTemp / 10) * 10}
                            format={(value) => `${Math.round(value)}°`}
                            range={range}
                        />
                        <LineChart
                            title="Network"
                            points={points}
                            series={NETWORK}
                            yMax={maxRate}
                            format={formatRate}
                            range={range}
                        />
                    </div>
                )}

                {hasData && showTable && (
                    <div className="history__table-wrap">
                        <table className="history__table">
                            <thead>
                                <tr>
                                    <th>Time</th>
                                    <th>CPU</th>
                                    <th>RAM</th>
                                    <th>GPU 1</th>
                                    <th>GPU 0</th>
                                    <th>GPU °C</th>
                                    <th>Down</th>
                                    <th>Up</th>
                                </tr>
                            </thead>
                            <tbody>
                                {[...points].reverse().filter((point) => point.cpu !== null).map((point) => (
                                    <tr key={point.ts}>
                                        <td>{formatTime(point.ts, range)}</td>
                                        <td>{point.cpu === null ? "—" : `${Math.round(point.cpu)}%`}</td>
                                        <td>{point.mem === null ? "—" : `${Math.round(point.mem)}%`}</td>
                                        <td>{point.gpu === null ? "—" : `${Math.round(point.gpu)}%`}</td>
                                        <td>{point.gpu0 === null ? "—" : `${Math.round(point.gpu0)}%`}</td>
                                        <td>{point.gpu_temp === null ? "—" : Math.round(point.gpu_temp)}</td>
                                        <td>{point.net_down === null ? "—" : formatRate(point.net_down)}</td>
                                        <td>{point.net_up === null ? "—" : formatRate(point.net_up)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </section>
    );
}
