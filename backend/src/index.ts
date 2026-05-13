import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './lib/env.js';
import { healthRouter } from './routes/health.js';
import { mediaRouter } from './routes/media.js';
import { signatureRouter } from './routes/signature.js';

const app = express();

app.use(helmet());
app.use(cors({ origin: env.frontendOrigin, credentials: true }));
app.use(express.json({ limit: '10mb' }));

app.use('/api', healthRouter);
app.use('/api/media', mediaRouter);
app.use('/api/signature', signatureRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
});

app.listen(env.port, () => {
  console.log(`VEIP backend listening on ${env.port}`);
});
