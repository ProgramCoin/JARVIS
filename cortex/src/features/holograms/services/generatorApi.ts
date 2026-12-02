import { CORE_API_URL } from "../../../services/apiBase";

// Hologram generator controls — relayed by the Core to jarvis-3d (see
// core/holograms/generator_routes.py and hologram-service/generator.py)

const API_BASE_URL = CORE_API_URL;


export type GeneratorConfig = {
    endpointUrl: string;
    userId: string;
    studioName: string;
    teamspace: string;
    owner: string;
    // Secrets are never returned — only whether one is saved
    endpointKeySet: boolean;
    accountKeySet: boolean;
};


export type GeneratorStatus = {
    endpoint: {
        reachable: boolean;
        latencyMs?: number;
        detail: string;
    };
    config: GeneratorConfig;
    // Lightning account credentials + Studio name are saved
    canControlStudio: boolean;
    studioStatus: string | null;
    studioError: string | null;
    operation: {
        phase: "idle" | "starting" | "launching" | "loading" | "ready" | "stopping" | "stopped" | "error";
        message: string;
    };
};


async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${API_BASE_URL}/hologram-generator${path}`, {
        ...init,
        headers: {
            Accept: "application/json",
            ...(init?.body ? { "Content-Type": "application/json" } : {}),
        },
    });

    if (!response.ok) {
        let message = `Generator request failed (${response.status}).`;

        try {
            const body = await response.json();

            if (typeof body?.detail === "string") {
                message = body.detail;
            }
        } catch {
            // Keep the default message
        }

        throw new Error(message);
    }

    return (await response.json()) as T;
}


export function getGeneratorStatus(): Promise<GeneratorStatus> {
    return request<GeneratorStatus>("/status");
}


export function updateGeneratorConfig(
    config: Partial<Record<string, string>>,
): Promise<GeneratorConfig> {
    return request<GeneratorConfig>("/config", {
        method: "PUT",
        body: JSON.stringify(config),
    });
}


export function startGeneratorStudio(): Promise<unknown> {
    return request("/studio/start", { method: "POST" });
}


export function stopGeneratorStudio(): Promise<unknown> {
    return request("/studio/stop", { method: "POST" });
}
