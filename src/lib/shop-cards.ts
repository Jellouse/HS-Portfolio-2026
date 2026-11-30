import type { ProductEntry } from './shop';
import { tryResolveImage } from './images';
import { shopMasterPath } from './shop-viewer-layout.mjs';

export type ShopCardSource = {
  src: string;
  mobile: string;
  alt: string;
  label: string;
  kind: 'caption' | 'callout';
  pointX: number;
  pointY: number;
  fit: 'cover' | 'contain';
  hero: boolean;
  side: 'left' | 'right' | '';
  vt: string;
};

type Raw = {
  src?: string | null;
  alt?: string;
  label?: string;
  kind?: 'caption' | 'callout';
  pointX?: number;
  pointY?: number;
  fit?: 'cover' | 'contain';
  hero?: boolean;
};

const clamp = (n: number) => Math.min(1000, Math.max(0, Math.round(n)));

/**
 * The detail strip, left to right.
 * Cards set in the CMS win. With none, the page uses the detail pictures
 * already on the product and puts the shop gallery vase in the middle.
 */
export function shopCards(product: ProductEntry): ShopCardSource[] {
  const d = product.data;
  const viewer = d.viewer;
  const master = tryResolveImage(shopMasterPath(product.id)) ? shopMasterPath(product.id) : '';
  const heroBase: Raw = {
    src: master || viewer?.desktop?.src || '',
    alt: viewer?.desktop?.alt || d.name,
    label: d.name,
    kind: 'caption',
    pointX: 700,
    pointY: 500,
    fit: 'contain',
    hero: true,
  };
  const mobile = master ? '' : viewer?.mobile?.src || viewer?.desktop?.src || '';

  const authored = d.detail.cards ?? [];
  let raw: Raw[];
  if (authored.length) {
    raw = authored.map((card) => ({ ...card }));
    if (!raw.some((card) => card.hero)) {
      const at = Math.floor(raw.length / 2);
      raw = [...raw.slice(0, at), heroBase, ...raw.slice(at)];
    }
  } else {
    const extras: Raw[] = [];
    for (const section of d.detail.sections) {
      if (!section.image?.src) continue;
      extras.push({
        src: section.image.src,
        alt: section.image.alt,
        label: section.heading,
        kind: 'caption',
        fit: 'cover',
      });
    }
    for (const image of d.detail.images) {
      if (!image.src) continue;
      extras.push({ src: image.src, alt: image.alt, label: '', kind: 'caption', fit: 'cover' });
    }
    for (const image of d.detail.wild) {
      if (!image.src) continue;
      extras.push({ src: image.src, alt: image.alt, label: '', kind: 'caption', fit: 'cover' });
    }
    const at = Math.floor(extras.length / 2);
    raw = [...extras.slice(0, at), heroBase, ...extras.slice(at)];
  }

  const heroIndex = Math.max(0, raw.findIndex((card) => card.hero));
  let heroSeen = false;
  const cards: ShopCardSource[] = [];
  raw.forEach((card, index) => {
    const hero = Boolean(card.hero) && !heroSeen;
    if (card.hero && !heroSeen) heroSeen = true;
    const side: ShopCardSource['side'] = hero ? '' : index < heroIndex ? 'left' : 'right';
    const src = (card.src || (hero ? heroBase.src : '') || '').trim();
    if (!src) return;
    const label = (card.label || '').trim() || (hero ? d.name : '');
    const usingViewer = hero && (!card.src || card.src === heroBase.src);
    cards.push({
      src,
      mobile: usingViewer ? mobile : '',
      alt: card.alt || (hero ? heroBase.alt || '' : ''),
      label,
      kind: card.kind === 'callout' ? 'callout' : 'caption',
      pointX: clamp(card.pointX ?? 700),
      pointY: clamp(card.pointY ?? 500),
      fit: hero && !card.src ? 'contain' : card.fit === 'contain' ? 'contain' : 'cover',
      hero,
      side,
      vt: '',
    });
  });
  const heroAt = cards.findIndex((card) => card.hero);
  if (heroAt > 0) cards[heroAt - 1].vt = 'l1';
  if (heroAt >= 0 && heroAt < cards.length - 1) cards[heroAt + 1].vt = 'r1';
  return cards;
}
