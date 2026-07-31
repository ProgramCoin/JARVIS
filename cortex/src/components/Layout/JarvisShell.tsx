import type { ReactNode } from "react";
import type { CoreConnectionStatus, SystemStats } from "../../types/core";
import StatusBar from "../StatusBar/StatusBar";

type JarvisShellProps = {
    children: ReactNode;
    coreStatus: CoreConnectionStatus;
    coreVersion?: string;
    systemStats: SystemStats | null;
    isTelemetryOpen: boolean;
    onToggleTelemetry: () => void;
};

export default function JarvisShell({
    children,
    coreStatus,
    coreVersion,
    systemStats,
    isTelemetryOpen,
    onToggleTelemetry,
}: JarvisShellProps) {
    return (
        <div className="jarvis-shell">
            <div
                className="jarvis-shell__edge-glow"
                aria-hidden="true"
            />

            <StatusBar
                coreStatus={coreStatus}
                coreVersion={coreVersion}
                systemStats={systemStats}
                isTelemetryOpen={isTelemetryOpen}
                onToggleTelemetry={onToggleTelemetry}
            />

            <main className="jarvis-main">{children}</main>
        </div>
    );
}
