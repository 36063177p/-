import { GoogleGenAI, Type } from "@google/genai";
import { FabricSample, InteriorStyle, CustomColor } from "../types";

export async function analyzeCatalog(base64Image: string): Promise<FabricSample[]> {
  const apiKey = process.env.GEMINI_API_KEY || "";
  const ai = new GoogleGenAI({ apiKey });
  const model = "gemini-3-flash-preview"; // Use standard flash for analysis
  
  const prompt = `
    Analyze this fabric catalog image. 
    1. Identify individual square fabric samples.
    2. For each sample, provide:
       - Normalized coordinates (0-1000) for the bounding box [ymin, xmin, ymax, xmax].
       - The texture type (e.g., velvet, linen, leather, silk, cotton).
       - The dominant color name and its most accurate hex code (e.g., #RRGGBB).
    Return the data as a JSON array of objects.
  `;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image.split(",")[1] || base64Image,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            texture: { type: Type.STRING },
            color: { type: Type.STRING },
            hex: { type: Type.STRING },
            bounds: {
              type: Type.ARRAY,
              items: { type: Type.NUMBER },
              description: "[ymin, xmin, ymax, xmax] normalized 0-1000"
            }
          },
          required: ["texture", "color", "hex", "bounds"]
        }
      }
    }
  });

  const text = response.text;
  if (!text) {
    throw new Error("No response from Gemini during analysis");
  }

  let results;
  try {
    results = JSON.parse(text);
  } catch (e) {
    console.error("Failed to parse Gemini response", text);
    throw new Error("Invalid response format from Gemini");
  }
  
  if (!Array.isArray(results)) {
    results = [];
  }
  
  // Map to our internal type
  return results.map((res: any, index: number) => ({
    id: `sample-${index}`,
    texture: res.texture,
    color: res.color,
    hex: res.hex,
    bounds: {
      y: res.bounds[0],
      x: res.bounds[1],
      height: res.bounds[2] - res.bounds[0],
      width: res.bounds[3] - res.bounds[1]
    },
    url: "" // To be filled by client-side cropping
  }));
}

function isFabricSample(obj: any): obj is FabricSample {
  return obj && typeof obj.url === 'string' && obj.url !== '';
}

export async function generateScene(
  primary: FabricSample | CustomColor,
  accents: (FabricSample | CustomColor)[],
  style: InteriorStyle
): Promise<string> {
  const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || "";
  const ai = new GoogleGenAI({ apiKey });
  const model = "gemini-2.5-flash-image";
  
  const stylePrompts: Record<InteriorStyle, string> = {
    'كلاسيكي فاخر': "A high-end classic luxury living room. Meticulously apply the EXACT pattern and color from the primary reference ({PRIMARY_DESC}) to the main sofa and armchairs. Integrate the accent colors/fabrics ({ACCENT_DESC}) harmoniously on the piping, trims, accent pillows, and upholstered wall panels, creating a sophisticated and cohesive look.",
    'مودرن حديث': "A sleek modern minimalist living room. The main sectional sofa MUST feature the EXACT pattern from the primary reference ({PRIMARY_DESC}). Use the accent colors/fabrics ({ACCENT_DESC}) for the sofa's piping, decorative trims, and a signature lounge chair, ensuring a balanced and high-end aesthetic.",
    'جلسة أرضية': "A contemporary Arabic Majlis (ground seating). Apply the EXACT pattern and texture from the primary reference ({PRIMARY_DESC}) exclusively to the floor cushions (base). The backrests and decorative pillows MUST be upholstered using the accent colors/fabrics ({ACCENT_DESC}). This creates a beautiful multi-tone contrast where the patterns on the cushions and backrests align perfectly.",
    'اسكندنافي': "A bright Scandinavian living room. The main sofa MUST be upholstered with the EXACT pattern from the primary reference ({PRIMARY_DESC}). Use the accent colors/fabrics ({ACCENT_DESC}) for the sofa's piping, trims, and cozy soft furnishings, ensuring a warm and perfectly coordinated look.",
    'صناعي': "An industrial loft living room. The large modular sofa MUST precisely replicate the pattern from the primary reference ({PRIMARY_DESC}). Integrate the accent colors/fabrics ({ACCENT_DESC}) on the sofa's piping, heavy-duty trims, and industrial-style ottomans for a bold, harmonious contrast.",
    'تصميم ثلاثي الأبعاد': "A professional 3D architectural visualization. Replicate the fabric from the primary reference ({PRIMARY_DESC}) on the main furniture with microscopic precision. Harmoniously blend the accent colors/fabrics ({ACCENT_DESC}) into the piping, trims, and decorative elements of the scene. High-end Octane/Unreal Engine 5 render style."
  };

  const primaryDesc = isFabricSample(primary) 
    ? `${primary.texture} texture in ${primary.color} color (${primary.hex})`
    : `solid color ${primary.name} (${primary.hex})`;

  const accentDesc = accents.length > 0 
    ? accents.map(a => isFabricSample(a) 
        ? `${a.texture} texture in ${a.color} color (${a.hex})`
        : `solid color ${a.name} (${a.hex})`
      ).join(", ")
    : "matching and complementary tones";

  let prompt = stylePrompts[style]
    .replace("{PRIMARY_DESC}", primaryDesc)
    .replace("{ACCENT_DESC}", accentDesc);

  prompt += " 100% photorealistic, 8k resolution, professional architectural photography, cinematic lighting. CRITICAL: The fabric patterns, colors, and textures from the provided reference images must be IDENTICAL to the source and applied with meticulous precision to the furniture. Ensure a harmonious and high-end integration of both primary and accent fabrics.";

  const parts: any[] = [];

  // Add primary image if available
  if (isFabricSample(primary)) {
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: primary.url.split(",")[1]
      }
    });
  }

  // Add accent images if available
  accents.forEach(accent => {
    if (isFabricSample(accent)) {
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: accent.url.split(",")[1]
        }
      });
    }
  });

  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts
    },
    config: {
      imageConfig: {
        aspectRatio: "16:9",
        imageSize: "1K"
      }
    }
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }

  throw new Error("Failed to generate image");
}
