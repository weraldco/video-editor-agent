// Shared data shapes. Coordinates are viewport CSS pixels; times are seconds.

export interface TimedWord {
  id?: string;
  text: string;
  start: number;
  end: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export type CaptureEventType = "goto" | "click" | "type" | "press" | "scroll" | "hover";

export interface CaptureEvent {
  t: number;
  type: CaptureEventType;
  scene?: string;
  point?: Point;
  box?: Box;
  label?: string;
  text?: string;
  end?: number;
  url?: string;
}

export interface EventLog {
  viewport: { w: number; h: number; scale: number };
  fps: number;
  duration: number;
  events: CaptureEvent[];
}

export interface Take {
  audioPath: string;
  duration: number;
  words: TimedWord[];
}
