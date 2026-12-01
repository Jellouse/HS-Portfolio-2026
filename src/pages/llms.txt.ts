import type { APIRoute } from 'astro';
import { formatLlmsTxt, getAgentIndex } from '../lib/agent-index';

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
  const body = formatLlmsTxt(await getAgentIndex(), site);
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
