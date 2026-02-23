let debugMessagesEnabled = false;

export const setDebugMessagesEnabled = (enabled: boolean): void => {
    debugMessagesEnabled = enabled;
};

export const logDebug = (...args: unknown[]): void => {
    if (!debugMessagesEnabled) {
        return;
    }
    console.debug(...args);
};

export const logWarn = (...args: unknown[]): void => {
    if (!debugMessagesEnabled) {
        return;
    }
    console.warn(...args);
};

export const logError = (...args: unknown[]): void => {
    if (!debugMessagesEnabled) {
        return;
    }
    console.error(...args);
};
