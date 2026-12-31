import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type CurriculumQuestion = {
  subject: string;
  topic: string;
  questionType: string;
  difficulty: string;
  question: string;
};

const curriculumPath = join(process.cwd(), "public", "sample-questions.csv");
let curriculumRows: Promise<CurriculumQuestion[]> | undefined;

function parseCsvRow(line: string) {
  const fields: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      fields.push(field);
      field = "";
    } else {
      field += character;
    }
  }
  fields.push(field);
  return fields;
}

async function loadCurriculumRows(): Promise<CurriculumQuestion[]> {
  curriculumRows ??= readFile(curriculumPath, "utf8")
    .then((contents) => {
      const [headerLine, ...lines] = contents.split(/\r?\n/).filter(Boolean);
      if (!headerLine) return [];
      const headers = parseCsvRow(headerLine);
      const indexes = {
        subject: headers.indexOf("subject"),
        topic: headers.indexOf("topic"),
        questionType: headers.indexOf("question_type"),
        difficulty: headers.indexOf("difficulty"),
        question: headers.indexOf("question"),
      };
      if (Object.values(indexes).some((index) => index < 0)) {
        throw new Error("The sample-question CSV has an unexpected header.");
      }

      return lines.flatMap((line) => {
        const fields = parseCsvRow(line);
        const row = {
          subject: fields[indexes.subject] ?? "",
          topic: fields[indexes.topic] ?? "",
          questionType: fields[indexes.questionType] ?? "",
          difficulty: fields[indexes.difficulty] ?? "",
          question: fields[indexes.question] ?? "",
        };
        return Object.values(row).every(Boolean) ? [row] : [];
      });
    })
    .catch((error: unknown) => {
      curriculumRows = undefined;
      throw error;
    });

  return curriculumRows;
}

function normalize(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function findCurriculumQuestions(topic: string) {
  let rows: CurriculumQuestion[];
  try {
    rows = await loadCurriculumRows();
  } catch (error) {
    console.error("Curriculum question lookup failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return [];
  }

  const normalizedTopic = normalize(topic);
  if (normalizedTopic.length < 3) return [];
  return rows
    .map((row) => {
      const rowTopic = normalize(row.topic);
      const score = rowTopic === normalizedTopic
        ? 3
        : rowTopic.includes(normalizedTopic) || normalizedTopic.includes(rowTopic)
          ? 2
          : 0;
      return { row, score };
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 4)
    .map(({ row }) => row);
}
