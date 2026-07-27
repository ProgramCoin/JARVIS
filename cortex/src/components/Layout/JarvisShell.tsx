import type { ReactNode } from "react";
import type { CoreConnectionStatus } from "../../types/core";
import CommandBar from "../CommandBar/CommandBar";
import StatusBar from "../StatusBar/StatusBar";

type JarvisShellProps = {
    children: ReactNode;
    coreStatus: CoreConnectionStatus;
    coreVersion?: string;
    onCommand: (command: string) => Promise<void>;
    commandDisabled?: boolean;
};

export default function JarvisShell({
    children,
    coreStatus,
    coreVersion,
    onCommand,
    commandDisabled = false,
}: JarvisShellProps) {
    return (
        <div className="jarvis-shell">
            <StatusBar
                coreStatus={coreStatus}
                coreVersion={coreVersion}
            />

            <main className="jarvis-main">{children}</main>

            <CommandBar
                onCommand={onCommand}
                disabled={commandDisabled}
            />
        </div>
    );
}