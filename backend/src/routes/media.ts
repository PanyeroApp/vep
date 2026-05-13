import { Client } from '@gradio/client';
import { createGateway, experimental_generateVideo as generateVideo, generateText } from 'ai';
import { Router } from 'express';
import { GenerationStatus, GenerationType } from '@prisma/client';
import { env } from '../lib/env.js';
import { prisma } from '../lib/prisma.js';
import { mediaRateLimit } from '../middleware/rateLimit.js';
import { requireFirebaseUser } from '../middleware/auth.js';

const DEFAULT_NEGATIVE_PROMPT =
  'worst quality, low quality, lowres, blurry, bad anatomy, deformed hands, extra fingers, missing fingers, watermark, signature, text, error, censored';

const MAX_PROMPT_LENGTH = 2000;
const MAX_DATA_URL_LENGTH = 8_000_000;

export const mediaRouter = Router();

mediaRouter.use(requireFirebaseUser, mediaRateLimit);

mediaRouter.post('/generate-image', async (req, res) => {
  const prompt = firstString(req.body?.prompt);

  if (!prompt) {
    res.status(400).json({ error: 'Prompt is required' });
    return;
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({ error: 'Prompt is too long' });
    return;
  }

  const negativePrompt = firstString(req.body?.negativePrompt, req.body?.negative_prompt) || DEFAULT_NEGATIVE_PROMPT;
  const requestedResolution = firstString(req.body?.resolution) || '512x512';
  const resolution = ['512x512', '768x512', '512x768'].includes(requestedResolution)
    ? requestedResolution
    : '512x512';
  const cfg = numberInRange(req.body?.cfg, 1, 1, 1.5);
  const seed = integerOrFallback(req.body?.seed, -1);

  const generation = await prisma.generationRequest.create({
    data: {
      firebaseUid: req.user!.uid,
      email: req.user!.email,
      type: GenerationType.IMAGE,
      status: GenerationStatus.PENDING,
      prompt,
      model: env.hfImageModel,
      provider: env.hfInferenceProvider,
      metadata: { resolution, cfg, seed },
    },
  });

  try {
    const client = await Client.connect(env.hfSpaceUrl, env.hfToken ? { token: env.hfToken } : {});
    const result = await client.predict('/generate', {
      prompt,
      negative_prompt: negativePrompt,
      resolution,
      cfg,
      seed,
    });

    const data = Array.isArray(result.data) ? result.data : [];
    const imageFile = data[0];
    const imageUrl = getGradioFileUrl(imageFile);
    const mediaType = getStringField(imageFile, 'mime_type') || 'image/png';
    const filename = cleanFilename(prompt, 'generated-image', 'png');

    if (!imageUrl) {
      throw new Error('Hugging Face image generation did not return an image URL');
    }

    await prisma.generationRequest.update({
      where: { id: generation.id },
      data: {
        status: GenerationStatus.COMPLETED,
        mediaUrl: imageUrl,
        mediaType,
        filename,
        metadata: { resolution, cfg, seed },
      },
    });

    res.json({
      id: generation.id,
      status: 'completed',
      prompt,
      model: env.hfImageModel,
      provider: env.hfInferenceProvider,
      imageUrl,
      mediaType,
      filename,
      seed,
      cfg,
      resolution,
    });
  } catch (error) {
    await markFailed(generation.id, error);
    res.status(500).json({ error: errorMessage(error) });
  }
});

mediaRouter.post('/generate-video', async (req, res) => {
  const prompt = firstString(req.body?.prompt);

  if (!prompt) {
    res.status(400).json({ error: 'Prompt is required' });
    return;
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({ error: 'Prompt is too long' });
    return;
  }

  if (!env.aiGatewayApiKey) {
    res.status(500).json({ error: 'AI_GATEWAY_API_KEY is not configured' });
    return;
  }

  const duration = numberInRange(req.body?.duration, 8, 1, 30);
  const aspectRatio = normalizeAspectRatio(firstString(req.body?.aspectRatio, req.body?.aspect_ratio));
  const resolution = normalizeResolution(firstString(req.body?.resolution));
  const seed = req.body?.seed === undefined ? undefined : integerOrFallback(req.body.seed, undefined);
  const imageDataUrl = firstString(req.body?.imageDataUrl, req.body?.image_data_url);

  if (imageDataUrl && imageDataUrl.length > MAX_DATA_URL_LENGTH) {
    res.status(400).json({ error: 'Image input is too large' });
    return;
  }

  const generation = await prisma.generationRequest.create({
    data: {
      firebaseUid: req.user!.uid,
      email: req.user!.email,
      type: GenerationType.VIDEO,
      status: GenerationStatus.PENDING,
      prompt,
      model: env.bytedanceVideoModel,
      provider: 'vercel-ai-gateway',
      metadata: { duration, aspectRatio, resolution, seed },
    },
  });

  try {
    const gateway = createGateway({
      apiKey: env.aiGatewayApiKey,
    });
    const videoPrompt = imageDataUrl ? { image: imageDataUrl, text: prompt } : prompt;
    const result = await generateVideo({
      model: gateway.video(env.bytedanceVideoModel),
      prompt: videoPrompt,
      duration,
      aspectRatio,
      resolution,
      seed,
      maxRetries: 0,
    });
    const mediaType = result.video.mediaType || 'video/mp4';
    const videoDataUrl = `data:${mediaType};base64,${result.video.base64}`;
    const filename = cleanFilename(prompt, 'generated-video', 'mp4');

    await prisma.generationRequest.update({
      where: { id: generation.id },
      data: {
        status: GenerationStatus.COMPLETED,
        mediaType,
        filename,
        metadata: { duration, aspectRatio, resolution, seed },
      },
    });

    res.json({
      id: generation.id,
      status: 'completed',
      prompt,
      model: env.bytedanceVideoModel,
      mediaType,
      videoDataUrl,
      filename,
      duration,
      aspectRatio,
      resolution,
    });
  } catch (error) {
    await markFailed(generation.id, error);
    res.status(500).json({ error: errorMessage(error) });
  }
});

mediaRouter.post('/generate-artifact', async (req, res) => {
  const prompt = firstString(req.body?.prompt);
  const artifactType = normalizeArtifactType(firstString(req.body?.artifactType, req.body?.artifact_type));
  const title = firstString(req.body?.title) || 'Generated Artifact';

  if (!prompt) {
    res.status(400).json({ error: 'Prompt is required' });
    return;
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({ error: 'Prompt is too long' });
    return;
  }

  if (!env.aiGatewayApiKey) {
    res.status(500).json({ error: 'AI_GATEWAY_API_KEY is not configured' });
    return;
  }

  try {
    const gateway = createGateway({
      apiKey: env.aiGatewayApiKey,
    });
    const result = await generateText({
      model: gateway.chat(env.documentArtifactModel),
      system: [
        'You generate complete standalone HTML documents and web artifacts for VEP.',
        'Return only valid JSON. Do not wrap it in markdown.',
        'The JSON shape must be: {"title": string, "artifactType": string, "suggestedFilename": string, "summary": string, "html": string}.',
        'The html must be a complete standalone HTML file with <!doctype html>, <html>, <head>, <style>, <body>, and any needed <script>.',
        'For printable documents, include print CSS and a print button.',
        'Do not include external secrets, API keys, or private data.',
      ].join('\n'),
      prompt: [
        `Artifact type: ${artifactType}`,
        `Title: ${title}`,
        `User request: ${prompt}`,
      ].join('\n\n'),
      maxRetries: 0,
    });
    const artifact = parseArtifactText(result.text, title, artifactType);

    res.json({
      status: 'completed',
      model: env.documentArtifactModel,
      provider: 'vercel-ai-gateway',
      ...artifact,
    });
  } catch (error) {
    res.status(500).json({ error: errorMessage(error) });
  }
});

mediaRouter.post('/proxy', async (req, res) => {
  const service = firstString(req.body?.service);
  const path = firstString(req.body?.path);
  const method = firstString(req.body?.method) || 'GET';
  const googleAccessToken = firstString(req.body?.googleAccessToken);
  const body = req.body?.body;

  if (!service || !path || !googleAccessToken) {
    res.status(400).json({ error: 'service, path, and googleAccessToken are required' });
    return;
  }

  if (!/^(GET|POST|PUT|PATCH|DELETE)$/i.test(method)) {
    res.status(400).json({ error: 'Unsupported proxy method' });
    return;
  }

  const baseUrl = getServiceBaseUrl(service);

  if (!baseUrl || !path.startsWith('/')) {
    res.status(400).json({ error: 'Unsupported proxy service or path' });
    return;
  }

  const upstream = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${googleAccessToken}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
  const buffer = Buffer.from(await upstream.arrayBuffer());

  res.status(upstream.status);
  res.setHeader('Content-Type', contentType);
  res.send(buffer);
});

mediaRouter.post('/browse-url', async (req, res) => {
  const url = firstString(req.body?.url);

  if (!url) {
    res.status(400).json({ error: 'URL is required' });
    return;
  }

  const parsed = new URL(url);

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    res.status(400).json({ error: 'Only HTTP and HTTPS URLs are supported' });
    return;
  }

  const upstream = await fetch(parsed);

  if (!upstream.ok) {
    res.status(upstream.status).json({ error: `Failed to fetch URL. Status: ${upstream.status}` });
    return;
  }

  const html = await upstream.text();
  const cleanText = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 15000);

  res.json({ content: cleanText });
});

function getGradioFileUrl(file: unknown) {
  if (!file || typeof file !== 'object') return '';
  const url = firstString(getStringField(file, 'url'), getStringField(file, 'data'), getStringField(file, 'path'));
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;

  return `${env.hfSpaceUrl.replace(/\/$/, '')}/gradio_api/file=${encodeURIComponent(url)}`;
}

function getStringField(value: unknown, field: string) {
  if (!value || typeof value !== 'object') return '';
  const fieldValue = (value as Record<string, unknown>)[field];
  return typeof fieldValue === 'string' ? fieldValue : '';
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }

  return '';
}

function numberInRange(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function integerOrFallback(value: unknown, fallback: number | undefined) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return fallback;
  return parsed;
}

function cleanFilename(value: string, fallback: string, extension: string) {
  const safe = value
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || fallback;

  return `${safe}.${extension}`;
}

function normalizeAspectRatio(value: string): `${number}:${number}` {
  return /^\d+:\d+$/.test(value) ? value as `${number}:${number}` : '16:9';
}

function normalizeResolution(value: string): `${number}x${number}` {
  return /^\d+x\d+$/i.test(value) ? value.toLowerCase() as `${number}x${number}` : '1280x720';
}

function normalizeArtifactType(value: string) {
  const allowed = new Set([
    'slides',
    'form',
    'dashboard',
    'landing_page',
    'contract',
    'document',
    'threejs_showcase',
    'calculator',
    'demo',
    'prototype',
    'report',
    'invoice',
    'other',
  ]);

  return allowed.has(value) ? value : 'document';
}

function parseArtifactText(text: string, title: string, artifactType: string) {
  const clean = stripMarkdownFence(text);
  const fallbackFilename = cleanFilename(title, 'generated-artifact', 'html');

  try {
    const parsed = JSON.parse(clean) as Record<string, unknown>;
    const html = firstString(parsed.html);

    if (!html) {
      throw new Error('DeepSeek did not return HTML');
    }

    return {
      title: firstString(parsed.title) || title,
      artifactType: firstString(parsed.artifactType) || artifactType,
      suggestedFilename: normalizeHtmlFilename(firstString(parsed.suggestedFilename) || fallbackFilename),
      summary: firstString(parsed.summary) || `Generated ${artifactType.replace(/_/g, ' ')} with ${env.documentArtifactModel}.`,
      html,
    };
  } catch (error) {
    if (/<!doctype html|<html/i.test(clean)) {
      return {
        title,
        artifactType,
        suggestedFilename: fallbackFilename,
        summary: `Generated ${artifactType.replace(/_/g, ' ')} with ${env.documentArtifactModel}.`,
        html: clean,
      };
    }

    throw error;
  }
}

function stripMarkdownFence(value: string) {
  return value
    .trim()
    .replace(/^```(?:json|html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function normalizeHtmlFilename(value: string) {
  const safe = value
    .toLowerCase()
    .replace(/\.html?$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'generated-artifact';

  return `${safe}.html`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function markFailed(id: string, error: unknown) {
  await prisma.generationRequest.update({
    where: { id },
    data: {
      status: GenerationStatus.FAILED,
      error: errorMessage(error),
    },
  });
}

function getServiceBaseUrl(service: string) {
  switch (service) {
    case 'google':
      return env.googleApiBaseUrl;
    case 'gmail':
      return env.gmailApiBaseUrl;
    case 'docs':
      return env.docsApiBaseUrl;
    case 'sheets':
      return env.sheetsApiBaseUrl;
    case 'slides':
      return env.slidesApiBaseUrl;
    case 'tasks':
      return env.tasksApiBaseUrl;
    case 'people':
      return env.peopleApiBaseUrl;
    case 'forms':
      return env.formsApiBaseUrl;
    case 'youtube':
      return env.youtubeApiBaseUrl;
    case 'analytics':
      return env.analyticsApiBaseUrl;
    default:
      return '';
  }
}
