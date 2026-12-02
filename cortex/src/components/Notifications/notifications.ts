import { createContext, useContext } from "react";


export type NotificationTone = "info" | "success" | "warning" | "error";


export type NotificationInput = {
    title: string;
    message?: string;
    tone?: NotificationTone;
};


export type Notification = Required<Omit<NotificationInput, "message">> & {
    id: number;
    message?: string;
};


export type Notify = (notification: NotificationInput) => void;


export const NotificationContext = createContext<Notify>(() => {
    // No provider mounted — notifications are silently dropped
});


// Post a pop-up notification from anywhere under NotificationProvider
export function useNotify(): Notify {
    return useContext(NotificationContext);
}
