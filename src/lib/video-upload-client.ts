
import { cmsTokenFromCookie } from './cms-media';
import { remotePosterUrl, mediaPosterKey } from './video-poster.mjs';

export function isHevcRisk(file: File) {
  return /\.mov$/i.test(file.name) || file.type === 'video/quicktime';
}

export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

async function putSigned(uploadUrl: string, contentType: string, body: Blob, onProgress?: (p: number) => void) {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('content-type', contentType);
    xhr.setRequestHeader('cache-control', 'public, max-age=31536000, immutable');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Upload failed (network or CORS)'));
    xhr.send(body);
  });
}

async function signUpload(payload: Record<string, unknown>) {
  const res = await fetch('/api/video-upload', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cmsTokenFromCookie() ?? ''}` },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload not allowed (${res.status})`);
  return data as { uploadUrl: string; contentType: string; publicUrl: string };
}

/** Decode the first frame of a local video file as a reasonably sized WebP. */
export async function firstFrameWebp(file: File, maxEdge = 2000): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('Could not read this video for a poster.'));
    });
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error('Could not read this video for a poster.');
    }
    try {
      video.currentTime = 0;
      await new Promise<void>((resolve) => {
        if (video.seekable.length === 0) return resolve();
        video.onseeked = () => resolve();
        // Some short clips never fire seeked when already at 0.
        setTimeout(resolve, 200);
      });
    } catch {
      // Keep the first decoded frame.
    }
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not make a poster from this video.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!blob) throw new Error('Could not make a poster from this video.');
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function uploadPosterFor(videoUrl: string, poster: Blob) {
  const key = mediaPosterKey(videoUrl);
  if (!key) return;
  const signed = await signUpload({
    posterFor: videoUrl,
    type: poster.type || 'image/webp',
    size: poster.size,
    name: key.split('/').pop(),
  });
  await putSigned(signed.uploadUrl, signed.contentType, poster);
  return remotePosterUrl(key);
}

export async function uploadVideo(file: File, folder: string, onProgress: (p: number) => void) {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(`This video is ${Math.round(file.size / 1024 / 1024)} MB. The limit is 200 MB, so please export it smaller.`);
  }
  const data = await signUpload({ name: file.name, type: file.type, folder, size: file.size });
  await putSigned(data.uploadUrl, data.contentType, file, onProgress);

  // Best effort: first-frame poster next to the video on R2. The site falls
  // back to this URL when Keystatic has no Poster field.
  try {
    const poster = await firstFrameWebp(file);
    await uploadPosterFor(data.publicUrl, poster);
  } catch (err) {
    console.warn('Video uploaded, but the automatic poster failed:', err);
  }

  return data.publicUrl as string;
}
