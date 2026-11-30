export const FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSf5iCKQYs9UU4-yl3VeEScEIbAgUZHs51AU0MhHlfvEbg_xtw/viewform?usp=header";

export type CallerTip = {
  title: string;
  body: string;
};

export type CallerStep = {
  id: string;
  index: number;
  title: string;
  kicker: string;
  face: readonly [string, string, string];
  rows: readonly (readonly [string, string])[];
  summary: string;
  script: string;
  tips: readonly CallerTip[];
};

export const STEPS: readonly CallerStep[] = [
  {
    id: "01",
    index: 0,
    title: "Pitch Local Businesses",
    kicker: "Open the conversation",
    face: ["PITCH", "LOCAL", "BUSINESSES"],
    rows: [
      ["TARGET", "OWNER"],
      ["FOCUS", "ONE OUTCOME"],
      ["WINDOW", "25 SEC"],
    ],
    summary:
      "Call the owner. Lead with a local result they can picture this month — not a feature dump.",
    script:
      "Hi, this is [your name] with ASTO WEB. I work with local businesses in [area] — I had a short idea for getting more WhatsApp inquiries this month. Are you the owner?",
    tips: [
      {
        title: "Ask for the owner",
        body: "Skip generic inboxes. Use the business name in the first sentence so it feels local, not sprayed across a list.",
      },
      {
        title: "Pitch one outcome",
        body: "Walk-ins, WhatsApp inquiries, or bookings. One result, under 25 seconds, then stop talking and let them answer.",
      },
      {
        title: "Make it local",
        body: "Name their area and category. A café pitch is not a clinic pitch — show you actually looked at the business.",
      },
      {
        title: "Leave a next step",
        body: "If they lean in, move straight to confirming details. If they hesitate, ask what they want more of and listen.",
      },
    ],
  },
  {
    id: "02",
    index: 1,
    title: "Confirm Client Details",
    kicker: "Lock the brief",
    face: ["CONFIRM", "CLIENT", "DETAILS"],
    rows: [
      ["CHANNEL", "WHATSAPP"],
      ["CAPTURE", "REQUIREMENTS"],
      ["CHECK", "READ BACK"],
    ],
    summary:
      "A deal is confirmed only when WhatsApp and requirements are both clear enough for someone else to act on.",
    script:
      "Let me read this back: WhatsApp [number], business [name] in [area], and you need [requirement] by [timeline]. Is that exact?",
    tips: [
      {
        title: "WhatsApp, read back",
        body: "Collect the number with country code. Read every digit back before you write it down. One wrong digit kills the confirm.",
      },
      {
        title: "Name the business",
        body: "Owner name, business name, category, and area. If any field is fuzzy, it is not confirmed yet.",
      },
      {
        title: "Requirements in their words",
        body: "What they want done, by when, and the budget comfort. Write it the way they said it — not a polished paraphrase.",
      },
      {
        title: "Confirm the window",
        body: "Ask when they actually check WhatsApp so follow-up lands while they can still say yes.",
      },
    ],
  },
  {
    id: "03",
    index: 2,
    title: "Submit & Unlock Payout",
    kicker: "Close and earn",
    face: ["SUBMIT", "UNLOCK", "PAYOUT"],
    rows: [
      ["STARTING", "₹1,500"],
      ["CONFIRMED", "₹2,000"],
      ["ACTION", "SUBMIT"],
    ],
    summary:
      "Submit clean confirms to unlock payout — ₹1,500 starting, scaling to ₹2,000 per confirmed deal.",
    script:
      "I'm submitting this confirm now. Clean details start at ₹1,500 and reach ₹2,000 per confirmed deal — I'll only send what we just locked.",
    tips: [
      {
        title: "Submit the confirm",
        body: "Use Customer Details Submit Here. Complete every field — blanks delay the review and hold the payout.",
      },
      {
        title: "Starting band",
        body: "Confirmed deals begin at ₹1,500. A confirm means the WhatsApp number and the requirements both check out.",
      },
      {
        title: "Upper band",
        body: "Clean, complete briefs scale to ₹2,000 per confirmed deal. Vague notes or a missing WhatsApp stay at the gate.",
      },
      {
        title: "One deal, one submit",
        body: "Don't bundle two clients in one form. Track each submission so the payout stays matched to the right deal.",
      },
    ],
  },
];
