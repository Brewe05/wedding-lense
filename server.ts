import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn('GEMINI_API_KEY environment variable is not configured.');
      return null;
    }
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

const fallbackChallenges = [
  "Find the couple laughing together.",
  "Capture the most colorful outfit or tie.",
  "Take a photo of someone tearing up during a speech.",
  "Snap a picture of the best dance floor moves.",
  "Capture a candid moment of pure joy.",
  "Photograph two guests sharing a warm toast."
];

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '20mb' }));

  // API Routes
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/challenge', async (_req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        const randomFallback = fallbackChallenges[Math.floor(Math.random() * fallbackChallenges.length)];
        return res.json({ challenge: randomFallback });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-flash-latest',
        contents: "Give me a short, fun wedding photo challenge for a guest. Just the challenge text, e.g., 'Find the couple laughing' or 'Capture the most colorful tie'.",
        config: { temperature: 0.8 }
      });

      const text = response.text?.trim() || fallbackChallenges[0];
      res.json({ challenge: text });
    } catch (error) {
      console.error('Gemini API challenge error:', error);
      const randomFallback = fallbackChallenges[Math.floor(Math.random() * fallbackChallenges.length)];
      res.json({ challenge: randomFallback });
    }
  });

  app.post('/api/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body || {};
      if (!audioBase64) {
        return res.status(400).json({ error: 'Audio data is required' });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.json({ transcription: 'Heartfelt voice message recorded for the couple.' });
      }

      // Remove data URL prefix if present
      const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;

      const response = await ai.models.generateContent({
        model: 'gemini-flash-latest',
        contents: [
          { text: "Transcribe this audio message for a wedding guestbook. Just the transcribed speech text, please." },
          { inlineData: { data: cleanBase64, mimeType: mimeType || "audio/webm" } }
        ]
      });

      const transcription = response.text?.trim() || 'Audio message recorded.';
      res.json({ transcription });
    } catch (error) {
      console.error('Gemini API transcribe error:', error);
      res.json({ transcription: 'Voice message recorded.' });
    }
  });

  // Vite middleware or production static files
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
