import type { ConceptDiagram as ConceptDiagramData } from "../lib/ai-schemas";

export default function ConceptDiagram({
  diagram,
}: {
  diagram: ConceptDiagramData;
}) {
  const nodes = new Map(diagram.nodes.map((node) => [node.id, node]));

  return (
    <figure className="concept-diagram" aria-label={`Concept diagram: ${diagram.title}`}>
      <figcaption>{diagram.title}</figcaption>
      <ol>
        {diagram.edges.map((edge, index) => {
          const from = nodes.get(edge.from);
          const to = nodes.get(edge.to);
          if (!from || !to) return null;
          return (
            <li key={`${edge.from}-${edge.to}-${index}`}>
              <article>
                <strong>{from.label}</strong>
                <p>{from.detail}</p>
              </article>
              <div className="concept-diagram-link" aria-label={edge.label || "leads to"}>
                <span>{edge.label || "leads to"}</span>
                <b aria-hidden="true">→</b>
              </div>
              <article>
                <strong>{to.label}</strong>
                <p>{to.detail}</p>
              </article>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
