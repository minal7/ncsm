import { GoogleGenerativeAI } from "@google/generative-ai";

const DEFAULT_GEMINI_MODEL = "gemini-3.0-flash";
const MODEL_FALLBACKS = [
  "gemini-3-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
] as const;

const genAI = new GoogleGenerativeAI(
  process.env.GEMINI_API_KEY || ""
);

function getCandidateModels(): string[] {
  const configured = (process.env.GEMINI_MODEL || "").trim();
  return Array.from(
    new Set(
      [configured, DEFAULT_GEMINI_MODEL, ...MODEL_FALLBACKS].filter(
        (value): value is string => Boolean(value)
      )
    )
  );
}

function isModelNotSupportedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || "");
  return (
    message.includes("[404 Not Found]") ||
    message.includes("is not found for API version") ||
    message.includes("is not supported for generateContent")
  );
}

type GeminiContent =
  | string
  | Array<
      | string
      | {
          inlineData: {
            mimeType: string;
            data: string;
          };
        }
    >;

export async function generateWithModelFallback(content: GeminiContent, preferredModels: string[] = []): Promise<string> {
  const candidates = [...new Set([...preferredModels, ...getCandidateModels()])];
  let lastError: unknown = null;

  for (const modelName of candidates) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent(content);
      return result.response.text();
    } catch (error) {
      lastError = error;
      if (isModelNotSupportedError(error)) {
        continue;
      }
      throw error;
    }
  }

  throw lastError || new Error("No Gemini model was available for generateContent.");
}

export async function identifyCar(imageBase64: string): Promise<string> {
  try {
    return await generateWithModelFallback([
      "Identify the car in this image. Provide the make, model, approximate year, and any notable features or modifications you can see. Format it nicely.",
      {
        inlineData: {
          mimeType: "image/jpeg",
          data: imageBase64,
        },
      },
    ]);
  } catch (error) {
    console.error("Error identifying car:", error);
    return "Unable to identify the car. Please try again.";
  }
}

export async function chatAboutCars(
  message: string,
  history: { role: string; content: string }[]
): Promise<string> {
  try {
    const contextMessages = history
      .slice(-10)
      .map((m) => `${m.role}: ${m.content}`)
      .join("\n");

    const prompt = `You are a knowledgeable and enthusiastic car expert assistant for a car social media platform called NCSM (National Car Social Media). You help users with car-related questions, recommendations, identification, modifications advice, and general automotive knowledge. Be friendly, detailed, and passionate about cars.

Previous conversation:
${contextMessages}

User: ${message}

Respond helpfully and conversationally:`;

    return await generateWithModelFallback(prompt);
  } catch (error) {
    console.error("Error in car chat:", error);
    return "Sorry, I'm having trouble responding right now. Please try again!";
  }
}

export async function generateCarDescription(
  make: string,
  model: string,
  year: number,
  mods?: string[]
): Promise<string> {
  try {
    const modsText = mods?.length ? `Modifications: ${mods.join(", ")}` : "";
    const prompt = `Write a short, engaging description (2-3 sentences) for a ${year} ${make} ${model} on a car social media platform. ${modsText}. Make it sound enthusiastic but not over the top.`;
    return await generateWithModelFallback(prompt);
  } catch (error) {
    console.error("Error generating description:", error);
    return "";
  }
}
