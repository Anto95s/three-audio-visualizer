import { env, InferenceSession } from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

env.wasm.wasmPaths = { wasm: new URL(wasmUrl, globalThis.location.origin).href };
env.wasm.proxy = false;
env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

export const modelUrls = {
    pitch: 'https://cdn.jsdelivr.net/gh/spotify/basic-pitch@v0.4.0/basic_pitch/saved_models/icassp_2022/nmp.onnx',
    instruments: 'https://huggingface.co/audiomagic/yamnet-onnx/resolve/f25b741/yamnet.onnx',
    vocals: 'https://huggingface.co/ADI98211/spleeter-2stems-onnx-fp16/resolve/72f3b4af76462a23d6e976c12436df6a38e92916/vocals.fp16.onnx',
    accompaniment: 'https://huggingface.co/ADI98211/spleeter-2stems-onnx-fp16/resolve/72f3b4af76462a23d6e976c12436df6a38e92916/accompaniment.fp16.onnx',
};

async function loadModel(url: string) {
    // Cache model assets only. Audio is never put into the cache or sent in a request.
    const cache = await globalThis.caches?.open('music-analyzer-models-v1').catch(() => undefined);
    const cached = await cache?.match(url).catch(() => undefined);
    if (cached) return cached.arrayBuffer();
    let response: Response;
    try {
        response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout?.(120_000) });
        if (!response.ok) throw new Error(String(response.status));
        if (cache) await cache.put(url, response.clone()).catch(() => undefined);
        return await response.arrayBuffer();
    } catch {
        throw new Error('The model download failed. Check your connection and try again.');
    }
}

export async function createSession(url: string) {
    const bytes = await loadModel(url);
    try {
        return await InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'disabled' });
    } catch (error) {
        console.error(error);
        throw new Error('The model could not start on this browser. Check WebAssembly support or try a device with more memory.');
    }
}
