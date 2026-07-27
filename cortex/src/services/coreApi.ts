import type {
    ChatResponse,
    CoreHealth,
} from "../types/core";

const CORE_API_URL =
    import.meta.env.VITE_CORE_API_URL ?? "http://localhost:9000";

export async function getCoreHealth(
    signal?: AbortSignal,
): Promise<CoreHealth> {
    const response = await fetch(`${CORE_API_URL}/health`, {
        method: "GET",
        headers: {
            Accept: "application/json",
        },
        signal,
    });

    if (!response.ok) {
        throw new Error(
            `Core health check failed with status ${response.status}`,
        );
    }

    const data: unknown = await response.json();

    if (
        typeof data !== "object" ||
        data === null ||
        !("status" in data) ||
        data.status !== "online" ||
        !("system" in data) ||
        typeof data.system !== "string" ||
        !("version" in data) ||
        typeof data.version !== "string"
    ) {
        throw new Error("Core returned an invalid health response");
    }

    return {
        status: data.status,
        system: data.system,
        version: data.version,
    };
}

export async function sendChatCommand(
    message: string,
): Promise<ChatResponse> {
    const response = await fetch(`${CORE_API_URL}/chat`, {
        method: "POST",
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            message,
        }),
    });

    if (!response.ok) {
        let errorMessage = `Core returned status ${response.status}`;

        try {
            const errorData: unknown = await response.json();

            if (
                typeof errorData === "object" &&
                errorData !== null &&
                "detail" in errorData &&
                typeof errorData.detail === "string"
            ) {
                errorMessage = errorData.detail;
            }
        } catch {
            // Use the default error message.
        }

        throw new Error(errorMessage);
    }

    const data: unknown = await response.json();

    if (
        typeof data !== "object" ||
        data === null ||
        !("response" in data) ||
        typeof data.response !== "string"
    ) {
        throw new Error("Core returned an invalid chat response");
    }

    return {
        response: data.response,
    };
}