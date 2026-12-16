export interface SentenceAudioRange {
  startSeconds: number;
  endSeconds: number;
}

export interface StoryAudio {
  storyId: string;
  /** Local `file://` URI to the mp3 on device. */
  audioPath: string;
  durationSeconds: number;
  sentenceTimestamps: SentenceAudioRange[];
  voiceId: string;
  createdAt: number;
}

/** Narration recorded ahead of time and shipped inside the app. */
export interface BundledNarration {
  /** Metro asset id of the recording. */
  source: number;
  sentenceTimestamps: SentenceAudioRange[];
  voiceId: string;
  /** Identifies the story text it was recorded from; see scripts/narrate-stories.mjs. */
  textHash: string;
}

/** What playback needs, wherever the recording came from. */
export interface PlayableAudio {
  source: string | number;
  sentenceTimestamps: SentenceAudioRange[];
}
