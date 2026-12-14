import type { CaptureEvent, EventLog } from "./types.ts";

/** Collects capture events; each event is tagged with the scene of the latest `mark`. */
export class EventRecorder {
  private readonly viewport: EventLog["viewport"];
  private readonly fps: number;
  private readonly events: CaptureEvent[] = [];
  private scene: string | undefined;

  constructor(viewport: EventLog["viewport"], fps: number) {
    this.viewport = viewport;
    this.fps = fps;
  }

  mark(scene: string): void {
    this.scene = scene;
  }

  add(e: Omit<CaptureEvent, "scene">): void {
    this.events.push(this.scene === undefined ? { ...e } : { ...e, scene: this.scene });
  }

  finish(duration: number): EventLog {
    const events = [...this.events].sort((a, b) => a.t - b.t);
    return { viewport: { ...this.viewport }, fps: this.fps, duration, events };
  }
}
