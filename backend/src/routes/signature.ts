import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { Router } from 'express';
import multer from 'multer';
import { env } from '../lib/env.js';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireFirebaseUser } from '../middleware/auth.js';

interface SignatureArea {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  detector: string;
}

function toJson(area: SignatureArea): Prisma.InputJsonObject {
  return {
    page: area.page,
    x: area.x,
    y: area.y,
    width: area.width,
    height: area.height,
    confidence: area.confidence,
    detector: area.detector,
  };
}

const signatureRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 1,
  },
});

const assetsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'signature-documents');

function clampUnit(value: unknown, fallback: number) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.min(1, Math.max(0, numeric));
}

function normalizeArea(input: Record<string, unknown>, detector: string): SignatureArea {
  const width = Math.min(0.95, Math.max(0.05, Number(input.width) || 0.32));
  const height = Math.min(0.5, Math.max(0.03, Number(input.height) || 0.1));
  const x = Math.min(1 - width, clampUnit(input.x, 0.55));
  const y = Math.min(1 - height, clampUnit(input.y, 0.78));

  return {
    page: Math.max(1, Math.trunc(Number(input.page) || 1)),
    x,
    y,
    width,
    height,
    confidence: clampUnit(input.confidence, detector === 'document-marker' ? 0.6 : 0.9),
    detector,
  };
}

async function detectSignatureArea(file: Express.Multer.File): Promise<SignatureArea> {
  if (env.yoloSignatureDetectorUrl) {
    const body = new FormData();
    body.append('model', env.yoloSignatureDetectorModel);
    body.append('document', new Blob([file.buffer], { type: file.mimetype }), file.originalname);

    const response = await fetch(env.yoloSignatureDetectorUrl, {
      method: 'POST',
      body,
    });

    if (!response.ok) {
      throw new Error(`YOLO signature detector failed with ${response.status}`);
    }

    const result = (await response.json()) as Record<string, unknown>;
    const areaSource = Array.isArray(result.boxes) && result.boxes[0]
      ? result.boxes[0] as Record<string, unknown>
      : result;
    return normalizeArea(areaSource, env.yoloSignatureDetectorModel);
  }

  return normalizeArea({}, 'document-marker');
}

function decodeDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Signature must be a PNG or JPEG data URL');
  }
  return {
    mimeType: match[1],
    buffer: Buffer.from(match[2], 'base64'),
  };
}

async function flattenDocument(file: Express.Multer.File) {
  if (file.mimetype === 'application/pdf') {
    return file.buffer;
  }

  if (file.mimetype === 'image/png' || file.mimetype === 'image/jpeg') {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595.28, 841.89]);
    const imageBytes = file.mimetype === 'image/png'
      ? await pdf.embedPng(file.buffer)
      : await pdf.embedJpg(file.buffer);
    const scale = Math.min(page.getWidth() / imageBytes.width, page.getHeight() / imageBytes.height);
    const width = imageBytes.width * scale;
    const height = imageBytes.height * scale;
    page.drawImage(imageBytes, {
      x: (page.getWidth() - width) / 2,
      y: (page.getHeight() - height) / 2,
      width,
      height,
    });
    return Buffer.from(await pdf.save());
  }

  throw new Error('Only PDF, PNG, or JPEG documents are supported');
}

async function renderPreview(pdfBytes: Buffer) {
  const pdf = await PDFDocument.load(pdfBytes);
  const firstPage = pdf.getPage(0);
  return {
    pageCount: pdf.getPageCount(),
    previewMimeType: 'application/pdf',
    previewDataUrl: `data:application/pdf;base64,${pdfBytes.toString('base64')}`,
    pageSize: {
      width: firstPage.getWidth(),
      height: firstPage.getHeight(),
    },
  };
}

signatureRouter.use(requireFirebaseUser);

signatureRouter.post('/prepare', upload.single('document'), async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Missing authenticated user' });
    return;
  }

  if (!req.file) {
    res.status(400).json({ error: 'Upload a PDF, PNG, or JPEG document for e-signature' });
    return;
  }

  try {
    const documentBytes = await flattenDocument(req.file);
    const signatureArea = await detectSignatureArea(req.file);
    const preview = await renderPreview(documentBytes);

    const document = await prisma.signatureDocument.create({
      data: {
        firebaseUid: req.user.uid,
        email: req.user.email,
        originalName: req.file.originalname,
        mimeType: 'application/pdf',
        originalData: documentBytes.toString('base64'),
        detector: signatureArea.detector,
        signatureArea: toJson(signatureArea),
      },
      select: {
        id: true,
        originalName: true,
        detector: true,
        signatureArea: true,
      },
    });

    res.json({
      documentId: document.id,
      originalName: document.originalName,
      detector: document.detector,
      signatureArea: document.signatureArea,
      ...preview,
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to prepare signature document' });
  }
});

signatureRouter.post('/:documentId/sign', async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Missing authenticated user' });
    return;
  }

  const { signatureDataUrl, signatureArea } = req.body as {
    signatureDataUrl?: string;
    signatureArea?: Record<string, unknown>;
  };

  if (!signatureDataUrl) {
    res.status(400).json({ error: 'Draw or provide a signature before submitting' });
    return;
  }

  try {
    const document = await prisma.signatureDocument.findFirst({
      where: {
        id: req.params.documentId,
        firebaseUid: req.user.uid,
      },
    });

    if (!document) {
      res.status(404).json({ error: 'Signature document not found' });
      return;
    }

    const { mimeType, buffer } = decodeDataUrl(signatureDataUrl);
    const pdf = await PDFDocument.load(Buffer.from(document.originalData, 'base64'));
    const area = normalizeArea(
      signatureArea || document.signatureArea as Record<string, unknown>,
      `${document.detector}:signed`,
    );
    const page = pdf.getPage(Math.min(pdf.getPageCount() - 1, Math.max(0, area.page - 1)));
    const pageWidth = page.getWidth();
    const pageHeight = page.getHeight();
    const x = pageWidth * area.x;
    const height = pageHeight * area.height;
    const y = pageHeight * (1 - area.y - area.height);
    const width = pageWidth * area.width;
    const transparentSignature = await sharp(buffer)
      .png()
      .trim({ background: '#ffffff', threshold: 20 })
      .toBuffer();
    const image = mimeType === 'image/jpeg'
      ? await pdf.embedJpg(buffer)
      : await pdf.embedPng(transparentSignature);

    page.drawImage(image, { x, y, width, height });

    const signedBytes = Buffer.from(await pdf.save());
    const fileName = `${randomUUID()}-signed.pdf`;
    await mkdir(assetsDir, { recursive: true });
    await writeFile(path.join(assetsDir, fileName), signedBytes);

    await prisma.signatureDocument.update({
      where: { id: document.id },
      data: {
        signedData: signedBytes.toString('base64'),
        status: 'SIGNED',
        signatureArea: toJson(area),
      },
    });

    res.json({
      documentId: document.id,
      fileName,
      mimeType: 'application/pdf',
      downloadUrl: `/api/signature/${document.id}/download`,
      signedDocumentDataUrl: `data:application/pdf;base64,${signedBytes.toString('base64')}`,
    });
  } catch (error) {
    await prisma.signatureDocument.updateMany({
      where: {
        id: req.params.documentId,
        firebaseUid: req.user.uid,
      },
      data: { status: 'FAILED' },
    });
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to sign document' });
  }
});

signatureRouter.get('/:documentId/download', async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Missing authenticated user' });
    return;
  }

  const document = await prisma.signatureDocument.findFirst({
    where: {
      id: req.params.documentId,
      firebaseUid: req.user.uid,
    },
  });

  if (!document?.signedData) {
    res.status(404).json({ error: 'Signed document not found' });
    return;
  }

  res.setHeader('content-type', 'application/pdf');
  res.setHeader('content-disposition', `attachment; filename="${document.originalName.replace(/\.[^.]+$/, '')}-signed.pdf"`);
  res.send(Buffer.from(document.signedData, 'base64'));
});

export { signatureRouter };
