-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "GenerationType" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "SignatureDocumentStatus" AS ENUM ('PREPARED', 'SIGNED', 'FAILED');

-- CreateTable
CREATE TABLE "GenerationRequest" (
    "id" TEXT NOT NULL,
    "firebaseUid" TEXT NOT NULL,
    "email" TEXT,
    "type" "GenerationType" NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'PENDING',
    "prompt" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "provider" TEXT,
    "mediaUrl" TEXT,
    "mediaType" TEXT,
    "filename" TEXT,
    "error" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GenerationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignatureDocument" (
    "id" TEXT NOT NULL,
    "firebaseUid" TEXT NOT NULL,
    "email" TEXT,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "originalData" TEXT NOT NULL,
    "signedData" TEXT,
    "status" "SignatureDocumentStatus" NOT NULL DEFAULT 'PREPARED',
    "detector" TEXT NOT NULL,
    "signatureArea" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignatureDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GenerationRequest_firebaseUid_createdAt_idx" ON "GenerationRequest"("firebaseUid", "createdAt");

-- CreateIndex
CREATE INDEX "GenerationRequest_type_createdAt_idx" ON "GenerationRequest"("type", "createdAt");

-- CreateIndex
CREATE INDEX "SignatureDocument_firebaseUid_createdAt_idx" ON "SignatureDocument"("firebaseUid", "createdAt");

