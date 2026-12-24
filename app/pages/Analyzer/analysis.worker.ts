import { analyze } from './analyze';
import { waveform } from './signal';
import type { Reply, Request } from './types';

self.onmessage = ({ data }: MessageEvent<Request>) => {
    const send = (reply: Reply, transfer: Transferable[] = []) => self.postMessage(reply, { transfer });
    try {
        if (data.makeWaveform) {
            const peaks = waveform(data.channels);
            send({ type: 'waveform', peaks }, [peaks.buffer]);
        }
        const result = analyze(data.channels, data.rate, (fraction, label) => send({ type: 'progress', fraction, label }));
        send({ type: 'analysis', result });
    } catch (error) {
        console.error(error);
        send({ type: 'error', message: 'Audio analysis failed. Try a shorter mono or stereo file.' });
    }
};
