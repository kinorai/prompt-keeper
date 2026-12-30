import { isRenderableDataUrl, STORED_IMAGE_KEY_PREFIX } from "@/lib/image-types";
import { getPresignedUrl } from "@/lib/s3";
import type { SearchHit } from "@/lib/search/types";

// The parts of a hit the image signing touches
interface MessageContentItem {
  type: string;
  text?: string;
  image_url?: { url: string; renderable?: boolean };
}

interface SignableMessage {
  content: string | MessageContentItem[];
  multimodal_content?: MessageContentItem[];
}

async function signImage(item: MessageContentItem) {
  if (item.type !== "image_url" || !item.image_url) return;
  // Always overwrite the flag: stored content comes from callers and may carry its own.
  // The UI auto-loads only renderable images; anything else becomes a link.
  item.image_url.renderable = isRenderableDataUrl(item.image_url.url ?? "");
  const key = item.image_url.url?.startsWith("s3://") ? item.image_url.url.slice("s3://".length) : null;
  // Only presign keys the upload path writes, never an arbitrary key a caller stored
  if (!key?.startsWith(STORED_IMAGE_KEY_PREFIX)) return;
  const signedUrl = await getPresignedUrl(key);
  if (signedUrl) {
    item.image_url.url = signedUrl;
    item.image_url.renderable = true;
  }
}

// Puts each message's multimodal content in place and signs the URLs of its S3 images
export async function signHitImages(hits: SearchHit[]) {
  const messages = hits.flatMap((hit) => (hit._source?.messages as SignableMessage[] | undefined) ?? []);
  await Promise.all(
    messages.map(async (message) => {
      // If multimodal_content exists, use it as the main content
      if (message.multimodal_content) message.content = message.multimodal_content;
      if (Array.isArray(message.content)) await Promise.all(message.content.map(signImage));
    }),
  );
}
