// JAVA1KIND™ Image Auto-Generator Worker
// Uses Workers AI (flux-1-schnell) + R2 to auto-generate hero images
// Path: /projects/assets/img/<project-id>.png

export interface Env {
  AI: Ai;                       // Workers AI binding
  JAVA1KIND_ASSETS: R2Bucket;   // R2 bucket binding
}

const IMAGE_PREFIX = "projects/assets/img/";

/**
 * Utility: basic ID → display name
 * "post-quantum-cryptography" -> "Post Quantum Cryptography"
 */
function projectIdToName(id: string): string {
  return id
    .split("-")
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
}

/**
 * Utility: build a cinematic hero prompt for a given project.
 * You can tune the style string as you like.
 */
function buildPrompt(projectId: string): string {
  const name = projectIdToName(projectId);

  const style = [
    "cinematic 4K ultra-wide hero banner",
    "dark, high-contrast, futuristic UI aesthetic",
    "subtle grid, neon edges, depth, volumetric light",
    "no faces, no characters, system/OS/architecture vibe",
    "suitable as a website hero section background",
  ].join(", ");

  const tagline = `Hero visual for the proprietary JAVA1KIND™ project "${name}". Secure, enterprise-grade, closed-source, research-level technology.`;

  const copyrightLine =
    "Include a small, tasteful text label in the lower-right corner that reads: © 2025 Devin B. Royal. All Rights Reserved.";

  return `${style}. ${tagline} ${copyrightLine}`;
}

/**
 * Utility: parse project id from /projects/assets/img/<id>.png
 */
function parseProjectId(pathname: string): string | null {
  if (!pathname.startsWith("/projects/assets/img/")) return null;
  const filename = pathname.split("/").pop() || "";
  if (!filename.toLowerCase().endsWith(".png")) return null;
  const id = filename.slice(0, -4); // drop ".png"
  if (!/^[a-z0-9\-]+$/i.test(id)) return null;
  return id;
}

/**
 * Convert Workers AI base64 image -> Uint8Array
 */
function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const projectId = parseProjectId(url.pathname);

    // Only handle the image paths we care about
    if (!projectId) {
      return new Response("Not found", { status: 404 });
    }

    const objectKey = `${IMAGE_PREFIX}${projectId}.png`;

    try {
      // 1) Try to read from R2 first
      const existing = await env.JAVA1KIND_ASSETS.get(objectKey);
      if (existing && existing.body) {
        const headers = new Headers();
        headers.set("Content-Type", "image/png");
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        existing.writeHttpMetadata(headers);
        return new Response(existing.body, { headers });
      }

      // 2) Not found in R2 → generate with Workers AI
      const prompt = buildPrompt(projectId);

      const aiResponse: any = await env.AI.run(
        "@cf/black-forest-labs/flux-1-schnell",
        {
          prompt,
          // You can tweak steps/seed if you like; defaults are usually fine
          steps: 4,
          seed: Math.floor(Math.random() * 1_000_000),
        }
      );

      if (!aiResponse || !aiResponse.image) {
        return new Response("AI generation failed", { status: 502 });
      }

      const bytes = base64ToBytes(aiResponse.image);

      // 3) Store into R2 for future fast access
      await env.JAVA1KIND_ASSETS.put(objectKey, bytes, {
        httpMetadata: {
          contentType: "image/png",
          cacheControl: "public, max-age=31536000, immutable",
        },
      });

      // 4) Return the newly generated PNG
      return new Response(bytes, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    } catch (err: any) {
      // Fail safe: if something goes wrong, you get a clear error
      console.error("Error in JAVA1KIND image worker:", err);
      return new Response("Internal error generating image", {
        status: 500,
      });
    }
  },
} satisfies ExportedHandler<Env>;
