import type { Note } from "./api";

const now = Date.now();

export const demoNotes: Note[] = [
  {
    id: "demo-welcome",
    title: "A place for your thoughts",
    body: "# A place for your thoughts\n\nWelcome to **Folio** — a little space for your ideas, everyday discoveries, and things you don’t want to forget.\n\n## Make yourself at home\n\nStart with a thought. Turn it into something more. There’s no right way to fill a blank page.\n\n- Capture an idea before it slips away\n- Keep your projects and plans together\n- Write something just for yourself\n\n> Small notes. Endless possibilities.\n\n## Simply Markdown\n\nA few simple characters are all you need. Write naturally, and watch your words take shape.\n\n```markdown\n# A big idea\n**Something important**\n- One small step\n- And then another\n```\n\nYour notes are **private by default**. When you’re ready, flip the Published switch and share a little piece of your world.",
    published: false,
    updated_at: new Date(now - 5 * 60000).toISOString(),
    author: "You",
  },
  {
    id: "demo-ideas",
    title: "Little things, big ideas",
    body: "# Little things, big ideas\n\nA running collection of sparks. No idea is too small to write down.\n\n## On my mind\n\n- A slower morning, with a notebook and a good coffee\n- A tiny website for my favorite recipes\n- A weekend without a plan\n- A reading corner by the window\n\n## A thought to come back to\n\n> Pay attention. Be astonished. Tell about it.\n\nSometimes the best ideas start with simply noticing.",
    published: false,
    updated_at: new Date(now - 2 * 3600000).toISOString(),
    author: "You",
  },
  {
    id: "demo-markdown",
    title: "The Markdown field guide",
    body: "# The Markdown field guide\n\nSimple tools for making your words feel at home.\n\n## The essentials\n\n| Write this | To make this |\n| --- | --- |\n| `# Heading` | A big heading |\n| `## Heading` | A smaller heading |\n| `**bold**` | **Bold text** |\n| `*italic*` | *Italic text* |\n| `- A thought` | A bullet list |\n| `> A quote` | A blockquote |\n\n## A little structure\n\n1. Begin with an idea\n2. Give it a title\n3. Find the right words\n\nUse three backticks to make a code block, or a single backtick for `inline code`.\n\n---\n\nThat’s all you need. The rest is yours to write.",
    published: false,
    updated_at: new Date(now - 86400000).toISOString(),
    author: "You",
  },
];
