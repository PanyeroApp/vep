import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

function readNumber(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

export const env = {
  port: readNumber('PORT', 8080),
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',
  hfToken: process.env.HF_TOKEN || '',
  hfImageModel: process.env.HF_IMAGE_MODEL || 'WeReCooking/Z-Anime-CPU',
  hfSpaceUrl: process.env.HF_GRADIO_SPACE_URL || 'https://codexxx-z-anime-cpu.hf.space',
  hfInferenceProvider: process.env.HF_INFERENCE_PROVIDER || 'auto',
  aiGatewayApiKey: process.env.AI_GATEWAY_API_KEY || '',
  bytedanceVideoModel: process.env.BYTEDANCE_VIDEO_MODEL || 'bytedance/seedance-v1.5-pro',
  videoTimeoutMs: readNumber('VIDEO_POLL_TIMEOUT_MS', 600000),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
};
