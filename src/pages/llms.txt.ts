import type { APIRoute } from "astro";

import { AUTHOR, SITE } from "../config";
import { formatDate } from "../utils/date";
import { collectTags, getPublishedPosts } from "../utils/posts";

/**
 * https://llmstxt.org — a plain-text index of the site for language models,
 * built from the same collection that drives the pages.
 */
export const GET: APIRoute = async ({ site }) => {
  const posts = await getPublishedPosts();
  const tags = collectTags(posts);
  const absolute = (path: string) => new URL(path, site).href;

  const lines = [
    `# ${SITE.title}`,
    "",
    `> ${SITE.description}`,
    "",
    `Written by ${AUTHOR.name} (${AUTHOR.url}).`,
    "",
    "## Posts",
    "",
    ...posts.map(
      (post) =>
        `- [${post.data.title}](${absolute(`/blog/${post.id}/`)}): ${
          post.data.description ? `${post.data.description} ` : ""
        }Published ${formatDate(post.data.pubDate)}.`,
    ),
    "",
    "## Pages",
    "",
    `- [Blog](${absolute("/blog/")}): every post, newest first.`,
    `- [Storyboard](${absolute("/storyboard/")}): production board in story order (plates / keyframes / cells). Purpose unknown → help; nature lane finished; sticky situation and help waiting; gold roof and cliff-down cut. Status: Finished, Parked, Waiting, Cut.`,
    `- [Stage](${absolute("/stage/")}): real-time shoot prototype. Eight board shots play as blocks with one rig that holds the body lock. The frames are not the locked film.`,
    `- [Tags](${absolute("/tags/")}): ${tags.map((t) => t.name).join(", ")}.`,
    `- [About](${absolute("/about/")}): about Team Rust Boy AI and this site.`,
    "",
    "## Feeds",
    "",
    `- [RSS](${absolute("/rss.xml")})`,
    `- [Sitemap](${absolute("/sitemap-index.xml")})`,
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
