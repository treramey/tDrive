import type { RequestHandler } from "./$types";

export const GET: RequestHandler = () =>
  Response.json(
    {
      application: "tdrive",
      conformanceVectors: { authority: 858, verdict: 112 },
      laws: [
        {
          declaresNotChecked: true,
          id: "L1",
          tiers: ["property-tested", "lint-fenced", "not-checked"],
        },
        {
          declaresNotChecked: true,
          id: "L2",
          tiers: ["property-tested", "lint-fenced", "not-checked"],
        },
        {
          declaresNotChecked: true,
          id: "L3",
          tiers: ["property-tested", "lint-fenced", "not-checked"],
        },
        {
          declaresNotChecked: true,
          id: "L4",
          tiers: ["property-tested", "not-checked"],
        },
        {
          declaresNotChecked: true,
          id: "L5",
          tiers: ["property-tested", "not-checked"],
        },
        {
          declaresNotChecked: true,
          id: "L6",
          tiers: ["lint-fenced", "review-only", "not-checked"],
        },
        {
          declaresNotChecked: true,
          id: "L7",
          tiers: ["property-tested", "lint-fenced", "not-checked"],
        },
      ],
      specVersion: "0.1",
    },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
