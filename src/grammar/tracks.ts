// Curated learning paths across the curriculum. A track only orders existing lessons and
// adds track-specific notes; its content lives in src/grammar/tracks/*.json.
import type { Example } from './types';
import speakingJson from './tracks/speaking.json';

export interface TrackStep {
  lessonId: string;
  /** Why this topic matters for the track (Uzbek) */
  whyUz: string;
  /** Ready-made phrases that use the grammar, to say out loud */
  phrases: Example[];
  /** A short spoken task (Uzbek) */
  taskUz: string;
}

export interface TrackStage {
  id: string;
  title: string;
  titleUz: string;
  steps: TrackStep[];
}

export interface Track {
  id: string;
  title: string;
  titleUz: string;
  introUz: string;
  stages: TrackStage[];
  tipsUz: string[];
}

export const SPEAKING_TRACK = speakingJson as Track;

export const speakingSteps: TrackStep[] = SPEAKING_TRACK.stages.flatMap((s) => s.steps);
export const speakingLessonIds = new Set(speakingSteps.map((s) => s.lessonId));
