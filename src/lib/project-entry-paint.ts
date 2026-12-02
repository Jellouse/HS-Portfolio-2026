import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';
import type { ProjectEntry } from './content';
import { imageHasAlpha } from './image-alpha';
import { resolveImageSource } from './images';

/** Same widths BlurImage asks Astro Image for. */
const ENTRY_WIDTHS = [480, 768, 1100, 1600, 2000];

export type ImagePreload = {
  href?: string;
  imagesrcset?: string;
  imagesizes?: string;
};

const IMAGE_SIZES = '(min-width: 1440px) 666px, (min-width: 760px) 552px, calc(100vw - 40px)';
const PAIR_SIZES = '(min-width: 760px) 552px, calc(100vw - 40px)';

async function stillPreload(src: ImageMetadata, sizes: string): Promise<ImagePreload> {
  const alpha = await imageHasAlpha(src);
  const format = alpha ? 'png' : 'webp';
  const widths = [...new Set([...ENTRY_WIDTHS, src.width])].filter((width) => width <= src.width);
  const painted = await Promise.all(widths.map((width) => getImage({ src, width, format })));
  return {
    href: painted[painted.length - 1]?.src,
    imagesrcset: painted.map((img, i) => `${img.src} ${widths[i]}w`).join(', '),
    imagesizes: sizes,
  };
}

async function posterPreload(src: ImageMetadata): Promise<ImagePreload> {
  const painted = await getImage({
    src,
    width: Math.min(src.width, 2000),
    format: 'webp',
  });
  return { href: painted.src };
}

/**
 * Preload descriptors for the first work-frame media on a project page.
 * Same piece `.is-entry` names for the gallery → project morph.
 */
export async function projectEntryPaints(project: ProjectEntry): Promise<ImagePreload[]> {
  for (const block of project.data.blocks) {
    if (block.discriminant === 'text' || block.discriminant === 'process') continue;

    if (block.discriminant === 'image') {
      const src = resolveImageSource(block.value.src);
      if (typeof src === 'string') return [];
      return [await stillPreload(src, IMAGE_SIZES)];
    }

    if (block.discriminant === 'video') {
      const posterPath = block.value.poster;
      if (!posterPath) return [];
      const src = resolveImageSource(posterPath);
      if (typeof src === 'string') return [{ href: src }];
      return [await posterPreload(src)];
    }

    // pair (or stacked pair rendered as two images; entry is the pair)
    const left = resolveImageSource(block.value.left);
    const right = resolveImageSource(block.value.right);
    const paints: ImagePreload[] = [];
    if (typeof left !== 'string') paints.push(await stillPreload(left, PAIR_SIZES));
    if (typeof right !== 'string') paints.push(await stillPreload(right, PAIR_SIZES));
    return paints;
  }
  return [];
}
