Music Visualizer is a TypeScript and Vite site that uses Three.js and the Web Audio API to render audio-reactive graphics in the browser.

The home screen contains the Visualizer track selector and a Music Analyzer upload slide. The side arrows switch between those two sections. They do not change tracks. Select tracks with the artwork cards or the player’s previous and next controls.

Quick start:

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Hosted on Vercel. Try it out here: https://music-visualizer-mocha.vercel.app/

<img width="1205" height="648" alt="Screenshot 2026-08-11 alle 15 33 23" src="https://github.com/user-attachments/assets/60789fcd-6838-417a-8544-51e27c08c843" />

## Music Analyzer

Use either side arrow on the home screen to switch between the Visualizer selector and the **Music Analyzer** upload slide. The slide uses the same heading position and typography as the Visualizer. Choose or drop a local mono or stereo file to open the Analyzer workspace. The handoff uses a fast directional slide animation and honors `prefers-reduced-motion`.

MP3, WAV, FLAC, and OGG support follows the browser decoder. Quick analysis starts automatically after decoding. The waveform, piano roll, and timestamped results can seek the original or either separated preview. Export the complete analysis as JSON, detected notes as MIDI, and either stem as 44.1 kHz, 16-bit PCM WAV.

| Pass | Approach | First-use model download |
| --- | --- | ---: |
| Quick analysis | Hann-windowed STFT, multiband onset autocorrelation, chroma and triad scoring, spectral pitch tracking | None |
| Transcribe notes | [Spotify Basic Pitch v0.4.0 ONNX](https://github.com/spotify/basic-pitch/tree/v0.4.0), Apache-2.0 | 225 KiB |
| Identify instruments | [Google YAMNet ONNX export](https://huggingface.co/audiomagic/yamnet-onnx/tree/f25b741), Apache-2.0, with [AudioSet labels](https://research.google.com/audioset/ontology/index.html), CC BY 4.0 | 16.1 MB |
| Vocal separation | [Deezer Spleeter 2-stem FP16 ONNX export](https://huggingface.co/ADI98211/spleeter-2stems-onnx-fp16/tree/72f3b4af76462a23d6e976c12436df6a38e92916), MIT model distribution, with paired spectral masks and inverse STFT | 39.4 MB |

The DSP pass reuses one FFT per frame for tempo, pitch, chroma, transients, and frequency plots. This keeps Essentia.js and its AGPL dependency out of the site. YIN or pYIN would add a second pitch pass aimed at monophonic inputs. Basic Pitch addresses the higher-value polyphonic case and reuses the shared ONNX runtime. Spleeter was selected over MDX versions with larger or less clearly licensed checkpoints. REPET-SIM separates repetitive material and can misassign looped vocals in electronic music.

The Visualizer and Analyzer load independently. A dedicated worker runs the quick pass, and a separate worker loads [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) (MIT) only for model passes. The WASM asset is about 12.4 MB uncompressed (3.2 MB gzip). WASM runs single-threaded on the default deployment and can use multiple threads when the host enables cross-origin isolation. Models download as static assets from jsDelivr and Hugging Face and are cached where the browser permits. Audio stays in the browser. Workers are terminated on cancellation, completion, file replacement, and navigation. The Analyzer upload slide also handles invalid-file feedback before opening the workspace.

The Analyzer accepts files up to 96 MiB and eight minutes, with a four-minute limit for separation. Separation uses bounded inference windows. Decoding and WAV export need full-track buffers, so phones with limited memory may need shorter clips. Tempo and harmony scores are heuristic, the chord view estimates triads, and transcription is most reliable for clear pitches. Instrument tags and synth descriptions are approximate. Specific effects, filter settings, supersaws, DAWs, plugins, and presets remain undetermined. Spleeter can miss speech and heavily processed vocals, with energy above about 11 kHz kept in the accompaniment.

Run `npm test` for the signal and export tests and `npm run build` for the production bundle. Direct visits to `/analyzer` resolve to the home Analyzer upload slide. A file selected there opens the full Analyzer workspace and begins processing.
