import { memo, type ComponentProps } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import styles from "./AssistantReply.module.css";

const plugins = [remarkGfm, remarkBreaks];

function ReplyLink({ href, children, title, id, ...props }: ComponentProps<"a">) {
  if (!href) return children;
  return (
    <a
      href={href}
      title={title}
      id={id}
      aria-label={props["aria-label"]}
      aria-describedby={props["aria-describedby"]}
      target={href.startsWith("#") ? undefined : "_blank"}
      rel="noreferrer"
    >
      {children}
    </a>
  );
}

const components: Components = {
  a: ReplyLink,
  h1: ({ children }) => <h2>{children}</h2>,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
  img: ({ src, alt, title }) => (
    <ReplyLink href={typeof src === "string" ? src : undefined} title={title}>
      {alt || "View image"}
    </ReplyLink>
  ),
};

export const AssistantReply = memo(function AssistantReply({ content }: { content: string }) {
  return (
    <div className={styles.reply}>
      <Markdown remarkPlugins={plugins} components={components} skipHtml>
        {content}
      </Markdown>
    </div>
  );
});
