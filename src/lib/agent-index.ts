import { getCollection } from 'astro:content';
import { absoluteUrl, getProjects, getSite, plainText, projectLabel } from './content';
import { positioning } from './positioning';
import { getProducts, priceText, seedEur } from './shop';

export type AgentService = {
  href: string;
  title: string;
  summary: string;
  items: string[];
};

export type AgentProject = {
  href: string;
  label: string;
  summary: string;
};

export type AgentProduct = {
  id: string;
  href: string;
  name: string;
  description: string;
  eur: number | null;
};

export type AgentIndex = {
  services: AgentService[];
  projects: AgentProject[];
  products: AgentProduct[];
  about: string[];
  email: string;
};

/** Products the shop and llms.txt both list: overview.show left on. */
export async function visibleProducts() {
  return (await getProducts()).filter((product) => product.data.overview.show !== false);
}

export async function getAgentIndex(): Promise<AgentIndex> {
  const settings = await getSite();
  const [services, projects, products] = await Promise.all([
    getCollection('services'),
    getProjects(),
    visibleProducts(),
  ]);
  return {
    services: services
      .sort((a, b) => a.data.order - b.data.order)
      .map((service) => ({
        href: `/services/${service.id}/`,
        title: service.data.title,
        summary: service.data.metaDescription?.trim() || service.data.summary,
        items: service.data.items,
      })),
    projects: projects.map((project) => ({
      href: `/work/${project.id}/`,
      label: projectLabel(project.data),
      summary: project.data.seoDescription?.trim() || plainText(project.data.summary),
    })),
    products: products.map((product) => ({
      id: product.id,
      href: `/shop/${product.id}/`,
      name: product.data.overview.title || product.data.name,
      description: plainText(product.data.description),
      eur: seedEur(product.id),
    })),
    about: settings.about,
    email: settings.email,
  };
}

/** The llms.txt body. Callers keep this text; the HTML index reads the same records. */
export function formatLlmsTxt(index: AgentIndex, site: URL | undefined): string {
  const home = absoluteUrl(site, '/');
  const lines = [
    `# ${positioning.homeTitle}`,
    '',
    `> ${positioning.description}`,
    '',
    '## Services',
    '',
    ...index.services.flatMap((service) => [
      `### [${service.title}](${absoluteUrl(site, service.href)})`,
      '',
      service.summary,
      '',
      ...service.items.map((item) => `- ${item}`),
      '',
    ]),
    '',
    `Email: ${index.email}`,
    '',
    '## About',
    '',
    ...index.about.flatMap((paragraph) => [paragraph, '']),
    '## Projects',
    '',
    ...index.projects.map(
      (project) => `- [${project.label}](${absoluteUrl(site, project.href)}): ${project.summary}`,
    ),
    '',
    '## Products',
    '',
    '- [Meditation room](https://meditate.humansize.de): A free ambient sound mixer for sleep and focus. Every sound is a soft orb you place in a gradient room.',
    '- [Reading room](https://meditate.humansize.de/read): 25 guides to sound for sleep and focus.',
    '- [Free tools](https://meditate.humansize.de/tools): Noise colour finder, speech masking calculator, focus room builder.',
    '',
    '## Industrial Bloom shop',
    '',
    `Aluminium vases, handmade in Germany in small numbered editions: ${absoluteUrl(site, '/shop/')}`,
    '',
    ...index.products.map((product) => {
      const price = priceText(product.eur, 'prefix');
      return `- [${product.name}](${absoluteUrl(site, product.href)}): ${product.description}${price ? ` Price: ${price}.` : ''}`;
    }),
    '',
    `Site: ${home}`,
    '',
  ];
  return lines.join('\n');
}
