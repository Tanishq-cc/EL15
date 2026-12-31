import {
  ConceptDiagramSchema,
  SmartGraphSchema,
  type ConceptDiagram,
  type SmartGraph,
} from "./ai-schemas";

export function isValidSmartGraph(graph: SmartGraph) {
  if (!SmartGraphSchema.safeParse(graph).success || graph.points.length < 3) return false;

  if (graph.type === "pie") {
    if (graph.xAxisLabel !== null || graph.yAxisLabel !== null || graph.equation !== null) return false;
    if (graph.points.some((point) => typeof point.x !== "string" || point.y <= 0)) return false;
    return new Set(graph.points.map((point) => point.x)).size === graph.points.length;
  }

  if (graph.xAxisLabel === null || graph.yAxisLabel === null || graph.equation !== null && graph.type !== "function") {
    return false;
  }

  if (graph.type === "bar") {
    if (graph.equation !== null) return false;
    if (graph.points.some((point) => typeof point.x !== "string" || point.y < 0)) return false;
    return new Set(graph.points.map((point) => point.x)).size === graph.points.length;
  }

  const xValues: number[] = [];
  for (const point of graph.points) {
    if (typeof point.x !== "number") return false;
    xValues.push(point.x);
  }
  if (new Set(xValues).size !== xValues.length) return false;

  if (graph.type === "function") {
    return graph.equation === "y = x²" &&
      xValues.every((value, index) => index === 0 || value > xValues[index - 1]!) &&
      graph.points.every((point) =>
        typeof point.x === "number" &&
        point.x >= -10 &&
        point.x <= 10 &&
        Math.abs(point.y - point.x * point.x) < 0.0001,
      );
  }

  if (graph.type === "line") {
    return xValues.every((value, index) => index === 0 || value > xValues[index - 1]!);
  }
  return true;
}

export function isValidConceptDiagram(diagram: ConceptDiagram) {
  if (!ConceptDiagramSchema.safeParse(diagram).success) return false;
  const nodeIds = new Set(diagram.nodes.map((node) => node.id));
  if (nodeIds.size !== diagram.nodes.length) return false;
  return diagram.edges.every((edge) =>
    edge.from !== edge.to && nodeIds.has(edge.from) && nodeIds.has(edge.to),
  );
}
