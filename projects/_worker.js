// JAVA1KIND™ Auto Hero Image Generator for Cloudflare Pages
// Handles: /projects/assets/img/<project-id>.png
// Uses R2 (JAVA1KIND_ASSETS) + Workers AI (AI binding)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Only intercept /projects/assets/img/*.png
    if (!url.pathname.startsWith("/projects/assets/img/")) {
      // Let normal static pages handle everything else
      return env.ASSETS.fetch(request);
    }

    const projectId = getProjectIdFromPath(url.pathname);
    if (!projectId) {
      return new Response("Not found", { status: 404 });
    }

    const objectKey = `projects/assets/img/${projectId}.png`;

    try {
      // 1) Try to read existing object from R2
      const existing = await env.JAVA1KIND_ASSETS.get(objectKey);
      if (existing && existing.body) {
        const headers = new Headers();
        headers.set("Content-Type", "image/png");
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        return new Response(existing.body, { headers });
      }

      // 2) Not in R2: generate with Workers AI
      const prompt = buildPrompt(projectId);

      const aiResult = await env.AI.run(
        "@cf/black-forest-labs/flux-1-schnell",
        {
          prompt,
          // You can tweak these; keeping simple for now
          steps: 4,
          seed: Math.floor(Math.random() * 1000000)
        }
      );

      if (!aiResult || !aiResult.image) {
        return new Response("Image generation failed", { status: 502 });
      }

      const bytes = base64ToBytes(aiResult.image);

      // 3) Store into R2 for future requests
      await env.JAVA1KIND_ASSETS.put(objectKey, bytes, {
        httpMetadata: {
          contentType: "image/png",
          cacheControl: "public, max-age=31536000, immutable"
        }
      });

      // 4) Return newly generated image
      return new Response(bytes, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, immutable"
        }
      });

    } catch (err) {
      console.error("JAVA1KIND hero worker error:", err);
      return new Response("Internal error generating image", { status: 500 });
    }
  }
};

/**
 * Parse project id from /projects/assets/img/<id>.png
 */
function getProjectIdFromPath(pathname) {
  const parts = pathname.split("/");
  const file = parts[parts.length - 1] || "";
  if (!file.toLowerCase().endsWith(".png")) return null;
  const id = file.slice(0, -4); // remove .png
  if (!/^[a-z0-9\-]+$/i.test(id)) return null;
  return id;
}

/**
 * Build a cinematic hero prompt based on the project id
 */
function buildPrompt(projectId) {
  const prettyName = projectIdToName(projectId);

  const style =
    "cinematic 4K ultra-wide hero banner, dark high-contrast futuristic UI, " +
    "glowing edges, depth, soft volumetric light, no faces, no characters, " +
    "system and operating-system architecture vibe, suitable as website hero background";

  const tagline =
    `Hero visual for the proprietary JAVA1KIND™ project "${prettyName}". ` +
    "Enterprise-grade, secure, closed-source, research-level technology.";

  const copyrightLine =
    "Include a small, tasteful text label in the lower-right corner that says: " +
    "© 2025 Devin B. Royal. All Rights Reserved.";

  return `${style}. ${tagline} ${copyrightLine}`;
}

/**
 * Convert Workers AI base64 to bytes
 */
function base64ToBytes(b64) {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Convert "post-quantum-cryptography" => "Post Quantum Cryptography"
 */
function projectIdToName(id) {
  return id
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
