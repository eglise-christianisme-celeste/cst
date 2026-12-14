import { Fragment, type ReactNode } from "react";

import type { InlineNode, RichBlock } from "@/lib/richText";

// Au-delà, une adresse peut se couper n'importe où (voir le mixin `rich-text`).
const LONG_URL = 32;

/**
 * Affiche les blocs produits par `parseRichText` (lib/richText.ts).
 *
 * Rendu par React uniquement : le texte saisi au back-office n'est jamais
 * injecté comme HTML. Les liens ne viennent que d'adresses web ou e-mail
 * reconnues par le module : seuls https, http et mailto sont possibles.
 *
 * Les éléments sont rendus sans enveloppe, pour hériter des styles du conteneur
 * (mixin `rich-text` de styles/_mixins.scss).
 */
function renderInline(nodes: InlineNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "text":
        return <Fragment key={index}>{node.text}</Fragment>;
      case "break":
        return <br key={index} />;
      case "strong":
        return <strong key={index}>{renderInline(node.children)}</strong>;
      case "em":
        return <em key={index}>{renderInline(node.children)}</em>;
      case "link":
        return node.kind === "email" ? (
          <a key={index} href={node.href}>
            {node.text}
          </a>
        ) : (
          <a
            key={index}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            data-long-url={node.text.length > LONG_URL ? "" : undefined}
          >
            {node.text}
          </a>
        );
      default:
        return null;
    }
  });
}

export default function RichText({ blocks }: { blocks: RichBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.type) {
          case "heading":
            return block.level === 2 ? (
              <h2 key={index}>{renderInline(block.content)}</h2>
            ) : (
              <h3 key={index}>{renderInline(block.content)}</h3>
            );
          case "list":
            return block.ordered ? (
              <ol key={index} start={block.start === 1 ? undefined : block.start}>
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>{renderInline(item)}</li>
                ))}
              </ol>
            ) : (
              <ul key={index}>
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>{renderInline(item)}</li>
                ))}
              </ul>
            );
          case "quote":
            return (
              <blockquote key={index}>
                <p>{renderInline(block.content)}</p>
              </blockquote>
            );
          case "paragraph":
          default:
            return <p key={index}>{renderInline(block.content)}</p>;
        }
      })}
    </>
  );
}
