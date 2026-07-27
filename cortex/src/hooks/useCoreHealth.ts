import { useEffect, useState } from "react";
import { getCoreHealth } from "../services/coreApi";
import type {
    CoreConnectionStatus,
    CoreHealth,
} from "../types/core";

type UseCoreHealthResult = {
    status: CoreConnectionStatus;
    health: CoreHealth | null;
};

export function useCoreHealth(): UseCoreHealthResult {
    const [status, setStatus] =
        useState<CoreConnectionStatus>("checking");

    const [health, setHealth] = useState<CoreHealth | null>(null);

    useEffect(() => {
        const controller = new AbortController();

        async function checkCore(): Promise<void> {
            try {
                const result = await getCoreHealth(controller.signal);

                setHealth(result);
                setStatus("online");
            } catch (error) {
                if (controller.signal.aborted) {
                    return;
                }

                console.error("Unable to reach JARVIS Core:", error);
                setHealth(null);
                setStatus("offline");
            }
        }

        void checkCore();

        return () => {
            controller.abort();
        };
    }, []);

    return {
        status,
        health,
    };
}