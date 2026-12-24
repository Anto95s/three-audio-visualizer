export const analyzerAccept = '.mp3,.wav,.flac,.ogg,.oga,.opus,audio/mpeg,audio/wav,audio/flac,audio/ogg';
export const analyzerFileSupport = 'MP3, WAV, FLAC or OGG · Up to 96 MB and 8 minutes';

export function analyzerUploadError(file: File) {
    if (!/\.(mp3|wav|flac|ogg|oga|opus)$/i.test(file.name) && !file.type.startsWith('audio/')) {
        return 'Choose an MP3, WAV, FLAC or OGG file.';
    }
    if (!file.size || file.size > 96 * 1024 * 1024) return 'Choose a non-empty audio file under 96 MB.';
}
