import { BookOpen } from "lucide-react";
import Modal from "./Modal";

export default function MarkdownGuide({ onClose }: { onClose: () => void }) {
  return <Modal title="Markdown guide" onClose={onClose} wide>
    <div className="p-7 sm:p-9">
      <BookOpen size={25} className="mb-5 text-forest-700" />
      <h2 className="font-serif text-3xl">A few characters. A lot of possibility.</h2>
      <p className="mt-3 text-sm leading-6 text-[#85907e]">Markdown keeps you focused on your words. Here are the essentials.</p>
      <div className="mt-6 overflow-hidden rounded-xl border border-[#e3e9dc]">
        {[["# Heading", "A big heading"], ["## Heading", "A section heading"], ["**bold** and *italic*", "A little emphasis"], ["- First item", "A bullet list"], ["1. First step", "A numbered list"], ["> A thought worth keeping", "A blockquote"], ["[Title](https://example.com)", "A link"], ["`code`", "Inline code"], ["```\nYour code here\n```", "A code block"]].map(([syntax, label]) => <div key={syntax} className="grid grid-cols-2 gap-3 border-b border-[#e9ede3] px-4 py-3 text-xs last:border-0"><code className="whitespace-pre-wrap break-all text-forest-700">{syntax}</code><span className="self-center text-[#7b8873]">{label}</span></div>)}
      </div>
      <p className="mt-5 text-xs leading-5 text-[#929b8c]">Try it in the editor. Your preview is rendered by Folio’s API and updates as you write.</p>
    </div>
  </Modal>;
}
