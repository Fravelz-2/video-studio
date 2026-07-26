import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Props = { content: string };

export function AgentMarkdown({ content }: Props) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => (
          <h1 className="mb-4 text-[1.75em] font-semibold tracking-tight text-foreground">
            {children}
          </h1>
        ),
        h2: ({ children }) => (
          <h2 className="mt-8 mb-3 text-[1.35em] font-medium text-foreground">
            {children}
          </h2>
        ),
        h3: ({ children }) => (
          <h3 className="mt-6 mb-2 text-[1.15em] font-medium text-foreground">
            {children}
          </h3>
        ),
        p: ({ children }) => (
          <p className="mb-3 text-[1em] leading-relaxed text-foreground/90">
            {children}
          </p>
        ),
        ul: ({ children }) => (
          <ul className="mb-3 list-disc space-y-1.5 pl-5 text-[1em] text-foreground/90">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="mb-3 list-decimal space-y-1.5 pl-5 text-[1em] text-foreground/90">
            {children}
          </ol>
        ),
        li: ({ children }) => <li className="leading-relaxed">{children}</li>,
        a: ({ href, children }) => (
          <a
            href={href}
            className="text-accent underline-offset-2 hover:underline"
          >
            {children}
          </a>
        ),
        code: ({ className, children }) => {
          const isBlock = Boolean(className);
          if (isBlock) {
            return (
              <code className="font-mono text-[0.9em] text-foreground">
                {children}
              </code>
            );
          }
          return (
            <code className="rounded bg-panel-elevated px-1.5 py-0.5 font-mono text-[0.9em] text-foreground">
              {children}
            </code>
          );
        },
        pre: ({ children }) => (
          <pre className="mb-4 overflow-x-auto rounded-lg border border-border bg-panel-elevated p-4 text-[0.9em] leading-relaxed">
            {children}
          </pre>
        ),
        table: ({ children }) => (
          <div className="mb-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[1em]">
              {children}
            </table>
          </div>
        ),
        thead: ({ children }) => (
          <thead className="border-b border-border text-muted">{children}</thead>
        ),
        th: ({ children }) => (
          <th className="px-2 py-2.5 font-medium">{children}</th>
        ),
        td: ({ children }) => (
          <td className="border-t border-border px-2 py-2.5 align-top text-foreground/90">
            {children}
          </td>
        ),
        blockquote: ({ children }) => (
          <blockquote className="mb-3 border-l-2 border-border pl-3 text-[1em] text-muted">
            {children}
          </blockquote>
        ),
        hr: () => <hr className="my-8 border-border" />,
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
