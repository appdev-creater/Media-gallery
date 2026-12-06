import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import { mountGitHubRoutes } from "./server/githubSync.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  mountGitHubRoutes(app);

  app.post("/api/analyze-face", async (req, res) => {
    try {
      const { imageBase64, mimeType, existingProfiles } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        existingProfiles?: Array<{ id: string; name: string; descriptorSummary?: string }>;
      };

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Missing imageBase64 payload." });
        return;
      }

      const cleanBase64 = imageBase64.includes(",")
        ? imageBase64.split(",")[1]
        : imageBase64;

      const ai = getAiClient();

      const profileContext =
        existingProfiles && existingProfiles.length > 0
          ? `Known person profiles in the user's gallery:\n${existingProfiles
              .map(
                (p) =>
                  `- id="${p.id}", name="${p.name}"${
                    p.descriptorSummary ? `, notes="${p.descriptorSummary}"` : ""
                  }`
              )
              .join("\n")}\nIf a detected face clearly matches one of these known profiles, set matchedProfileId to their exact id; otherwise leave matchedProfileId empty.`
          : "No existing person profiles yet. Leave matchedProfileId empty and provide a sensible suggestedName (e.g. 'Person 1' or a descriptive label).";

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || "image/jpeg",
                data: cleanBase64,
              },
            },
            {
              text:
                "Detect all human faces in this photograph. For each face, estimate precise normalized bounding box coordinates (0-1000 scale where 0,0 is top-left and 1000,1000 is bottom-right) tightly framing ONLY the face, plus eye/nose center coordinates (0-1000 scale). " +
                "CRITICAL FOR FACE-ONLY MASK CUTOUT (NO NECK, NO HAIR, NO BODY PARTS, NO OBJECTS): " +
                "Output 'faceMaskContour': 16 to 24 clockwise points (0-1000 coordinates) tightly tracing ONLY the complete human face: use at least 5 evenly spaced points forming a SMOOTH ROUNDED ARCH across the forehead hairline (never a sharp peak or triangle), continuing around the outer temples and full cheeks/cheekbones (excluding protruding ears and hair), down the outer jawline to the FULL bottom curve of the chin (STOP strictly at the chin underside crease — NEVER clip off the chin/lips, and NEVER include neck, throat, collar, shoulders, or background). " +
                "Also output 'headContour': 14 to 18 points tracing the outer head/hairline silhouette. " +
                "Classify the head pose angle into one of: 'Front', 'Three-Quarter Left', 'Three-Quarter Right', 'Profile Left', 'Profile Right', 'High Angle', 'Low Angle', along with estimated yawDeg (-90 to 90), pitchDeg (-45 to 45), and rollDeg (-45 to 45). " +
                profileContext,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sceneTags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 to 5 concise descriptive tags for the photo scene.",
              },
              faces: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    matchedProfileId: {
                      type: Type.STRING,
                      description: "Matching existing profile id if confident, else empty string.",
                    },
                    suggestedName: {
                      type: Type.STRING,
                      description: "Short display name if matched or a clean label like 'Portrait Subject'.",
                    },
                    descriptorSummary: {
                      type: Type.STRING,
                      description: "Brief visual facial/hair traits for future angle matching.",
                    },
                    angleCategory: {
                      type: Type.STRING,
                      description:
                        "One of: Front, Three-Quarter Left, Three-Quarter Right, Profile Left, Profile Right, High Angle, Low Angle",
                    },
                    yawDeg: { type: Type.INTEGER },
                    pitchDeg: { type: Type.INTEGER },
                    rollDeg: { type: Type.INTEGER },
                    confidence: { type: Type.INTEGER },
                    boundingBox: {
                      type: Type.OBJECT,
                      properties: {
                        x: { type: Type.INTEGER },
                        y: { type: Type.INTEGER },
                        width: { type: Type.INTEGER },
                        height: { type: Type.INTEGER },
                      },
                      required: ["x", "y", "width", "height"],
                    },
                    faceCenter: {
                      type: Type.OBJECT,
                      properties: {
                        x: { type: Type.INTEGER },
                        y: { type: Type.INTEGER },
                      },
                      required: ["x", "y"],
                    },
                    headContour: {
                      type: Type.ARRAY,
                      description: "14-18 clockwise points (0..1000) tracing outer head and chin.",
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          x: { type: Type.INTEGER },
                          y: { type: Type.INTEGER },
                        },
                        required: ["x", "y"],
                      },
                    },
                    faceMaskContour: {
                      type: Type.ARRAY,
                      description: "18-24 clockwise points (0..1000) tracing strictly ONLY the face (forehead hairline, cheeks, jawline, chin bottom — zero neck/body/hair/background).",
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          x: { type: Type.INTEGER },
                          y: { type: Type.INTEGER },
                        },
                        required: ["x", "y"],
                      },
                    },
                  },
                  required: [
                    "angleCategory",
                    "yawDeg",
                    "pitchDeg",
                    "rollDeg",
                    "confidence",
                    "boundingBox",
                    "faceCenter",
                    "descriptorSummary",
                    "headContour",
                    "faceMaskContour",
                  ],
                },
              },
            },
            required: ["faces", "sceneTags"],
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to analyze face with Gemini API.";
      console.error("[/api/analyze-face] Error:", err);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    // Prevent @vite/client from opening a failing WebSocket when HMR is disabled,
    // while keeping transport.connect/send valid for plugins like vite-plugin-pwa.
    app.get("/@vite/client", async (req, res, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl);
        if (!result) return next();
        const code = result.code.replace(
          /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
          "let wsTransport = { async connect() {}, async disconnect() {}, send() {} };"
        );
        res.setHeader("Content-Type", "text/javascript");
        res.setHeader("Cache-Control", "no-cache");
        res.send(code);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Kroma Vault server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
