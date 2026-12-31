"use client";

import { useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { BarChart3, MousePointer2 } from "lucide-react";
import type { SmartGraph as SmartGraphData } from "../lib/ai-schemas";
import type { Teacher } from "../lib/teachers";
import TeacherVoiceControls from "./teacher-voice-controls";

type SmartGraphProps = {
  graph: SmartGraphData;
  teacher: Teacher;
  angerLevel: 1 | 2 | 3;
};

const colors = ["#f5d74e", "#68d6e8", "#ff8277", "#b58aff", "#a6d36b", "#f7a453"];
const plot = { left: 82, right: 734, top: 28, bottom: 258 };

function displayNumber(value: number) {
  return Number.isInteger(value) ? String(value) : Number(value.toFixed(2)).toString();
}

function valueDescription(graph: SmartGraphData, index: number) {
  const point = graph.points[index];
  if (!point) return "";
  const x = typeof point.x === "number" ? displayNumber(point.x) : point.x;
  return `${graph.xAxisLabel ?? "Category"}: ${x}; ${graph.yAxisLabel ?? "Value"}: ${displayNumber(point.y)}`;
}

function InteractivePoint({
  index,
  x,
  y,
  radius,
  graph,
  onInspect,
}: {
  index: number;
  x: number;
  y: number;
  radius: number;
  graph: SmartGraphData;
  onInspect: (index: number) => void;
}) {
  const description = valueDescription(graph, index);
  return (
    <g
      className="smart-graph-point"
      role="button"
      tabIndex={0}
      aria-label={description}
      onMouseEnter={() => onInspect(index)}
      onFocus={() => onInspect(index)}
      onClick={() => onInspect(index)}
      onKeyDown={(event: KeyboardEvent<SVGGElement>) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onInspect(index);
        }
      }}
    >
      <circle cx={x} cy={y} r={Math.max(radius, 12)} fill="transparent" />
      <circle cx={x} cy={y} r={radius} fill="#f5d74e" stroke="#17151d" strokeWidth="2" />
      <title>{description}</title>
    </g>
  );
}

export default function SmartGraph({ graph, teacher, angerLevel }: SmartGraphProps) {
  const [activePoint, setActivePoint] = useState<number | null>(null);
  const graphTitleId = useId();
  const numericPoints = graph.points.filter(
    (point): point is { x: number; y: number } => typeof point.x === "number",
  );
  const minX = Math.min(...numericPoints.map((point) => point.x), 0);
  const maxX = Math.max(...numericPoints.map((point) => point.x), 1);
  const rawMinY = Math.min(...graph.points.map((point) => point.y), 0);
  const rawMaxY = Math.max(...graph.points.map((point) => point.y), 1);
  const minY = graph.type === "bar" ? 0 : rawMinY;
  const maxY = rawMaxY === minY ? minY + 1 : rawMaxY;
  const xAt = (value: number) =>
    plot.left + ((value - minX) / (maxX - minX || 1)) * (plot.right - plot.left);
  const yAt = (value: number) =>
    plot.bottom - ((value - minY) / (maxY - minY)) * (plot.bottom - plot.top);
  const categoryXAt = (index: number) =>
    plot.left + ((index + 0.5) / graph.points.length) * (plot.right - plot.left);
  const points = graph.points.map((point, index) => ({
    x: typeof point.x === "number" ? xAt(point.x) : categoryXAt(index),
    y: yAt(point.y),
    value: point.y,
    label: typeof point.x === "number" ? displayNumber(point.x) : point.x,
  }));
  const linePath = points.map((point) => `${point.x},${point.y}`).join(" ");
  const barWidth = Math.min(68, (plot.right - plot.left) / graph.points.length * 0.55);
  const activeDescription = activePoint === null ? "" : valueDescription(graph, activePoint);

  function inspect(index: number) {
    setActivePoint(index);
  }

  return (
    <article
      className="smart-graph-card"
      style={{ "--teacher-accent": teacher.color } as CSSProperties}
      aria-labelledby={graphTitleId}
    >
      <div className="smart-graph-heading">
        <p className="lesson-card-label"><BarChart3 size={14} /> VISUAL BREAKDOWN</p>
        <h3 id={graphTitleId}>{graph.title}</h3>
        <span className="graph-data-note">Illustrative teaching values — not real-world data</span>
      </div>
      <div className="smart-graph-canvas">
        {graph.type === "pie" ? (
          <div className="smart-pie-layout">
            <svg viewBox="0 0 220 220" role="img" aria-label={`${graph.title}, illustrative pie chart`}>
              <circle cx="110" cy="110" r="72" fill="none" stroke="#302d38" strokeWidth="36" />
              {(() => {
                const total = graph.points.reduce((sum, point) => sum + point.y, 0);
                const circumference = 2 * Math.PI * 72;
                let offset = 0;
                return graph.points.map((point, index) => {
                  const length = point.y / total * circumference;
                  const currentOffset = offset;
                  offset += length;
                  const description = `${point.x}: ${displayNumber(point.y)} (${Math.round(point.y / total * 100)}%)`;
                  return (
                    <circle
                      key={`${point.x}-${index}`}
                      className="smart-graph-point"
                      cx="110"
                      cy="110"
                      r="72"
                      fill="none"
                      stroke={colors[index % colors.length]}
                      strokeWidth="36"
                      strokeDasharray={`${length} ${circumference - length}`}
                      strokeDashoffset={-currentOffset}
                      transform="rotate(-90 110 110)"
                      role="button"
                      tabIndex={0}
                      aria-label={description}
                      onMouseEnter={() => inspect(index)}
                      onFocus={() => inspect(index)}
                      onClick={() => inspect(index)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          inspect(index);
                        }
                      }}
                    >
                      <title>{description}</title>
                    </circle>
                  );
                });
              })()}
              <text x="110" y="106" textAnchor="middle" className="smart-pie-total">
                {graph.points.length}
              </text>
              <text x="110" y="125" textAnchor="middle" className="smart-pie-caption">parts</text>
            </svg>
            <ul className="smart-graph-legend">
              {graph.points.map((point, index) => (
                <li key={`${point.x}-${index}`}>
                  <span style={{ backgroundColor: colors[index % colors.length] }} />
                  <strong>{point.x}</strong><small>{displayNumber(point.y)}</small>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <svg
            className="smart-graph-svg"
            viewBox="0 0 760 330"
            role="img"
            aria-label={`${graph.title}. Horizontal axis: ${graph.xAxisLabel}. Vertical axis: ${graph.yAxisLabel}. Illustrative teaching values.`}
          >
            {[0, 1, 2, 3, 4].map((tick) => {
              const y = plot.top + (tick / 4) * (plot.bottom - plot.top);
              const value = maxY - (tick / 4) * (maxY - minY);
              return (
                <g key={tick}>
                  <line x1={plot.left} x2={plot.right} y1={y} y2={y} className="smart-graph-gridline" />
                  <text x={plot.left - 10} y={y + 4} textAnchor="end" className="smart-graph-tick">
                    {displayNumber(value)}
                  </text>
                </g>
              );
            })}
            <line x1={plot.left} x2={plot.left} y1={plot.top} y2={plot.bottom} className="smart-graph-axis" />
            <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} className="smart-graph-axis" />
            {graph.type === "bar" && graph.points.map((point, index) => {
              const x = categoryXAt(index) - barWidth / 2;
              const y = yAt(point.y);
              const description = valueDescription(graph, index);
              return (
                <g
                  key={`${point.x}-${index}`}
                  className="smart-graph-point"
                  role="button"
                  tabIndex={0}
                  aria-label={description}
                  onMouseEnter={() => inspect(index)}
                  onFocus={() => inspect(index)}
                  onClick={() => inspect(index)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      inspect(index);
                    }
                  }}
                >
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(1, plot.bottom - y)}
                    rx="4"
                    fill={colors[index % colors.length]}
                  />
                  <title>{description}</title>
                </g>
              );
            })}
            {(graph.type === "line" || graph.type === "function") && (
              <polyline points={linePath} className="smart-graph-line" />
            )}
            {(graph.type === "scatter" || graph.type === "line" || graph.type === "function") &&
              points.map((point, index) => (
                <InteractivePoint
                  key={`${point.label}-${index}`}
                  index={index}
                  x={point.x}
                  y={point.y}
                  radius={graph.type === "scatter" ? 6 : 5}
                  graph={graph}
                  onInspect={inspect}
                />
              ))}
            {points.map((point) => (
              <text
                key={`${point.label}-label`}
                x={point.x}
                y={plot.bottom + 19}
                textAnchor="middle"
                className="smart-graph-tick"
              >
                {point.label.length > 12 ? `${point.label.slice(0, 11)}…` : point.label}
              </text>
            ))}
            <text
              x={(plot.left + plot.right) / 2}
              y="319"
              textAnchor="middle"
              className="smart-graph-axis-label"
            >
              {graph.xAxisLabel}
            </text>
            <text
              transform={`translate(19 ${(plot.top + plot.bottom) / 2}) rotate(-90)`}
              textAnchor="middle"
              className="smart-graph-axis-label"
            >
              {graph.yAxisLabel}
            </text>
          </svg>
        )}
      </div>
      {graph.legend && <p className="smart-graph-single-legend"><span />{graph.legend}</p>}
      <p className="smart-graph-inspection" aria-live="polite">
        <MousePointer2 size={13} />
        {activeDescription || "Hover, tap, or focus a plotted value to inspect it."}
      </p>
      <p className="smart-graph-explanation">{graph.teacherExplanation}</p>
      <p className="smart-graph-interpretation"><strong>THE TREND:</strong> {graph.interpretation}</p>
      <section className="smart-graph-reading" aria-labelledby="how-to-read-graph">
        <h4 id="how-to-read-graph">How to Read This Graph</h4>
        <p>{graph.howToRead}</p>
      </section>
      <TeacherVoiceControls
        text={`${graph.title}. ${graph.teacherExplanation} ${graph.interpretation} How to read this graph: ${graph.howToRead}`}
        teacherId={teacher.id}
        teacherColor={teacher.color}
        angerLevel={angerLevel}
        label="graph explanation"
      />
    </article>
  );
}
