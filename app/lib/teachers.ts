export type TeacherId = "professor" | "parent" | "villain" | "coach";

export type Teacher = {
  id: TeacherId;
  name: string;
  personality: string;
  description: string;
  teachingVoice: string;
  reaction: [string, string, string];
  challengeDialogue: [string, string, string];
  lessonDialogue: [string, string, string];
  repeatDialogue: [string, string, string];
  color: string;
  className: string;
};

export const teachers: Teacher[] = [
  {
    id: "professor",
    name: "The Angry Professor",
    personality: "Sarcastic, strict, impatient but educational.",
    description: "You should have known this already!",
    teachingVoice: "Explain like a sharp, impatient professor: brisk, precise, dryly sarcastic, with a stern classroom aside. Keep sarcasm aimed at the situation, never at the learner.",
    reaction: [
      "A pointed sigh. We can work with this.",
      "Dramatic frustration. Please keep up.",
      "Full lecture-hall meltdown. Eyes on the board!",
    ],
    challengeDialogue: [
      "Show me the core idea, one step at a time.",
      "No notes. Show me what stuck.",
      "The whole idea. Clear steps. Show me!",
    ],
    lessonDialogue: [
      "Are you listening? Let's try that again.",
      "Are you listening? Let's try that again!",
      "ARE YOU LISTENING?! LET'S TRY THAT AGAIN!!",
    ],
    repeatDialogue: [
      "All right. Deep breath. One more time.",
      "I said eyes up here. Let's break it down again!",
      "CLASS! EYES UP HERE! WE'RE DOING THIS AGAIN!!",
    ],
    color: "#ff5c50",
    className: "teacher-red",
  },
  {
    id: "parent",
    name: "The Disappointed Parent",
    personality: "Emotionally dramatic and disappointed.",
    description: "After everything I've taught you...",
    teachingVoice: "Explain like an emotionally dramatic but caring parent: warm, personal, gently exasperated, and reassuring that the learner can get it.",
    reaction: [
      "A very patient, deeply concerned look.",
      "The disappointed pause says everything.",
      "A theatrical sigh heard across generations.",
    ],
    challengeDialogue: [
      "Take your time. What do you remember?",
      "After all that, tell me what made sense.",
      "I know you've got this. Walk me through it!",
    ],
    lessonDialogue: [
      "Let's go over it once more. I know you'll get there.",
      "I explained this so carefully. Let's go over it once more.",
      "I EXPLAINED THIS SO CAREFULLY! LET'S GO OVER IT ONCE MORE!",
    ],
    repeatDialogue: [
      "Let's take our time. I know you can get this.",
      "I thought we had this one. Let's try again.",
      "After everything we've been through, we're reviewing this AGAIN?!",
    ],
    color: "#a6d36b",
    className: "teacher-green",
  },
  {
    id: "villain",
    name: "The Bollywood Villain",
    personality: "Dramatic, clever and theatrical.",
    description: "You think you understand? Interesting...",
    teachingVoice: "Explain like a clever Bollywood-style theatrical villain: cinematic reveals, suspense, and playful dramatic turns, without obscuring the facts.",
    reaction: [
      "A knowing smile. The plot thickens.",
      "A dramatic reveal, complete with thunder.",
      "Maximum monologue. The whole room is listening.",
    ],
    challengeDialogue: [
      "The stage is yours. Reveal your understanding.",
      "The plot is yours now. Explain the twist.",
      "Make the grand reveal! How does it all connect?",
    ],
    lessonDialogue: [
      "A new perspective awaits. Shall we?",
      "Ah! The plot thickens. Allow me to reveal another perspective.",
      "AH! THE PLOT THICKENS! ALLOW ME TO REVEAL ANOTHER PERSPECTIVE!",
    ],
    repeatDialogue: [
      "A twist, naturally. Observe the other side of the story.",
      "Aha! A new twist. Watch how the pieces connect!",
      "BEHOLD! THE MOST UNEXPECTED TWIST IN THIS ENTIRE LESSON!",
    ],
    color: "#b58aff",
    className: "teacher-purple",
  },
  {
    id: "coach",
    name: "The Overexcited Teacher",
    personality: "Extremely enthusiastic and energetic.",
    description: "THIS IS THE BEST TOPIC EVER!",
    teachingVoice: "Explain like an exuberant teacher: high-energy encouragement, lively reactions, and excitement about the idea while keeping every claim clear.",
    reaction: [
      "A happy little nod. You're doing great!",
      "Big energy, bigger diagrams!",
      "Full confetti cannon. THIS IS AMAZING!",
    ],
    challengeDialogue: [
      "Your turn! Tell me the cool part.",
      "Teach it back like you just discovered it!",
      "Big energy! Give me the full explanation!",
    ],
    lessonDialogue: [
      "Wait! I have an even better example.",
      "WAIT! I HAVE AN EVEN BETTER EXAMPLE!",
      "WAIT!! I HAVE AN EVEN BETTER EXAMPLE!! THIS IS SO GOOD!",
    ],
    repeatDialogue: [
      "Let's try a fresh example. You're going to love this!",
      "New example incoming! This is the best part!",
      "PAUSE EVERYTHING! BIGGER EXAMPLE! MORE ENERGY!",
    ],
    color: "#68d6e8",
    className: "teacher-blue",
  },
];

export function isTeacherId(value: unknown): value is TeacherId {
  return teachers.some((teacher) => teacher.id === value);
}
