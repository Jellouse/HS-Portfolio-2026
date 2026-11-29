
import type { APIRoute } from 'astro';
import { S3Client, PutObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { cmsTokenFromRequest, hasRepoPushAccess } from '../../lib/cms-auth';
import { mediaPosterKey } from '../../lib/video-poster.mjs';

export const prerender = false;

const VIDEO_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const MAX_FILE = 200 * 1024 * 1024;
const MAX_POSTER = 8 * 1024 * 1024;
const MAX_BUCKET = 8 * 1024 * 1024 * 1024;
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

const publicBase = (v: string) => {
  const base = String(v).trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(base) ? base : `https://${base}`;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async ({ request }) => {
  const env = import.meta.env;
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) {
    return json({ error: 'Video storage is not set up yet (R2 env vars missing).' }, 500);
  }

  const token = cmsTokenFromRequest(request);
  if (!token) return json({ error: 'Not signed in to the CMS.' }, 401);
  if (!(await hasRepoPushAccess(token))) {
    const probe = await fetch('https://api.github.com/user', {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'humansize',
      },
    });
    if (!probe.ok) return json({ error: 'GitHub session not valid. Sign in to the CMS again.' }, 401);
    return json({ error: 'No write access to the site.' }, 403);
  }

  const body = await request.json().catch(() => ({}));
  const { name = '', type = '', folder = '', size = 0, posterFor = '' } = body as {
    name?: string;
    type?: string;
    folder?: string;
    size?: number;
    posterFor?: string;
  };
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes <= 0) return json({ error: 'Could not read the file size.' }, 400);

  const baseUrl = publicBase(R2_PUBLIC_URL);
  let key = '';
  let contentType = '';

  if (posterFor) {
    if (bytes > MAX_POSTER) {
      return json({ error: `This poster is ${mb(bytes)}. Keep auto posters under 8 MB.` }, 413);
    }
    if (type && type !== 'image/webp' && type !== 'image/jpeg') {
      return json({ error: 'Poster must be webp or jpeg.' }, 400);
    }
    const posterKey = mediaPosterKey(String(posterFor));
    if (!posterKey) {
      return json({ error: 'Poster must belong to a humansize-media video URL.' }, 400);
    }
    key = posterKey;
    contentType = type || 'image/webp';
  } else {
    if (bytes > MAX_FILE) {
      return json({ error: `This video is ${mb(bytes)}. The limit is 200 MB, so please export it smaller.` }, 413);
    }
    const ext = VIDEO_TYPES[type] ?? (String(name).toLowerCase().match(/\.(mp4|webm|mov)$/)?.[1] ?? '');
    if (!ext) return json({ error: 'Use an mp4, webm or mov file.' }, 400);
    const base =
      String(name)
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60) || 'video';
    const dir = String(folder).toLowerCase().replace(/[^a-z0-9-]+/g, '') || 'misc';
    key = `projects/${dir}/${base}-${Date.now().toString(36)}.${ext}`;
    contentType = type || (ext === 'mov' ? 'video/quicktime' : `video/${ext}`);
  }

  const jurisdiction = String(env.R2_JURISDICTION ?? 'eu').trim().toLowerCase() || 'eu';
  const jurisdictionHost = jurisdiction === 'default' ? '' : `.${jurisdiction}`;
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${R2_ACCOUNT_ID}${jurisdictionHost}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });

  let used = 0;
  let ContinuationToken: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: R2_BUCKET, ContinuationToken }));
    for (const o of page.Contents ?? []) used += o.Size ?? 0;
    ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (ContinuationToken);
  if (used + bytes > MAX_BUCKET) {
    return json(
      { error: `Video storage is nearly full (${mb(used)} of 8 GB used). Remove old videos in Cloudflare R2 first.` },
      507,
    );
  }

  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
      ContentType: contentType,
      ContentLength: bytes,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
    { expiresIn: 3600 },
  );
  return json({ uploadUrl, contentType, publicUrl: `${baseUrl}/${key}`, key });
};
