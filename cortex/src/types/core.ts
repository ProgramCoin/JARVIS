export type CoreHealth = {
    status: "online";
    system: string;
    version: string;
};

export type CoreConnectionStatus =
    | "checking"
    | "online"
    | "offline";

export type ChatResponse = {
    response: string;
};