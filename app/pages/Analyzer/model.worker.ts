import { classify, transcribe } from './recognize';
import { separate } from './separate';
import type { Progress, Reply, Request } from './types';

self.onmessage = async ({ data }: MessageEvent<Request>) => {
    const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
    const progress: Progress = (fraction, label) => send({ type: 'progress', fraction, label });
    try {
        if (data.task === 'transcribe') send({ type: 'notes', notes: await transcribe(data.channels, data.rate, progress) });
        if (data.task === 'classify') send({ type: 'instruments', instruments: await classify(data.channels, data.rate, progress) });
        if (data.task === 'separate') {
            const stems = await separate(data.channels, data.rate, progress);
            send({ type: 'stems', stems }, Object.values(stems).flatMap(stem => [stem.wav, stem.peaks.buffer]));
        }
    } catch (error) {
        console.error(error);
        send({ type: 'error', message: error instanceof Error ? error.message : 'The model could not finish on this device.' });
    }
};
