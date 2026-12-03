// Live progress of a run, sent to the popup with chrome.runtime.sendMessage
// (the page code runs in the isolated world of the tab, like a content
// script). Without a run id, or with the popup closed, nothing is sent.

export const PROGRESS_MESSAGE = 'pos-demo-progress';

export class Progress {
    constructor(runId = null) {
        this.runId = runId;
        this.total = 1;
        this.done = 0;
        this.task = '';
    }

    get percent() {
        return Math.min(100, Math.round((this.done / Math.max(this.total, 1)) * 100));
    }

    send(extra = {}) {
        if (!this.runId) return;
        try {
            const sent = globalThis.chrome?.runtime?.sendMessage?.({
                type: PROGRESS_MESSAGE,
                runId: this.runId,
                percent: this.percent,
                task: this.task,
                ...extra,
            });
            sent?.catch?.(() => {}); // popup closed: the run goes on
        } catch {
            // extension reloaded: the run goes on
        }
    }

    /** The task being executed now, shown on the load button. */
    step(task) {
        this.task = task;
        this.send();
    }

    /** One step (a record, or the module install) is finished. */
    advance() {
        this.done++;
        this.send();
    }

    /** A new log line, shown live in the popup. */
    line(entry) {
        this.send({ line: entry });
    }
}
