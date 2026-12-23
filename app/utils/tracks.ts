const baneCover = "/tracks/bane/bane.jpeg";
const elysiumCover = "/tracks/elysium/elysium.jpg";
const moneyMouthCover = "/tracks/moneyMouth/moneyMusic.jpeg";

export const tracklist = [
    {
        title: "Money Mouth",
        albumCover: moneyMouthCover,
        audioSrc: "/tracks/moneyMouth/moneyMouth.mp3",
    },
    {
        title: "Bane",
        albumCover: baneCover,
        audioSrc: "/tracks/bane/bane.mp3",
    },
    {
        title: "Elysium",
        albumCover: elysiumCover,
        audioSrc: "/tracks/elysium/elysium.mp3",
    }
];

export type Track = (typeof tracklist)[number];

let localCover: string | undefined;

export function addLocalTracks(files: FileList) {
    const added: Track[] = [];
    for (const file of files) {
        if (!file.type.startsWith("audio/") &&
            !/\.(mp3|wav|m4a|aac|ogg|opus|flac|aiff?|weba|mp4)$/i.test(file.name)) continue;

        // Object URLs belong to this document and are released when it unloads.
        added.push({
            title: file.name.replace(/\.[^.]+$/, "") || file.name,
            albumCover: localCover ??= createLocalCover(),
            audioSrc: URL.createObjectURL(file),
        });
    }
    tracklist.push(...added);
    return added;
}

function createLocalCover() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 512, 512);
    gradient.addColorStop(0, "#504c7a");
    gradient.addColorStop(1, "#161725");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 512);
    for (let radius = 30; radius < 237; radius += 12) {
        context.beginPath();
        context.arc(256, 256, radius, 0, Math.PI * 2);
        context.strokeStyle = radius % 24 === 6 ? "#d2b7ff80" : "#c2aaff32";
        context.lineWidth = 2;
        context.stroke();
    }
    context.beginPath();
    context.arc(256, 256, 41, 0, Math.PI * 2);
    context.fillStyle = "#cab7fa";
    context.fill();
    context.beginPath();
    context.arc(256, 256, 8, 0, Math.PI * 2);
    context.fillStyle = "#242339";
    context.fill();
    return canvas.toDataURL();
}
