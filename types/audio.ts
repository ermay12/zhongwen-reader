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
