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
  documentArtifactModel: process.env.DOCUMENT_ARTIFACT_MODEL || 'deepseek/deepseek-v4-pro',
  videoTimeoutMs: readNumber('VIDEO_POLL_TIMEOUT_MS', 600000),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
  googleApiBaseUrl: process.env.GOOGLE_API_BASE_URL || 'https://www.googleapis.com',
  gmailApiBaseUrl: process.env.GMAIL_API_BASE_URL || 'https://gmail.googleapis.com',
  docsApiBaseUrl: process.env.DOCS_API_BASE_URL || 'https://docs.googleapis.com',
  sheetsApiBaseUrl: process.env.SHEETS_API_BASE_URL || 'https://sheets.googleapis.com',
  slidesApiBaseUrl: process.env.SLIDES_API_BASE_URL || 'https://slides.googleapis.com',
  tasksApiBaseUrl: process.env.TASKS_API_BASE_URL || 'https://tasks.googleapis.com',
  peopleApiBaseUrl: process.env.PEOPLE_API_BASE_URL || 'https://people.googleapis.com',
  formsApiBaseUrl: process.env.FORMS_API_BASE_URL || 'https://forms.googleapis.com',
  youtubeApiBaseUrl: process.env.YOUTUBE_API_BASE_URL || 'https://www.googleapis.com/youtube/v3',
  analyticsApiBaseUrl: process.env.ANALYTICS_API_BASE_URL || 'https://analyticsdata.googleapis.com',
  yoloSignatureDetectorUrl: process.env.YOLO_SIGNATURE_DETECTOR_URL || '',
  yoloSignatureDetectorModel: process.env.YOLO_SIGNATURE_DETECTOR_MODEL || 'yolo26-signature',
};
