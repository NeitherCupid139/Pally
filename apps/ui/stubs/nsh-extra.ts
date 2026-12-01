// Minimal stand-in for nsh-extra's Speech API. The gallery's voice demo keeps
// its shape; speech is unavailable in this development-only copy.
export interface SpeechResult {
	text: string;
}

export interface SpeechEnd {
	text?: string;
	error?: string;
}

export interface SpeechSession {
	on(event: "result", listener: (result: SpeechResult) => void): void;
	on(event: "end", listener: (end: SpeechEnd) => void): void;
	stop(): void;
	abort(): void;
	dispose(): void;
}

export const Speech = {
	available: async () => false,
	start: (_options?: { interim?: boolean }): SpeechSession => ({
		on: () => {},
		stop: () => {},
		abort: () => {},
		dispose: () => {},
	}),
};
