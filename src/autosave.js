// One queue per open project. Only the latest revision can acknowledge edits.
export class Autosave {
  constructor(write, report) {
    this.write = write;
    this.report = report;
    this.revision = 0;
    this.pending = Promise.resolve();
  }

  schedule() {
    this.cancelTimer();
    this.report("saving");
    this.timer = setTimeout(() => this.flush(), 350);
  }

  cancelTimer() {
    clearTimeout(this.timer);
    this.revision++;
  }

  flush() {
    this.cancelTimer();
    const revision = this.revision;
    this.report("saving");
    this.pending = this.pending.then(async () => {
      try {
        await this.write();
        if (revision !== this.revision) return false;
        this.report("saved");
        return true;
      } catch (error) {
        if (revision === this.revision) this.report("failed", error);
        return false;
      }
    });
    return this.pending;
  }
}
